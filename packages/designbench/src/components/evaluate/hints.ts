import type { TypeId } from "../../shared/types.ts"
import { isTerminal } from "../../shared/types.ts"

/** The words of the evaluate page that depend on how a type is looked at. */
export interface EvaluationHints {
  /** What the notes list says while it is empty. */
  readonly notes: string
  /** What the banner says while a reply waits for the place it belongs. */
  readonly awaiting: string
  /** The toolbar's button for a note on the whole of what is shown. */
  readonly whole: string
  /** The critique menu's entry that answers at a place instead of on the whole. */
  readonly answerAt: string
}

/**
 * The hints for a type. A web design is held (a press that stays) to pick a component or an area; a
 * replayed terminal frame has no components, so its note goes on the whole frame or, with Alt held,
 * on the cells dragged over.
 */
export const evaluationHints = (type: TypeId): EvaluationHints =>
  isTerminal(type)
    ? {
        notes:
          "Use Whole frame to note the frame, or drag over it with Alt held to note an area of cells.",
        awaiting: "Drag over the frame with Alt held where the answer belongs",
        whole: "Whole frame",
        answerAt: "Answer on the frame",
      }
    : {
        notes:
          "Hold on the design to note what is under the pointer; hold and drag to note an area.",
        awaiting: "Hold on the design where the answer belongs",
        whole: "Whole page",
        answerAt: "Answer on the design",
      }
