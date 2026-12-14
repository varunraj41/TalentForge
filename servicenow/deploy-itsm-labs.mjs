#!/usr/bin/env node
/**
 * Installs TalentForge's week 1 ITSM labs, and the daily practice exercises
 * the instance grades, on the ServiceNow instance that runs the Training
 * Validation API, so a trainee does them there and TalentForge validates
 * them live.
 *
 *   node servicenow/deploy-itsm-labs.mjs [--dry-run] [--env .env.local]
 *        [--candidate user.name:"First Last":email ...]
 *
 * What it does, each step safe to repeat:
 *   1. builds the five lab definitions from src/content (curriculum.json
 *      for title, brief and tasks; simulated-criteria.json for the graded
 *      criteria), and one for each practice exercise with a `validation`
 *      (curriculum.json: one criterion per listed check), and installs them,
 *      with their checks, as the Global script include TrainingDemoItsmLabs
 *      (source: servicenow/TrainingDemoItsmLabs.js)
 *   2. connects the instance's validation app to it with small additive edits:
 *      TrainingDemoLabRegistry, TrainingDemoValidationRunner, the
 *      "Start validation" REST operation and the "Training validation
 *      console" widget. Each edit is applied only where its anchor text
 *      occurs exactly once; an edit already in place is skipped. Only
 *      administrators and the validation API role may start a run: trainers
 *      run validation, candidates never do.
 *   3. creates the role training_demo.candidate (itil + knowledge) and opens
 *      the console page to it, to read the labs and its own runs
 *   4. creates each --candidate user (no password: set it in ServiceNow) and
 *      grants them the role
 *
 * The API account comes from .env.local (SN_INSTANCE_URL, SN_USERNAME,
 * SN_PASSWORD), as for the dev server's proxy. The password is never printed.
 */
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import path from "node:path"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const args = process.argv.slice(2)
const flag = (name) => args.includes(name)
const option = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const DRY = flag("--dry-run")
const ENV_FILE = path.resolve(ROOT, option("--env", ".env.local"))
const CANDIDATES = args
  .map((a, i) => (args[i - 1] === "--candidate" ? a : null))
  .filter(Boolean)
  .map((spec) => {
    const [user_name, name = "", email = ""] = spec.split(":")
    const [first_name = "", ...rest] = name.trim().split(/\s+/)
    return { user_name, first_name, last_name: rest.join(" "), email }
  })

export const ROLE = "training_demo.candidate"
export const ROLE_CONTAINS = ["itil", "knowledge"]
const MARK = "tf-itsm"

/* ------------------------------------------------------------ definitions -- */

/** Points for `n` equal criteria that add up to 100: 50/50, 34/33/33. */
export function splitPoints(n) {
  return Array.from({ length: n }, (_, i) => Math.floor(100 / n) + (i < 100 % n ? 1 : 0))
}

/**
 * The practice exercises the instance grades, in the registry's shape: one
 * functional criterion per listed check, each with one check whose id is the
 * assignment and the check's position (practice-w01-p1-1, -2, ...), which is
 * what the script include's graders record.
 */
export function buildPractice(curriculum) {
  return curriculum.weeks
    .flatMap((w) => w.practicals ?? [])
    .filter((p) => p.validation?.assignment)
    .map((p) => {
      const id = p.validation.assignment
      if (!/^practice-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`Bad practice assignment id: ${id}`)
      if (!p.checks?.length) throw new Error(`${id} lists no checks to grade`)
      const points = splitPoints(p.checks.length)
      return {
        id,
        kind: "practice",
        name: p.title,
        brief: p.task,
        tasks: [],
        criteria: p.checks.map((text, i) => [`${id}-c${i + 1}`, "functional", text, points[i], text, [`${id}-${i + 1}`]]),
        checks: Object.fromEntries(p.checks.map((text, i) => [`${id}-${i + 1}`, { scenario: text }])),
      }
    })
}

/** The five labs and the graded exercises, in the registry's shape, built from TalentForge's content. */
export function buildLabs(root = ROOT) {
  const read = (p) => JSON.parse(readFileSync(path.join(root, p), "utf8"))
  const curriculum = read("src/content/curriculum.json")
  const criteria = read("src/content/simulated-criteria.json").assignments
  const labs = curriculum.weeks
    .flatMap((w) => w.labs)
    .filter((l) => l.validation?.type === "api" && String(l.validation.assignment).startsWith("itsm-"))
  if (labs.length === 0) throw new Error("No itsm-* labs in curriculum.json")
  const built = labs.map((lab) => {
    const def = criteria[lab.validation.assignment]
    if (!def) throw new Error(`simulated-criteria.json has no entry for ${lab.validation.assignment}`)
    return {
      id: lab.validation.assignment,
      kind: "lab",
      name: lab.title,
      brief: lab.brief,
      tasks: lab.tasks,
      // [criterion id, dimension, title, points, expected, [check ids]]: the registry's criterion tuple.
      criteria: def.criteria.map((c) => [
        c.id,
        c.dimension,
        c.requirement,
        c.points,
        // The criterion's success text: its own when the criteria file words it, else its checks' (as the simulator reports it).
        c.expected ?? c.checks.map((k) => k.expected).join("; "),
        c.checks.map((k) => k.id),
      ]),
      checks: Object.fromEntries(def.criteria.flatMap((c) => c.checks.map((k) => [k.id, { scenario: k.scenario }]))),
    }
  })
  return [...built, ...buildPractice(curriculum)]
}

/**
 * The labs a candidate sees on the console, in TalentForge's week 1 order:
 * every API-validated lab of the week that holds the ITSM labs. The
 * instance's own labs (catalog) also carry TalentForge's brief and tasks.
 */
export function candidateWeek(root = ROOT) {
  const curriculum = JSON.parse(readFileSync(path.join(root, "src/content/curriculum.json"), "utf8"))
  const week = curriculum.weeks.find((w) => w.labs.some((l) => String(l.validation?.assignment).startsWith("itsm-")))
  if (!week) throw new Error("No week holds the itsm-* labs")
  return week.labs
    .filter((l) => l.validation?.type === "api")
    .map((l) => {
      const id = String(l.validation.assignment)
      return id.startsWith("itsm-") ? { id } : { id, brief: l.brief, tasks: l.tasks }
    })
}

/** The script include's source with the definitions filled in. */
export function renderScriptInclude(root = ROOT) {
  const template = readFileSync(path.join(root, "servicenow/TrainingDemoItsmLabs.js"), "utf8")
  if (template.split("__LABS__").length !== 2) throw new Error("The template must hold __LABS__ exactly once")
  if (template.split("__WEEK__").length !== 2) throw new Error("The template must hold __WEEK__ exactly once")
  const json = JSON.stringify(buildLabs(root), null, 2)
  const week = JSON.stringify(candidateWeek(root), null, 2)
  return template
    .replace("__LABS__", () => json)
    .replace("__WEEK__", () => week)
    .replace(/\r\n/g, "\n")
}

/* --------------------------------------------------------- the app edits -- */

/**
 * Additive edits to the validation app: [old, new, options?]. Each `old` must
 * occur exactly once; the edit is skipped when `new` is already there, or one
 * of `options.already`: the same change in the form the app's owners wrote it
 * when they reworked a script (laptop assessment v4, 14 Dec 2026, kept our
 * edits with extra parameters). `options.optional` edits apply only where
 * their anchor exists, such as the v4 console template.
 */
export const PATCHES = [
  {
    what: "Lab registry: route the ITSM labs to TrainingDemoItsmLabs",
    table: "sys_script_include",
    query: "name=TrainingDemoLabRegistry",
    field: "script",
    edits: [
      [
        "definitions:function(selection){var a=new TrainingDemoRubric().definitions()",
        "definitions:function(selection){/*tf-itsm*/var itsm=new TrainingDemoItsmLabs();if(itsm.has(selection))return itsm.definitions(selection);var a=new TrainingDemoRubric().definitions()",
        { already: ["/*tf-itsm*/var itsm=new TrainingDemoItsmLabs();if(itsm.has(selection))return itsm.definitions(selection);"] },
      ],
      [
        "return !selection||selection==='all'?a:a.filter(function(d){return d.id===selection;});",
        "return selection==='catalogue'?a.concat(itsm.definitions()):!selection||selection==='all'?a:a.filter(function(d){return d.id===selection;});",
      ],
      ["this.definitions('all').forEach(function(d){d.criteria.forEach(", "this.definitions('catalogue').forEach(function(d){d.criteria.forEach("],
      [
        "checks:function(selection){if(selection==='policy')",
        "checks:function(selection,candidate){var itsm=new TrainingDemoItsmLabs();if(itsm.has(selection))return itsm.checks(selection,candidate);if(selection==='policy')",
        { already: ["var itsm=new TrainingDemoItsmLabs();if(itsm.has(selection))return itsm.checks(selection,candidate);"] },
      ],
    ],
  },
  {
    what: "Validation runner: accept the ITSM labs, record whose work a run grades",
    table: "sys_script_include",
    query: "name=TrainingDemoValidationRunner",
    field: "script",
    edits: [
      [
        "create:function(mode,key,assignment){",
        "create:function(mode,key,assignment,candidate){/*tf-itsm*/var itsm=new TrainingDemoItsmLabs(),lab=itsm.has(assignment),who=null;",
        { already: ["/*tf-itsm*/var itsm=new TrainingDemoItsmLabs(),lab=itsm.has(assignment),who=null;"] },
      ],
      [
        "assignment=String(assignment||'all');if(['all','catalog','incident','scripting','policy','rbac'].indexOf(assignment)<0)throw new Error('INVALID_ASSIGNMENT');",
        "assignment=String(assignment||'all');if(['all','catalog','incident','scripting','policy','rbac'].indexOf(assignment)<0&&!lab)throw new Error('INVALID_ASSIGNMENT');if(!lab&&!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api'))throw new Error('INVALID_ASSIGNMENT');if(lab){mode='scripts';who=itsm.candidate(candidate);}",
      ],
      [
        "if(existing.u_mode!=mode||(prior.assignment||'all')!==assignment)throw new Error('KEY_SCOPE_CONFLICT');",
        "if(existing.u_mode!=mode||(prior.assignment||'all')!==assignment||((prior.candidate||{}).user_name||'')!==(who?who.user_name:''))throw new Error('KEY_SCOPE_CONFLICT');",
      ],
      ["JSON.stringify({version:3,assignment:assignment,phase:'start'", "JSON.stringify({version:3,assignment:assignment,candidate:who,phase:'start'", { already: ["assignment:assignment,candidate:who,"] }],
      [
        "allowed:function(){return gs.hasRole('admin')||gs.hasRole('training_demo.validation_api');}",
        "allowed:function(){return gs.hasRole('admin')||gs.hasRole('training_demo.validation_api')||gs.hasRole('training_demo.candidate');}",
      ],
      ["p.checks=new TrainingDemoLabRegistry().checks(selection);", "p.checks=new TrainingDemoLabRegistry().checks(selection,p.candidate);", { already: ["new TrainingDemoLabRegistry().checks(selection,p.candidate"] }],
      [
        "portal_url:'/sp?id=training_validation&run_id='+r.sys_id};",
        "portal_url:'/sp?id=training_validation&run_id='+r.sys_id,candidate:p.candidate?p.candidate.user_name:''};",
      ],
      // Trainers and admins run validation, never the candidate: the candidate
      // role may read its own runs (allowed) but not start one.
      [
        "lab=itsm.has(assignment),who=null;",
        "lab=itsm.has(assignment),who=null;if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api'))throw new Error('FORBIDDEN');/*tf-graders-run*/",
      ],
      // A candidate stays a candidate even when given admin to build a lab: never starts a run.
      [
        "lab=itsm.has(assignment),who=null;if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api'))throw new Error('FORBIDDEN');/*tf-graders-run*/",
        "lab=itsm.has(assignment),who=null;if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api'))throw new Error('FORBIDDEN');/*tf-graders-run*/if(itsm.isCandidateUser())throw new Error('FORBIDDEN');/*tf-candidate-never*/",
      ],
    ],
  },
  {
    what: 'REST "Start validation": pass the candidate through',
    table: "sys_ws_operation",
    query: "web_service_definition.service_id=training_validation^http_method=POST^relative_path=/runs",
    field: "operation_script",
    edits: [
      ["String(body.assignment||'all'));", "String(body.assignment||'all'),String(body.candidate||''));/*tf-itsm*/", { already: ["String(body.assignment||'all'),String(body.candidate||'')"] }],
      // Only trainers' and admins' accounts may start a run; candidates get 403.
      [
        "if(!(new TrainingDemoValidationRunner()).allowed()){response.setStatus(403);",
        "if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api')){/*tf-graders-run*/response.setStatus(403);",
      ],
      // Candidates get 403 even with admin (given to build a lab).
      [
        "if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api')){/*tf-graders-run*/response.setStatus(403);",
        "if(new TrainingDemoItsmLabs().isCandidateUser()){response.setStatus(403);return {error:'Candidates do not start validation runs: ask your trainer.'};}/*tf-candidate-never*/if(!gs.hasRole('admin')&&!gs.hasRole('training_demo.validation_api')){/*tf-graders-run*/response.setStatus(403);",
      ],
    ],
  },
  {
    what: "Console widget (server): candidates see their labs and runs",
    table: "sp_widget",
    query: "id=training_validation_console",
    field: "script",
    edits: [
      [
        "data.allowed=gs.hasRole('admin');if(!data.allowed){data.error='Administrator access is required to view validation reports.';return;}",
        "data.admin=gs.hasRole('admin');data.allowed=data.admin||gs.hasRole('training_demo.candidate');/*tf-itsm*/if(!data.allowed){data.error='Sign in with an administrator or training candidate account to view validation reports.';return;}",
      ],
      // A candidate with admin still gets the candidate console: their labs, no run controls.
      [
        "data.admin=gs.hasRole('admin');data.allowed=data.admin||gs.hasRole('training_demo.candidate');/*tf-itsm*/if(!data.allowed){data.error='Sign in with an administrator or training candidate account to view validation reports.';return;}",
        "data.admin=gs.hasRole('admin');data.allowed=data.admin||gs.hasRole('training_demo.candidate');/*tf-itsm*/if(!data.allowed){data.error='Sign in with an administrator or training candidate account to view validation reports.';return;}if(data.admin&&new TrainingDemoItsmLabs().isCandidateUser())data.admin=false;/*tf-candidate-never*/",
      ],
      ["data.labs=registry.definitions('all');", "data.labs=data.admin?registry.definitions('catalogue'):new TrainingDemoItsmLabs().definitions();"],
      // Candidates see week 1 in TalentForge's order, the laptop catalog lab included. Appended, so the edit above stays as installed.
      [
        "data.labs=data.admin?registry.definitions('catalogue'):new TrainingDemoItsmLabs().definitions();",
        "data.labs=data.admin?registry.definitions('catalogue'):new TrainingDemoItsmLabs().definitions();if(!data.admin)data.labs=new TrainingDemoItsmLabs().candidateDefinitions();/*tf-week*/",
      ],
    ],
  },
  {
    what: "Console widget (page): lab tasks, admin-only controls",
    table: "sp_widget",
    query: "id=training_validation_console",
    field: "template",
    edits: [
      [
        '<span class="environment-label">Five hands-on labs</span>',
        `<span class="environment-label ${MARK}" ng-if="c.data.allowed">{{c.data.admin ? c.data.labs.length + ' hands-on labs' : 'Your week 1 labs'}}</span>`,
      ],
      ['<div class="run-controls">', '<div class="run-controls" ng-if="c.data.admin">'],
      [
        '<div class="lab-card-body"><p>{{lab.brief}}</p>',
        '<div class="lab-card-body"><p>{{lab.brief}}</p><ol class="lab-tasks" ng-if="lab.tasks.length"><li ng-repeat="task in lab.tasks track by $index">{{task}}</li></ol>',
        { already: ['<ol class="lab-tasks"'] },
      ],
      ['<details class="api-help">', '<details class="api-help" ng-if="c.data.admin">'],
      // The v4 template hides the task list on the catalog card. A candidate's catalog card
      // carries TalentForge's tasks (candidateDefinitions), so show them there; admins keep v4's view.
      [
        `<ol class="lab-tasks" ng-if="lab.tasks.length &amp;&amp; lab.id!=='catalog'">`,
        `<ol class="lab-tasks" ng-if="lab.tasks.length &amp;&amp; (lab.id!=='catalog' || !c.data.admin)">`,
        { optional: true },
      ],
    ],
  },
]

/**
 * Apply edits to a text. Returns the new text and what happened to each edit
 * ("applied", "already" or, for an optional edit without its anchor,
 * "skipped"); throws when a required anchor is missing or repeated.
 */
export function applyEdits(text, edits) {
  const done = []
  for (const [oldText, newText, options = {}] of edits) {
    if (text.includes(newText) || (options.already ?? []).some((s) => text.includes(s))) {
      done.push("already")
      continue
    }
    const n = text.split(oldText).length - 1
    if (n === 0 && options.optional) {
      done.push("skipped")
      continue
    }
    if (n !== 1) throw new Error(`anchor found ${n} times: ${oldText.slice(0, 80)}`)
    text = text.replace(oldText, () => newText)
    done.push("applied")
  }
  return { text, done }
}

/* ------------------------------------------------------------------ main -- */

function loadEnv(file) {
  const env = {}
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*(SN_[A-Z_]+)\s*=\s*(.*)\s*$/.exec(line)
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, "")
  }
  for (const k of ["SN_INSTANCE_URL", "SN_USERNAME", "SN_PASSWORD"]) if (!env[k]) throw new Error(`${k} is missing from ${file}`)
  return env
}

async function main() {
  const env = loadEnv(ENV_FILE)
  const base = env.SN_INSTANCE_URL.replace(/\/+$/, "")
  if (!/^https:\/\/[a-z0-9-]+\.service-now\.com$/i.test(base)) throw new Error(`Unexpected instance URL: ${base}`)
  const auth = "Basic " + Buffer.from(`${env.SN_USERNAME}:${env.SN_PASSWORD}`).toString("base64")

  async function api(method, p, body) {
    const res = await fetch(base + p, {
      method,
      headers: { Accept: "application/json", "Content-Type": "application/json", Authorization: auth },
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const text = await res.text()
    if (!res.ok) throw new Error(`${method} ${p.split("?")[0]} -> HTTP ${res.status}: ${text.slice(0, 300)}`)
    return text ? JSON.parse(text).result : null
  }
  const table = (t, q, fields) =>
    api("GET", `/api/now/table/${t}?sysparm_query=${encodeURIComponent(q)}&sysparm_fields=${fields}&sysparm_limit=2&sysparm_exclude_reference_link=true`)
  const one = async (t, q, fields) => {
    const rows = await table(t, q, fields)
    if (rows.length > 1) throw new Error(`${t}: more than one record for ${q}`)
    return rows[0] ?? null
  }
  const log = (s) => console.log((DRY ? "[dry run] " : "") + s)

  async function upsert(t, q, values, label) {
    const existing = await one(t, q, ["sys_id", ...Object.keys(values)].join(","))
    if (existing) {
      const changed = Object.keys(values).filter((k) => String(existing[k] ?? "") !== String(values[k]))
      if (changed.length === 0) {
        log(`${label}: up to date`)
        return existing.sys_id
      }
      log(`${label}: updating ${changed.join(", ")}`)
      if (!DRY) await api("PATCH", `/api/now/table/${t}/${existing.sys_id}`, Object.fromEntries(changed.map((k) => [k, values[k]])))
      return existing.sys_id
    }
    log(`${label}: creating`)
    if (DRY) return `(new ${t})`
    return (await api("POST", `/api/now/table/${t}`, values)).sys_id
  }

  console.log(`Instance ${base}, as ${env.SN_USERNAME}${DRY ? " (dry run: nothing is written)" : ""}`)

  // 1. The labs and their checks.
  const script = renderScriptInclude()
  await upsert(
    "sys_script_include",
    "name=TrainingDemoItsmLabs",
    {
      name: "TrainingDemoItsmLabs",
      script,
      active: "true",
      client_callable: "false",
      access: "public",
      description: "TalentForge week 1 ITSM labs and graded practice exercises: definitions and checks. Installed by servicenow/deploy-itsm-labs.mjs in the TalentForge repo; edit there, not here.",
    },
    "Script include TrainingDemoItsmLabs",
  )

  // 2. The validation app's edits.
  for (const p of PATCHES) {
    const rec = await one(p.table, p.query, `sys_id,${p.field}`)
    if (!rec) throw new Error(`${p.what}: no ${p.table} record for ${p.query}`)
    const { text, done } = applyEdits(String(rec[p.field] ?? ""), p.edits)
    const applied = done.filter((d) => d === "applied").length
    const skipped = done.filter((d) => d === "skipped").length
    log(`${p.what}: ${applied ? `${applied} edit(s) to apply` : "already in place"}${skipped ? ` (${skipped} not for this version)` : ""}`)
    if (applied && !DRY) await api("PATCH", `/api/now/table/${p.table}/${rec.sys_id}`, { [p.field]: text })
  }

  // 3. The candidate role, and the console page opened to it.
  const roleId = await upsert(
    "sys_user_role",
    `name=${ROLE}`,
    { name: ROLE, description: "TalentForge trainee: does the ITSM labs as an ITIL user, writes knowledge articles, and sees only their own lab runs in the training validation console. No administration rights." },
    `Role ${ROLE}`,
  )
  for (const name of ROLE_CONTAINS) {
    const inner = await one("sys_user_role", `name=${name}`, "sys_id")
    if (!inner) throw new Error(`Role ${name} not found`)
    if (DRY && roleId.startsWith("(new")) {
      log(`Role ${ROLE} contains ${name}: creating`)
      continue
    }
    await upsert("sys_user_role_contains", `role=${roleId}^contains=${inner.sys_id}`, { role: roleId, contains: inner.sys_id }, `Role ${ROLE} contains ${name}`)
  }
  const page = await one("sp_page", "id=training_validation", "sys_id,roles")
  if (!page) throw new Error("Portal page training_validation not found")
  const roles = String(page.roles || "").split(",").filter(Boolean)
  if (!DRY || !roleId.startsWith("(new")) {
    if (roles.includes(roleId) || roles.includes(ROLE)) log("Console page roles: candidate role already allowed")
    else {
      log("Console page roles: allowing the candidate role")
      if (!DRY) await api("PATCH", `/api/now/table/sp_page/${page.sys_id}`, { roles: [...roles, roleId].join(",") })
    }
  }

  // 4. Candidate accounts.
  for (const c of CANDIDATES) {
    if (!/^[a-z0-9._-]+$/i.test(c.user_name)) throw new Error(`Bad user name: ${c.user_name}`)
    const values = { user_name: c.user_name, active: "true" }
    if (c.first_name) values.first_name = c.first_name
    if (c.last_name) values.last_name = c.last_name
    if (c.email) values.email = c.email
    const userId = await upsert("sys_user", `user_name=${c.user_name}`, values, `User ${c.user_name}`)
    if (DRY && (userId.startsWith("(new") || roleId.startsWith("(new"))) log(`User ${c.user_name} has ${ROLE}: granting`)
    else await upsert("sys_user_has_role", `user=${userId}^role=${roleId}^inherited=false`, { user: userId, role: roleId }, `User ${c.user_name} has ${ROLE}`)
  }

  console.log(DRY ? "Dry run complete." : "Done.")
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(String(e.message || e))
    process.exit(1)
  })
}
