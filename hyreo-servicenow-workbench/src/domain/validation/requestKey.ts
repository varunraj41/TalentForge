/**
 * Request keys (guide: "Use a unique key per intended run. 1–100 letters,
 * digits, underscores, periods, colons or hyphens").
 *
 *   <traineeId>:<labId>:<mode>:<attempt>      e.g.  t-4f2a:lab-w03-catalog:full:3
 *
 * A retry after a timeout reuses the key and recovers the same run; a new
 * attempt increments the number, so a key is never reused with another scope.
 */
import type { RunMode } from "@/domain/types"

export const REQUEST_KEY_PATTERN = /^[A-Za-z0-9_.:-]{1,100}$/

export function buildRequestKey(traineeId: string, labId: string, mode: RunMode, attempt: number): string {
  const key = `${traineeId}:${labId}:${mode}:${attempt}`
  if (!REQUEST_KEY_PATTERN.test(key)) {
    throw new Error(`Request key would be invalid: ${key}`)
  }
  return key
}

export function isValidRequestKey(key: string): boolean {
  return REQUEST_KEY_PATTERN.test(key)
}
