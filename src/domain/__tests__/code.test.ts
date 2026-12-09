import { describe, expect, it } from "vitest"
import { codePoints, deepEqual, runCode } from "@/domain/codeGrading"
import { reviewScript } from "@/domain/coach"

describe("code grading", () => {
  const q = {
    functionName: "add",
    tests: [
      { args: [1, 2], expected: 3 },
      { args: [-1, 1], expected: 0 },
      { args: [0, 0], expected: 0 },
    ],
  }

  it("runs the named function against every test", () => {
    expect(runCode("function add(a, b) { return a + b }", q)).toMatchObject({ passed: 3, total: 3 })
    const half = runCode("function add(a, b) { return a >= 0 ? a + b : 1 }", q)
    expect(half.passed).toBe(2)
    expect(half.results[1]).toMatchObject({ passed: false, actual: "1" })
  })

  it("explains code that cannot run, and a missing function", () => {
    expect(runCode("function add(a, b) { return a + }", q).error).toMatch(/does not run/)
    expect(runCode("function plus(a, b) { return a + b }", q).error).toMatch(/named add/)
    expect(runCode("", { ...q, functionName: "x; alert(1)" }).error).toMatch(/Invalid function name/)
  })

  it("records a throw as a failed test, not a crash", () => {
    const r = runCode("function add(a) { if (a < 0) throw new Error('negative'); return a }", q)
    expect(r.results[1]).toMatchObject({ passed: false, error: "negative" })
  })

  it("gives each test its own copy of the arguments", () => {
    const arr = { functionName: "f", tests: [{ args: [[1]], expected: 2 }, { args: [[1]], expected: 2 }] }
    expect(runCode("function f(a) { a.push(1); return a.length }", arr).passed).toBe(2)
  })

  it("compares plain data structurally", () => {
    expect(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] })).toBe(true)
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false)
    expect(deepEqual([1, 2], { 0: 1, 1: 2 })).toBe(false)
    expect(deepEqual(null, {})).toBe(false)
  })

  it("awards points in proportion to tests passed", () => {
    expect(codePoints(7, 7, 2)).toBe(2)
    expect(codePoints(3, 7, 2)).toBe(0.86)
    expect(codePoints(0, 4, 3)).toBe(0)
    expect(codePoints(9, 4, 3)).toBe(3)
    expect(codePoints(1, 0, 3)).toBe(0)
  })
})

describe("script coach", () => {
  const rules = (code: string) => reviewScript(code).findings.map((f) => f.rule)

  it("flags the classic business-rule and GlideRecord mistakes", () => {
    const code = [
      "var gr = new GlideRecord('incident');",
      "gr.query();",
      "var ids = [];",
      "while (gr.next()) {",
      "  ids.push(gr.sys_id);",
      "  var u = new GlideRecord('sys_user');",
      "  u.get(gr.caller_id);",
      "}",
      "current.update();",
    ].join("\n")
    const r = reviewScript(code)
    expect(rules(code)).toEqual(expect.arrayContaining(["current-update", "query-in-loop", "unfiltered-query", "push-element"]))
    expect(r.findings[0].severity).toBe("issue")
    expect(r.findings.find((f) => f.rule === "query-in-loop")?.line).toBe(4)
    expect(r.summary).toMatch(/to fix/)
  })

  it("flags client-script habits", () => {
    const code = "function onChange() {\n  var ga = new GlideAjax('X');\n  ga.getXMLWait();\n  alert('hi');\n  document.getElementById('x');\n  g_form.getReference('caller_id');\n}"
    expect(rules(code)).toEqual(expect.arrayContaining(["sync-ajax", "alert", "dom-access", "sync-get-reference"]))
  })

  it("flags risky server calls", () => {
    const code =
      "var gr = new GlideRecord('task');\ngr.deleteMultiple();\ngs.log('x');\neval('1');\ngs.sleep(10);\ntry { x() } catch (e) {}\ngr.setWorkflow(false);\nvar id = 'a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6';"
    expect(rules(code)).toEqual(
      expect.arrayContaining(["delete-all", "gs-log", "eval", "sleep", "empty-catch", "set-workflow-false", "hardcoded-sys-id"]),
    )
  })

  it("ignores words inside comments and strings", () => {
    expect(rules("// current.update()\nvar s = 'eval(x)';\n/* gs.log('x') */")).toEqual([])
  })

  it("passes a clean script, and asks for one when empty", () => {
    const clean =
      "var gr = new GlideRecord('incident');\ngr.addActiveQuery();\ngr.setLimit(1);\ngr.query();\nif (gr.next()) {\n  gs.info(gr.getValue('number'));\n}"
    expect(reviewScript(clean).findings).toEqual([])
    expect(reviewScript(clean).summary).toMatch(/Nothing to flag/)
    expect(reviewScript("  ").summary).toMatch(/Paste a script/)
  })

  it("tips toward a setLimit when checking that a record exists", () => {
    expect(rules("var gr = new GlideRecord('x');\ngr.addQuery('a', 1);\ngr.query();\nif (gr.next()) {}")).toContain("exists-without-limit")
  })
})
