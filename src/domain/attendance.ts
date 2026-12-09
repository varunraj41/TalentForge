/**
 * Live sessions and attendance: trainer-led classes, expert AMAs, workshops
 * and Agile ceremonies, and who attended each.
 *
 * Attendance is shown to trainers and trainees and flagged below the
 * program's target; it does not enter the readiness score.
 */
import type { AttendanceMark, LiveSession, LiveSessionKind } from "@/domain/records"

export const SESSION_KIND_LABEL: Record<LiveSessionKind, string> = {
  class: "Trainer-led class",
  ama: "Expert AMA",
  workshop: "Communication workshop",
  ceremony: "Agile ceremony",
}

export const MARK_LABEL: Record<AttendanceMark, string> = {
  present: "Present",
  late: "Late",
  absent: "Absent",
  excused: "Excused",
}

export interface AttendanceSummary {
  /** Sessions with a mark for this trainee. */
  marked: number
  present: number
  late: number
  absent: number
  excused: number
  /** (present + late) over the marked sessions that were not excused, 0–100; null with none. */
  rate: number | null
}

export function attendanceFor(traineeId: string, sessions: LiveSession[]): AttendanceSummary {
  const s: AttendanceSummary = { marked: 0, present: 0, late: 0, absent: 0, excused: 0, rate: null }
  for (const x of sessions) {
    const m = x.attendance[traineeId]
    if (!m) continue
    s.marked++
    s[m]++
  }
  const counted = s.marked - s.excused
  s.rate = counted > 0 ? Math.round(((s.present + s.late) / counted) * 100) : null
  return s
}

/** The average of the trainees' rates (each trainee counts once); null with no marks at all. */
export function cohortAttendanceRate(traineeIds: string[], sessions: LiveSession[]): number | null {
  const rates = traineeIds.map((id) => attendanceFor(id, sessions).rate).filter((r): r is number => r !== null)
  return rates.length ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length) : null
}

export function sessionEndsAt(s: LiveSession): number {
  return s.startsAt + s.minutes * 60_000
}

export function upcomingSessions(sessions: LiveSession[], now: number): LiveSession[] {
  return sessions.filter((s) => sessionEndsAt(s) > now).sort((a, b) => a.startsAt - b.startsAt)
}

export function pastSessions(sessions: LiveSession[], now: number): LiveSession[] {
  return sessions.filter((s) => sessionEndsAt(s) <= now).sort((a, b) => b.startsAt - a.startsAt)
}

/** A past session that still has trainees without a mark. */
export function needsMarking(s: LiveSession, traineeIds: string[], now: number): boolean {
  return s.startsAt <= now && traineeIds.some((id) => !s.attendance[id])
}
