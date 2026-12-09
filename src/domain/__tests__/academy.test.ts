import { describe, expect, it } from "vitest"
import { PROGRAM } from "@/domain/content"
import {
  cohortFill,
  emptyScreening,
  parseScreening,
  recommendation,
  recruitmentTarget,
  screeningComplete,
  screeningScore,
  seatsProblem,
} from "@/domain/intake"
import { attendanceFor, cohortAttendanceRate, needsMarking, pastSessions, upcomingSessions } from "@/domain/attendance"
import { assignedTo, isOverdue, storyProblems, storyProgress } from "@/domain/stories"
import { applySettings, settingsOf, settingsProblems } from "@/domain/program"
import { cohortPhase } from "@/domain/scoring"
import type { Candidate, Cohort, LiveSession, StoryAssignment, StorySubmission } from "@/domain/records"

const intake = PROGRAM.intake
const DAY = 86_400_000
const cohort: Cohort = { id: "c1", name: "C1", startDate: "2027-01-04", client: "X", location: "Y", trainers: ["T"], seats: 12 }

function candidate(over: Partial<Candidate> = {}): Candidate {
  return {
    id: "k",
    name: "K",
    email: "k@example.com",
    phone: "",
    degree: "B.Tech",
    specialisation: "CS",
    college: "C",
    graduationYear: 2026,
    source: "Referral",
    screening: emptyScreening(),
    screenedAt: null,
    screeningNotes: "",
    stage: "applied",
    cohortId: null,
    traineeId: null,
    createdAt: 0,
    updatedAt: 0,
    ...over,
  }
}

describe("intake", () => {
  it("weighs screening 40 / 40 / 20 and recommends at the mark", () => {
    const c = { screening: { aptitude: 70, javascript: 60, communication: 50 } }
    expect(screeningScore(c, intake)).toBe(Math.round(70 * 0.4 + 60 * 0.4 + 50 * 0.2))
    expect(recommendation(c, intake)).toBe("recommend")
    expect(recommendation({ screening: { aptitude: 58, javascript: 57, communication: 60 } }, intake)).toBe("borderline")
    expect(recommendation({ screening: { aptitude: 30, javascript: 40, communication: 50 } }, intake)).toBe("below")
  })

  it("does not recommend before every dimension is scored, but shows the score so far", () => {
    const partial = { screening: { aptitude: 80, javascript: null, communication: null } }
    expect(screeningComplete(partial, intake)).toBe(false)
    expect(recommendation(partial, intake)).toBe("pending")
    expect(screeningScore(partial, intake)).toBe(80)
    expect(screeningScore({ screening: emptyScreening() }, intake)).toBeNull()
  })

  it("parses scores as whole numbers from 0 to 100", () => {
    expect(parseScreening("")).toBeNull()
    expect(parseScreening(" 75 ")).toBe(75)
    expect(parseScreening("0")).toBe(0)
    for (const bad of ["101", "-1", "7.5", "abc"]) expect(parseScreening(bad), bad).toBe("invalid")
  })

  it("recruits 15% above the seats and counts allocated candidates against the cohort", () => {
    expect(recruitmentTarget(12, intake)).toBe(14)
    expect(recruitmentTarget(10, intake)).toBe(12)
    expect(recruitmentTarget(15, intake)).toBe(18)
    const cands = [
      candidate({ id: "a", stage: "selected", cohortId: "c1" }),
      candidate({ id: "b", stage: "selected", cohortId: "c1" }),
      candidate({ id: "c", stage: "selected", cohortId: "other" }),
      candidate({ id: "d", stage: "onboarded", cohortId: "c1" }),
      candidate({ id: "e", stage: "screened", cohortId: null }),
    ]
    expect(cohortFill(cohort, 1, cands, intake)).toEqual({ seats: 12, target: 14, onboarded: 1, allocated: 2, open: 11 })
    expect(cohortFill(cohort, 14, cands, intake).open).toBe(0)
  })

  it("keeps cohorts to 10–15 seats", () => {
    expect(seatsProblem(10, intake)).toBeNull()
    expect(seatsProblem(15, intake)).toBeNull()
    expect(seatsProblem(9, intake)).not.toBeNull()
    expect(seatsProblem(16, intake)).not.toBeNull()
    expect(seatsProblem(12.5, intake)).not.toBeNull()
  })
})

describe("cohort phase", () => {
  const start = Date.parse("2027-01-04T00:00:00")
  it("is planned before week 1, running through week 12, then finished", () => {
    expect(cohortPhase(cohort, 12, start - 1).kind).toBe("planned")
    expect(cohortPhase(cohort, 12, start)).toEqual({ kind: "running", label: "Week 1 of 12", week: 1 })
    expect(cohortPhase(cohort, 12, start + 7 * DAY * 11 + 1).week).toBe(12)
    expect(cohortPhase(cohort, 12, start + 7 * DAY * 12).kind).toBe("finished")
  })
})

describe("attendance", () => {
  const session = (id: string, startsAt: number, attendance: LiveSession["attendance"] = {}): LiveSession => ({
    id,
    cohortId: "c1",
    kind: "class",
    title: id,
    host: "T",
    weekNumber: 1,
    startsAt,
    minutes: 60,
    joinUrl: "https://meet.example.com/x",
    notes: "",
    attendance,
  })
  const now = 100 * DAY
  const sessions = [
    session("s1", now - 3 * DAY, { a: "present", b: "absent" }),
    session("s2", now - 2 * DAY, { a: "late", b: "excused" }),
    session("s3", now - DAY, { a: "absent" }),
    session("s4", now + DAY),
  ]

  it("counts late as attended and leaves excused out of the rate", () => {
    expect(attendanceFor("a", sessions)).toEqual({ marked: 3, present: 1, late: 1, absent: 1, excused: 0, rate: 67 })
    expect(attendanceFor("b", sessions)).toMatchObject({ marked: 2, absent: 1, excused: 1, rate: 0 })
    expect(attendanceFor("c", sessions).rate).toBeNull()
  })

  it("averages the cohort over trainees with marks", () => {
    expect(cohortAttendanceRate(["a", "b", "c"], sessions)).toBe(Math.round((67 + 0) / 2))
    expect(cohortAttendanceRate(["c"], sessions)).toBeNull()
  })

  it("splits held from upcoming at the session's end, and flags held sessions with trainees unmarked", () => {
    const live = session("live", now - 30 * 60_000)
    expect(upcomingSessions([...sessions, live], now).map((s) => s.id)).toEqual(["live", "s4"])
    expect(pastSessions(sessions, now).map((s) => s.id)).toEqual(["s3", "s2", "s1"])
    expect(needsMarking(sessions[0], ["a", "b"], now)).toBe(false)
    expect(needsMarking(sessions[2], ["a", "b"], now)).toBe(true)
    expect(needsMarking(sessions[3], ["a", "b"], now)).toBe(false)
  })
})

describe("client stories", () => {
  const assignment = (over: Partial<StoryAssignment>): StoryAssignment => ({
    id: "x",
    storyId: "st",
    cohortId: "c1",
    traineeId: null,
    assignedBy: "T",
    assignedAt: 0,
    dueAt: 10,
    ...over,
  })
  const sub = (over: Partial<StorySubmission>): StorySubmission => ({
    id: "s",
    traineeId: "a",
    storyId: "st",
    submittedAt: 0,
    updateSet: "US",
    note: "",
    status: "pending",
    score: null,
    feedback: "",
    reviewedAt: null,
    reviewer: null,
    ...over,
  })

  it("assigns cohort-wide and personal stories once each, earliest due first", () => {
    const list = assignedTo("a", "c1", [
      assignment({ id: "1", storyId: "st", dueAt: 50 }),
      assignment({ id: "2", storyId: "st", traineeId: "a", dueAt: 20 }),
      assignment({ id: "3", storyId: "other", dueAt: 30 }),
      assignment({ id: "4", storyId: "elsewhere", cohortId: "c2" }),
      assignment({ id: "5", storyId: "theirs", traineeId: "b" }),
    ])
    expect(list.map((x) => x.id)).toEqual(["2", "3"])
  })

  it("follows the latest submission, and keeps the last reviewed score", () => {
    expect(storyProgress("a", "st", []).status).toBe("todo")
    const subs = [
      sub({ id: "1", submittedAt: 1, status: "changes", score: 55 }),
      sub({ id: "2", submittedAt: 2, status: "pending" }),
    ]
    expect(storyProgress("a", "st", subs)).toMatchObject({ status: "in_review", score: 55 })
    subs.push(sub({ id: "3", submittedAt: 3, status: "accepted", score: 88 }))
    expect(storyProgress("a", "st", subs)).toMatchObject({ status: "accepted", score: 88 })
    expect(storyProgress("b", "st", subs).status).toBe("todo")
  })

  it("is overdue only while open past its due date", () => {
    const a = assignment({ dueAt: 10 })
    expect(isOverdue(storyProgress("a", "st", []), a, 11)).toBe(true)
    expect(isOverdue(storyProgress("a", "st", []), a, 9)).toBe(false)
    expect(isOverdue(storyProgress("a", "st", [sub({ status: "pending" })]), a, 11)).toBe(false)
    expect(isOverdue(storyProgress("a", "st", [sub({ status: "changes" })]), a, 11)).toBe(true)
  })

  it("asks for a complete request before a trainer's story is saved", () => {
    const ok = {
      title: "T",
      client: "C",
      requester: "R",
      narrative: "A request long enough to describe what the client needs done.",
      acceptance: ["one", "two"],
      estimatedHours: 3,
      week: 4,
    }
    expect(storyProblems(ok)).toEqual([])
    expect(storyProblems({ ...ok, acceptance: ["one", " "] })).toHaveLength(1)
    expect(storyProblems({ ...ok, title: "", week: 13 })).toHaveLength(2)
  })
})

describe("program settings", () => {
  it("round-trip the declared program unchanged", () => {
    const s = settingsOf(PROGRAM)
    expect(settingsProblems(s)).toEqual([])
    expect(settingsOf(applySettings(PROGRAM, s))).toEqual(s)
    expect(applySettings(PROGRAM, null)).toBe(PROGRAM)
  })

  it("lay saved values over the declaration and leave the rest alone", () => {
    const p = applySettings(PROGRAM, { passMark: 75, attendanceTarget: 90 })
    expect(p.certification.passMark).toBe(75)
    expect(p.certification.finalAssessmentId).toBe(PROGRAM.certification.finalAssessmentId)
    expect(p.attendanceTarget).toBe(90)
    expect(p.areas).toEqual(PROGRAM.areas)
  })

  it("refuse weights that do not add up to 100, and impossible ranges", () => {
    const s = settingsOf(PROGRAM)
    expect(settingsProblems({ ...s, areaWeights: { ...s.areaWeights, scripting: 40 } })[0]).toMatch(/add up to 110/)
    expect(settingsProblems({ ...s, labScoreWeights: { functional: 50, quality: 40 } })).toHaveLength(1)
    expect(settingsProblems({ ...s, cohortSize: { min: 16, max: 15 } })).toHaveLength(1)
    expect(settingsProblems({ ...s, passMark: Number.NaN })).toHaveLength(1)
    expect(settingsProblems({ ...s, screeningWeights: { aptitude: 50, javascript: 50, communication: 10 } })).toHaveLength(1)
  })
})
