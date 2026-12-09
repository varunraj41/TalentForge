/**
 * Runs a trainee's coding answer off the page's thread, so a slow or endless
 * loop cannot freeze the sitting; `codeRunner` stops the worker on a timeout.
 * The worker has no DOM and no storage access: it only grades.
 */
import { runCode } from "@/domain/codeGrading"
import type { CodeTest } from "@/domain/types"

interface WorkerScope {
  onmessage: ((e: MessageEvent<{ code: string; functionName: string; tests: CodeTest[] }>) => void) | null
  postMessage: (message: unknown) => void
}

const scope = self as unknown as WorkerScope

scope.onmessage = (e) => {
  const { code, functionName, tests } = e.data
  scope.postMessage(runCode(code, { functionName, tests }))
}
