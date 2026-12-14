/* global Class, gs, GlideRecord, GlideAggregate, GlideDateTime, TrainingDemoLabRegistry */
/* exported TrainingDemoItsmLabs */
/*
 * TalentForge week 1 ITSM labs, and the daily practice exercises the instance
 * grades: what each asks for, and the checks that grade it. Installed on the
 * instance as the Global script include TrainingDemoItsmLabs by
 * servicenow/deploy-itsm-labs.mjs, which fills in LABS from TalentForge's own
 * content (curriculum.json, and simulated-criteria.json for the labs). The
 * work a trainee reads in TalentForge and the rubric this instance grades are
 * therefore the same text. Exercises (kind 'practice') are graded like labs
 * but not listed on the console.
 *
 * Each check reads only records the named candidate opened, worked on or
 * wrote, so candidates sharing one instance are graded on their own work.
 * Read-only: nothing here writes to the instance.
 *
 * Global scope runs ES5: var, function, no arrow functions or template literals.
 */
var TrainingDemoItsmLabs = Class.create();

TrainingDemoItsmLabs.LABS = __LABS__;

/**
 * The labs a candidate sees on the console, in the order TalentForge
 * schedules them in week 1, ITSM labs and the instance's own labs (such as
 * catalog) alike. Entries for the instance's own labs carry TalentForge's
 * brief and tasks, so both places describe the lab the same way.
 */
TrainingDemoItsmLabs.WEEK = __WEEK__;

/** Where a candidate finds their own records for each lab. */
TrainingDemoItsmLabs.ARTIFACTS = {
  'itsm-log': [{ label: 'Incidents you opened', url: '/incident_list.do?sysparm_query=opened_by%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }],
  'itsm-resolve': [{ label: 'Incidents assigned to you', url: '/incident_list.do?sysparm_query=assigned_to%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }],
  'itsm-problem': [{ label: 'Problems you opened', url: '/problem_list.do?sysparm_query=opened_by%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }],
  'itsm-change': [{ label: 'Changes you opened', url: '/change_request_list.do?sysparm_query=opened_by%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }],
  'itsm-knowledge': [{ label: 'Articles you wrote', url: '/kb_knowledge_list.do?sysparm_query=author%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }],
  'practice-w01-p5': [{ label: 'Incidents where you are the caller', url: '/incident_list.do?sysparm_query=caller_id%3Djavascript%3Ags.getUserID()%5EORDERBYDESCsys_created_on' }]
};

/** Which method grades which lab or exercise. */
TrainingDemoItsmLabs.GRADERS = {
  'itsm-log': 'gradeLog',
  'itsm-resolve': 'gradeResolve',
  'itsm-problem': 'gradeProblem',
  'itsm-change': 'gradeChange',
  'itsm-knowledge': 'gradeKnowledge',
  'practice-w01-p1': 'gradeFavourites',
  'practice-w01-p2': 'gradeSavedFilter',
  'practice-w01-p5': 'gradeCallerIncident'
};

/** The lists day 1's exercise adds to favourites, by table. */
TrainingDemoItsmLabs.ITSM_LISTS = { incident: 'Incident', problem: 'Problem', change_request: 'Change' };

TrainingDemoItsmLabs.HOLD_REASONS = { '1': 'Awaiting Caller', '2': 'Awaiting Evidence', '3': 'Awaiting Problem', '4': 'Awaiting Vendor', '5': 'Awaiting Change' };
TrainingDemoItsmLabs.INCIDENT_STATES = { '1': 'New', '2': 'In Progress', '3': 'On Hold', '6': 'Resolved', '7': 'Closed', '8': 'Canceled' };

TrainingDemoItsmLabs.prototype = {
  initialize: function () {
    this.results = [];
  },

  /* ---------------------------------------------------------- catalogue -- */

  ids: function () {
    var out = [];
    for (var i = 0; i < TrainingDemoItsmLabs.LABS.length; i++) out.push(TrainingDemoItsmLabs.LABS[i].id);
    return out;
  },

  has: function (id) {
    return this.ids().indexOf(String(id || '')) >= 0;
  },

  lab: function (id) {
    for (var i = 0; i < TrainingDemoItsmLabs.LABS.length; i++) if (TrainingDemoItsmLabs.LABS[i].id === String(id)) return TrainingDemoItsmLabs.LABS[i];
    return null;
  },

  /**
   * In the registry's shape: the named lab or exercise alone, or every lab
   * when `selection` names none of them. Exercises are left out of that list,
   * so the console shows a candidate their labs only.
   */
  definitions: function (selection) {
    var out = [], one = this.has(selection);
    for (var i = 0; i < TrainingDemoItsmLabs.LABS.length; i++) {
      var lab = TrainingDemoItsmLabs.LABS[i];
      if (one ? lab.id !== String(selection) : lab.kind === 'practice') continue;
      out.push({
        id: lab.id,
        name: lab.name,
        brief: lab.brief,
        tasks: lab.tasks.slice(),
        artifacts: (TrainingDemoItsmLabs.ARTIFACTS[lab.id] || []).slice(),
        criteria: lab.criteria.map(function (c) { return c.slice(); })
      });
    }
    return out;
  },

  /**
   * Whether the signed-in user holds the candidate role in their own right.
   * gs.hasRole is true for an administrator whatever the role, so this reads
   * the role grants instead: a candidate given admin to build a lab is still a
   * candidate, sees the candidate console, and never starts a validation run.
   */
  isCandidateUser: function () {
    var r = new GlideRecord('sys_user_has_role');
    r.addQuery('user', gs.getUserID());
    r.addQuery('role.name', 'training_demo.candidate');
    r.setLimit(1);
    r.query();
    return r.hasNext();
  },

  /** The console's labs for a candidate: WEEK, in order, each in the registry's shape. */
  candidateDefinitions: function () {
    var self = this, registry = null, out = [];
    TrainingDemoItsmLabs.WEEK.forEach(function (w) {
      var defs;
      if (self.has(w.id)) {
        defs = self.definitions(w.id);
      } else {
        registry = registry || new TrainingDemoLabRegistry();
        defs = registry.definitions(w.id).filter(function (d) { return d.id === w.id; });
      }
      defs.forEach(function (d) {
        if (w.brief) d.brief = w.brief;
        if (w.tasks) d.tasks = w.tasks.slice();
        out.push(d);
      });
    });
    return out;
  },

  /**
   * Whose work a run grades. An administrator or API account may name any
   * active user; everybody else is always graded on their own records.
   */
  candidate: function (userName) {
    var grader = gs.hasRole('admin') || gs.hasRole('training_demo.validation_api');
    var u = new GlideRecord('sys_user');
    var found = grader && userName ? u.get('user_name', String(userName)) : u.get(gs.getUserID());
    if (!found || u.getValue('active') === '0') throw new Error('INVALID_CANDIDATE');
    return { sys_id: String(u.getUniqueValue()), user_name: String(u.getValue('user_name')), name: String(u.getValue('name') || '') };
  },

  /* -------------------------------------------------------------- checks -- */

  checks: function (selection, candidate) {
    var lab = this.lab(selection);
    if (!lab) return [];
    var self = this;
    this.results = [];
    this.assignment = lab.id;
    this.who = candidate || {};
    this.meta = {};
    lab.criteria.forEach(function (c) {
      (c[5] || []).forEach(function (id) {
        self.meta[id] = { criterion: c[0], dimension: c[1], scenario: (lab.checks[id] || {}).scenario || c[2], expected: c[4] };
      });
    });
    if (!this.who.sys_id) {
      this.rest('error', 'No candidate was named for this run.');
      return this.results;
    }
    try {
      this[TrainingDemoItsmLabs.GRADERS[lab.id]]();
    } catch (e) {
      this.rest('error', 'Check failed to run: ' + String(e.message || e));
    }
    this.rest('error', 'Not evaluated.');
    return this.results;
  },

  record: function (id, ok, actual, inputs, evidence) {
    var m = this.meta[id];
    var c = {
      id: id,
      criterion_id: m.criterion,
      assignment_id: this.assignment,
      dimension: m.dimension,
      label: m.scenario,
      scenario: m.scenario,
      inputs: inputs || '',
      expected: m.expected,
      status: ok ? 'passed' : 'failed',
      actual: typeof actual === 'string' ? actual : JSON.stringify(actual),
      method: 'Server check of records by ' + (this.who.user_name || 'the candidate'),
      evidence: evidence || [],
      points: 0
    };
    this.results.push(c);
    return c;
  },

  /** Every check of this lab not yet recorded, recorded with one status and message. */
  rest: function (status, message) {
    var done = {};
    this.results.forEach(function (c) { done[c.id] = true; });
    for (var id in this.meta) {
      if (!this.meta.hasOwnProperty(id) || done[id]) continue;
      var c = this.record(id, false, message, '', []);
      c.status = status;
    }
  },

  /** No record to grade: every check fails with the same explanation. */
  none: function (what) {
    this.rest('failed', 'No ' + what + ' by ' + this.who.user_name + ' yet.');
  },

  /* ------------------------------------------------------------- helpers -- */

  latest: function (table, query, prefer) {
    var g;
    if (prefer) {
      g = new GlideRecord(table);
      g.addEncodedQuery(query + '^' + prefer);
      g.orderByDesc('sys_created_on');
      g.setLimit(1);
      g.query();
      if (g.next()) return g;
    }
    g = new GlideRecord(table);
    g.addEncodedQuery(query);
    g.orderByDesc('sys_created_on');
    g.setLimit(1);
    g.query();
    return g.next() ? g : null;
  },

  count: function (table, query) {
    var a = new GlideAggregate(table);
    a.addEncodedQuery(query);
    a.addAggregate('COUNT');
    a.query();
    return a.next() ? parseInt(a.getAggregate('COUNT'), 10) || 0 : 0;
  },

  /** Text without HTML tags, entities or repeated whitespace. */
  plain: function (v) {
    return String(v || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&[a-z0-9#]+;/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^\s+|\s+$/g, '');
  },

  vpn: function (s) {
    return /\bvpn\b/i.test(String(s || ''));
  },

  ref: function (g, path) {
    return String(g.getElement(path) || '');
  },

  link: function (g) {
    return [{ label: String(g.getValue('number') || g.getDisplayValue() || g.getTableName()), url: '/' + g.getTableName() + '.do?sys_id=' + g.getUniqueValue() }];
  },

  /** This candidate's entries in one journal field (work_notes or comments) of a record, oldest first. */
  journal: function (g, element) {
    var j = new GlideRecord('sys_journal_field');
    j.addQuery('element_id', g.getUniqueValue());
    j.addQuery('element', element);
    j.addQuery('sys_created_by', this.who.user_name);
    j.orderBy('sys_created_on');
    j.query();
    var out = [];
    while (j.next()) out.push(String(j.getValue('value') || ''));
    return out;
  },

  /** A field's audited changes on one record, oldest first. */
  audit: function (g, field) {
    var a = new GlideRecord('sys_audit');
    a.addQuery('tablename', g.getTableName());
    a.addQuery('documentkey', g.getUniqueValue());
    a.addQuery('fieldname', field);
    a.orderBy('sys_created_on');
    a.orderBy('record_checkpoint');
    a.query();
    var out = [];
    while (a.next()) out.push({ from: String(a.getValue('oldvalue') || ''), to: String(a.getValue('newvalue') || ''), user: String(a.getValue('user') || '') });
    return out;
  },

  trail: function (changes, names) {
    return changes.map(function (a) {
      return (names[a.from] || a.from || '(none)') + ' -> ' + (names[a.to] || a.to) + ' by ' + a.user;
    });
  },

  ms: function (v) {
    return v ? new GlideDateTime(String(v)).getNumericValue() : 0;
  },

  /* -------------------------------------------------- lab 1: log an incident -- */

  gradeLog: function () {
    var me = this.who.sys_id;
    var inc = this.latest('incident', 'opened_by=' + me, 'short_descriptionLIKEvpn');
    if (!inc) return this.none('incident opened');
    var num = String(inc.getValue('number')), ev = this.link(inc);

    this.record('log-caller-1', this.ref(inc, 'caller_id.user_name') === 'abel.tuter' && inc.getValue('opened_by') === me,
      { incident: num, caller: inc.getDisplayValue('caller_id') || '(empty)', opened_by: inc.getDisplayValue('opened_by') }, num, ev);

    this.record('log-category-1', inc.getValue('category') === 'network', { category: inc.getDisplayValue('category') || '(empty)' }, num, ev);

    this.record('log-priority-1', inc.getValue('impact') === '2' && inc.getValue('urgency') === '2' && inc.getValue('priority') === '3',
      { impact: inc.getDisplayValue('impact'), urgency: inc.getDisplayValue('urgency'), priority: inc.getDisplayValue('priority') }, num, ev);

    this.record('log-group-1', this.ref(inc, 'assignment_group.name') === 'Network', { assignment_group: inc.getDisplayValue('assignment_group') || '(empty)' }, num, ev);

    var notes = this.journal(inc, 'work_notes');
    this.record('log-worknote-1', notes.length > 0, { work_notes_by_you: notes.length }, num, ev);

    var sd = String(inc.getValue('short_description') || '');
    var trimmed = sd.replace(/^\s+|\s+$/g, '');
    this.record('log-q-short-1', this.vpn(sd) && trimmed.length >= 15 && trimmed !== trimmed.toUpperCase(), { short_description: sd }, num, ev);

    var desc = this.plain(inc.getValue('description'));
    this.record('log-q-desc-1', desc.length >= 60, { description_characters: desc.length }, num, ev);

    var dup = this.count('incident', 'opened_by=' + me + '^caller_id.user_name=abel.tuter^short_descriptionLIKEvpn');
    this.record('log-q-dup-1', dup === 1, { vpn_incidents_for_abel_tuter_opened_by_you: dup }, num, ev);
  },

  /* ------------------------------------------- lab 2: work it to resolution -- */

  gradeResolve: function () {
    var me = this.who.sys_id, name = this.who.user_name;
    var inc = this.latest('incident', 'opened_by=' + me + '^ORassigned_to=' + me + '^short_descriptionLIKEvpn') || this.latest('incident', 'assigned_to=' + me);
    if (!inc) return this.none('VPN incident opened or owned');
    var num = String(inc.getValue('number')), ev = this.link(inc);
    var mine = function (a) { return a.user === name; };
    var names = TrainingDemoItsmLabs.INCIDENT_STATES;

    this.record('res-owner-1', inc.getValue('assigned_to') === me, { incident: num, assigned_to: inc.getDisplayValue('assigned_to') || '(empty)' }, num, ev);

    var states = this.audit(inc, 'state'), holds = this.audit(inc, 'hold_reason');
    var trail = this.trail(states, names);
    this.record('res-progress-1', states.some(function (a) { return a.to === '2' && mine(a); }), { state_changes: trail }, num, ev);

    var held = states.some(function (a) { return a.to === '3' && mine(a); });
    var awaiting = holds.some(function (a) { return a.to === '1' && mine(a); });
    this.record('res-hold-1', held && awaiting,
      { put_on_hold_by_you: held, hold_reasons: this.trail(holds, TrainingDemoItsmLabs.HOLD_REASONS) }, num, ev);

    var comments = this.journal(inc, 'comments'), notes = this.journal(inc, 'work_notes');
    this.record('res-comment-1', comments.length > 0, { comments_by_you: comments.length }, num, ev);

    var state = String(inc.getValue('state')), code = String(inc.getValue('close_code') || ''), cn = this.plain(inc.getValue('close_notes'));
    this.record('res-resolved-1', (state === '6' || state === '7') && !!code && !!cn && inc.getValue('resolved_by') === me,
      { state: inc.getDisplayValue('state'), resolution_code: code || '(empty)', resolution_notes: cn ? 'set' : '(empty)', resolved_by: inc.getDisplayValue('resolved_by') || '(empty)' }, num, ev);

    var words = cn ? cn.split(' ').length : 0;
    var generic = /^(fixed|done|resolved|solved|closed|ok|okay|working)\W*$/i.test(cn);
    this.record('res-q-notes-1', cn.length >= 40 && words >= 6 && !generic, { resolution_notes: cn || '(empty)', characters: cn.length, words: words }, num, ev);

    var resolvedAt = -1, resumed = false, i;
    for (i = 0; i < states.length; i++) if (states[i].to === '6') resolvedAt = i;
    for (i = 0; i < resolvedAt; i++) if (states[i].from === '3' && states[i].to === '2' && mine(states[i])) resumed = true;
    this.record('res-q-resume-1', resolvedAt > -1 && resumed, { state_changes: trail }, num, ev);

    var overlap = comments.some(function (c) { return notes.indexOf(c) >= 0; });
    this.record('res-q-journal-1', comments.length > 0 && notes.length > 0 && !overlap,
      { work_notes_by_you: notes.length, comments_by_you: comments.length, same_text_in_both: overlap }, num, ev);
  },

  /* -------------------------------------------------- lab 3: open a problem -- */

  gradeProblem: function () {
    var me = this.who.sys_id, self = this;
    var prb = this.latest('problem', 'opened_by=' + me, 'short_descriptionLIKEvpn');
    if (!prb) return this.none('problem opened');
    var num = String(prb.getValue('number')), ev = this.link(prb);

    this.record('prb-opened-1', prb.getValue('category') === 'network',
      { problem: num, category: prb.getDisplayValue('category') || '(empty)', opened_by: prb.getDisplayValue('opened_by') }, num, ev);

    var linked = [], g = new GlideRecord('incident');
    g.addQuery('problem_id', prb.getUniqueValue());
    g.query();
    while (g.next()) linked.push({ number: String(g.getValue('number')), short_description: String(g.getValue('short_description') || ''), category: String(g.getValue('category') || '') });
    this.record('prb-linked-1', linked.length >= 2, { linked_incidents: linked.map(function (x) { return x.number; }) }, num, ev);

    this.record('prb-group-1', this.ref(prb, 'assignment_group.name') === 'Network', { assignment_group: prb.getDisplayValue('assignment_group') || '(empty)' }, num, ev);

    var wa = this.plain(prb.getValue('workaround'));
    this.record('prb-workaround-1', wa.length >= 30, { workaround_characters: wa.length }, num, ev);

    var applied = String(prb.getValue('workaround_applied'));
    this.record('prb-applied-1', applied === '1' || applied === 'true', { workaround_applied: applied === '1' || applied === 'true' }, num, ev);

    var sd = String(prb.getValue('short_description') || '').replace(/^\s+|\s+$/g, '');
    this.record('prb-q-statement-1', this.vpn(sd) && sd.length >= 15, { problem_statement: sd }, num, ev);

    var unrelated = linked.filter(function (x) { return !self.vpn(x.short_description) && x.category !== 'network'; });
    this.record('prb-q-related-1', linked.length > 0 && unrelated.length === 0,
      { linked_incidents: linked.length, unrelated: unrelated.map(function (x) { return x.number + ': ' + x.short_description; }) }, num, ev);

    var cause = this.plain(prb.getValue('cause_notes'));
    this.record('prb-q-cause-1', cause.length >= 30, { cause_notes_characters: cause.length }, num, ev);
  },

  /* ------------------------------------------------- lab 4: a normal change -- */

  gradeChange: function () {
    var me = this.who.sys_id;
    var chg = this.latest('change_request', 'opened_by=' + me, 'type=normal');
    if (!chg) return this.none('change request opened');
    var num = String(chg.getValue('number')), ev = this.link(chg);

    this.record('chg-type-1', chg.getValue('type') === 'normal' && chg.getValue('opened_by') === me,
      { change: num, type: chg.getDisplayValue('type'), opened_by: chg.getDisplayValue('opened_by') }, num, ev);

    var plans = { justification: 'justification', implementation_plan: 'implementation plan', backout_plan: 'backout plan', test_plan: 'test plan' };
    var empty = [];
    for (var f in plans) if (plans.hasOwnProperty(f) && !this.plain(chg.getValue(f))) empty.push(plans[f]);
    this.record('chg-plans-1', empty.length === 0, empty.length ? { empty: empty } : { all_four_filled_in: true }, num, ev);

    var start = this.ms(chg.getValue('start_date')), end = this.ms(chg.getValue('end_date')), raised = this.ms(chg.getValue('sys_created_on'));
    this.record('chg-schedule-1', !!start && !!end && end > start && start > raised,
      { planned_start: chg.getValue('start_date') || '(empty)', planned_end: chg.getValue('end_date') || '(empty)', raised: chg.getValue('sys_created_on') }, num, ev);

    var tasks = [], t = new GlideRecord('change_task');
    t.addQuery('change_request', chg.getUniqueValue());
    t.query();
    while (t.next()) tasks.push({ number: String(t.getValue('number')), group: t.getDisplayValue('assignment_group') || '' });
    this.record('chg-task-1', tasks.length > 0, { change_tasks: tasks.map(function (x) { return x.number; }) }, num, ev);

    var state = String(chg.getValue('state'));
    this.record('chg-state-1', ['-4', '-3', '-2', '-1', '0', '3'].indexOf(state) >= 0, { state: chg.getDisplayValue('state') }, num, ev);

    var linked = this.count('problem', 'opened_by=' + me + '^rfc=' + chg.getUniqueValue());
    this.record('chg-q-problem-1', linked > 0, { your_problems_pointing_to_this_change: linked }, num, ev);

    var impl = this.plain(chg.getValue('implementation_plan')).toLowerCase(), back = this.plain(chg.getValue('backout_plan'));
    this.record('chg-q-backout-1', back.length >= 30 && back.toLowerCase() !== impl,
      { backout_characters: back.length, same_as_implementation: !!back && back.toLowerCase() === impl }, num, ev);

    var unowned = tasks.filter(function (x) { return !x.group; }).map(function (x) { return x.number; });
    this.record('chg-q-owners-1', !!chg.getValue('assignment_group') && tasks.length > 0 && unowned.length === 0,
      { change_group: chg.getDisplayValue('assignment_group') || '(empty)', tasks_without_group: unowned, change_tasks: tasks.length }, num, ev);
  },

  /* -------------------------------------------- lab 5: a knowledge article -- */

  gradeKnowledge: function () {
    var me = this.who.sys_id;
    var kb = this.latest('kb_knowledge', 'author=' + me, 'short_descriptionLIKEvpn');
    if (!kb) return this.none('knowledge article written');
    var num = String(kb.getValue('number')), ev = this.link(kb);
    var text = this.plain(kb.getValue('text')), lower = text.toLowerCase();

    this.record('kb-base-1', this.ref(kb, 'kb_knowledge_base.title') === 'IT',
      { article: num, knowledge_base: kb.getDisplayValue('kb_knowledge_base') || '(empty)', author: kb.getDisplayValue('author') }, num, ev);

    var missing = ['symptoms', 'cause', 'resolution'].filter(function (h) { return lower.indexOf(h) < 0; });
    this.record('kb-sections-1', missing.length === 0, missing.length ? { missing_headings: missing } : { headings: 'Symptoms, Cause, Resolution' }, num, ev);

    var problems = [], p = new GlideRecord('problem');
    p.addQuery('opened_by', me);
    p.query();
    while (p.next()) problems.push(String(p.getValue('number')));
    var title = String(kb.getValue('short_description') || '');
    var cited = problems.filter(function (n) { return text.indexOf(n) >= 0 || title.indexOf(n) >= 0; });
    this.record('kb-problem-1', cited.length > 0, problems.length ? { your_problems: problems, cited: cited } : 'You have not opened a problem yet.', num, ev);

    var wf = String(kb.getValue('workflow_state') || '');
    this.record('kb-state-1', wf === 'published' || wf === 'review', { workflow_state: kb.getDisplayValue('workflow_state') || wf || '(empty)' }, num, ev);

    var t = title.replace(/^\s+|\s+$/g, '');
    this.record('kb-q-title-1', this.vpn(t) && t.length >= 15, { title: t }, num, ev);

    this.record('kb-q-detail-1', text.length >= 300, { text_characters: text.length }, num, ev);

    this.record('kb-q-category-1', !!kb.getValue('kb_category'), { category: kb.getDisplayValue('kb_category') || '(empty)' }, num, ev);
  },

  /* ------------------------------------------------ practice: helpers -- */

  /** A URL with its percent-encoding undone; Next Experience nests the classic URL, encoded, inside its own. */
  decoded: function (v) {
    var s = String(v || '');
    for (var i = 0; i < 3 && s.indexOf('%') >= 0; i++) {
      try {
        s = decodeURIComponent(s);
      } catch (e) {
        break;
      }
    }
    return s;
  },

  /** The table of a navigator module, or '' when there is no such module. */
  moduleTable: function (id) {
    var m = new GlideRecord('sys_app_module');
    return id && m.get(String(id)) ? String(m.getValue('name') || '') : '';
  },

  /** The table whose list a favourite opens, or '' when it opens something else. */
  favouriteTable: function (b) {
    var fromModule = this.moduleTable(b.getValue('module'));
    if (fromModule) return fromModule;
    var url = this.decoded(b.getValue('url'));
    var list = /(?:^|[\/=?&])([a-z0-9_]+)_list\.do/i.exec(url);
    if (list) return list[1].toLowerCase();
    var ids = url.match(/[0-9a-f]{32}/gi) || [];
    for (var i = 0; i < ids.length; i++) {
      var t = this.moduleTable(ids[i]);
      if (t) return t;
    }
    return '';
  },

  /** The candidate's favourites, newest first. */
  favourites: function () {
    var out = [], b = new GlideRecord('sys_ui_bookmark');
    b.addQuery('user', this.who.sys_id);
    b.orderByDesc('sys_created_on');
    b.query();
    while (b.next()) out.push({ title: String(b.getValue('title') || ''), table: this.favouriteTable(b), url: this.decoded(b.getValue('url')) });
    return out;
  },

  /** The encoded query in a list URL, or ''. */
  urlQuery: function (url) {
    var m = /[?&]sysparm_query=([^&]*)/.exec(String(url || ''));
    return m ? m[1] : '';
  },

  /** Which parts of day 2's filter an encoded query holds: active, priority 1 or 2, an assignment group. */
  dayTwoFilter: function (query) {
    var q = '^' + String(query || '') + '^';
    return {
      active: q.indexOf('^active=true^') >= 0,
      priority_1_or_2: /\^(?:priorityIN(?:1,2|2,1)|priority=1\^ORpriority=2|priority=2\^ORpriority=1|priority<=2|priority<3)\^/.test(q),
      assignment_group_set: q.indexOf('^assignment_groupISNOTEMPTY^') >= 0
    };
  },

  /* ---------------------------- practice, day 1: find the ITSM applications -- */

  gradeFavourites: function () {
    var favs = this.favourites(), lists = TrainingDemoItsmLabs.ITSM_LISTS, found = {}, missing = [];
    favs.forEach(function (f) { if (lists.hasOwnProperty(f.table)) found[f.table] = true; });
    for (var t in lists) if (lists.hasOwnProperty(t) && !found[t]) missing.push(lists[t]);
    this.record('practice-w01-p1-1', missing.length === 0,
      missing.length ? { missing_from_favourites: missing, your_favourites: favs.map(function (f) { return f.title; }) } : { in_favourites: 'Incident, Problem and Change lists' }, '', []);

    var incident = favs.filter(function (f) { return f.table === 'incident'; });
    var renamed = incident.filter(function (f) { return f.title.replace(/^\s+|\s+$/g, '').toLowerCase() === 'my incidents'; });
    this.record('practice-w01-p1-2', renamed.length > 0, { incident_favourites: incident.map(function (f) { return f.title; }) }, '', []);
  },

  /* ------------------------------ practice, day 2: filter, group, save a list -- */

  gradeSavedFilter: function () {
    var self = this, saved = [], f = new GlideRecord('sys_filter');
    f.addQuery('user', this.who.sys_id);
    f.addQuery('table', 'incident');
    f.orderByDesc('sys_created_on');
    f.query();
    while (f.next()) saved.push({ title: String(f.getValue('title') || '(untitled filter)'), query: String(f.getValue('filter') || '') });
    var favs = this.favourites()
      .filter(function (x) { return x.table === 'incident'; })
      .map(function (x) { return { title: x.title + ' (favourite)', query: self.urlQuery(x.url) }; });
    var all = saved.concat(favs);

    this.record('practice-w01-p2-1', saved.length > 0,
      saved.length ? { saved_filters: saved.map(function (s) { return s.title; }) } : 'No filter saved on the Incident list by ' + this.who.user_name + ' yet.', '', []);

    var best = null, bestParts = -1;
    all.forEach(function (s) {
      var r = self.dayTwoFilter(s.query), parts = (r.active ? 1 : 0) + (r.priority_1_or_2 ? 1 : 0) + (r.assignment_group_set ? 1 : 0);
      if (parts > bestParts) {
        best = { filter: s.title, active: r.active, priority_1_or_2: r.priority_1_or_2, assignment_group_set: r.assignment_group_set };
        bestParts = parts;
      }
    });
    this.record('practice-w01-p2-2', bestParts === 3, best || 'No saved filter or favourite on the Incident list yet.', '', []);

    var grouped = all.filter(function (s) { return /(^|\^)GROUPBYassignment_group(\^|$)/.test(s.query); });
    this.record('practice-w01-p2-3', grouped.length > 0,
      grouped.length ? { grouped_by_assignment_group: grouped.map(function (s) { return s.title; }) } : { saved_filters_and_favourites_checked: all.length, grouped_by_assignment_group: false }, '', []);
  },

  /* ----------------------------- practice, day 5: log and close an incident -- */

  gradeCallerIncident: function () {
    var me = this.who.sys_id;
    var inc = this.latest('incident', 'caller_id=' + me + '^opened_by=' + me, 'state=7') || this.latest('incident', 'caller_id=' + me);
    if (!inc) return this.rest('failed', 'No incident with ' + this.who.user_name + ' as the caller yet.');
    var num = String(inc.getValue('number')), ev = this.link(inc);

    this.record('practice-w01-p5-1', inc.getValue('opened_by') === me && !!inc.getValue('assignment_group'),
      { incident: num, caller: inc.getDisplayValue('caller_id'), opened_by: inc.getDisplayValue('opened_by') || '(empty)', assignment_group: inc.getDisplayValue('assignment_group') || '(empty)' }, num, ev);

    var notes = this.journal(inc, 'work_notes'), comments = this.journal(inc, 'comments');
    this.record('practice-w01-p5-2', notes.length > 0 && comments.length > 0, { incident: num, work_notes_by_you: notes.length, comments_by_you: comments.length }, num, ev);

    this.record('practice-w01-p5-3', String(inc.getValue('state')) === '7', { incident: num, state: inc.getDisplayValue('state') }, num, ev);
  },

  type: 'TrainingDemoItsmLabs'
};
