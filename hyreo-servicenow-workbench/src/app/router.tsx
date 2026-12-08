/**
 * Routes, by role.
 *
 *   /login
 *   trainee   /home  /curriculum  /weeks/:weekId  /weeks/:weekId/watch/:itemId  /weeks/:weekId/read/:lessonId
 *             /labs/:labId  /scorecard
 *   trainer   /trainer  /trainer/trainees/:traineeId  /trainer/reviews  /trainer/content
 *             (+ /curriculum and /weeks/:weekId to preview what trainees see)
 *   client    /client  /client/associates/:traineeId
 *   sitting   /assessments/:assessmentId  /assessments/:assessmentId/result/:sittingId
 *
 * A sitting is outside the shell on purpose: there is nowhere to wander off to.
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
import { getSession } from "@/lib/workbench"
import type { Role } from "@/domain/records"
import { homeFor } from "./homeFor"

function RequireSession({ children, roles }: { children: ReactElement; roles?: Role[] }) {
  const session = getSession()
  if (!session) return <Navigate to="/login" replace />
  if (roles && !roles.includes(session.role)) return <Navigate to={homeFor(session.role)} replace />
  return children
}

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
          <RequireSession roles={["trainee", "trainer"]}>
            <SittingResultPage />
          </RequireSession>
        }
      />

      <Route
        element={
          <RequireSession>
            <AppShell />
          </RequireSession>
        }
      >
        <Route path="/home" element={<RequireSession roles={["trainee"]}><HomePage /></RequireSession>} />
        <Route path="/curriculum" element={<RequireSession roles={["trainee", "trainer"]}><CurriculumPage /></RequireSession>} />
        <Route path="/weeks/:weekId" element={<RequireSession roles={["trainee", "trainer"]}><WeekPage /></RequireSession>} />
        <Route path="/weeks/:weekId/watch/:itemId" element={<RequireSession roles={["trainee", "trainer"]}><WatchPage /></RequireSession>} />
        <Route path="/weeks/:weekId/read/:lessonId" element={<RequireSession roles={["trainee", "trainer"]}><ReaderPage /></RequireSession>} />
        <Route path="/labs/:labId" element={<RequireSession roles={["trainee"]}><LabPage /></RequireSession>} />
        <Route path="/scorecard" element={<RequireSession roles={["trainee"]}><MyScorecardPage /></RequireSession>} />

        <Route path="/trainer" element={<RequireSession roles={["trainer"]}><CohortPage /></RequireSession>} />
        <Route path="/trainer/trainees/:traineeId" element={<RequireSession roles={["trainer"]}><TraineePage /></RequireSession>} />
        <Route path="/trainer/reviews" element={<RequireSession roles={["trainer"]}><ReviewsPage /></RequireSession>} />
        <Route path="/trainer/content" element={<RequireSession roles={["trainer"]}><ContentPage /></RequireSession>} />

        <Route path="/client" element={<RequireSession roles={["client"]}><ClientPage /></RequireSession>} />
        <Route path="/client/associates/:traineeId" element={<RequireSession roles={["client"]}><AssociatePage /></RequireSession>} />
      </Route>

      <Route path="*" element={<RoleHome />} />
    </Routes>
  )
}
