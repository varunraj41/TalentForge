import { describe, expect, it } from "vitest"
import template from "../../../servicenow/TrainingDemoItsmLabs.js?raw"
import criteria from "@/content/simulated-criteria.json"
import { BASE_CURRICULUM } from "@/domain/content"
import { ITSM_ASSIGNMENTS } from "@/domain/validation/mock"
import { buildLabs, splitPoints } from "../../../servicenow/deploy-itsm-labs.mjs"

/*
 * The five week 1 ITSM labs exist twice: in TalentForge's content, and on the
 * ServiceNow instance as the script include TrainingDemoItsmLabs, which
 * servicenow/deploy-itsm-labs.mjs builds from that same content. These tests
 * keep the two in step: every check TalentForge declares is graded on the
 * instance, and the instance grades nothing TalentForge does not show.
 */

const sim = criteria as unknown as {
  assignments: Record<string, { brief: string; criteria: { id: string; dimension: string; points: number; checks: { id: string }[] }[] }>
}
const week1 = BASE_CURRICULUM.weeks[0]
const checkIds = (a: string) => sim.assignments[a].criteria.flatMap((c) => c.checks.map((k) => k.id))
/** The exercises the instance grades, and the check ids their graders record: practice-w01-p1-1, -2, ... */
const gradedPractice = BASE_CURRICULUM.weeks.flatMap((w) => w.practicals).filter((p) => p.validation)
const practiceCheckIds = gradedPractice.flatMap((p) => p.checks.map((_, i) => `${p.validation!.assignment}-${i + 1}`))

describe("week 1 ITSM labs", () => {
  it("are week 1's labs, in story order, validated by script checks", () => {
    expect(week1.labs.map((l) => (l.validation.type === "api" ? l.validation.assignment : l.id))).toEqual([...ITSM_ASSIGNMENTS])
    for (const l of week1.labs) expect(l.validation).toEqual({ type: "api", assignment: expect.any(String), mode: "scripts" })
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
    for (const lab of week1.labs) {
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

  it("holds the definitions placeholder exactly once", () => {
    expect(template.split("__LABS__")).toHaveLength(2)
  })

  it("stays ES5, as Global script includes run in compatibility mode", () => {
    const code = template
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
      .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    expect(code).not.toMatch(/=>|`|\blet\s|\bconst\s|\bclass\s|\.\.\./)
  })
})
