import { beforeEach, describe, expect, it } from "vitest"
import { ensureSeeded } from "@/lib/seed"
import { clearData } from "@/lib/storage"
import {
  getCurriculum,
  getTrainees,
  labRuns,
  openValidationRequests,
  requestValidation,
  setInstance,
  startLabValidation,
  validationRequests,
} from "@/lib/workbench"

/** Trainees ask for validation; trainers and admins run it. Runs against the in-memory fallback storage. */
const now = Date.parse("2026-12-11T10:00:00")
const LAB = "lab-w01-log"

function trainee() {
  const t = getTrainees()[0]
  setInstance(t.id, "https://dev000001.service-now.com", "sample.trainee")
  return t
}

beforeEach(() => {
  clearData()
  ensureSeeded(now)
})

describe("validation requests", () => {
  it("opens one request per lab until a run answers it", () => {
    const t = trainee()
    requestValidation(t.id, LAB, now)
    requestValidation(t.id, LAB, now + 1000)
    expect(validationRequests(t.id).filter((r) => r.labId === LAB)).toHaveLength(1)
    expect(openValidationRequests(t.id).map((r) => r.labId)).toContain(LAB)
    expect(openValidationRequests().some((r) => r.traineeId === t.id && r.labId === LAB)).toBe(true)
  })

  it("closes the request when a trainer starts a run, and records who started it", async () => {
    const t = trainee()
    requestValidation(t.id, LAB, Date.now() - 1000)
    const { record } = await startLabValidation(t.id, LAB, "Priya Nair")
    expect(record.startedBy).toBe("Priya Nair")
    expect(record.source).toBe("simulated")
    expect(labRuns(t.id).some((r) => r.runId === record.runId)).toBe(true)
    expect(openValidationRequests(t.id).some((r) => r.labId === LAB)).toBe(false)
    // A new request after that run opens again.
    requestValidation(t.id, LAB, Date.now() + 1000)
    expect(openValidationRequests(t.id).some((r) => r.labId === LAB)).toBe(true)
  })

  it("lists open requests oldest first", () => {
    const [a, b] = getTrainees()
    requestValidation(b.id, LAB, now + 5000)
    requestValidation(a.id, LAB, now)
    expect(openValidationRequests().map((r) => r.traineeId).slice(0, 2)).toEqual([a.id, b.id])
  })

  it("refuses labs a trainer reviews by hand, and trainees without an instance", async () => {
    const t = trainee()
    const reviewed = getCurriculum().weeks.flatMap((w) => w.labs).find((l) => l.validation.type === "trainer")
    if (reviewed) await expect(startLabValidation(t.id, reviewed.id, "Priya Nair")).rejects.toThrow(/not validated automatically/)
    setInstance(t.id, null)
    await expect(startLabValidation(t.id, LAB, "Priya Nair")).rejects.toThrow(/developer instance/)
  })
})
