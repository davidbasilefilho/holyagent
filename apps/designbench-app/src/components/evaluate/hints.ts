import type { TypeId } from "../../shared/types.ts"
import { isTerminal } from "../../shared/types.ts"

/** The words of the evaluate page that depend on how a type is looked at. */
export interface EvaluationHints {
  /** The gestures of annotating, named on its button and said once to someone with no notes yet. */
  readonly notes: string
  /** What the banner says while a reply waits for the place it belongs. */
  readonly awaiting: string
  /** The critique menu's entry that answers at a place instead of on the whole. */
  readonly answerAt: string
}

/**
 * The hints for a type. Annotation starts off, so the design can be used first. With it on, a click
 * notes what is under the pointer and a drag notes an area; a replayed terminal frame has no
 * components, so a click there notes the whole frame.
 */
export const evaluationHints = (type: TypeId): EvaluationHints =>
  isTerminal(type)
    ? {
        notes: "Click to note the whole frame, drag to note an area",
        awaiting: "Click or drag on the frame where the answer belongs",
        answerAt: "Answer on the frame",
      }
    : {
        notes: "Click to note an element, drag to note an area",
        awaiting: "Click or drag on the design where the answer belongs",
        answerAt: "Answer on the design",
      }
