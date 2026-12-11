/** Types for the parts of deploy-itsm-labs.mjs that tests use. */

/** [criterion id, dimension, title, points, expected, [check ids]]: the registry's criterion tuple. */
export type CriterionTuple = [string, "functional" | "quality", string, number, string, string[]]

export interface Definition {
  id: string
  kind: "lab" | "practice"
  name: string
  brief: string
  tasks: string[]
  criteria: CriterionTuple[]
  checks: Record<string, { scenario: string }>
}

export function splitPoints(n: number): number[]
export function buildPractice(curriculum: unknown): Definition[]
export function buildLabs(root?: string): Definition[]
export function renderScriptInclude(root?: string): string
