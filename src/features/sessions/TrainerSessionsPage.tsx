import * as React from "react"
import { useSearchParams } from "react-router-dom"
import { CalendarPlus, CheckCheck, ChevronDown, Pencil, Trash2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { EmptyNote, Field, NativeSelect, Page, PageHeader, Panel, PanelTitle, Stat, TextArea } from "@/components/wb"
import { useToast } from "@/components/Toaster"
import { cn } from "@/lib/utils"
import { fmtDate, fromDateInput, toDateInput } from "@/lib/format"
import { useNow, useStoreVersion } from "@/hooks/use-store"
import {
  attendanceFor,
  cohortAttendanceRate,
  MARK_LABEL,
  needsMarking,
  pastSessions,
  SESSION_KIND_LABEL,
  upcomingSessions,
} from "@/domain/attendance"
import type { AttendanceMark, Cohort, LiveSession, LiveSessionKind, TraineeProfile } from "@/domain/records"
import {
  cohortsForTrainer,
  deleteLiveSession,
  getCohorts,
  getProgram,
  getSession,
  getLiveSessions,
  markAttendance,
  traineesOf,
  upsertLiveSession,
} from "@/lib/workbench"
import { JoinLink, KindIcon, SessionWhen } from "./sessionBits"
import { ScheduleTabs } from "@/components/SectionTabs"

const MARKS: AttendanceMark[] = ["present", "late", "absent", "excused"]

/**
 * Trainer-led classes, expert AMAs, communication workshops and Agile
 * ceremonies for a cohort: schedule them, then mark who attended.
 */
/** Upcoming sessions listed here: two working weeks. */
const UPCOMING_SHOWN = 10

export function TrainerSessionsPage() {
  useStoreVersion()
  const now = useNow(60_000)
  const [params, setParams] = useSearchParams()
  const session = getSession()
  const cohorts = session?.role === "trainer" ? cohortsForTrainer(session.name) : getCohorts()
  const fallback = [...cohorts].filter((c) => Date.parse(`${c.startDate}T00:00:00`) <= now).pop() ?? cohorts[0]
  const cohort = cohorts.find((c) => c.id === params.get("cohort")) ?? fallback
  const [editing, setEditing] = React.useState<LiveSession | "new" | null>(null)
  const [open, setOpen] = React.useState<string | null>(null)
  if (!cohort) return null

  const trainees = traineesOf(cohort.id)
  const ids = trainees.map((t) => t.id)
  const sessions = getLiveSessions(cohort.id)
  const upcoming = upcomingSessions(sessions, now)
  const past = pastSessions(sessions, now)
  const unmarked = past.filter((s) => needsMarking(s, ids, now))
  const rate = cohortAttendanceRate(ids, sessions)
  const target = getProgram().attendanceTarget

  return (
    <Page>
      <PageHeader
        eyebrow={`${cohort.location} · ${cohort.trainers.join(", ")}`}
        title="Schedule & attendance"
        description="Trainer-led classes, expert AMAs, communication workshops and sprint ceremonies. Mark attendance after each one; it shows on every scorecard."
        actions={
          <>
            <NativeSelect
              aria-label="Cohort"
              value={cohort.id}
              onChange={(e) => setParams({ cohort: e.target.value }, { replace: true })}
              className="w-56"
            >
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </NativeSelect>
            <Button size="sm" onClick={() => setEditing("new")}>
              <CalendarPlus className="size-3.5" /> Schedule a session
            </Button>
          </>
        }
      />
      <ScheduleTabs />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Held" value={past.length} className="bg-card ring-1 ring-foreground/10" />
        <Stat label="Coming up" value={upcoming.length} className="bg-card ring-1 ring-foreground/10" />
        <Stat
          label="Cohort attendance"
          value={rate === null ? "—" : `${rate}%`}
          hint={`target ${target}%`}
          className={cn("bg-card ring-1 ring-foreground/10", rate !== null && rate < target && "text-warning")}
        />
        <Stat label="To mark" value={unmarked.length} hint="sessions held, not fully marked" className="bg-card ring-1 ring-foreground/10" />
      </div>

      {editing && <SessionForm key={editing === "new" ? "new" : editing.id} cohort={cohort} initial={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} now={now} />}

      {unmarked.length > 0 && (
        <Panel>
          <PanelTitle hint="Held, with trainees still unmarked">Mark attendance</PanelTitle>
          <ul className="space-y-2">
            {unmarked.slice(0, 6).map((s) => (
              <SessionRow key={s.id} s={s} trainees={trainees} expanded={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} />
            ))}
          </ul>
        </Panel>
      )}

      <Panel>
        <PanelTitle hint="Trainees see these on their schedule, with the join link">Coming up</PanelTitle>
        {upcoming.length === 0 ? (
          <EmptyNote>Nothing scheduled. Use “Schedule a session” to add one.</EmptyNote>
        ) : (
          <ul className="divide-y">
            {upcoming.slice(0, UPCOMING_SHOWN).map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <KindIcon kind={s.kind} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{s.title}</div>
                  <div className="flex flex-wrap gap-x-2">
                    <SessionWhen s={s} />
                    <span className="text-xs text-muted-foreground">· {SESSION_KIND_LABEL[s.kind]} · {s.host}</span>
                  </div>
                </div>
                <JoinLink url={s.joinUrl} />
                <Button size="icon-sm" variant="ghost" aria-label={`Edit ${s.title}`} title="Edit" onClick={() => setEditing(s)}>
                  <Pencil className="size-3.5" />
                </Button>
                <Button size="icon-sm" variant="ghost" aria-label={`Cancel ${s.title}`} title="Cancel session" onClick={() => deleteLiveSession(s.id)}>
                  <Trash2 className="size-3.5" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {upcoming.length > UPCOMING_SHOWN && (
          <p className="pt-2 text-xs text-muted-foreground">
            And {upcoming.length - UPCOMING_SHOWN} more through week 12. Each week's sessions are in its schedule in the learning plan.
          </p>
        )}
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Panel>
          <PanelTitle hint="Most recent first; open one to change marks">Held</PanelTitle>
          {past.length === 0 ? (
            <EmptyNote>No sessions held yet.</EmptyNote>
          ) : (
            <ul className="space-y-2">
              {past.slice(0, 20).map((s) => (
                <SessionRow key={s.id} s={s} trainees={trainees} expanded={open === s.id} onToggle={() => setOpen(open === s.id ? null : s.id)} />
              ))}
            </ul>
          )}
        </Panel>
        <Panel>
          <PanelTitle hint={`Present or late, over sessions marked. Below ${target}% is flagged.`}>By trainee</PanelTitle>
          {trainees.length === 0 ? (
            <EmptyNote>No trainees in this cohort yet.</EmptyNote>
          ) : (
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted-foreground">
                <tr className="border-b">
                  <th className="py-1.5 pr-2 font-medium">Trainee</th>
                  <th className="py-1.5 pr-2 font-medium">Rate</th>
                  <th className="py-1.5 pr-2 font-medium" title="Late">Late</th>
                  <th className="py-1.5 font-medium" title="Absent">Absent</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {trainees
                  .map((t) => ({ t, a: attendanceFor(t.id, sessions) }))
                  .sort((x, y) => (x.a.rate ?? 101) - (y.a.rate ?? 101))
                  .map(({ t, a }) => (
                    <tr key={t.id}>
                      <td className="py-1.5 pr-2">{t.name}</td>
                      <td className={cn("num py-1.5 pr-2 font-medium", a.rate !== null && a.rate < target && "text-warning")}>
                        {a.rate === null ? "—" : `${a.rate}%`}
                      </td>
                      <td className="num py-1.5 pr-2">{a.late}</td>
                      <td className="num py-1.5">{a.absent}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Panel>
      </div>
    </Page>
  )
}

function SessionRow({ s, trainees, expanded, onToggle }: { s: LiveSession; trainees: TraineeProfile[]; expanded: boolean; onToggle: () => void }) {
  const toast = useToast()
  const marked = trainees.filter((t) => s.attendance[t.id]).length
  const present = trainees.filter((t) => s.attendance[t.id] === "present" || s.attendance[t.id] === "late").length
  const unmarked = trainees.filter((t) => !s.attendance[t.id]).map((t) => t.id)
  return (
    <li className="rounded-lg ring-1 ring-foreground/10">
      <button type="button" onClick={onToggle} aria-expanded={expanded} className="flex w-full items-center gap-3 p-2.5 text-left">
        <KindIcon kind={s.kind} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{s.title}</span>
          <SessionWhen s={s} />
        </span>
        <span className={cn("num text-xs", marked < trainees.length ? "text-warning" : "text-muted-foreground")}>
          {marked < trainees.length ? `${trainees.length - marked} unmarked` : `${present}/${trainees.length} attended`}
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
      </button>
      {expanded && (
        <div className="space-y-2 border-t p-2.5">
          {unmarked.length > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                markAttendance(s.id, unmarked, "present")
                toast(`${unmarked.length} marked present`, "success")
              }}
            >
              <CheckCheck className="size-3.5" /> Mark the rest present
            </Button>
          )}
          <ul className="divide-y">
            {trainees.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="min-w-0 flex-1 text-sm">{t.name}</span>
                <div role="radiogroup" aria-label={`${t.name} attendance`} className="flex gap-1">
                  {MARKS.map((m) => {
                    const on = s.attendance[t.id] === m
                    return (
                      <button
                        key={m}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        onClick={() => markAttendance(s.id, [t.id], on ? null : m)}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-xs transition-colors",
                          on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted",
                        )}
                      >
                        {MARK_LABEL[m]}
                      </button>
                    )
                  })}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </li>
  )
}

const DURATIONS = [30, 45, 60, 90, 120]

function SessionForm({ cohort, initial, onDone, now }: { cohort: Cohort; initial?: LiveSession; onDone: () => void; now: number }) {
  const toast = useToast()
  const me = getSession()?.name ?? cohort.trainers[0] ?? ""
  const start = initial ? new Date(initial.startsAt) : new Date(now + 86_400_000)
  const [f, setF] = React.useState({
    kind: initial?.kind ?? ("class" as LiveSessionKind),
    title: initial?.title ?? "",
    host: initial?.host ?? me,
    week: initial?.weekNumber ? String(initial.weekNumber) : "",
    date: toDateInput(start.getTime()),
    time: initial ? `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}` : "10:00",
    minutes: String(initial?.minutes ?? 60),
    joinUrl: initial?.joinUrl ?? "",
    notes: initial?.notes ?? "",
  })
  const [error, setError] = React.useState("")
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((x) => ({ ...x, [k]: v }))

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    const [h, m] = f.time.split(":").map(Number)
    const startsAt = fromDateInput(f.date, h || 0, m || 0)
    if (!f.title.trim()) return setError("Give the session a title.")
    if (startsAt === null) return setError("Pick a date and time.")
    if (f.joinUrl.trim() && !/^https:\/\//.test(f.joinUrl.trim())) return setError("The meeting link must start with https://")
    upsertLiveSession({
      id: initial?.id ?? `ls-${cohort.id}-${Date.now().toString(36)}`,
      cohortId: cohort.id,
      kind: f.kind,
      title: f.title.trim(),
      host: f.host.trim() || me,
      weekNumber: f.week ? Number(f.week) : null,
      startsAt,
      minutes: Number(f.minutes),
      joinUrl: f.joinUrl.trim(),
      notes: f.notes.trim(),
      attendance: initial?.attendance ?? {},
    })
    toast(initial ? "Session updated" : `Scheduled for ${fmtDate(startsAt)}`, "success")
    onDone()
  }

  return (
    <Panel>
      <PanelTitle hint={`For ${cohort.name}`}>{initial ? "Edit session" : "Schedule a session"}</PanelTitle>
      <form onSubmit={save} className="space-y-3">
        <div className="grid gap-3 md:grid-cols-[12rem_1fr_14rem]">
          <Field label="Kind" htmlFor="ls-kind">
            <NativeSelect id="ls-kind" value={f.kind} onChange={(e) => set("kind", e.target.value as LiveSessionKind)}>
              {Object.entries(SESSION_KIND_LABEL).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Title" htmlFor="ls-title">
            <Input id="ls-title" value={f.title} onChange={(e) => (set("title", e.target.value), setError(""))} />
          </Field>
          <Field label="Host" htmlFor="ls-host" hint="A guest's name for an AMA">
            <Input id="ls-host" value={f.host} onChange={(e) => set("host", e.target.value)} />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Field label="Date" htmlFor="ls-date">
            <Input id="ls-date" type="date" value={f.date} onChange={(e) => set("date", e.target.value)} />
          </Field>
          <Field label="Start" htmlFor="ls-time">
            <Input id="ls-time" type="time" value={f.time} onChange={(e) => set("time", e.target.value)} />
          </Field>
          <Field label="Length" htmlFor="ls-min">
            <NativeSelect id="ls-min" value={f.minutes} onChange={(e) => set("minutes", e.target.value)}>
              {DURATIONS.map((d) => (
                <option key={d} value={d}>
                  {d} minutes
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Curriculum week" htmlFor="ls-week">
            <NativeSelect id="ls-week" value={f.week} onChange={(e) => set("week", e.target.value)}>
              <option value="">None</option>
              {Array.from({ length: 12 }, (_, i) => (
                <option key={i + 1} value={i + 1}>
                  Week {i + 1}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
        <Field label="Meeting link" htmlFor="ls-url" hint="Teams, Meet or Zoom. Trainees get a Join button.">
          <Input id="ls-url" value={f.joinUrl} onChange={(e) => (set("joinUrl", e.target.value), setError(""))} placeholder="https://" />
        </Field>
        <Field label="Notes for trainees (optional)" htmlFor="ls-notes">
          <TextArea id="ls-notes" rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </Field>
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex gap-2">
          <Button type="submit" size="sm">
            {initial ? "Save changes" : "Schedule"}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onDone}>
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  )
}
