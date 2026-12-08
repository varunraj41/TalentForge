# Hyreo ServiceNow Workbench

Training platform for **Hyreo Talent Cloud for ServiceNow**: a 12-week academy where trainees learn the theory, build labs on their own ServiceNow developer instance, take weekly assessments, and are scored for certification.

**This is a frontend-only build.** Data stays in the browser, and lab validation is simulated with the same request and response shapes as the Training Validation API. The backend comes next (see "What is not built yet").

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 82 tests: content integrity, reading content, in-app video rules, Validation API rules, assessments, scoring, demo seed
npm run build      # tsc -b && vite build
npm run lint
```

Sign in as **Trainee**, **Trainer** or **Client**; there are no passwords. A first visit seeds two demo cohorts for the client *Northwind IT Services*: Cohort 06 has finished the 12 weeks, and Cohort 07 is in week 4. Use **Reset demo data** in the account menu to start over.

## What each role gets

| Role | Screens |
|---|---|
| Trainee | Dashboard with an up-next item; 12-week curriculum; each week has Learn (lesson thumbnails that open the in-app player), Further learning (curated videos played in-app, plus docs and forums), Labs and Assessment; lab page with **Validate my work** and the full run report; my scorecard |
| Trainer | Cohort table (readiness, at-risk, pending reviews); trainee detail (scorecard, communication and capstone scores, review decisions); lab review queue; **Content links**, where you attach your theory notes and video links to each lesson (with thumbnail preview) and add public videos or links per week |
| Client | Ready-to-deploy (certified) associates with area scores; associates still in training; scorecard per associate |

## Where things live

```
src/content/program.json            product name, the five certification areas and weights (30/25/20/15/10), pass mark
src/content/curriculum.json         12 weeks: objectives, lessons (online URLs), further-learning links, labs
src/content/assessments.json        weekly assessments + the final (questions, answer keys, time, attempts)
src/content/readings.json           theory notes for the 23 reading and worked-example lessons (typed blocks)
src/content/simulated-criteria.json simulation-only rubric used by the mock Validation API
src/domain/                         pure logic: content, assessment engine, scoring/readiness, validation client
src/lib/                            browser storage, services the screens call, demo seed
src/features/                       screens by role (trainee, lab, assessment, scorecard, trainer, client)
```

Content is data: no week, lesson, lab or question is written into a screen, and a test enforces this. To add your material, either:

- use **Content links** (trainer view), then **Copy changes as JSON** and paste the links into `curriculum.json`; or
- edit `curriculum.json` directly (`lessons[].url`, optional `lessons[].thumbnail`).

**Videos always play inside the Workbench** on its own watch page (`/weeks/:weekId/watch/:itemId`), with thumbnails, a playlist for the week, and **Mark as done**. Supported video links (`src/domain/media.ts`):

| Source | Link | Thumbnail |
|---|---|---|
| YouTube | watch, youtu.be, shorts, embed, playlist (played via youtube-nocookie.com) | automatic |
| Google Drive | `drive.google.com/file/d/…` (shared with "anyone with the link") | automatic |
| Vimeo, Loom | public or unlisted share links | set a custom thumbnail |
| Microsoft Stream / SharePoint / OneDrive | the **embed** link | set a custom thumbnail |
| Your own hosting | direct `.mp4` / `.webm` file | set a custom thumbnail |

**Theory, readings and worked examples** open in the in-app reader (`/weeks/:weekId/read/:lessonId`). Each has sections, code examples with Copy, tips and warnings, tables, key terms, key takeaways and a self-check, plus a contents sidebar and reading progress. The notes live in `src/content/readings.json`; if a trainer adds a document link to a reading lesson (for example a Google Doc), it appears above the notes, embedded where possible. Further-learning documentation links are specific ServiceNow Docs / ServiceNow University pages with a one-line description each, checked to exist.

A video link that cannot play in-app (a YouTube search, a channel page, an LMS page) is refused by the Content links screen, and a test fails if one is put in `curriculum.json`. Readings can also be Google Docs or Slides, which open in-app; other web pages, documentation and forums open in a new tab.

## Validation

Labs call a `ValidationClient` (`src/domain/validation/types.ts`) that follows the integration guide:

- `POST /runs` returns 202. Reusing a request key with the same scope recovers that run; reusing it with a different scope returns 409. Only one full run is allowed per instance at a time.
- `GET /runs/{id}` is polled until the state is `passed`, `failed`, `error` or `incomplete`. Scores stay `null` until the evidence is enough to decide them.
- Only `passed` completes a lab. `error` and `incomplete` do not count as failed attempts.
- Request keys look like `<trainee>:<lab>:<mode>:<attempt>`.

Today `MockValidationClient` simulates runs. On the lab page, **Simulation (demo only)** forces a pass, a fail, an incomplete run, a runner error or a 401. To go live, implement `ValidationClient` against a **backend** that holds each instance's credentials. The browser must never send Basic auth to ServiceNow.

## Assumptions to confirm

- Certification mark **70**. The deck gives the weights but no threshold.
- An automated lab's score is **75% functional + 25% quality**, from the best passing run.
- A trainee is **at risk** when readiness is below the mark, an assessment has no attempts left, or they are **2+ weeks** behind.
- A weekly assessment opens once that week's lessons are marked done. Weekly assessments allow 2 attempts; the final allows 1.
- Each trainee uses their **own developer instance (PDI)**, registered on the dashboard.

## What is not built yet

Backend and database; real sign-in; per-instance credentials and the live Validation API; camera proctoring; AI code coach; cohort management and scheduling; capstone peer-review workflow; certificates.
