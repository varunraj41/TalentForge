/**
 * The code coach's rule engine: reads a ServiceNow script and points out the
 * mistakes reviewers find most often, with the line and a fix.
 *
 * This is the frontend-only stand-in for the AI code coach. The screens talk
 * to a `CoachClient` (`lib/coach`); when the backend arrives it can answer
 * with a model's review in the same shape, and these rules stay as a fast
 * first pass. Pure: no network, no storage.
 */

export type CoachSeverity = "issue" | "warning" | "tip"

export interface CoachFinding {
  rule: string
  severity: CoachSeverity
  /** 1-based line the finding points at, or null for the whole script. */
  line: number | null
  title: string
  detail: string
}

export interface CoachReview {
  findings: CoachFinding[]
  summary: string
}

interface Ctx {
  code: string
  lines: string[]
  /** Variable names bound to `new GlideRecord(...)` or `new GlideAggregate(...)`. */
  records: Set<string>
}

const lineOf = (code: string, index: number) => code.slice(0, index).split("\n").length

/** The body of the block that starts at the first `{` at or after `from`, or "" when unbalanced. */
function blockAfter(code: string, from: number): string {
  const open = code.indexOf("{", from)
  if (open < 0) return ""
  let depth = 0
  for (let i = open; i < code.length; i++) {
    if (code[i] === "{") depth++
    else if (code[i] === "}") {
      depth--
      if (depth === 0) return code.slice(open + 1, i)
    }
  }
  return ""
}

/** Code with comments and string contents blanked out (same length, so indexes and lines still match). */
function stripCommentsAndStrings(code: string): string {
  return code.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) =>
    m.startsWith("/") ? m.replace(/[^\n]/g, " ") : m[0] + m.slice(1, -1).replace(/[^\n]/g, " ") + m[m.length - 1],
  )
}

type Rule = (ctx: Ctx, bare: string) => CoachFinding[]

const each = (re: RegExp, text: string, f: (m: RegExpExecArray) => CoachFinding | null): CoachFinding[] => {
  const out: CoachFinding[] = []
  const g = new RegExp(re.source, re.flags.includes("g") ? re.flags : re.flags + "g")
  let m: RegExpExecArray | null
  while ((m = g.exec(text))) {
    const r = f(m)
    if (r) out.push(r)
    if (m[0].length === 0) g.lastIndex++
  }
  return out
}

const RULES: Rule[] = [
  // current.update() in a business rule.
  (ctx, bare) =>
    each(/\bcurrent\.update\(\s*\)/, bare, (m) => ({
      rule: "current-update",
      severity: "issue",
      line: lineOf(ctx.code, m.index),
      title: "current.update() inside a business rule",
      detail:
        "In a before rule the record is saved anyway, so set fields on current and let the save happen. In an after rule, update() runs the rules again and can loop. Use a before rule, or setWorkflow(false) only with a comment saying why.",
    })),

  // A query inside a while (gr.next()) loop.
  (ctx, bare) =>
    each(/while\s*\(\s*(\w+)\.next\(\)\s*\)/, bare, (m) => {
      const body = blockAfter(bare, m.index + m[0].length)
      const inner = /new\s+Glide(Record|Aggregate)\s*\(/.exec(body)
      if (!inner) return null
      return {
        rule: "query-in-loop",
        severity: "warning",
        line: lineOf(ctx.code, m.index),
        title: "A database query inside a loop",
        detail:
          "Every pass of the loop runs another query, so a list of 500 records makes 500 queries. Collect the values first and query once with addQuery(field, 'IN', values), or use a GlideAggregate or a dot-walk.",
      }
    }),

  // gr.query() with no conditions.
  (ctx, bare) =>
    [...ctx.records].flatMap((v) => {
      const q = new RegExp(`\\b${v}\\.query\\(\\s*\\)`).exec(bare)
      if (!q) return []
      const filtered = new RegExp(`\\b${v}\\.(addQuery|addEncodedQuery|addActiveQuery|addNullQuery|addNotNullQuery|addJoinQuery|get)\\s*\\(`).test(bare)
      if (filtered) return []
      return [
        {
          rule: "unfiltered-query",
          severity: "warning" as const,
          line: lineOf(ctx.code, q.index),
          title: `${v}.query() with no conditions`,
          detail:
            "This reads every record in the table. Add the conditions you need with addQuery or addEncodedQuery, and setLimit if you only need a few.",
        },
      ]
    }),

  // if (gr.next()) without setLimit(1).
  (ctx, bare) =>
    [...ctx.records].flatMap((v) => {
      const m = new RegExp(`if\\s*\\(\\s*!?\\s*${v}\\.next\\(\\)\\s*\\)`).exec(bare)
      if (!m || new RegExp(`\\b${v}\\.setLimit\\(`).test(bare)) return []
      return [
        {
          rule: "exists-without-limit",
          severity: "tip" as const,
          line: lineOf(ctx.code, m.index),
          title: "Checking one record exists without setLimit(1)",
          detail: `${v}.setLimit(1) before query() tells the database to stop at the first match.`,
        },
      ]
    }),

  // gr.field pushed into an array: every entry ends up the same.
  (ctx, bare) =>
    each(/\.push\(\s*(\w+)\.(\w+)\s*\)/, bare, (m) => {
      if (!ctx.records.has(m[1]) || m[2] === "getValue" || m[2] === "getUniqueValue") return null
      return {
        rule: "push-element",
        severity: "issue",
        line: lineOf(ctx.code, m.index),
        title: `Pushing ${m[1]}.${m[2]} into an array`,
        detail: `${m[1]}.${m[2]} is a GlideElement that changes as the loop moves on, so every entry ends up holding the last record's value. Push ${m[1]}.getValue('${m[2]}') or ${m[1]}.${m[2]}.toString() instead.`,
      }
    }),

  // Hard-coded sys_id literals (searched in the raw code: they live inside strings).
  (ctx) =>
    each(/(['"])[0-9a-f]{32}\1/, ctx.code, (m) => ({
      rule: "hardcoded-sys-id",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "A hard-coded sys_id",
      detail:
        "sys_ids differ between instances, so this breaks when the update set moves to test or production. Look the record up by a stable value, or keep the sys_id in a system property.",
    })),

  (ctx, bare) =>
    each(/\bgs\.log\s*\(/, bare, (m) => ({
      rule: "gs-log",
      severity: "tip",
      line: lineOf(ctx.code, m.index),
      title: "gs.log()",
      detail: "gs.log is not available in scoped applications. Use gs.info, gs.warn, gs.error or gs.debug.",
    })),

  (ctx, bare) =>
    each(/\.getXMLWait\s*\(/, bare, (m) => ({
      rule: "sync-ajax",
      severity: "issue",
      line: lineOf(ctx.code, m.index),
      title: "Synchronous GlideAjax (getXMLWait)",
      detail: "The browser freezes until the server answers, and the Service Portal does not support it. Use getXMLAnswer with a callback.",
    })),

  (ctx) =>
    each(/g_form\.getReference\(\s*(['"])[^'"]+\1\s*\)/, ctx.code, (m) => ({
      rule: "sync-get-reference",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "getReference() without a callback",
      detail: "Without a callback it waits for the server and blocks the form. Pass a function as the second argument.",
    })),

  (ctx, bare) =>
    each(/\beval\s*\(/, bare, (m) => ({
      rule: "eval",
      severity: "issue",
      line: lineOf(ctx.code, m.index),
      title: "eval()",
      detail: "eval runs any text as code, which is a security risk and blocked in scoped apps. Parse JSON with JSON.parse, or call the function directly.",
    })),

  (ctx, bare) =>
    each(/\b(document\.(getElementById|querySelector|getElementsBy\w+)|window\.\w+|jQuery\s*\(|\$\(\s*['"#.])/, bare, (m) => ({
      rule: "dom-access",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "Reaching into the page directly",
      detail: "DOM changes break on upgrades and do not work in the Service Portal. Use the g_form and g_user APIs.",
    })),

  (ctx, bare) =>
    each(/(^|[^.\w])alert\s*\(/, bare, (m) => ({
      rule: "alert",
      severity: "tip",
      line: lineOf(ctx.code, m.index + m[1].length),
      title: "alert()",
      detail: "Use g_form.addInfoMessage, addErrorMessage or showFieldMsg so the message sits on the form.",
    })),

  (ctx, bare) =>
    each(/\.setWorkflow\(\s*false\s*\)/, bare, (m) => ({
      rule: "set-workflow-false",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "setWorkflow(false)",
      detail: "This skips business rules, notifications and auditing for the update. Make sure that is intended and say why in a comment.",
    })),

  (ctx, bare) =>
    each(/catch\s*\(\s*\w*\s*\)\s*\{\s*\}/, bare, (m) => ({
      rule: "empty-catch",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "An empty catch block",
      detail: "The error disappears without a trace. Log it with gs.error (server) or console.error (client) at least.",
    })),

  (ctx, bare) =>
    [...ctx.records].flatMap((v) => {
      const d = new RegExp(`\\b${v}\\.deleteMultiple\\(\\s*\\)`).exec(bare)
      if (!d || new RegExp(`\\b${v}\\.(addQuery|addEncodedQuery|addActiveQuery|addNullQuery|addNotNullQuery)\\s*\\(`).test(bare)) return []
      return [
        {
          rule: "delete-all",
          severity: "issue" as const,
          line: lineOf(ctx.code, d.index),
          title: "deleteMultiple() with no conditions",
          detail: "This deletes every record in the table. Add the conditions first, and try it on a copy of the data.",
        },
      ]
    }),

  (ctx, bare) =>
    each(/\.getRowCount\(\s*\)/, bare, (m) => ({
      rule: "row-count",
      severity: "tip",
      line: lineOf(ctx.code, m.index),
      title: "getRowCount() to count records",
      detail: "It fetches every matching row just to count them. A GlideAggregate with addAggregate('COUNT') counts in the database.",
    })),

  (ctx, bare) =>
    each(/\bgs\.sleep\s*\(/, bare, (m) => ({
      rule: "sleep",
      severity: "warning",
      line: lineOf(ctx.code, m.index),
      title: "gs.sleep()",
      detail: "Sleeping holds a worker thread. Use a scheduled job, a flow wait or an event to act later.",
    })),

  (ctx) =>
    ctx.lines.filter((l) => l.trim()).length > 80
      ? [
          {
            rule: "long-script",
            severity: "tip" as const,
            line: null,
            title: "A long script",
            detail: "Move the logic into a Script Include with small, named functions. It is easier to read, reuse and test with ATF.",
          },
        ]
      : [],
]

const SEVERITY_ORDER: Record<CoachSeverity, number> = { issue: 0, warning: 1, tip: 2 }

export function reviewScript(code: string): CoachReview {
  const bare = stripCommentsAndStrings(code)
  const records = new Set<string>()
  for (const m of bare.matchAll(/\b(?:var|let|const)\s+(\w+)\s*=\s*new\s+Glide(?:Record|Aggregate)(?:Secure)?\s*\(/g)) records.add(m[1])
  const ctx: Ctx = { code, lines: code.split("\n"), records }
  const findings = RULES.flatMap((r) => r(ctx, bare)).sort(
    (a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || (a.line ?? 0) - (b.line ?? 0),
  )
  const count = (s: CoachSeverity) => findings.filter((f) => f.severity === s).length
  const summary = !code.trim()
    ? "Paste a script to have it reviewed."
    : findings.length === 0
      ? "Nothing to flag from the common review checks. Make sure it also meets the requirement, and test it."
      : [
          count("issue") && `${count("issue")} to fix`,
          count("warning") && `${count("warning")} to look at`,
          count("tip") && `${count("tip")} ${count("tip") === 1 ? "tip" : "tips"}`,
        ]
          .filter(Boolean)
          .join(" · ")
  return { findings, summary }
}
