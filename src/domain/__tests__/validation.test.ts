import { describe, expect, it } from "vitest"
import {
  MockValidationClient,
  planRun,
  timelineFor,
  totalDuration,
  type KeyValueStore,
  type SimOutcome,
} from "@/domain/validation/mock"
import { ValidationApiError, isTerminal } from "@/domain/validation/types"
import { STATE_MEANING, describeError } from "@/domain/validation/outcome"
import { REQUEST_KEY_PATTERN, buildRequestKey } from "@/domain/validation/requestKey"
import simulated from "@/content/simulated-criteria.json"

/** Each simulated criterion's dimension, by id. */
const DIMENSION = new Map(
  Object.values(simulated.assignments as Record<string, { criteria: { id: string; dimension: string }[] }>).flatMap((a) => a.criteria.map((c) => [c.id, c.dimension] as const)),
)

const INSTANCE = "https://dev000001.service-now.com"
const USER = "admin"

function memoryStore(): KeyValueStore {
  const m = new Map<string, unknown>()
  return { get: <T,>(k: string) => m.get(k) as T | undefined, set: (k, v) => void m.set(k, v) }
}

function client(outcome: SimOutcome = "realistic") {
  let now = 1_000_000
  const c = new MockValidationClient(memoryStore(), { now: () => now, outcome: () => outcome })
  return { c, advance: (ms: number) => (now += ms), at: (ms: number) => (now = ms), now: () => now }
}

async function expectApiError(p: Promise<unknown>, status: number, code?: string) {
  try {
    await p
  } catch (e) {
    expect(e).toBeInstanceOf(ValidationApiError)
    expect((e as ValidationApiError).status).toBe(status)
    if (code) expect((e as ValidationApiError).code).toBe(code)
    return
  }
  throw new Error(`expected HTTP ${status}`)
}

describe("request keys", () => {
  it("are built per trainee, lab, mode and attempt within the guide's alphabet", () => {
    const k = buildRequestKey("t-u-riya-sen", "lab-w01-catalog", "full", 3)
    expect(k).toBe("t-u-riya-sen:lab-w01-catalog:full:3")
    expect(REQUEST_KEY_PATTERN.test(k)).toBe(true)
  })
  it("refuse a key the API would reject", () => {
    expect(() => buildRequestKey("t u", "lab", "full", 1)).toThrow()
    expect(() => buildRequestKey("t".repeat(95), "lab", "full", 1)).toThrow()
  })
})

describe("starting a run (POST /runs)", () => {
  it("accepts with a 32-character run id, queued, not yet completed", async () => {
    const { c } = client()
    const r = await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k1" })
    expect(r.run_id).toMatch(/^[0-9a-f]{32}$/)
    expect(r.state).toBe("queued")
    expect(r.recovered).toBe(false)
    expect(r.status_url).toBe(`/api/now/training_validation/runs/${r.run_id}`)
  })

  it("recovers the same run when the same key is reused with the same scope", async () => {
    const { c } = client()
    const a = await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k1" })
    const b = await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k1" })
    expect(b.run_id).toBe(a.run_id)
    expect(b.recovered).toBe(true)
  })

  it("returns 409 when a key is reused for another scope", async () => {
    const { c } = client()
    await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k1" })
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "rbac", mode: "full", request_key: "k1" }), 409, "KEY_SCOPE_CONFLICT")
  })

  it("allows one full run at a time per instance", async () => {
    const { c, advance } = client()
    await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k1" })
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "rbac", mode: "full", request_key: "k2" }), 409, "FULL_RUN_ACTIVE")
    // Another trainee's instance is unaffected.
    await c.startRun("https://dev000002.service-now.com", USER, { assignment: "rbac", mode: "full", request_key: "k3" })
    advance(totalDuration(timelineFor("policy", "full")) + 1)
    await c.startRun(INSTANCE, USER, { assignment: "rbac", mode: "full", request_key: "k2" })
  })

  it("rejects invalid input with 400", async () => {
    const { c } = client()
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "bad key" }), 400)
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "nope" as never, mode: "full", request_key: "k" }), 400)
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "policy", mode: "fast" as never, request_key: "k" }), 400)
  })

  it("reports rejected credentials as 401", async () => {
    const { c } = client("unauthorized")
    await expectApiError(c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k" }), 401)
  })
})

describe("polling a run (GET /runs/{id})", () => {
  it("moves queued → running → waiting_atf → terminal, with scores null until the end", async () => {
    const { c, advance } = client("pass")
    const { run_id } = await c.startRun(INSTANCE, USER, { assignment: "catalog", mode: "full", request_key: "k" })
    const t = timelineFor("catalog", "full")
    const seen: string[] = []
    let rep = await c.getRun(INSTANCE, run_id)
    seen.push(rep.state)
    expect(rep.functional_score).toBeNull()
    expect(rep.finished).toBe("")
    advance(t.queued + 1)
    rep = await c.getRun(INSTANCE, run_id)
    seen.push(rep.state)
    advance(t.running)
    rep = await c.getRun(INSTANCE, run_id)
    seen.push(rep.state)
    expect(rep.functional_score).toBeNull()
    advance(t.atf)
    rep = await c.getRun(INSTANCE, run_id)
    seen.push(rep.state)
    expect(seen).toEqual(["queued", "running", "waiting_atf", "passed"])
    expect(rep.functional_score).toBe(100)
    expect(rep.finished).not.toBe("")
  })

  it("skips waiting_atf in scripts mode", async () => {
    const { c, advance } = client("pass")
    const { run_id } = await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "scripts", request_key: "k" })
    const t = timelineFor("policy", "scripts")
    expect(t.atf).toBe(0)
    advance(t.queued + t.running)
    expect((await c.getRun(INSTANCE, run_id)).atf).toBeNull()
  })

  it("leaves browser-only evidence unevaluated in scripts mode, so catalog is incomplete", async () => {
    const { c, advance } = client("pass")
    const { run_id } = await c.startRun(INSTANCE, USER, { assignment: "catalog", mode: "scripts", request_key: "k" })
    advance(60_000)
    const rep = await c.getRun(INSTANCE, run_id)
    expect(rep.state).toBe("incomplete")
    expect(rep.functional_score).toBeNull()
    expect(rep.assignments[0].criteria.some((x) => x.status === "unevaluated" && x.missing_checks.length > 0)).toBe(true)
  })

  it("returns 404 for an unknown run or another instance's run", async () => {
    const { c } = client()
    await expectApiError(c.getRun(INSTANCE, "0".repeat(32)), 404)
    const { run_id } = await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "full", request_key: "k" })
    await expectApiError(c.getRun("https://dev999999.service-now.com", run_id), 404)
  })

  it("lists at most 20 recent runs, newest first", async () => {
    const { c, advance } = client("pass")
    for (let i = 0; i < 25; i++) {
      await c.startRun(INSTANCE, USER, { assignment: "policy", mode: "scripts", request_key: `k${i}` })
      advance(60_000)
    }
    const runs = await c.listRuns(INSTANCE)
    expect(runs).toHaveLength(20)
    expect(Date.parse(runs[0].started)).toBeGreaterThan(Date.parse(runs[19].started))
  })
})

describe("outcomes", () => {
  const finish = async (outcome: SimOutcome, assignment: "catalog" | "all" | "rbac" = "rbac") => {
    const { c, advance } = client(outcome)
    const { run_id } = await c.startRun(INSTANCE, USER, { assignment, mode: "full", request_key: "k" })
    advance(120_000)
    return c.getRun(INSTANCE, run_id)
  }

  it("a forced pass meets every functional criterion", async () => {
    const rep = await finish("pass")
    expect(rep.state).toBe("passed")
    expect(rep.functional_score).toBe(100)
    expect(rep.assignments[0].criteria.filter((x) => x.dimension === "functional").every((x) => x.status === "passed")).toBe(true)
  })

  it("a forced fail names the failing criteria and the checks they miss, with expected and actual", async () => {
    const rep = await finish("fail")
    expect(rep.state).toBe("failed")
    expect(rep.functional_score!).toBeLessThan(100)
    const failed = rep.assignments[0].criteria.filter((x) => x.status === "failed" && x.dimension === "functional")
    expect(failed.length).toBeGreaterThan(0)
    for (const f of failed) {
      expect(f.missing_checks.length).toBeGreaterThan(0)
      const k = f.checks.find((x) => x.id === f.missing_checks[0])!
      expect(k.status).toBe("failed")
      expect(k.actual).not.toBe(k.expected)
    }
  })

  it("missing evidence is incomplete with a null functional score and ATF not run", async () => {
    const rep = await finish("incomplete", "catalog")
    expect(rep.state).toBe("incomplete")
    expect(rep.functional_score).toBeNull()
    expect(rep.atf?.outcome).toBe("not_run")
  })

  it("a runner error is error, with both scores null", async () => {
    const rep = await finish("error")
    expect(rep.state).toBe("error")
    expect(rep.functional_score).toBeNull()
    expect(rep.quality_score).toBeNull()
  })

  it("native ATF tests always agree with the ATF-backed checks", async () => {
    for (const outcome of ["pass", "fail"] as const) {
      for (let i = 0; i < 20; i++) {
        const { c, advance } = client(outcome)
        const { run_id } = await c.startRun(INSTANCE, USER, { assignment: "all", mode: "full", request_key: `k${i}` })
        advance(120_000)
        const rep = await c.getRun(INSTANCE, run_id)
        const atfChecks = rep.checks.filter((k) => k.method === "atf")
        expect(rep.atf!.tests).toHaveLength(atfChecks.length)
        expect(rep.atf!.tests.filter((t) => t.status === "failed")).toHaveLength(atfChecks.filter((k) => k.status === "failed").length)
        expect(rep.atf!.outcome).toBe(atfChecks.some((k) => k.status === "failed") ? "failed" : "passed")
      }
    }
  })

  it("an `all` run reports all five assessments", async () => {
    const rep = await finish("pass", "all")
    expect(rep.assignments.map((a) => a.id)).toEqual(["catalog", "incident", "scripting", "policy", "rbac"])
  })

  it("passed always means every functional criterion passed; quality never decides the state", () => {
    for (let i = 0; i < 300; i++) {
      for (const attempt of [1, 2, 3]) {
        const plan = planRun("all", "full", `seed-${i}`, attempt, "realistic")
        if (plan.terminal === "passed") {
          const statuses = Object.entries(plan.verdicts)
          expect(statuses.every(([id]) => DIMENSION.has(id))).toBe(true)
          expect(statuses.filter(([id]) => DIMENSION.get(id) === "functional").every(([, v]) => v === "passed")).toBe(true)
        }
      }
    }
  })

  it("is deterministic for a given key, and trainees improve with attempts", () => {
    expect(planRun("policy", "full", "same", 1, "realistic")).toEqual(planRun("policy", "full", "same", 1, "realistic"))
    const rate = (attempt: number) =>
      Array.from({ length: 400 }, (_, i) => planRun("policy", "full", `s${i}`, attempt, "realistic")).filter(
        (p) => p.terminal === "passed",
      ).length
    expect(rate(3)).toBeGreaterThan(rate(1))
  })
})

describe("what an outcome means", () => {
  it("only passed completes a lab; error and incomplete do not count against the trainee", () => {
    expect(Object.entries(STATE_MEANING).filter(([, m]) => m.countsAsPass).map(([s]) => s)).toEqual(["passed"])
    expect(STATE_MEANING.error.countsAsAttempt).toBe(false)
    expect(STATE_MEANING.incomplete.countsAsAttempt).toBe(false)
    expect(STATE_MEANING.failed.countsAsAttempt).toBe(true)
    for (const s of ["queued", "running", "waiting_atf"] as const) expect(isTerminal(s)).toBe(false)
  })
  it("maps each HTTP error to the guide's client action", () => {
    expect(describeError(new ValidationApiError(401, "X", "m")).opsIssue).toBe(true)
    expect(describeError(new ValidationApiError(409, "FULL_RUN_ACTIVE", "m")).retryable).toBe(true)
    expect(describeError(new ValidationApiError(409, "FULL_RUN_ACTIVE", "m")).opsIssue).toBe(false)
    expect(describeError(new ValidationApiError(500, "X", "boom")).message).toContain("boom")
    expect(describeError(new TypeError("network")).retryable).toBe(true)
  })
})
