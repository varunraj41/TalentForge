/**
 * What each API outcome means to a trainee and to the Workbench
 * (expected-outcome document, §4.3). One table, so every screen agrees.
 */
import { ValidationApiError, type RunState } from "./types"

export type Tone = "info" | "success" | "warning" | "danger"

export interface StateMeaning {
  label: string
  tone: Tone
  /** Shown to the trainee under the state. */
  explanation: string
  /** Only `passed` completes a lab. */
  countsAsPass: boolean
  /** `error` and `incomplete` are not the trainee's result and do not count as a failed attempt. */
  countsAsAttempt: boolean
}

export const STATE_MEANING: Record<RunState, StateMeaning> = {
  queued: {
    label: "Queued",
    tone: "info",
    explanation: "Your run is waiting for the validation runner.",
    countsAsPass: false,
    countsAsAttempt: false,
  },
  running: {
    label: "Running",
    tone: "info",
    explanation: "Checks are running against your instance.",
    countsAsPass: false,
    countsAsAttempt: false,
  },
  waiting_atf: {
    label: "Waiting for ATF",
    tone: "info",
    explanation: "Native Automated Test Framework tests are running on your instance.",
    countsAsPass: false,
    countsAsAttempt: false,
  },
  passed: {
    label: "Passed",
    tone: "success",
    explanation: "Every functional requirement was met with complete coverage. The quality score is feedback on how it was built.",
    countsAsPass: true,
    countsAsAttempt: true,
  },
  failed: {
    label: "Not yet",
    tone: "danger",
    explanation: "Some requirements are not met yet. Fix the failing criteria below on your instance, then validate again.",
    countsAsPass: false,
    countsAsAttempt: true,
  },
  incomplete: {
    label: "Incomplete",
    tone: "warning",
    explanation: "Some required evidence could not be collected, so the run could not decide. This does not count against you; validate again. For full catalog runs, make sure a Scheduled Client Test Runner is open on your instance.",
    countsAsPass: false,
    countsAsAttempt: false,
  },
  error: {
    label: "System error",
    tone: "warning",
    explanation: "The validation service had a problem. This is not your result and does not count against you. Try again; if it repeats, tell your trainer.",
    countsAsPass: false,
    countsAsAttempt: false,
  },
}

export interface ErrorMeaning {
  /** What the trainee reads. */
  message: string
  /** True when operations, not the trainee, must act. */
  opsIssue: boolean
  /** True when retrying unchanged later can succeed. */
  retryable: boolean
}

/** Guide, "Handle API errors". */
export function describeError(err: unknown): ErrorMeaning {
  if (err instanceof ValidationApiError) {
    switch (err.status) {
      case 400:
        return {
          message: `The Workbench sent an invalid request (${err.code}). This has been logged as a defect.`,
          opsIssue: true,
          retryable: false,
        }
      case 401:
      case 403:
        return {
          message: "Validation is unavailable: the instance rejected the Workbench's credentials. Your trainer has been notified.",
          opsIssue: true,
          retryable: false,
        }
      case 404:
        return {
          message: "That validation run could not be found on your instance.",
          opsIssue: true,
          retryable: false,
        }
      case 409:
        return err.code === "FULL_RUN_ACTIVE"
          ? {
              message: "Another full validation is already running on your instance. Wait for it to finish, then try again.",
              opsIssue: false,
              retryable: true,
            }
          : {
              message: "That request key was already used for a different run. The Workbench will use a new key.",
              opsIssue: true,
              retryable: true,
            }
      case 500:
        return {
          message: `The validation service failed (${err.message}). The error details have been kept for investigation.`,
          opsIssue: true,
          retryable: true,
        }
    }
  }
  return {
    message: "The validation service could not be reached. Check your connection and try again.",
    opsIssue: false,
    retryable: true,
  }
}
