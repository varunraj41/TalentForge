/**
 * Grading a coding question: run the trainee's function against the declared
 * tests and compare each result with the expected value.
 *
 * Pure and synchronous, so the suite can grade reference answers directly.
 * In the browser it runs inside a Web Worker (`lib/codeRunner`), which keeps
 * the page responsive and lets a runaway loop be stopped.
 */
import type { CodeQuestion } from "@/domain/types"

export interface TestResult {
  index: number
  passed: boolean
  /** What the function returned, as JSON text; absent when it threw. */
  actual?: string
  error?: string
}

export interface CodeRun {
  results: TestResult[]
  passed: number
  total: number
  /** Set when the code could not be run at all (syntax error, missing function, timeout). */
  error?: string
}

/** Structural equality for JSON-shaped values. */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== typeof b || a === null || b === null || typeof a !== "object") return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    const bb = b as unknown[]
    return a.length === bb.length && a.every((x, i) => deepEqual(x, bb[i]))
  }
  const ao = a as Record<string, unknown>
  const bo = b as Record<string, unknown>
  const ak = Object.keys(ao)
  const bk = Object.keys(bo)
  return ak.length === bk.length && ak.every((k) => Object.prototype.hasOwnProperty.call(bo, k) && deepEqual(ao[k], bo[k]))
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e))

/** A value as the tests would see it: through JSON, so undefined, functions and prototypes drop out. */
function asJson(v: unknown): { ok: true; value: unknown; text: string } | { ok: false } {
  try {
    const text = JSON.stringify(v)
    if (text === undefined) return { ok: true, value: undefined, text: "undefined" }
    return { ok: true, value: JSON.parse(text), text }
  } catch {
    return { ok: false }
  }
}

export function runCode(code: string, q: Pick<CodeQuestion, "functionName" | "tests">): CodeRun {
  const total = q.tests.length
  if (!/^[A-Za-z_$][\w$]*$/.test(q.functionName)) {
    return { results: [], passed: 0, total, error: `Invalid function name: ${q.functionName}` }
  }
  let fn: unknown
  try {
    fn = new Function(`"use strict";\n${code}\n;return typeof ${q.functionName} === "function" ? ${q.functionName} : undefined;`)()
  } catch (e) {
    return { results: [], passed: 0, total, error: `Your code does not run: ${message(e)}` }
  }
  if (typeof fn !== "function") {
    return { results: [], passed: 0, total, error: `Define a function named ${q.functionName}.` }
  }
  const results: TestResult[] = q.tests.map((t, index) => {
    try {
      const args = JSON.parse(JSON.stringify(t.args)) as unknown[]
      const out = asJson((fn as (...a: unknown[]) => unknown)(...args))
      if (!out.ok) return { index, passed: false, error: "The return value cannot be compared (it is not plain data)." }
      return { index, passed: deepEqual(out.value, t.expected), actual: out.text }
    } catch (e) {
      return { index, passed: false, error: message(e) }
    }
  })
  return { results, passed: results.filter((r) => r.passed).length, total }
}

/** Points for a coding answer: in proportion to the tests passed, to two decimals. */
export function codePoints(passed: number, total: number, points: number): number {
  if (total <= 0) return 0
  return Math.round(((points * Math.max(0, Math.min(passed, total))) / total) * 100) / 100
}
