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
/** [old, new, options?]: see PATCHES in deploy-itsm-labs.mjs. */
export type Edit = [string, string, { already?: string[]; optional?: boolean }?]
export function applyEdits(text: string, edits: Edit[]): { text: string; done: ("applied" | "already" | "skipped")[] }
/** Week 1's API-validated labs in TalentForge's order; the instance's own labs carry TalentForge's brief and tasks. */
export function candidateWeek(root?: string): { id: string; brief?: string; tasks?: string[] }[]
