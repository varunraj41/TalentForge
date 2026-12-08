import { BrowserRouter } from "react-router-dom"
import { AppRoutes } from "@/app/router"
import { ToastProvider } from "@/components/Toaster"

/**
 * `useTransitions={false}`: a finished sitting writes to storage and then
 * navigates to its result; a deferred navigation would let the sitting screen
 * re-render first and redirect away from the result.
 */
export default function App() {
  return (
    <BrowserRouter useTransitions={false}>
      <ToastProvider>
        <AppRoutes />
      </ToastProvider>
    </BrowserRouter>
  )
}
