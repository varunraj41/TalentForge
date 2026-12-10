import { EmptyNote, Page, PageHeader, Panel, PanelTitle, Stat } from "@/components/wb"
import { cn } from "@/lib/utils"
import { attendanceFor, pastSessions, SESSION_KIND_LABEL, upcomingSessions } from "@/domain/attendance"
import { getLiveSessions, getProgram } from "@/lib/workbench"
import { useMe } from "@/features/trainee/useMe"
import { JoinLink, KindIcon, MarkChip, SessionWhen } from "./sessionBits"
import { ProgressTabs } from "@/components/SectionTabs"

/** A trainee's live sessions: what is coming up, with join links, and their own attendance. */
export function SchedulePage() {
  const { sc, now } = useMe()
  if (!sc) return null
  const { profile, cohort } = sc
  const sessions = getLiveSessions(cohort.id)
  const upcoming = upcomingSessions(sessions, now)
  const past = pastSessions(sessions, now)
  const a = attendanceFor(profile.id, sessions)
  const target = getProgram().attendanceTarget
  const live = upcoming.filter((s) => s.startsAt <= now + 15 * 60_000)

  return (
    <Page>
      <PageHeader
        eyebrow={cohort.name}
        title="Progress"
        description="Live sessions every working day from 14:00: classes with your trainer, expert AMAs, communication workshops and sprint ceremonies. Your trainer marks attendance after each one."
      />
      <ProgressTabs />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          label="Attendance"
          value={a.rate === null ? "—" : `${a.rate}%`}
          hint={`target ${target}%`}
          className={cn("bg-card ring-1 ring-foreground/10", a.rate !== null && a.rate < target && "text-warning")}
        />
        <Stat label="Attended" value={a.present + a.late} hint={a.late ? `${a.late} late` : undefined} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Missed" value={a.absent} hint={a.excused ? `${a.excused} excused` : undefined} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Coming up" value={upcoming.length} className="bg-card ring-1 ring-foreground/10" />
      </div>

      {a.rate !== null && a.rate < target && (
        <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          Your attendance is below the {target}% the program expects. Talk to your trainer if something is getting in the way.
        </p>
      )}

      <Panel>
        <PanelTitle hint="Join opens from 15 minutes before the start">Coming up</PanelTitle>
        {upcoming.length === 0 ? (
          <EmptyNote>Nothing scheduled yet. Your trainer adds sessions here.</EmptyNote>
        ) : (
          <ul className="divide-y">
            {upcoming.map((s) => (
              <li key={s.id} className="flex flex-wrap items-start gap-3 py-3">
                <KindIcon kind={s.kind} />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-sm font-medium">{s.title}</div>
                  <div className="flex flex-wrap gap-x-2">
                    <SessionWhen s={s} />
                    <span className="text-xs text-muted-foreground">
                      · {SESSION_KIND_LABEL[s.kind]} · {s.host}
                    </span>
                  </div>
                  {s.notes && <p className="text-xs text-muted-foreground">{s.notes}</p>}
                </div>
                {live.includes(s) ? <JoinLink url={s.joinUrl} /> : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel>
        <PanelTitle hint="Most recent first">Held</PanelTitle>
        {past.length === 0 ? (
          <EmptyNote>No sessions held yet.</EmptyNote>
        ) : (
          <ul className="divide-y">
            {past.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-2.5">
                <KindIcon kind={s.kind} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm">{s.title}</div>
                  <SessionWhen s={s} />
                </div>
                <MarkChip mark={s.attendance[profile.id]} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </Page>
  )
}
