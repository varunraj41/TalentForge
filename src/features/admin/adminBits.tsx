import { ToneBadge } from "@/components/wb"
import type { CandidateStage } from "@/domain/records"
import type { Tone } from "@/domain/validation/outcome"
import { RECOMMENDATION_LABEL, STAGE_LABEL, type Recommendation } from "@/domain/intake"
import type { CohortPhase } from "@/domain/scoring"

const STAGE_TONE: Record<CandidateStage, Tone> = {
  applied: "info",
  screened: "info",
  selected: "success",
  onboarded: "success",
  rejected: "danger",
}

export function StageBadge({ stage }: { stage: CandidateStage }) {
  return <ToneBadge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</ToneBadge>
}

const RECOMMENDATION_TONE: Record<Recommendation, Tone> = {
  pending: "info",
  recommend: "success",
  borderline: "warning",
  below: "danger",
}

export function RecommendationBadge({ rec }: { rec: Recommendation }) {
  return <ToneBadge tone={RECOMMENDATION_TONE[rec]}>{RECOMMENDATION_LABEL[rec]}</ToneBadge>
}

export function PhaseBadge({ phase }: { phase: CohortPhase }) {
  return <ToneBadge tone={phase.kind === "running" ? "success" : "info"}>{phase.label}</ToneBadge>
}
