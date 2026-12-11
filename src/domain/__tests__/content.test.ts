import { describe, expect, it } from "vitest"
import { readFileSync, readdirSync, statSync } from "node:fs"
import { join } from "node:path"
import {
  ASSESSMENTS,
  BASE_CURRICULUM,
  PROGRAM,
  READINGS,
  STORIES,
  findReading,
  readingMinutes,
  allLabs,
  applyOverrides,
  findAssessment,
  isAcceptableUrl,
} from "@/domain/content"
import { CORE_ASSIGNMENTS, ITSM_ASSIGNMENTS, SIM_ASSIGNMENTS } from "@/domain/validation/mock"
import { checkLink, isPlayableVideo, resolveMedia, thumbnailFor } from "@/domain/media"
import criteria from "@/content/simulated-criteria.json"
import { isCodeQuestion, type ChoiceQuestion } from "@/domain/types"
import { runCode } from "@/domain/codeGrading"

const weeks = BASE_CURRICULUM.weeks

describe("program", () => {
  it("weights the five areas to 100", () => {
    expect(PROGRAM.areas.map((a) => a.id).sort()).toEqual(["admin", "capstone", "communication", "knowledge", "scripting"])
    expect(PROGRAM.areas.reduce((s, a) => s + a.weight, 0)).toBe(100)
  })
  it("matches the deck's framework: 30 / 25 / 20 / 15 / 10", () => {
    const w = Object.fromEntries(PROGRAM.areas.map((a) => [a.id, a.weight]))
    expect(w).toEqual({ scripting: 30, knowledge: 25, admin: 20, capstone: 15, communication: 10 })
  })
  it("blends lab scores with weights that sum to 100", () => {
    expect(PROGRAM.labScoreWeights.functional + PROGRAM.labScoreWeights.quality).toBe(100)
  })
  it("names a final assessment that exists", () => {
    expect(findAssessment(PROGRAM.certification.finalAssessmentId)).toBeDefined()
  })
})

describe("curriculum", () => {
  it("has twelve weeks numbered 1 to 12 with unique ids", () => {
    expect(weeks.map((w) => w.number)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])
    expect(new Set(weeks.map((w) => w.id)).size).toBe(12)
  })

  it("gives every week objectives, lessons, further learning and at least one lab", () => {
    for (const w of weeks) {
      expect(w.objectives.length, w.id).toBeGreaterThan(0)
      expect(w.lessons.length, w.id).toBeGreaterThan(0)
      expect(w.resources.length, w.id).toBeGreaterThan(0)
      expect(w.labs.length, w.id).toBeGreaterThan(0)
    }
  })

  it("uses unique ids for lessons, resources and labs across the whole curriculum", () => {
    const ids = weeks.flatMap((w) => [...w.lessons.map((l) => l.id), ...w.resources.map((r) => r.id), ...w.labs.map((l) => l.id)])
    expect(new Set(ids).size).toBe(ids.length)
  })

  it("holds only web links, and further learning only https", () => {
    for (const w of weeks) {
      for (const l of w.lessons) expect(isAcceptableUrl(l.url), l.id).toBe(true)
      for (const r of w.resources) expect(r.url.startsWith("https://"), r.id).toBe(true)
    }
  })

  it("resolves every week's assessment, and each assessment points back at its week", () => {
    for (const w of weeks) {
      if (!w.assessmentId) continue
      const a = findAssessment(w.assessmentId)
      expect(a, w.id).toBeDefined()
      expect(a!.weekId).toBe(w.id)
    }
    for (const a of ASSESSMENTS) expect(weeks.some((w) => w.assessmentId === a.id), a.id).toBe(true)
  })

  it("declares labs with a known area, tasks, and either a Validation API assignment or trainer review", () => {
    for (const lab of allLabs(BASE_CURRICULUM)) {
      expect(["scripting", "admin", "capstone"]).toContain(lab.area)
      expect(lab.tasks.length, lab.id).toBeGreaterThan(0)
      if (lab.validation.type === "api") {
        expect([...SIM_ASSIGNMENTS, "all"]).toContain(lab.validation.assignment)
        expect(["full", "scripts"]).toContain(lab.validation.mode)
      }
    }
  })

  it("exercises every one of the API's five assessments (directly or in an `all` lab) and every ITSM lab", () => {
    const used = new Set(allLabs(BASE_CURRICULUM).flatMap((l) => (l.validation.type === "api" ? [l.validation.assignment] : [])))
    for (const a of CORE_ASSIGNMENTS) expect(used.has(a) || used.has("all"), a).toBe(true)
    for (const a of ITSM_ASSIGNMENTS) expect(used.has(a), a).toBe(true)
  })

  it("has evidence for every framework area somewhere", () => {
    const areas = new Set(allLabs(BASE_CURRICULUM).map((l) => l.area))
    expect(areas).toEqual(new Set(["scripting", "admin", "capstone"]))
  })
})

/** Reference answers for the coding questions. They live here, never in the content the trainee loads. */
const REFERENCE: Record<string, string> = {
  "q-w03-code-priority": `function priorityFor(impact, urgency) {
    var ok = function (n) { return n === 1 || n === 2 || n === 3 }
    return ok(impact) && ok(urgency) ? impact + urgency - 1 : null
  }`,
  "q-w05-code-encoded-query": `function parseEncodedQuery(query) {
    if (!query) return []
    return query.split("^").map(function (part) {
      var m = /^([A-Za-z0-9_.]+)(!=|<=|>=|=|<|>)(.*)$/.exec(part)
      return { field: m[1], operator: m[2], value: m[3] }
    })
  }`,
  "q-w12-code-count-by": `function countBy(records, field) {
    var counts = {}
    records.forEach(function (r) {
      var v = r[field]
      var key = v === undefined || v === null || v === "" ? "(empty)" : String(v)
      counts[key] = (counts[key] || 0) + 1
    })
    return counts
  }`,
}

describe("assessments", () => {
  const choices = (a: (typeof ASSESSMENTS)[number]) => a.questions.filter((q): q is ChoiceQuestion => !isCodeQuestion(q))

  it("every choice question has four options, one valid answer key and positive points", () => {
    for (const a of ASSESSMENTS) {
      expect(a.questions.length, a.id).toBeGreaterThan(0)
      expect(a.passMark).toBeGreaterThan(0)
      expect(a.passMark).toBeLessThanOrEqual(100)
      expect(a.maxAttempts).toBeGreaterThanOrEqual(1)
      for (const q of a.questions) expect(q.points, q.id).toBeGreaterThan(0)
      for (const q of choices(a)) {
        expect(q.options.length, q.id).toBe(4)
        expect(new Set(q.options.map((o) => o.id)).size, q.id).toBe(4)
        expect(q.options.map((o) => o.id), q.id).toContain(q.answer)
      }
    }
  })
  it("uses unique question ids everywhere", () => {
    const ids = ASSESSMENTS.flatMap((a) => a.questions.map((q) => q.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
  it("does not park the answer under one option id for a whole assessment", () => {
    for (const a of ASSESSMENTS) expect(new Set(choices(a).map((q) => q.answer)).size, a.id).toBeGreaterThan(1)
  })
  it("declares coding questions with a starter, tests, a few visible examples and their own time", () => {
    const code = ASSESSMENTS.flatMap((a) => a.questions.filter(isCodeQuestion))
    expect(code.length).toBeGreaterThan(0)
    for (const q of code) {
      expect(q.starter, q.id).toContain(`function ${q.functionName}(`)
      expect(q.tests.length, q.id).toBeGreaterThanOrEqual(3)
      expect(q.examples, q.id).toBeGreaterThanOrEqual(1)
      expect(q.examples, q.id).toBeLessThan(q.tests.length)
      expect(q.seconds ?? 0, q.id).toBeGreaterThanOrEqual(180)
    }
  })
  it("grades the reference answer of every coding question as fully correct, and the starter as not", () => {
    for (const q of ASSESSMENTS.flatMap((a) => a.questions.filter(isCodeQuestion))) {
      expect(REFERENCE[q.id], `${q.id} has no reference answer`).toBeDefined()
      const ref = runCode(REFERENCE[q.id], q)
      expect(ref.error, q.id).toBeUndefined()
      expect(ref.passed, q.id).toBe(q.tests.length)
      expect(runCode(q.starter, q).passed, q.id).toBeLessThan(q.tests.length)
    }
  })
  it("proctors the final assessment", () => {
    expect(findAssessment(PROGRAM.certification.finalAssessmentId)?.proctoring).toEqual({ camera: true, fullscreen: true })
  })
  it("proctors every weekly assessment", () => {
    for (const a of ASSESSMENTS) expect(a.proctoring, a.id).toEqual({ camera: true, fullscreen: true })
  })
})

describe("daily practicals", () => {
  it("gives every week one practical per working day, with unique ids", () => {
    for (const w of weeks) {
      expect(w.practicals.map((p) => p.day), w.id).toEqual([1, 2, 3, 4, 5])
      for (const p of w.practicals) {
        expect(p.title.trim(), p.id).not.toBe("")
        expect(p.task.trim(), p.id).not.toBe("")
        expect(p.minutes, p.id).toBeGreaterThan(0)
      }
    }
    const ids = weeks.flatMap((w) => w.practicals.map((p) => p.id))
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe("client stories", () => {
  it("are complete requests tied to a curriculum week and a framework area", () => {
    expect(STORIES.length).toBeGreaterThan(0)
    expect(new Set(STORIES.map((s) => s.id)).size).toBe(STORIES.length)
    for (const s of STORIES) {
      expect(weeks.some((w) => w.number === s.week), s.id).toBe(true)
      expect(["scripting", "admin", "capstone"], s.id).toContain(s.area)
      expect(["feature", "defect", "enhancement"], s.id).toContain(s.kind)
      expect(["starter", "intermediate", "advanced"], s.id).toContain(s.difficulty)
      expect(s.narrative.trim().length, s.id).toBeGreaterThan(40)
      expect(s.acceptance.length, s.id).toBeGreaterThan(0)
      expect(s.estimatedHours, s.id).toBeGreaterThan(0)
    }
  })
})

describe("intake", () => {
  it("screens on three dimensions weighted to 100, and sizes cohorts as the deck does", () => {
    expect(PROGRAM.intake.screening.map((d) => d.id).sort()).toEqual(["aptitude", "communication", "javascript"])
    expect(PROGRAM.intake.screening.reduce((n, d) => n + d.weight, 0)).toBe(100)
    expect(PROGRAM.intake.degrees).toEqual(["B.E.", "B.Tech", "MCA"])
    expect(PROGRAM.intake.cohortSize).toEqual({ min: 10, max: 15 })
    expect(PROGRAM.intake.recruitmentBufferPercent).toBe(15)
  })
})

describe("simulated criteria", () => {
  const sim = criteria as unknown as {
    assignments: Record<string, { criteria: { id: string; dimension: string; points: number; checks: { id: string }[] }[] }>
  }
  it("covers each API assessment with functional and quality criteria", () => {
    for (const a of SIM_ASSIGNMENTS) {
      const cs = sim.assignments[a].criteria
      expect(cs.some((c) => c.dimension === "functional"), a).toBe(true)
      expect(cs.some((c) => c.dimension === "quality"), a).toBe(true)
      for (const c of cs) {
        expect(c.points).toBeGreaterThan(0)
        expect(c.checks.length).toBeGreaterThan(0)
      }
    }
  })
  it("uses unique criterion and check ids across assessments (so `all` can merge them)", () => {
    const cs = SIM_ASSIGNMENTS.flatMap((a) => sim.assignments[a].criteria)
    expect(new Set(cs.map((c) => c.id)).size).toBe(cs.length)
    const ks = cs.flatMap((c) => c.checks.map((k) => k.id))
    expect(new Set(ks).size).toBe(ks.length)
  })
})

describe("videos play inside the Workbench", () => {
  const yt = "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1&playsinline=1"

  it("plays YouTube links in privacy-enhanced mode, with a thumbnail", () => {
    for (const url of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://youtu.be/dQw4w9WgXcQ",
      "https://youtube.com/shorts/dQw4w9WgXcQ",
      "https://www.youtube.com/embed/dQw4w9WgXcQ",
    ]) {
      expect(resolveMedia(url), url).toMatchObject({ provider: "youtube", render: "iframe", src: yt, video: true })
    }
    expect(resolveMedia("https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=1m30s")?.src).toBe(`${yt}&start=90`)
    expect(resolveMedia("https://www.youtube.com/playlist?list=PLabc_123")?.src).toContain("embed/videoseries?list=PLabc_123")
    expect(thumbnailFor("https://youtu.be/dQw4w9WgXcQ")).toBe("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg")
  })

  it("plays Vimeo, Loom, Google Drive, Microsoft embed links and video files", () => {
    expect(resolveMedia("https://vimeo.com/123456789")?.src).toBe("https://player.vimeo.com/video/123456789")
    expect(resolveMedia("https://vimeo.com/123456789/abcdef12")?.src).toBe("https://player.vimeo.com/video/123456789?h=abcdef12")
    expect(resolveMedia("https://www.loom.com/share/0123456789abcdef0123456789abcdef")?.src).toBe(
      "https://www.loom.com/embed/0123456789abcdef0123456789abcdef",
    )
    expect(resolveMedia("https://drive.google.com/file/d/AbC123_x/view?usp=sharing")).toMatchObject({
      src: "https://drive.google.com/file/d/AbC123_x/preview",
      thumbnail: "https://drive.google.com/thumbnail?id=AbC123_x&sz=w640",
    })
    expect(resolveMedia("https://contoso.sharepoint.com/sites/academy/_layouts/15/embed.aspx?UniqueId=abc")?.provider).toBe("microsoft")
    expect(resolveMedia("https://cdn.example.com/lessons/intro.mp4")).toMatchObject({ render: "video", video: true })
  })

  it("shows Google Docs and Slides in-app as readings, not videos", () => {
    expect(resolveMedia("https://docs.google.com/document/d/abc/edit")).toMatchObject({ src: "https://docs.google.com/document/d/abc/preview", video: false })
    expect(resolveMedia("https://docs.google.com/presentation/d/abc/edit")?.src).toBe("https://docs.google.com/presentation/d/abc/embed")
  })

  it("never treats searches, channels or ordinary pages as playable", () => {
    expect(resolveMedia("https://www.youtube.com/results?search_query=servicenow")).toBeNull()
    expect(resolveMedia("https://www.youtube.com/@SomeChannel")).toBeNull()
    expect(resolveMedia("https://docs.servicenow.com/")).toBeNull()
    expect(resolveMedia("javascript:alert(1)")).toBeNull()
    expect(resolveMedia("not a url")).toBeNull()
  })

  it("refuses a video link that would send the trainee outside; readings may open outside", () => {
    expect(checkLink("video", "https://www.youtube.com/results?search_query=x")).toMatchObject({ ok: false })
    expect(checkLink("video", "https://youtu.be/dQw4w9WgXcQ")).toMatchObject({ ok: true, inApp: true })
    expect(checkLink("reading", "https://docs.servicenow.com/")).toMatchObject({ ok: true, inApp: false })
    expect(checkLink("reading", "javascript:alert(1)").ok).toBe(false)
    expect(checkLink("video", "")).toMatchObject({ ok: true })
  })

  it("every video in the curriculum plays inside the Workbench", () => {
    for (const w of weeks) {
      for (const l of w.lessons.filter((x) => x.kind === "video" && x.url.trim())) {
        expect(isPlayableVideo(l.url), `${l.id} ${l.url}`).toBe(true)
      }
      for (const r of w.resources.filter((x) => x.kind === "video")) {
        expect(isPlayableVideo(r.url), `${r.id} ${r.url}`).toBe(true)
        expect(thumbnailFor(r.url, r.thumbnail), `${r.id} has no thumbnail`).not.toBeNull()
      }
    }
  })

  it("gives every week at least one further-learning video", () => {
    for (const w of weeks) expect(w.resources.some((r) => r.kind === "video"), w.id).toBe(true)
  })
})

describe("trainer link overrides", () => {
  it("replace a lesson's link and add resources without touching the declaration", () => {
    const lesson = weeks[0].lessons[0]
    const c = applyOverrides(BASE_CURRICULUM, {
      lessonUrls: { [lesson.id]: "https://youtu.be/dQw4w9WgXcQ" },
      extraResources: { [weeks[0].id]: [{ id: "x1", title: "Extra", url: "https://example.com", source: "Other", kind: "article" }] },
    })
    expect(c.weeks[0].lessons[0].url).toBe("https://youtu.be/dQw4w9WgXcQ")
    expect(c.weeks[0].resources.at(-1)?.id).toBe("x1")
    expect(BASE_CURRICULUM.weeks[0].lessons[0].url).toBe(lesson.url)
  })
})

describe("reading and theory content", () => {
  const lessons = weeks.flatMap((w) => w.lessons)

  it("gives every reading and worked-example lesson its notes (or a document link)", () => {
    for (const l of lessons.filter((x) => x.kind !== "video")) {
      expect(findReading(l.id) !== undefined || l.url.trim() !== "", `${l.id} ${l.title} has no content`).toBe(true)
    }
  })

  it("attaches each reading to a reading or worked-example lesson, once", () => {
    const ids = READINGS.map((r) => r.lessonId)
    expect(new Set(ids).size).toBe(ids.length)
    for (const r of READINGS) {
      const l = lessons.find((x) => x.id === r.lessonId)
      expect(l, r.lessonId).toBeDefined()
      expect(l!.kind, r.lessonId).not.toBe("video")
    }
  })

  it("is complete: sections, key terms, takeaways and a self-check", () => {
    for (const r of READINGS) {
      expect(r.intro.length, r.lessonId).toBeGreaterThan(40)
      expect(r.sections.length, r.lessonId).toBeGreaterThanOrEqual(2)
      expect(new Set(r.sections.map((s) => s.id)).size, r.lessonId).toBe(r.sections.length)
      expect(r.keyTerms.length, r.lessonId).toBeGreaterThanOrEqual(3)
      expect(r.takeaways.length, r.lessonId).toBeGreaterThanOrEqual(3)
      expect(r.selfCheck.length, r.lessonId).toBeGreaterThanOrEqual(2)
      const minutes = readingMinutes(r)
      expect(minutes, r.lessonId).toBeGreaterThanOrEqual(1)
      expect(minutes, r.lessonId).toBeLessThanOrEqual(20)
    }
  })

  it("uses only known block types, consistent tables and balanced inline marks", () => {
    const texts: string[] = []
    for (const r of READINGS) {
      texts.push(r.intro, ...r.takeaways, ...r.selfCheck.flatMap((q) => [q.question, q.answer]))
      for (const s of r.sections) {
        expect(s.blocks.length, `${r.lessonId}/${s.id}`).toBeGreaterThan(0)
        for (const b of s.blocks) {
          expect(["p", "list", "code", "callout", "table", "steps"], `${r.lessonId}/${s.id}`).toContain(b.type)
          if (b.type === "p") texts.push(b.text)
          if (b.type === "list") {
            expect(b.items.length).toBeGreaterThan(0)
            texts.push(...b.items)
          }
          if (b.type === "code") expect(b.code.trim().length, `${r.lessonId}/${s.id}`).toBeGreaterThan(0)
          if (b.type === "callout") texts.push(b.text)
          if (b.type === "table") {
            for (const row of b.rows) expect(row.length, `${r.lessonId}/${s.id} table row`).toBe(b.headers.length)
            texts.push(...b.rows.flat())
          }
          if (b.type === "steps") texts.push(...b.items.map((i) => i.text))
        }
      }
    }
    for (const t of texts) {
      expect((t.match(/`/g) ?? []).length % 2, `unbalanced backticks: ${t}`).toBe(0)
      expect((t.match(/\*\*/g) ?? []).length % 2, `unbalanced bold: ${t}`).toBe(0)
      expect(/<[a-z]/i.test(t.replace(/`[^`]*`/g, "")), `raw HTML in text: ${t}`).toBe(false)
    }
  })

  it("describes every documentation and forum link", () => {
    for (const w of weeks) {
      for (const r of w.resources.filter((x) => x.kind !== "video")) {
        expect(r.description?.trim().length ?? 0, `${r.id} ${r.title}`).toBeGreaterThan(20)
      }
    }
  })

  it("points further-learning documentation at specific pages, not a site's home page", () => {
    for (const w of weeks) {
      for (const r of w.resources.filter((x) => x.kind === "article")) {
        const u = new URL(r.url)
        expect(u.pathname.length + u.hash.length, `${r.id} ${r.url}`).toBeGreaterThan(1)
      }
    }
  })
})

describe("no leftovers from the healthcare (Praxis) template", () => {
  it("names Praxis and the claims domain nowhere in the app's source, page or package", () => {
    const files: string[] = [join(process.cwd(), "index.html"), join(process.cwd(), "package.json")]
    const walk = (dir: string) => {
      for (const f of readdirSync(dir)) {
        const p = join(dir, f)
        if (statSync(p).isDirectory()) {
          if (f !== "__tests__") walk(p)
        } else if (/\.(tsx?|css|json)$/.test(p)) files.push(p)
      }
    }
    walk(join(process.cwd(), "src"))
    for (const f of files) {
      const text = readFileSync(f, "utf8")
      expect(/praxis|adjudicat|payer|reject[- ]code|docx/i.test(text), f).toBe(false)
    }
  })
})

describe("content is data, not code", () => {
  const files: string[] = []
  const walk = (dir: string) => {
    for (const f of readdirSync(dir)) {
      const p = join(dir, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (p.endsWith(".tsx")) files.push(p)
    }
  }
  walk(join(process.cwd(), "src", "features"))
  const source = files.map((f) => readFileSync(f, "utf8")).join("\n")

  it("writes no week title, lab title, lesson title or question into a screen", () => {
    const literals = [
      ...weeks.map((w) => w.title),
      ...weeks.flatMap((w) => w.labs.map((l) => l.title)),
      ...weeks.flatMap((w) => w.lessons.map((l) => l.title)),
      ...ASSESSMENTS.flatMap((a) => a.questions.map((q) => q.text)),
      ...READINGS.flatMap((r) => r.sections.map((s) => s.heading)),
    ]
    for (const lit of literals) expect(source.includes(`"${lit}"`) || source.includes(`>${lit}<`), lit).toBe(false)
  })
})
