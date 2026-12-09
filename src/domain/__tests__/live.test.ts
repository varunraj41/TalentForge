import { describe, expect, it } from "vitest"
import { BASE_CURRICULUM, PROGRAM, findLab } from "@/domain/content"
import { apiLabOutcome } from "@/domain/scoring"
import type { LabRunRecord } from "@/domain/records"
import {
  apiErrorFrom,
  instanceLink,
  isRunId,
  normalizeAccepted,
  normalizeReport,
  normalizeSummaries,
  runState,
  snTime,
} from "@/domain/validation/live"
import { checkCounts, digest, runSeconds, thinReport } from "@/domain/validation/digest"
import { ValidationApiError } from "@/domain/validation/types"

/*
 * A synthetic answer in the shape the live Training Validation API returns
 * (wrapped in `result`, UTC "yyyy-mm-dd hh:mm:ss" times, relative links,
 * criteria with title/earned, checks with label and a descriptive method).
 * No data from a real instance.
 */
const INSTANCE = "https://example.service-now.com"
const RUN = "0123456789abcdef0123456789abcdef"

const liveBody = {
  result: {
    run_id: RUN,
    state: "failed",
    message: "Validation finished with findings.",
    assignment: "catalog",
    mode: "full",
    functional_score: 75,
    quality_score: "60",
    rubric_version: "2026.12",
    started: "2026-12-07 16:53:47",
    finished: "2026-12-07 16:55:02",
    portal_url: `/sp?id=training_validation&run_id=${RUN}`,
    status_url: `/api/now/training_validation/runs/${RUN}`,
    progress: {
      pending: false,
      checks: 3,
      stages: [
        { id: "scripts", label: "Script checks", state: "complete", detail: "3 checks" },
        { id: "atf", label: "Native ATF", state: "findings", detail: "1 test failed" },
        { id: "rubric", label: "Rubric", state: "something_new" },
      ],
      labs: [{ id: "catalog", name: "Service Catalog", assessed: 2, total: 2 }],
    },
    atf: { state: "failed", status: "failure", message: "1 of 1 test failed", expected_tests: 1, result_id: "x", schedule_run: "y" },
    checks: [
      {
        id: "CAT-01-a",
        label: "Catalog item exists",
        method: "Script: GlideRecord lookup",
        status: "passed",
        expected: "1 record",
        actual: '{"count":1}',
        criterion_id: "CAT-01",
        assignment_id: "catalog",
        dimension: "functional",
        evidence: [
          { label: "Item", url: "/sc_cat_item.do?sys_id=1" },
          { label: "Outside", url: "http://elsewhere.example/x" },
        ],
      },
      { id: "CAT-02-a", label: "Request submits end to end", method: "Native ATF: submit and verify", status: "failed", criterion_id: "CAT-02", dimension: "functional" },
      { id: "CAT-03-a", label: "Naming follows the standard", method: "Script: name check", status: "not_evaluated", criterion_id: "CAT-03", dimension: "quality" },
      { label: "no id, dropped", status: "passed" },
    ],
    assignments: [
      {
        id: "catalog",
        name: "Service Catalog",
        functional: { score: 75, verdict: "findings" },
        quality: { score: 60, verdict: "findings" },
        brief: "Build a request item.",
        criteria: [
          { id: "CAT-01", title: "The item exists", dimension: "functional", points: 10, expected: "Item is active", earned: 10, status: "passed", checks: ["CAT-01-a"] },
          { id: "CAT-02", title: "The request submits", dimension: "functional", points: 10, earned: "0", status: "failed", checks: ["CAT-02-a", "unknown-check"] },
          { id: "CAT-03", title: "Names follow the standard", dimension: "quality", points: 5, status: "not_evaluated", checks: [] },
        ],
      },
      { name: "no id, dropped" },
    ],
  },
}

describe("live API adapter", () => {
  it("maps a live report onto the Workbench model", () => {
    const r = normalizeReport(liveBody, INSTANCE)
    expect(r.run_id).toBe(RUN)
    expect(r.state).toBe("failed")
    expect(r.assignment).toBe("catalog")
    expect(r.mode).toBe("full")
    expect(r.functional_score).toBe(75)
    expect(r.quality_score).toBe(60)
    expect(r.started).toBe("2026-12-07T16:53:47Z")
    expect(runSeconds(r)).toBe(75)
    expect(r.portal_url).toBe(`${INSTANCE}/sp?id=training_validation&run_id=${RUN}`)

    expect(r.checks.map((c) => c.id)).toEqual(["CAT-01-a", "CAT-02-a", "CAT-03-a"])
    const [a, b, c] = r.checks
    expect(a.scenario).toBe("Catalog item exists")
    expect(a.method).toBe("script")
    expect(a.method_detail).toBe("Script: GlideRecord lookup")
    expect(a.evidence).toEqual([{ label: "Item", url: `${INSTANCE}/sc_cat_item.do?sys_id=1` }])
    expect(b.method).toBe("atf")
    expect(c.status).toBe("unevaluated")
    expect(checkCounts(r)).toEqual({ passed: 1, failed: 1, unevaluated: 1, total: 3 })

    expect(r.assignments).toHaveLength(1)
    const asg = r.assignments[0]
    expect(asg.name).toBe("Service Catalog")
    expect(asg.functional_score).toBe(75)
    expect(asg.criteria[0].requirement).toBe("The item exists")
    expect(asg.criteria[0].earned).toBe(10)
    expect(asg.criteria[1].earned).toBe(0)
    expect(asg.criteria[1].checks.map((k) => k.id)).toEqual(["CAT-02-a"])
    expect(asg.criteria[2].status).toBe("unevaluated")

    expect(r.progress.stages.map((s) => s.state)).toEqual(["done", "findings", "pending"])
    expect(r.progress.stages[0]).toMatchObject({ name: "Script checks", detail: "3 checks" })
    expect(r.progress.assignments.catalog).toEqual({ assessed: 2, total: 2 })

    expect(r.atf?.outcome).toBe("failed")
    expect(r.atf?.expected_tests).toBe(1)
    expect(r.atf?.tests).toEqual([{ name: "Request submits end to end", status: "failed" }])
  })

  it("degrades instead of breaking on an empty or odd body", () => {
    const r = normalizeReport({}, INSTANCE)
    expect(r.state).toBe("error")
    expect(r.checks).toEqual([])
    expect(r.assignments).toEqual([])
    expect(r.atf).toBeNull()
    expect(normalizeReport("nonsense", INSTANCE).run_id).toBe("")
  })

  it("reads times, links, states and run ids defensively", () => {
    expect(snTime("2026-12-07 16:53:47")).toBe("2026-12-07T16:53:47Z")
    expect(snTime("2026-12-07T16:53:47+05:30")).toBe("2026-12-07T16:53:47+05:30")
    expect(snTime("")).toBe("")
    expect(snTime("not a time")).toBe("")

    expect(instanceLink(INSTANCE + "/", "/x.do")).toBe(`${INSTANCE}/x.do`)
    expect(instanceLink(INSTANCE, "https://other.example/y")).toBe("https://other.example/y")
    expect(instanceLink(INSTANCE, "//evil.example/z")).toBe("")
    expect(instanceLink(INSTANCE, "javascript:alert(1)")).toBe("")

    expect(runState("WAITING_ATF")).toBe("waiting_atf")
    expect(runState("brand_new_state")).toBe("error")
    expect(runState(undefined, "queued")).toBe("queued")

    expect(isRunId(RUN)).toBe(true)
    expect(isRunId(RUN.slice(1))).toBe(false)
    expect(isRunId("../" + RUN.slice(3))).toBe(false)
  })

  it("accepts a started run only with a run id", () => {
    expect(normalizeAccepted({ result: { run_id: RUN, status_url: "/s", state: "queued", recovered: "true" } })).toEqual({
      run_id: RUN,
      status_url: "/s",
      state: "queued",
      recovered: true,
    })
    expect(normalizeAccepted({ result: { run_id: RUN } }).state).toBe("queued")
    expect(() => normalizeAccepted({ result: { state: "queued" } })).toThrow(ValidationApiError)
  })

  it("lists recent runs newest first and drops entries without a run id", () => {
    const older = { run_id: "a".repeat(32), state: "passed", assignment: "incident", mode: "scripts", started: "2026-12-01 09:00:00" }
    const newer = { run_id: "b".repeat(32), state: "running", assignment: "all", started: "2026-12-08 09:00:00", functional_score: 40 }
    const list = normalizeSummaries({ result: { runs: [older, { run_id: "short" }, newer] } })
    expect(list.map((r) => r.run_id)).toEqual([newer.run_id, older.run_id])
    expect(list[0]).toMatchObject({ state: "running", assignment: "all", mode: "full", functional_score: 40, quality_score: null })
    expect(list[1].mode).toBe("scripts")
    expect(normalizeSummaries({})).toEqual([])
  })

  it("turns error answers into the client's error codes", () => {
    const busy = apiErrorFrom(409, { error: { message: "A full run is already running on this instance." }, status: "failure" })
    expect(busy.status).toBe(409)
    expect(busy.code).toBe("FULL_RUN_ACTIVE")
    const scope = apiErrorFrom(409, { error: { message: "request_key was used for a different assignment" } })
    expect(scope.code).toBe("REQUEST_KEY_SCOPE")
    const denied = apiErrorFrom(403, { error: { message: "Insufficient rights", detail: "role missing" } })
    expect(denied).toMatchObject({ status: 403, code: "HTTP_403", message: "Insufficient rights", detail: "role missing" })
    const odd = apiErrorFrom(502, "<html>")
    expect(odd.status).toBe(500)
    expect(odd.message).toContain("502")
  })
})

describe("run digest", () => {
  it("summarises a report and rebuilds a thin one that scores the same", () => {
    const full = normalizeReport(liveBody, INSTANCE)
    const d = digest(full)
    expect(d.checks).toEqual({ passed: 1, failed: 1, unevaluated: 1, total: 3 })
    expect(d.criteria).toEqual({ passed: 1, failed: 1, open: 1, total: 3 })
    expect(d.failing).toEqual([{ id: "CAT-02", requirement: "The request submits", dimension: "functional", assignment: "catalog" }])
    expect(d.assignments).toEqual([{ id: "catalog", name: "Service Catalog", functional_score: 75, quality_score: 60 }])

    const thin = thinReport(d)
    expect(thin.checks).toEqual([])
    expect(digest(thin).failing).toEqual(d.failing)

    const lab = findLab(BASE_CURRICULUM, "lab-w03-catalog")!.lab
    const rec: LabRunRecord = {
      traineeId: "t",
      labId: lab.id,
      attempt: 1,
      requestKey: "k1",
      runId: RUN,
      instanceUrl: INSTANCE,
      assignment: "catalog",
      mode: "full",
      createdAt: 1,
      source: "live",
    }
    const fromFull = apiLabOutcome(lab, [rec], () => full, PROGRAM)
    const fromThin = apiLabOutcome(lab, [rec], () => thin, PROGRAM)
    expect(fromThin.status).toBe(fromFull.status)
    expect(fromThin.score).toBe(fromFull.score)
    expect(fromThin.failing).toEqual(fromFull.failing)
  })
})
