import { describe, expect, it } from "vitest"
import template from "../../../servicenow/TrainingDemoItsmLabs.js?raw"
import criteria from "@/content/simulated-criteria.json"
import { BASE_CURRICULUM } from "@/domain/content"
import { ITSM_ASSIGNMENTS } from "@/domain/validation/mock"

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
    const declared = new Set(ITSM_ASSIGNMENTS.flatMap(checkIds))
    expect(graded).toEqual(declared)
  })

  it("names a grader and a records link for every lab", () => {
    for (const a of ITSM_ASSIGNMENTS) {
      expect(template).toMatch(new RegExp(`'${a}': 'grade[A-Z]\\w+'`))
      expect(template).toMatch(new RegExp(`'${a}': \\[\\{ label: `))
    }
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
