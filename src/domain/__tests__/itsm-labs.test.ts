import { describe, expect, it } from "vitest"
import template from "../../../servicenow/TrainingDemoItsmLabs.js?raw"
import criteria from "@/content/simulated-criteria.json"
import { BASE_CURRICULUM } from "@/domain/content"
import { ITSM_ASSIGNMENTS, MockValidationClient, isItsmAssignment } from "@/domain/validation/mock"
import type { Assignment, RunMode } from "@/domain/types"
import { applyEdits, buildLabs, candidateWeek, renderScriptInclude, splitPoints } from "../../../servicenow/deploy-itsm-labs.mjs"

/*
 * The five week 1 ITSM labs exist twice: in TalentForge's content, and on the
 * ServiceNow instance as the script include TrainingDemoItsmLabs, which
 * servicenow/deploy-itsm-labs.mjs builds from that same content. These tests
 * keep the two in step: every check TalentForge declares is graded on the
 * instance, and the instance grades nothing TalentForge does not show.
 */

const sim = criteria as unknown as {
  assignments: Record<string, { brief: string; criteria: { id: string; dimension: string; points: number; expected?: string; checks: { id: string }[] }[] }>
}
const week1 = BASE_CURRICULUM.weeks[0]
const checkIds = (a: string) => sim.assignments[a].criteria.flatMap((c) => c.checks.map((k) => k.id))
/** The exercises the instance grades, and the check ids their graders record: practice-w01-p1-1, -2, ... */
const gradedPractice = BASE_CURRICULUM.weeks.flatMap((w) => w.practicals).filter((p) => p.validation)
const practiceCheckIds = gradedPractice.flatMap((p) => p.checks.map((_, i) => `${p.validation!.assignment}-${i + 1}`))

describe("week 1 ITSM labs", () => {
  const itsm = () => week1.labs.filter((l) => l.validation.type === "api" && isItsmAssignment(l.validation.assignment))

  it("are week 1's labs, in story order, validated by script checks", () => {
    expect(itsm().map((l) => (l.validation.type === "api" ? l.validation.assignment : l.id))).toEqual([...ITSM_ASSIGNMENTS])
    for (const l of itsm()) expect(l.validation).toEqual({ type: "api", assignment: expect.any(String), mode: "scripts" })
  })

  it("share week 1 with the laptop catalog lab, today's lab on day 3, graded by the instance's own catalog assessment", () => {
    const days = week1.labs.map((l) => [l.id, l.day])
    expect(days).toEqual([
      ["lab-w01-log", 1],
      ["lab-w01-resolve", 2],
      ["lab-w01-catalog", 3],
      ["lab-w01-problem", 4],
      ["lab-w01-change", 5],
      ["lab-w01-knowledge", 5],
    ])
    expect(week1.labs[2].validation).toEqual({ type: "api", assignment: "catalog", mode: "full" })
    // The simulated assessment mirrors the instance's laptop assessment v4 (run 9751481b… on 14 Dec 2026):
    // its twelve criteria, ids, order and points.
    const cs = sim.assignments.catalog.criteria
    expect(cs.map((c) => [c.id, c.points])).toEqual([
      ["LAP-F1", 10], ["LAP-F2", 15], ["LAP-F4", 20], ["LAP-F5", 20], ["LAP-F6", 15], ["LAP-F7", 10], ["LAP-F8", 10],
      ["LAP-Q3", 20], ["LAP-Q1", 20], ["LAP-Q2", 20], ["LAP-Q4", 20], ["LAP-Q5", 20],
    ])
    for (const dim of ["functional", "quality"]) expect(cs.filter((c) => c.dimension === dim).reduce((n, c) => n + c.points, 0)).toBe(100)
  })

  it("give each lab 100 functional and 100 quality points, one check per criterion", () => {
    for (const a of ITSM_ASSIGNMENTS) {
      const cs = sim.assignments[a].criteria
      for (const dim of ["functional", "quality"]) {
        expect(cs.filter((c) => c.dimension === dim).reduce((n, c) => n + c.points, 0), `${a} ${dim}`).toBe(100)
      }
      for (const c of cs) expect(c.checks, c.id).toHaveLength(1)
    }
  })

  it("show the same brief in a simulated report as on the lab page", () => {
    for (const lab of itsm()) {
      if (lab.validation.type !== "api") continue
      expect(sim.assignments[lab.validation.assignment].brief).toBe(lab.brief)
    }
  })
})

describe("the ServiceNow script include", () => {
  it("grades every check TalentForge declares, and nothing else", () => {
    const graded = new Set([...template.matchAll(/this\.record\('([a-z0-9-]+)'/g)].map((m) => m[1]))
    const declared = new Set([...ITSM_ASSIGNMENTS.flatMap(checkIds), ...practiceCheckIds])
    expect(graded).toEqual(declared)
  })

  it("names a grader and a records link for every lab, and a grader for every graded exercise", () => {
    for (const a of ITSM_ASSIGNMENTS) {
      expect(template).toMatch(new RegExp(`'${a}': 'grade[A-Z]\\w+'`))
      expect(template).toMatch(new RegExp(`'${a}': \\[\\{ label: `))
    }
    for (const p of gradedPractice) expect(template).toMatch(new RegExp(`'${p.validation!.assignment}': 'grade[A-Z]\\w+'`))
    const graders = [...template.matchAll(/'[a-z0-9-]+': '(grade[A-Z]\w+)'/g)].map((m) => m[1])
    for (const g of graders) expect(template, g).toContain(`${g}: function ()`)
  })

  it("is installed with the labs and the graded exercises, built from TalentForge's content", () => {
    const defs = buildLabs()
    expect(defs.filter((d) => d.kind === "lab").map((d) => d.id)).toEqual([...ITSM_ASSIGNMENTS])
    const practice = defs.filter((d) => d.kind === "practice")
    expect(practice.map((d) => d.id)).toEqual(gradedPractice.map((p) => p.validation!.assignment))
    for (const [i, d] of practice.entries()) {
      const p = gradedPractice[i]
      expect(d.name).toBe(p.title)
      expect(d.brief).toBe(p.task)
      // One functional criterion per listed check, in order, worth 100 in all.
      expect(d.criteria.map((c) => c[2])).toEqual(p.checks)
      expect(d.criteria.every((c) => c[1] === "functional")).toBe(true)
      expect(d.criteria.reduce((n, c) => n + c[3], 0)).toBe(100)
      expect(d.criteria.map((c) => c[0])).toEqual(p.checks.map((_, n) => `${d.id}-c${n + 1}`))
      expect(d.criteria.flatMap((c) => c[5])).toEqual(Object.keys(d.checks))
    }
    expect(splitPoints(3)).toEqual([34, 33, 33])
    expect(splitPoints(2)).toEqual([50, 50])
  })

  it("lists only the labs, not the exercises, when asked for every definition", () => {
    expect(template).toMatch(/one \? lab\.id !== String\(selection\) : lab\.kind === 'practice'/)
  })

  it("edits the validation app once, recognising its owners' later rework of an edit, and skips optional edits elsewhere", () => {
    const edits: Parameters<typeof applyEdits>[1] = [
      ["f(a){", "f(a,b){/*tf*/", { already: ["/*tf*/"] }],
      ["<ol x>", "<ol y>", { optional: true }],
    ]
    expect(applyEdits("f(a){return 1}", edits)).toEqual({ text: "f(a,b){/*tf*/return 1}", done: ["applied", "skipped"] })
    // v4 rewrote f with another parameter but kept the marker: in place, not an error.
    expect(applyEdits("f(a,b,c){/*tf*/return 1}<ol x>", edits)).toEqual({ text: "f(a,b,c){/*tf*/return 1}<ol y>", done: ["already", "applied"] })
    expect(() => applyEdits("g(){}", edits)).toThrow(/anchor found 0 times/)
  })

  it("holds the definitions and week placeholders exactly once", () => {
    expect(template.split("__LABS__")).toHaveLength(2)
    expect(template.split("__WEEK__")).toHaveLength(2)
    const rendered = renderScriptInclude()
    expect(rendered).not.toMatch(/__LABS__|__WEEK__/)
  })

  it("shows a candidate week 1 on the console in TalentForge's order, the laptop lab with TalentForge's brief and tasks", () => {
    const week = candidateWeek()
    expect(week.map((w) => w.id)).toEqual(["itsm-log", "itsm-resolve", "catalog", "itsm-problem", "itsm-change", "itsm-knowledge"])
    const laptop = week1.labs.find((l) => l.id === "lab-w01-catalog")!
    expect(week[2]).toEqual({ id: "catalog", brief: laptop.brief, tasks: laptop.tasks })
    for (const w of week.filter((x) => x.id.startsWith("itsm-"))) expect(w).toEqual({ id: w.id })
    expect(template).toContain("candidateDefinitions: function ()")
  })

  it("stays ES5, as Global script includes run in compatibility mode", () => {
    const code = template
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    expect(code).not.toMatch(/=>|`|\blet\s|\bconst\s|\bclass\s|\.\.\./)
  })
})

describe("success text", () => {
  const INSTANCE = "https://dev000001.service-now.com"
  async function simulatedRun(assignment: Assignment, mode: RunMode) {
    const m = new Map<string, unknown>()
    let now = 1_000_000
    const c = new MockValidationClient({ get: <T,>(k: string) => m.get(k) as T | undefined, set: (k, v) => void m.set(k, v) }, { now: () => now, outcome: () => "fail" })
    const { run_id } = await c.startRun(INSTANCE, "admin", { assignment, mode, request_key: `k-${assignment}` })
    now += 24 * 60 * 60 * 1000
    return c.getRun(INSTANCE, run_id)
  }

  it("gives each laptop criterion the instance's own success text, so a simulated run reads like a live one", async () => {
    const rep = await simulatedRun("catalog", "full")
    const cs = rep.assignments[0].criteria
    expect(cs).toHaveLength(12)
    for (const c of cs) expect(c.expected, c.id).toBe(sim.assignments.catalog.criteria.find((x) => x.id === c.id)!.expected)
    // As the instance words it (run f053609f…, rubric 4.0, 14 Dec 2026).
    expect(cs.find((c) => c.id === "LAP-F6")?.expected).toBe("Rejected requests close as incomplete; fulfilled requests close as complete. Both become inactive.")
  })

  it("reports, for each ITSM lab, the success text installed on the instance", async () => {
    const installed = new Map(buildLabs().flatMap((l) => l.criteria.map((t) => [t[0], t[4]] as const)))
    for (const a of ITSM_ASSIGNMENTS) {
      const rep = await simulatedRun(a, "scripts")
      for (const c of rep.assignments[0].criteria) expect(c.expected, c.id).toBe(installed.get(c.id))
    }
  })
})
