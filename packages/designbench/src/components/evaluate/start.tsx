/** @jsxImportSource react */
import { IconChecklist } from "@tabler/icons-react"

import { useHuman, useSession } from "../../db/hooks.ts"
import { cn } from "../../lib/cn.ts"
import { OriginLink } from "../origin-link.tsx"
import { buttonClass } from "../ui/button.tsx"
import type { ButtonVariant } from "../ui/button.tsx"
import { resumeAt, visionEntries } from "./model.ts"
import type { Resume } from "./model.ts"

/** What the control says for each place an evaluator can be in a round. */
export const resumeLabel = (resume: Resume): string =>
  resume.state === "start"
    ? "Evaluate"
    : resume.state === "review"
      ? "Review evaluation"
      : `Continue at vision ${resume.vision}`

/**
 * Where the signed-in evaluator should land in a round: the vision they left off at, or the first
 * vision for anyone who has not begun or cannot evaluate.
 */
export function useResume(round: string): Resume {
  const session = useSession()
  const human = useHuman()
  const evaluator = session.canEvaluate ? session.user?.githubId : null
  return resumeAt(
    evaluator === null || evaluator === undefined
      ? []
      : visionEntries(human.scores, human.statuses, evaluator, round),
  )
}

/**
 * The one control that opens a round's evaluation, for any round of any type: "Evaluate" to begin,
 * and for a signed-in evaluator who has begun, "Continue at vision N" on the vision they left off
 * at. Anyone else lands on the first vision, where the page asks them to sign in.
 */
export function EvaluateLink({
  round,
  variant = "quiet",
  size = "md",
  className,
}: {
  readonly round: string
  readonly variant?: ButtonVariant
  readonly size?: "sm" | "md"
  readonly className?: string
}) {
  const resume = useResume(round)
  const label = resumeLabel(resume)
  return (
    <OriginLink
      to="/evaluate/$round"
      params={{ round }}
      search={{ vision: resume.vision }}
      aria-label={`${label}, ${round}`}
      className={cn(buttonClass(variant, size), className)}>
      <IconChecklist aria-hidden size={size === "sm" ? 16 : 18} />
      {label}
    </OriginLink>
  )
}
