/**
 * Routes, by role.
 *
 *   /login
 *   admin     /admin  /admin/cohorts/new  /admin/cohorts/:cohortId  /admin/candidates  /admin/candidates/new
 *             /admin/candidates/:candidateId  /admin/trainers  /admin/program
 *             (+ every trainer screen, to see and act on any cohort)
 *   trainee   /home  /curriculum  /weeks/:weekId  /weeks/:weekId/watch/:itemId  /weeks/:weekId/read/:lessonId
 *             /labs/:labId  /scorecard  /stories  /stories/:storyId  /schedule  /validation
 *   trainer   /trainer  /trainer/trainees/:traineeId  /trainer/reviews  /trainer/content  /trainer/sessions
 *             /trainer/stories  /trainer/stories/new  /trainer/stories/:storyId  /trainer/validation
 *             (+ /curriculum and /weeks/:weekId to preview what trainees see)
 *   learners  /validation/runs/:runId (a trainee sees only their own runs; staff see any,
 *             including runs on the connected instance that the Workbench did not start)
 *   client    /client  /client/associates/:traineeId
 *   sitting   /assessments/:assessmentId  /assessments/:assessmentId/result/:sittingId
 *   anyone    /certificate/:traineeId (the trainee themself, trainers and admins)
 *
 * A sitting is outside the shell on purpose: there is nowhere to wander off to.
 * The certificate is outside it so it prints on its own.
 */
import type { ReactElement } from "react"
import { Navigate, Route, Routes } from "react-router-dom"
import { AppShell } from "./AppShell"
import { LoginPage } from "@/features/auth/LoginPage"
import { HomePage } from "@/features/trainee/HomePage"
import { CurriculumPage } from "@/features/trainee/CurriculumPage"
import { WeekPage } from "@/features/trainee/WeekPage"
import { WatchPage } from "@/features/trainee/WatchPage"
import { ReaderPage } from "@/features/trainee/ReaderPage"
import { LabPage } from "@/features/lab/LabPage"
import { MyScorecardPage } from "@/features/scorecard/MyScorecardPage"
import { SittingPage } from "@/features/assessment/SittingPage"
import { SittingResultPage } from "@/features/assessment/SittingResultPage"
import { CohortPage } from "@/features/trainer/CohortPage"
import { TraineePage } from "@/features/trainer/TraineePage"
import { ReviewsPage } from "@/features/trainer/ReviewsPage"
import { ContentPage } from "@/features/trainer/ContentPage"
import { ClientPage } from "@/features/client/ClientPage"
import { AssociatePage } from "@/features/client/AssociatePage"
import { SchedulePage } from "@/features/sessions/SchedulePage"
import { TrainerSessionsPage } from "@/features/sessions/TrainerSessionsPage"
import { MyStoriesPage } from "@/features/stories/MyStoriesPage"
import { StoryPage } from "@/features/stories/StoryPage"
import { TrainerStoriesPage } from "@/features/stories/TrainerStoriesPage"
import { StoryEditorPage } from "@/features/stories/StoryEditorPage"
import { AcademyPage } from "@/features/admin/AcademyPage"
import { CohortEditPage } from "@/features/admin/CohortEditPage"
import { CandidatesPage } from "@/features/admin/CandidatesPage"
import { CandidatePage } from "@/features/admin/CandidatePage"
import { TrainersPage } from "@/features/admin/TrainersPage"
import { ProgramPage } from "@/features/admin/ProgramPage"
import { CertificatePage } from "@/features/certificate/CertificatePage"
import { MyValidationPage } from "@/features/validation/MyValidationPage"
import { RunPage } from "@/features/validation/RunPage"
import { TrainerValidationPage } from "@/features/validation/TrainerValidationPage"
import { getSession } from "@/lib/workbench"
import type { Role } from "@/domain/records"
import { homeFor } from "./homeFor"

function RequireSession({ children, roles }: { children: ReactElement; roles?: Role[] }) {
  const session = getSession()
  if (!session) return <Navigate to="/login" replace />
  if (roles && !roles.includes(session.role)) return <Navigate to={homeFor(session.role)} replace />
  return children
}

const STAFF: Role[] = ["trainer", "admin"]
const LEARN: Role[] = ["trainee", "trainer", "admin"]

function RoleHome() {
  const session = getSession()
  return <Navigate to={session ? homeFor(session.role) : "/login"} replace />
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        path="/assessments/:assessmentId"
        element={
          <RequireSession roles={["trainee"]}>
            <SittingPage />
          </RequireSession>
        }
      />
      <Route
        path="/assessments/:assessmentId/result/:sittingId"
        element={
          <RequireSession roles={LEARN}>
            <SittingResultPage />
          </RequireSession>
        }
      />

      <Route path="/certificate/:traineeId" element={<CertificatePage />} />

      <Route
        element={
          <RequireSession>
            <AppShell />
          </RequireSession>
        }
      >
        <Route path="/home" element={<RequireSession roles={["trainee"]}><HomePage /></RequireSession>} />
        <Route path="/curriculum" element={<RequireSession roles={LEARN}><CurriculumPage /></RequireSession>} />
        <Route path="/weeks/:weekId" element={<RequireSession roles={LEARN}><WeekPage /></RequireSession>} />
        <Route path="/weeks/:weekId/watch/:itemId" element={<RequireSession roles={LEARN}><WatchPage /></RequireSession>} />
        <Route path="/weeks/:weekId/read/:lessonId" element={<RequireSession roles={LEARN}><ReaderPage /></RequireSession>} />
        <Route path="/labs/:labId" element={<RequireSession roles={["trainee"]}><LabPage /></RequireSession>} />
        <Route path="/scorecard" element={<RequireSession roles={["trainee"]}><MyScorecardPage /></RequireSession>} />
        <Route path="/stories" element={<RequireSession roles={["trainee"]}><MyStoriesPage /></RequireSession>} />
        <Route path="/stories/:storyId" element={<RequireSession roles={["trainee"]}><StoryPage /></RequireSession>} />
        <Route path="/schedule" element={<RequireSession roles={["trainee"]}><SchedulePage /></RequireSession>} />
        <Route path="/validation" element={<RequireSession roles={["trainee"]}><MyValidationPage /></RequireSession>} />
        <Route path="/validation/runs/:runId" element={<RequireSession roles={LEARN}><RunPage /></RequireSession>} />

        <Route path="/trainer" element={<RequireSession roles={STAFF}><CohortPage /></RequireSession>} />
        <Route path="/trainer/trainees/:traineeId" element={<RequireSession roles={STAFF}><TraineePage /></RequireSession>} />
        <Route path="/trainer/reviews" element={<RequireSession roles={STAFF}><ReviewsPage /></RequireSession>} />
        <Route path="/trainer/validation" element={<RequireSession roles={STAFF}><TrainerValidationPage /></RequireSession>} />
        <Route path="/trainer/content" element={<RequireSession roles={STAFF}><ContentPage /></RequireSession>} />
        <Route path="/trainer/sessions" element={<RequireSession roles={STAFF}><TrainerSessionsPage /></RequireSession>} />
        <Route path="/trainer/stories" element={<RequireSession roles={STAFF}><TrainerStoriesPage /></RequireSession>} />
        <Route path="/trainer/stories/:storyId" element={<RequireSession roles={STAFF}><StoryEditorPage /></RequireSession>} />

        <Route path="/admin" element={<RequireSession roles={["admin"]}><AcademyPage /></RequireSession>} />
        <Route path="/admin/cohorts/new" element={<RequireSession roles={["admin"]}><CohortEditPage /></RequireSession>} />
        <Route path="/admin/cohorts/:cohortId" element={<RequireSession roles={["admin"]}><CohortEditPage /></RequireSession>} />
        <Route path="/admin/candidates" element={<RequireSession roles={["admin"]}><CandidatesPage /></RequireSession>} />
        <Route path="/admin/candidates/new" element={<RequireSession roles={["admin"]}><CandidatePage /></RequireSession>} />
        <Route path="/admin/candidates/:candidateId" element={<RequireSession roles={["admin"]}><CandidatePage /></RequireSession>} />
        <Route path="/admin/trainers" element={<RequireSession roles={["admin"]}><TrainersPage /></RequireSession>} />
        <Route path="/admin/program" element={<RequireSession roles={["admin"]}><ProgramPage /></RequireSession>} />

        <Route path="/client" element={<RequireSession roles={["client"]}><ClientPage /></RequireSession>} />
        <Route path="/client/associates/:traineeId" element={<RequireSession roles={["client"]}><AssociatePage /></RequireSession>} />
      </Route>

      <Route path="*" element={<RoleHome />} />
    </Routes>
  )
}
