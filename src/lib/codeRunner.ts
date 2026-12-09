/**
 * Grade a coding answer in a Web Worker with a time limit. The grading itself
 * is `runCode` in `domain/codeGrading`; this only moves it off the page and
 * stops it if it runs too long.
 */
import type { CodeRun } from "@/domain/codeGrading"
import type { CodeQuestion } from "@/domain/types"

export const RUN_TIMEOUT_MS = 3000

export function runInWorker(code: string, q: Pick<CodeQuestion, "functionName" | "tests">, timeoutMs = RUN_TIMEOUT_MS): Promise<CodeRun> {
  const total = q.tests.length
  return new Promise((resolve) => {
    let worker: Worker
    try {
      worker = new Worker(new URL("./codeRunner.worker.ts", import.meta.url), { type: "module" })
    } catch {
      resolve({ results: [], passed: 0, total, error: "This browser cannot run code in the background." })
      return
    }
    const finish = (run: CodeRun) => {
      window.clearTimeout(timer)
      worker.terminate()
      resolve(run)
    }
    const timer = window.setTimeout(
      () => finish({ results: [], passed: 0, total, error: `Stopped after ${timeoutMs / 1000} seconds. Is there a loop that never ends?` }),
      timeoutMs,
    )
    worker.onmessage = (e: MessageEvent<CodeRun>) => finish(e.data)
    worker.onerror = (e) => {
      e.preventDefault()
      finish({ results: [], passed: 0, total, error: e.message || "Your code could not be run." })
    }
    worker.postMessage({ code, functionName: q.functionName, tests: q.tests })
  })
}
