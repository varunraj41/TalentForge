import { describe, expect, it } from "vitest"
import { BASE_CURRICULUM, PROGRAM } from "@/domain/content"
import { atTime, blockTime, labDays, lessonDay, planDay, planWeek, trainingDayAt, weekDates, weekStart } from "@/domain/schedule"
import type { Cohort, LiveSession } from "@/domain/records"

const cohort: Cohort = {
  id: "c1",
  name: "Test cohort",
  startDate: "2026-11-16", // a Monday
  client: "Client",
  location: "Bangalore",
  trainers: ["Trainer"],
  seats: 12,
}
const T = PROGRAM.timetable
const week = (n: number) => BASE_CURRICULUM.weeks.find((w) => w.number === n)!
const at = (iso: string) => Date.parse(iso)

const session = (id: string, iso: string, minutes = 120, cohortId = "c1"): LiveSession => ({
  id,
  cohortId,
  kind: "class",
  title: id,
  host: "Trainer",
  weekNumber: 4,
  startsAt: at(iso),
  minutes,
  joinUrl: "https://meet.example.com/x",
  notes: "",
  attendance: {},
})

describe("timetable", () => {
  it("runs learning, lab, lunch and a two-hour live session from 14:00 every day, and the assessment on Friday", () => {
    const kinds = T.blocks.map((b) => b.kind)
    expect(kinds).toEqual(["learning", "lab", "break", "live", "assessment"])
    const live = T.blocks.find((b) => b.kind === "live")!
    expect(live).toMatchObject({ start: "14:00", minutes: 120 })
    expect(T.blocks.find((b) => b.kind === "assessment")!.days).toEqual([5])
    // Blocks do not overlap.
    const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
    const sorted = [...T.blocks].sort((a, b) => mins(a.start) - mins(b.start))
    for (let i = 1; i < sorted.length; i++) expect(mins(sorted[i].start)).toBeGreaterThanOrEqual(mins(sorted[i - 1].start) + sorted[i - 1].minutes)
  })
})

describe("laying a week onto its days", () => {
  it("plans one lesson a day from Monday, spreading evenly when there are more lessons than days", () => {
    expect([0, 1, 2, 3].map((i) => lessonDay(i, 4, 5))).toEqual([1, 2, 3, 4])
    expect([0, 1, 2, 3, 4, 5, 6].map((i) => lessonDay(i, 7, 5))).toEqual([1, 1, 2, 3, 3, 4, 5])
  })

  it("gives one lab Tuesday to Friday, and splits two labs between them", () => {
    expect(labDays(0, 1, 5)).toEqual({ from: 2, to: 5 })
    expect([labDays(0, 2, 5), labDays(1, 2, 5)]).toEqual([
      { from: 2, to: 3 },
      { from: 4, to: 5 },
    ])
  })

  it("gives a week with five labs one lab a day, from day 1", () => {
    expect([0, 1, 2, 3, 4].map((i) => labDays(i, 5, 5))).toEqual([1, 2, 3, 4, 5].map((d) => ({ from: d, to: d })))
  })

  it("plans week 1 on each lab's own day: the laptop catalog lab on day 3, the ITSM story around it", () => {
    const w1 = BASE_CURRICULUM.weeks[0]
    const labsOn = (day: number) =>
      planDay(w1, day, cohort, T, [])
        .blocks.flatMap((b) => b.items)
        .flatMap((i) => (i.type === "lab" ? [i.lab.id] : []))
    expect([1, 2, 3, 4, 5].map(labsOn)).toEqual([
      ["lab-w01-log"],
      ["lab-w01-resolve"],
      ["lab-w01-catalog"],
      ["lab-w01-problem"],
      ["lab-w01-change", "lab-w01-knowledge"],
    ])
  })

  it("orders a day by the clock: learning 09:00, lab 11:00, lunch 13:00, live 14:00", () => {
    const d = planDay(week(4), 2, cohort, T, [])
    expect(d.date).toBe(at("2026-12-08T00:00:00"))
    expect(d.blocks.map((b) => [b.kind, new Date(b.startsAt).getHours()])).toEqual([
      ["learning", 9],
      ["lab", 11],
      ["break", 13],
      ["live", 14],
    ])
    expect(d.blocks.map((b) => (b.endsAt - b.startsAt) / 60_000)).toEqual([120, 120, 60, 120])
  })

  it("puts the day's lesson in learning, and the day's exercise and the week's lab in the lab block", () => {
    const w = week(4)
    const mon = planDay(w, 1, cohort, T, [])
    expect(mon.blocks[0].items).toEqual([{ type: "lesson", lesson: w.lessons[0] }])
    expect(mon.blocks[1].items).toEqual([{ type: "practical", practical: w.practicals[0] }])
    const thu = planDay(w, 4, cohort, T, [])
    expect(thu.blocks[1].items).toEqual([
      { type: "practical", practical: w.practicals[3] },
      { type: "lab", lab: w.labs[0] },
    ])
    // Friday has no new lesson (four lessons, five days): it is for revision.
    expect(planDay(w, 5, cohort, T, []).blocks[0].items).toEqual([{ type: "revision" }])
  })

  it("adds the weekly assessment on Friday only, and only when the week has one", () => {
    const fri = planDay(week(4), 5, cohort, T, [])
    expect(fri.blocks.at(-1)).toMatchObject({ kind: "assessment", items: [{ type: "assessment", assessmentId: "assess-04" }] })
    expect(planDay(week(4), 4, cohort, T, []).blocks.some((b) => b.kind === "assessment")).toBe(false)
    const capstoneFriday = planDay(week(11), 5, cohort, T, [])
    expect(capstoneFriday.blocks.some((b) => b.kind === "assessment")).toBe(false)
  })

  it("places the cohort's sessions for that date at their own times, ignoring other days and cohorts", () => {
    const sessions = [
      session("today", "2026-12-10T14:00:00"),
      session("late", "2026-12-10T16:30:00", 45),
      session("tomorrow", "2026-12-11T14:00:00"),
      session("other cohort", "2026-12-10T14:00:00", 120, "c2"),
    ]
    const thu = planDay(week(4), 4, cohort, T, sessions)
    const live = thu.blocks.filter((b) => b.kind === "live")
    expect(live.map((b) => b.items.map((i) => (i.type === "session" ? i.session.id : "")))).toEqual([["today"], ["late"]])
    expect(live[1].endsAt - live[1].startsAt).toBe(45 * 60_000)
    // Nothing scheduled: the slot is kept, empty.
    const mon = planDay(week(4), 1, cohort, T, sessions)
    expect(mon.blocks.find((b) => b.kind === "live")).toMatchObject({ items: [] })
  })

  it("plans every working day of a week, Monday first", () => {
    const days = planWeek(week(4), cohort, T, [])
    expect(days.map((d) => d.day)).toEqual([1, 2, 3, 4, 5])
    expect(days[0].date).toBe(weekStart(cohort, 4))
    // Every lesson, exercise and lab appears somewhere in the week.
    const items = days.flatMap((d) => d.blocks.flatMap((b) => b.items))
    for (const l of week(4).lessons) expect(items.some((i) => i.type === "lesson" && i.lesson.id === l.id), l.id).toBe(true)
    for (const p of week(4).practicals) expect(items.some((i) => i.type === "practical" && i.practical.id === p.id), p.id).toBe(true)
    for (const l of week(4).labs) expect(items.some((i) => i.type === "lab" && i.lab.id === l.id), l.id).toBe(true)
  })
})

describe("the training day at a moment", () => {
  it("finds the week and weekday of a working day", () => {
    expect(trainingDayAt(cohort, 12, T, at("2026-12-10T15:00:00"))).toEqual({
      weekNumber: 4,
      day: 4,
      date: at("2026-12-10T00:00:00"),
      upcoming: false,
    })
  })

  it("on a weekend, and before the start, points to the next working day", () => {
    expect(trainingDayAt(cohort, 12, T, at("2026-12-12T11:00:00"))).toMatchObject({ weekNumber: 5, day: 1, upcoming: true, date: at("2026-12-14T00:00:00") })
    expect(trainingDayAt(cohort, 12, T, at("2026-11-10T11:00:00"))).toMatchObject({ weekNumber: 1, day: 1, upcoming: true })
  })

  it("is null once the program is over", () => {
    expect(trainingDayAt(cohort, 12, T, at("2027-02-08T10:00:00"))).toBeNull()
    expect(trainingDayAt(cohort, 12, T, at("2027-02-06T10:00:00"))).toBeNull()
  })

  it("on a weekend inside a week that started mid-week, points to the rest of that week", () => {
    const thursday: Cohort = { ...cohort, startDate: "2026-12-10" }
    expect(trainingDayAt(thursday, 12, T, at("2026-12-12T11:00:00"))).toMatchObject({ weekNumber: 1, day: 3, upcoming: true, date: at("2026-12-14T00:00:00") })
    expect(trainingDayAt(thursday, 12, T, at("2026-12-16T11:00:00"))).toMatchObject({ weekNumber: 1, day: 5, upcoming: false })
    expect(trainingDayAt(thursday, 12, T, at("2026-12-17T11:00:00"))).toMatchObject({ weekNumber: 2, day: 1, upcoming: false })
  })

  it("tells a block's time against the clock", () => {
    const b = { startsAt: atTime(at("2026-12-10T00:00:00"), "14:00"), endsAt: atTime(at("2026-12-10T00:00:00"), "16:00") }
    expect(blockTime(b, at("2026-12-10T13:59:00"))).toBe("later")
    expect(blockTime(b, at("2026-12-10T14:00:00"))).toBe("now")
    expect(blockTime(b, at("2026-12-10T16:00:00"))).toBe("past")
  })
})

describe("a cohort that starts mid-week", () => {
  // Thursday 10 December 2026: the demo's new joiner starts the day they sign in.
  const thursday: Cohort = { ...cohort, id: "c2", startDate: "2026-12-10" }

  it("counts its working days from the start: Thursday, Friday, then Monday to Wednesday", () => {
    const dates = weekDates(thursday, 1, T.workingDays).map((d) => new Date(d).toDateString())
    expect(dates).toEqual(["Thu Dec 10 2026", "Fri Dec 11 2026", "Mon Dec 14 2026", "Tue Dec 15 2026", "Wed Dec 16 2026"])
    expect(weekDates(thursday, 2, T.workingDays).map((d) => new Date(d).getDay())).toEqual([4, 5, 1, 2, 3])
  })

  it("is on week 1, day 1 on its first day, with no weekend in the plan", () => {
    expect(trainingDayAt(thursday, 12, T, at("2026-12-10T09:05:00"))).toEqual({ weekNumber: 1, day: 1, date: at("2026-12-10T00:00:00"), upcoming: false })
    const days = planWeek(week(1), thursday, T, [])
    expect(days.map((d) => new Date(d.date).getDay())).toEqual([4, 5, 1, 2, 3])
    // Day 1 opens with the first lesson and exercise; the weekly assessment falls on day 5.
    expect(days[0].blocks[0].items[0]).toMatchObject({ type: "lesson", lesson: { id: "w01-l1" } })
    expect(days[0].blocks.find((b) => b.kind === "lab")!.items[0]).toMatchObject({ type: "practical", practical: { id: "w01-p1" } })
    expect(days[4].blocks.some((b) => b.kind === "assessment")).toBe(true)
    expect(days[4].date).toBe(at("2026-12-16T00:00:00"))
  })

  it("puts today's live session in the plan at its own time", () => {
    const today = planDay(week(1), 1, thursday, T, [session("kickoff", "2026-12-10T14:00:00", 120, "c2")])
    expect(today.blocks.find((b) => b.kind === "live")).toMatchObject({ startsAt: at("2026-12-10T14:00:00"), items: [{ type: "session" }] })
  })
})
