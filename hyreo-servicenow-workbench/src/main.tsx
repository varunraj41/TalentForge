import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import "./index.css"
import App from "./App"
import { ensureSeeded } from "@/lib/seed"

// Frontend-only build: seed the demo cohorts before the first render.
ensureSeeded(Date.now())

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
