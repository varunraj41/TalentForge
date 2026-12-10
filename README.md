# Hyreo TalentForge

**Hyreo TalentForge** is the ServiceNow talent development platform for Hyreo Talent Cloud for ServiceNow: a 12-week academy where candidates are screened and placed in cohorts, trainees learn the theory, practise daily, build labs and client stories on their own ServiceNow developer instance, attend live sessions, take weekly assessments (with coding questions, and a proctored final), and are scored for certification.

**This is a frontend-only build.** Data stays in the browser. Lab validation runs **live** against one connected ServiceNow instance through the dev server's proxy (see "Live validation"), and is simulated, with the same request and response shapes, for every other instance. The backend comes next (see "What is not built yet").

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # 157 tests: content integrity, in-app video rules, Validation API rules and the live API adapter,
                   # the daily timetable, exercise validation, assessments and coding questions, scoring, intake,
                   # attendance, client stories, program settings, script coach, demo seed
npm run build      # tsc -b && vite build
npm run lint
```

Sign in as **Admin**, **Trainee** or **Trainer**; there are no passwords. The client view is built but hidden from sign-in for now. A first visit seeds four demo cohorts: Cohort 06 has finished the 12 weeks, Cohort 07 is in week 4, **Cohort 08 starts today** (the day of the demo, so everyone is on week 1, day 1), and Cohort 09 starts in five weeks with its intake under way. Cohort 08 moves to the current day on the first visit of each new day, and its trainees' work is cleared, so a new joiner always starts fresh; the other cohorts keep their dates until **Reset demo data**. It also seeds candidates, trainers, a live session every working day of every week, attendance, and client-story work. Use **Reset demo data** in the account menu to start over.

### Demo flow

1. Sign in as **Trainee** and pick a demo trainee:
   - **New joiner** (the default, Aryan Malhotra): week 1, *Platform, ITIL & ITSM*, starts today. Nothing is done yet and no instance is registered; registering the developer instance is part of day 1.
   - **Mid-program** (Riya Sen): week 4 of Cohort 07. Earlier weeks are complete, this week is done up to yesterday, and a demo instance is registered.
2. **Today** opens: the date, overall status (weeks completed, this week's progress, readiness, attendance), the week's days with today highlighted, and today's plan hour by hour.
3. Work the plan: watch or read the day's lesson, then open the practice exercise, answer its question if it has one, and **Validate**. The realistic demo outcome sometimes misses a check on a first attempt; validate again and it passes.
4. Join the live session (the button opens 15 minutes before 14:00), open the week for its schedule and course materials, and see **Progress** for the scorecard, validation runs, client stories and attendance.
5. Sign in as **Trainer** (cohort, schedule, reviews, learning plan) and **Admin** (academy, candidates, cohort progress, settings) for the other side.

## The training day

Every working day follows the timetable in `src/content/program.json`:

| Time | Block | What it holds |
|---|---|---|
| 09:00–11:00 | Self-paced learning | The day's lesson (one a day from day 1); a day without one is for revision and additional resources |
| 11:00–13:00 | Hands-on lab | The day's practice exercise, validated on the trainee's instance, and the week's lab (labs share days 2 to 5) |
| 13:00–14:00 | Lunch break | |
| 14:00–16:00 | Live session | The cohort's scheduled session for that date, at its own time: kickoff, guided build, lab clinic, communication workshop, then an expert AMA or the weekly review |
| 16:15–17:00 | Weekly assessment | Day 5, when the week has one |

`src/domain/schedule.ts` lays a week's content onto this timetable; change the timetable and every plan follows. A cohort may start on any date: its week N is the seven days from start + 7(N − 1), and "day 1" to "day 5" are the working days (Monday to Friday) in them. A cohort that starts on a Monday gets Monday to Friday; one that starts on a Thursday gets Thursday, Friday, Monday, Tuesday, Wednesday. **Practice exercises are validated**, not ticked: each has instance checks, a written question, or both (`src/domain/practice.ts`). The written answer is checked here; the instance checks are simulated, with the same demo outcome setting as lab runs, until the Validation API offers exercise checks.

Video lessons without a Hyreo recording yet play the week's matching recommended video, labelled as a stand-in, until a link is added in **Content links**.

## What each role gets

| Role | Screens |
|---|---|
| Admin | Menu: **Academy** (cohorts and trainers), **Candidates**, **Cohort progress** (trainees, validation runs, schedule, lab reviews, client stories), **Learning plan**, **Settings**. **Academy** overview: every cohort's status, fill, readiness and attendance, plus what needs attention. **Cohorts**: create and edit (dates, location, trainers, 10–15 seats, with the 15% recruitment buffer shown). **Candidates**: the intake pipeline (applied, screened, selected, onboarded, not selected); each candidate has education, screening scores with a weighted score and recommendation, cohort allocation that respects places left, and **Onboard as trainee**. **Trainers** directory. **Program settings**: area weights, certification mark, lab blend, at-risk and attendance thresholds, intake rules. The admin also sees every trainer screen, for any cohort |
| Trainee | Menu: **Today**, **Learning plan**, **Progress**. **Today**: overall status, the week's days with today highlighted, today's plan hour by hour with the block in progress marked Now, and validated practice exercises. **Learning plan**: the 12 weeks with their dates, the current week highlighted; each week has its day-by-day schedule (live sessions included) and its course materials (Lessons, Additional resources, Practice exercises, Labs, Assessment); lab page with **Validate my work**, the run report and a **script coach**. **Progress**: scorecard, validation runs (with a full report per run), client stories to work and submit, and attendance; once certified, a printable **certificate** |
| Trainer | Menu: **Cohort**, **Schedule**, **Reviews**, **Learning plan** (tabs inside each lead to the rest). Cohort table (readiness, at-risk, attendance, pending reviews); trainee detail (scorecard, client stories, recent attendance, intake record, communication and capstone scores, review decisions); lab review queue; **Validation** dashboard (live connection health, cohort pass rate, a trainee × lab matrix, the criteria that keep failing, recent runs, and every run on the connected instance, openable by id or review link); **Schedule & attendance** (schedule classes, AMAs, workshops and ceremonies; mark present, late, absent or excused); **Client stories** (library, write your own, assign to a cohort or one trainee, review submissions); **Content links** |
| Client (hidden from sign-in) | Ready-to-deploy (certified) associates with area scores; associates still in training; scorecard per associate. Client deployment and handover are **on hold** |

## Where things live

```
public/brand/                       the TalentForge logo (full lockup), the "F" mark, and the browser icons cut from it
src/content/program.json            product name, the five certification areas and weights (30/25/20/15/10), pass mark,
                                    attendance target, intake rules, and the daily timetable
src/content/curriculum.json         12 weeks: objectives, lessons (online URLs), additional resources, daily practice
                                    exercises (with their validation checks and questions), labs
src/content/assessments.json        weekly assessments + the final (multiple-choice and coding questions, time, attempts, proctoring)
src/content/stories.json            the client-story library (fictional clients): request, acceptance criteria, hints, week, area
src/content/readings.json           theory notes for the 23 reading and worked-example lessons (typed blocks)
src/content/simulated-criteria.json simulation-only rubric used by the mock Validation API
src/domain/                         pure logic: content, daily schedule, exercise validation, assessment engine, code grading,
                                    scoring/readiness, intake, attendance, client stories, program settings, script coach,
                                    validation client
src/domain/validation/live.ts       the live API's answers mapped onto TalentForge's report model
src/domain/validation/digest.ts     a run in a few numbers, for dashboards and for scoring once a report is evicted
src/lib/                            browser storage, services the screens call, code runner (Web Worker), demo seed
src/lib/liveValidation.ts           the live client (through the proxy) and the report cache
src/features/                       screens by role (today, admin, trainee, lab, validation, assessment, scorecard, sessions,
                                    stories, coach, certificate, trainer, client)
vite.config.ts                      the /sn-api proxy that holds the instance credentials
```

Content is data: no week, lesson, lab or question is written into a screen, and a test enforces this. To add your material, either:

- use **Content links** (trainer view), then **Copy changes as JSON** and paste the links into `curriculum.json`; or
- edit `curriculum.json` directly (`lessons[].url`, optional `lessons[].thumbnail`).

**Videos always play inside TalentForge** on its own watch page (`/weeks/:weekId/watch/:itemId`), with thumbnails, a playlist for the week, and **Mark as done**. Supported video links (`src/domain/media.ts`):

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

Two clients implement it. `LiveValidationClient` (`src/lib/liveValidation.ts`) calls the real API on the connected instance. `MockValidationClient` simulates runs for any other instance; on the lab page, **Simulation (demo only)** forces a pass, a fail, an incomplete run, a runner error or a 401. Every run records which one ran it (`source: "live" | "simulated"`), and screens mark live runs.

### Live validation

1. Put the instance and its API account in `.env.local` at the repository root. The file is git-ignored (`*.local`); never commit it.

   ```
   SN_INSTANCE_URL=https://<instance>.service-now.com
   SN_USERNAME=<api user>
   SN_PASSWORD='<password>'    # single quotes if it contains $
   ```

2. Restart `npm run dev` (or `npm run preview`). The trainer's **Validation** page shows **Connected**, the response time and the instance's recent runs.

How it is wired: the browser calls `/sn-api/runs…` on TalentForge's own origin. The Vite server forwards it to `/api/now/training_validation/runs…` on the instance and adds Basic auth there, so **the password never reaches the browser or the bundle**. Only the instance address and user name are compiled in, to label the screens. The proxy allows only `GET`/`POST` on `runs` and `runs/<32-hex id>`. It also requires the app's own header (`X-Workbench`) from a same-origin page, strips cookies on the way in, and strips `set-cookie`/`www-authenticate` on the way out. Anything else gets a 404 and never reaches the instance.

The proxy exists only in `vite dev` and `vite preview`. A build made while `.env.local` is present expects the proxy. For a static deployment, build without the `SN_*` settings and every run is simulated. In production this job belongs to the backend, with each trainee's instance credentials.

A trainee's runs go live when the instance registered on their dashboard is the connected one. Otherwise they are simulated.

### End to end

1. **Register the instance** (trainee, on the dashboard or any lab). **Use it** fills in the connected instance.
2. **Build the lab** on the instance, following the brief and its checklist.
3. **Validate my work** sends `POST /runs` with `assignment`, `mode` and a request key `<trainee>:<lab>:<mode>:<attempt>:<install>`. The install suffix keeps keys unique after **Reset demo data**, so an old run is never recovered by mistake.
4. The lab page **polls** `GET /runs/{id}` every 5 seconds while the run is queued, running or waiting on ATF, and shows the stages as they finish.
5. **Read the report** (`/validation/runs/:runId`): functional and quality scores, the check outcome bar, the ATF summary, a card per assessment, and **Criteria and evidence**. Filter it by failed, not evaluated or passed, by dimension, or by search. Each check shows expected against actual, how it was checked, and links to the records on the instance. **Open in ServiceNow** opens the instance's own review page.
6. **Pass**: the best passing run completes the lab on the scorecard (75% functional + 25% quality). `error` and `incomplete` never count against the trainee.
7. **Trainer view** (`/trainer/validation`): the cohort's standing per lab, the criteria that keep failing (from each trainee's latest counted run), recent runs, and every recent run on the instance, including runs started from the instance's own dashboard. Paste a run id or review link to open any run.

Reports are cached in the browser. The 8 most recent live reports are kept whole. Every run keeps a digest (scores, counts, failed criteria), so scores and dashboards still work once a full report is evicted, and the run page fetches it again when opened. Times from the API are UTC and shown in local time.

## Assessments: coding and proctoring

A question can be multiple choice or **coding**: the trainee writes a JavaScript function in the browser, runs it against the visible examples, and submits it to be graded against every test. Points are in proportion to tests passed; the question counts as correct only when all pass. Code runs in a Web Worker with a time limit, so a runaway loop cannot freeze the page. Reference answers live in the test suite, not in the content the browser loads.

The **final assessment is proctored**: the trainee turns on their camera before starting (a live self-view stays in the corner and **nothing is recorded or uploaded**), and the sitting runs in full screen. Leaving the window, leaving full screen and the camera going off are counted as integrity notes that trainers see on the result. They are never scored. This is browser-level proctoring, not a proctoring service.

## Script coach

The lab and client-story pages have a **script coach**: paste a ServiceNow script and it flags common review findings (`current.update()` in a business rule, queries in loops, unfiltered queries, pushing GlideElements, hard-coded sys_ids, `gs.log`, synchronous GlideAjax, `eval`, DOM access, empty catches, `deleteMultiple()` without conditions, and more), with line numbers. It is **rule-based** today (`src/domain/coach.ts`) behind a `CoachClient` interface (`src/lib/coach.ts`) that an AI service can implement later.

## Assumptions to confirm

- Certification mark **70**. The deck gives the weights but no threshold.
- An automated lab's score is **75% functional + 25% quality**, from the best passing run.
- A trainee is **at risk** when readiness is below the mark, an assessment has no attempts left, or they are **2+ weeks** behind.
- A weekly assessment opens once that week's lessons are marked done. Weekly assessments allow 2 attempts; the final allows 1.
- Each trainee uses their **own developer instance (PDI)**, registered on the dashboard.
- Screening weights **aptitude 40%, JavaScript 40%, communication 20%**; **60** or more is recommended, 55–59 is borderline. The deck names the dimensions but no weights or mark.
- Cohorts are **10–15** seats, and recruitment aims **15%** above the seats (from the deck).
- Attendance target **80%**. Attendance is shown and flagged; it does **not** enter readiness. Late counts as attended; excused is left out.
- Client stories and practice exercises are practice evidence. Validated exercises count toward completing a week; stories do **not** enter readiness.
- The training day runs **09:00–11:00 learning, 11:00–13:00 hands-on lab, 13:00–14:00 lunch, 14:00–16:00 live session**, with the weekly assessment at 16:15 on day 5 of the week (Friday for a cohort that starts on a Monday). Times are local to each trainee.
- A written answer to a practice exercise counts when it has at least **8 words**; trainers do not review it yet.
- Admins can change the weights, marks and thresholds in **Program settings**; the changes apply to every cohort at once.

## What is not built yet

- **Client deployment and handover** (on hold): client requests, matching associates to roles, handover and post-placement follow-up.
- Backend and database (the summary proposes Node and MySQL); real sign-in; email and calendar invitations.
- Per-instance credentials. Live validation reaches one instance, the one in `.env.local`, through the dev server. A deployed build needs the backend to hold each trainee's credentials and proxy the API.
- An AI code coach and AI-led candidate screening (screening scores are entered by hand; the coach is rule-based).
- Recorded or service-based proctoring.
- Capstone peer-review workflow.
- Exercise checks against a real instance: the Validation API covers the five lab assessments only, so exercise instance checks are simulated.
