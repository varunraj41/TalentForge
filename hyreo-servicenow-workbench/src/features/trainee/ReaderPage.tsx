import * as React from "react"
import { Link, Navigate, useParams } from "react-router-dom"
import {
  ArrowLeft,
  ArrowRight,
  BookOpenText,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink as ExternalIcon,
  FileText,
  Lightbulb,
  ListChecks,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Eyebrow } from "@/components/Eyebrow"
import { Page } from "@/components/wb"
import { Block, RichText } from "@/components/reading"
import { MediaPlayer } from "@/components/media"
import { cn } from "@/lib/utils"
import { findReading, findWeek, lessonHref, readingMinutes } from "@/domain/content"
import { resolveMedia } from "@/domain/media"
import { getCurriculum, setLessonDone } from "@/lib/workbench"
import { useMe } from "./useMe"

const KIND_LABEL = { reading: "Reading", example: "Worked example", video: "Video" }

/**
 * The in-app reader for theory lessons and worked examples: an article with
 * sections, code, tips and tables, then takeaways and a self-check, with a
 * table of contents, reading progress and Mark as done beside it.
 */
export function ReaderPage() {
  const { weekId = "", lessonId = "" } = useParams()
  const { session, sc } = useMe()
  const week = findWeek(getCurriculum(), weekId)
  const lesson = week?.lessons.find((l) => l.id === lessonId)
  const reading = lesson ? findReading(lesson.id) : undefined
  const [active, setActive] = React.useState<string | null>(null)
  const [progress, setProgress] = React.useState(0)
  const articleRef = React.useRef<HTMLElement>(null)

  // Reading progress and the current section, measured on the shell's scroll container.
  React.useEffect(() => {
    const scroller = articleRef.current?.closest("main")
    if (!scroller) return
    const onScroll = () => {
      const max = scroller.scrollHeight - scroller.clientHeight
      setProgress(max > 0 ? Math.min(100, Math.round((scroller.scrollTop / max) * 100)) : 100)
      const headings = [...(articleRef.current?.querySelectorAll<HTMLElement>("[data-section]") ?? [])]
      const top = scroller.getBoundingClientRect().top + 96
      let current: string | null = headings[0]?.id ?? null
      for (const h of headings) if (h.getBoundingClientRect().top <= top) current = h.id
      setActive(current)
    }
    onScroll()
    scroller.addEventListener("scroll", onScroll, { passive: true })
    return () => scroller.removeEventListener("scroll", onScroll)
  }, [lessonId])

  if (!week || !lesson) return <Navigate to="/curriculum" replace />
  if (lesson.kind === "video") return <Navigate to={lessonHref(week.id, lesson)} replace />
  const wp = sc?.weeks.find((w) => w.week.id === week.id)
  if (wp && !wp.open) return <Navigate to={`/weeks/${week.id}`} replace />

  const isTrainee = session?.role === "trainee"
  const done = sc?.evidence.lessonsDone.has(lesson.id) ?? false
  const index = week.lessons.findIndex((l) => l.id === lesson.id)
  const prev = week.lessons[index - 1]
  const next = week.lessons[index + 1]
  const doc = lesson.url ? resolveMedia(lesson.url) : null
  const minutes = reading ? readingMinutes(reading) : lesson.minutes
  const jump = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })
  }
  const markDone = (v: boolean) => session && setLessonDone(session.userId, lesson.id, v)

  return (
    <Page className="max-w-6xl">
      <Link
        to={`/weeks/${week.id}?tab=learn`}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />
        Week {week.number}: {week.title}
      </Link>

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_15rem]">
        <article ref={articleRef} className="min-w-0 space-y-8">
          <header className="space-y-3 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 md:p-8">
            <Eyebrow>
              Week {week.number} · {KIND_LABEL[lesson.kind]}
            </Eyebrow>
            <h1 className="text-3xl leading-tight font-semibold tracking-tight">{lesson.title}</h1>
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {minutes && (
                <span className="flex items-center gap-1.5">
                  <Clock className="size-4" /> {minutes} min read
                </span>
              )}
              {reading && (
                <span className="flex items-center gap-1.5">
                  <BookOpenText className="size-4" /> {reading.sections.length} sections
                </span>
              )}
              {done && (
                <Badge variant="success" className="gap-1">
                  <CheckCircle2 className="size-3" /> Done
                </Badge>
              )}
            </div>
            {reading && (
              <p className="max-w-3xl pt-2 text-[1.0625rem] leading-8 text-foreground/85">
                <RichText text={reading.intro} />
              </p>
            )}
          </header>

          {lesson.url && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-lg font-semibold tracking-tight">
                <FileText className="size-5 text-primary" /> Your trainer's document
              </h2>
              {doc ? (
                <MediaPlayer media={doc} title={lesson.title} />
              ) : (
                <div className="flex flex-wrap items-center gap-3 rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                  <span className="text-sm">This document is hosted on {new URL(lesson.url).hostname}.</span>
                  <Button asChild size="sm" variant="outline" className="ml-auto">
                    <a href={lesson.url} target="_blank" rel="noopener noreferrer">
                      Open document <ExternalIcon className="size-3.5" />
                    </a>
                  </Button>
                </div>
              )}
            </section>
          )}

          {reading ? (
            <>
              {reading.sections.map((s, i) => (
                <section key={s.id} className="space-y-4 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 md:p-8">
                  <h2 id={s.id} data-section className="flex scroll-mt-6 items-baseline gap-3 text-xl font-semibold tracking-tight">
                    <span className="num text-sm text-primary">{String(i + 1).padStart(2, "0")}</span>
                    {s.heading}
                  </h2>
                  {s.blocks.map((b, j) => (
                    <Block key={j} block={b} />
                  ))}
                </section>
              ))}

              <section id="takeaways" data-section className="scroll-mt-6 rounded-2xl bg-primary p-6 text-primary-foreground md:p-8">
                <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                  <Lightbulb className="size-5" /> Key takeaways
                </h2>
                <ul className="mt-4 space-y-2.5">
                  {reading.takeaways.map((t) => (
                    <li key={t} className="flex gap-2.5 leading-7">
                      <CheckCircle2 className="mt-1.5 size-4 shrink-0 opacity-80" />
                      <span>
                        <RichText text={t} />
                      </span>
                    </li>
                  ))}
                </ul>
              </section>

              <section id="self-check" data-section className="scroll-mt-6 space-y-3 rounded-2xl bg-card p-6 ring-1 ring-foreground/10 md:p-8">
                <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
                  <ListChecks className="size-5 text-primary" /> Check your understanding
                </h2>
                <p className="text-sm text-muted-foreground">Answer in your head first, then reveal the answer.</p>
                {reading.selfCheck.map((q, i) => (
                  <details key={i} className="group rounded-xl bg-muted/50 p-4 open:bg-muted/80">
                    <summary className="flex cursor-pointer list-none items-start gap-3 font-medium">
                      <span className="num mt-0.5 text-sm text-primary">Q{i + 1}</span>
                      <span className="flex-1 leading-7">
                        <RichText text={q.question} />
                      </span>
                      <ChevronDown className="mt-1.5 size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="mt-3 border-l-2 border-primary pl-4 leading-7 text-foreground/90">
                      <RichText text={q.answer} />
                    </p>
                  </details>
                ))}
              </section>
            </>
          ) : (
            !lesson.url && (
              <div className="rounded-2xl bg-card p-8 text-center text-sm text-muted-foreground ring-1 ring-foreground/10">
                The notes for this lesson have not been added yet.
              </div>
            )
          )}

          <nav className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-card p-4 ring-1 ring-foreground/10">
            {prev ? (
              <Button asChild variant="ghost">
                <Link to={lessonHref(week.id, prev)}>
                  <ArrowLeft className="size-4" />
                  <span className="text-left">
                    <span className="block text-[11px] text-muted-foreground">Previous</span>
                    {prev.title}
                  </span>
                </Link>
              </Button>
            ) : (
              <span />
            )}
            {isTrainee && (
              <Button variant={done ? "outline" : "default"} onClick={() => markDone(!done)}>
                <CheckCircle2 className="size-4" /> {done ? "Marked as done" : "Mark as done"}
              </Button>
            )}
            {next ? (
              <Button asChild variant="ghost">
                <Link to={lessonHref(week.id, next)}>
                  <span className="text-right">
                    <span className="block text-[11px] text-muted-foreground">Next</span>
                    {next.title}
                  </span>
                  <ArrowRight className="size-4" />
                </Link>
              </Button>
            ) : (
              <Button asChild variant="ghost">
                <Link to={`/weeks/${week.id}?tab=labs`}>
                  On to this week's lab <ArrowRight className="size-4" />
                </Link>
              </Button>
            )}
          </nav>
        </article>

        {reading && (
          <aside className="hidden lg:block">
            <div className="sticky top-4 space-y-5">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Reading progress</span>
                  <span className="num">{progress}%</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-card ring-1 ring-foreground/10">
                  <div className="h-full bg-primary transition-[width]" style={{ width: `${progress}%` }} />
                </div>
              </div>
              <nav aria-label="On this page">
                <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">On this page</h2>
                <ol className="space-y-0.5 border-l">
                  {[...reading.sections.map((s) => ({ id: s.id, label: s.heading })), { id: "takeaways", label: "Key takeaways" }, { id: "self-check", label: "Check your understanding" }].map(
                    (s) => (
                      <li key={s.id}>
                        <a
                          href={`#${s.id}`}
                          onClick={jump(s.id)}
                          className={cn(
                            "-ml-px block border-l-2 py-1 pl-3 text-sm transition-colors",
                            active === s.id
                              ? "border-primary font-medium text-primary"
                              : "border-transparent text-muted-foreground hover:text-foreground",
                          )}
                        >
                          {s.label}
                        </a>
                      </li>
                    ),
                  )}
                </ol>
              </nav>
              <div>
                <h2 className="mb-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">Key terms</h2>
                <dl className="space-y-2.5">
                  {reading.keyTerms.map((k) => (
                    <div key={k.term} className="rounded-lg bg-card p-2.5 ring-1 ring-foreground/10">
                      <dt className="text-sm font-semibold">{k.term}</dt>
                      <dd className="mt-0.5 text-xs leading-5 text-muted-foreground">{k.definition}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              {isTrainee && (
                <Button className="w-full" variant={done ? "outline" : "default"} onClick={() => markDone(!done)}>
                  <CheckCircle2 className="size-4" /> {done ? "Marked as done" : "Mark as done"}
                </Button>
              )}
            </div>
          </aside>
        )}
      </div>
    </Page>
  )
}
