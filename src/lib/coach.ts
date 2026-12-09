/**
 * The code coach the screens talk to. Today it answers with the rule engine in
 * `domain/coach`; when the backend arrives, an implementation that asks an AI
 * model (through the backend, which holds the key) can replace `coach`
 * without the screens changing.
 */
import { reviewScript, type CoachReview } from "@/domain/coach"

export interface CoachRequest {
  code: string
  /** What the script is for, e.g. a lab or story title. */
  topic?: string
  /** Requirements the trainee's last validation failed, to keep in view. */
  failing?: string[]
}

export interface CoachClient {
  /** Shown beside the coach so trainees know what is answering. */
  readonly label: string
  review(req: CoachRequest): Promise<CoachReview>
}

export const ruleCoach: CoachClient = {
  label: "Rule-based review (preview). The AI coach connects when the backend is ready.",
  review: async (req) => reviewScript(req.code),
}

export const coach: CoachClient = ruleCoach
