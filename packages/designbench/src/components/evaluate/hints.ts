import type { TypeId } from "../../shared/types.ts"
import { isTerminal } from "../../shared/types.ts"

/** The words of the evaluate page that depend on how a type is looked at. */
export interface EvaluationHints {
  /** What the notes list says while it is empty. */
  readonly notes: string
  /** What the banner says while a reply waits for the place it belongs. */
  readonly awaiting: string
  /** The label of the notes list's button for a note on the whole of what is shown. */
  readonly whole: string
  /** The critique menu's entry that answers at a place instead of on the whole. */
  readonly answerAt: string
}

/**
 * The hints for a type. Annotation starts off in every group, so the design can be used first. With
 * it on, a web design is dragged over to note an area, or held (a press that stays) to pick the
 * component under the pointer; a replayed terminal frame has no components, so its note goes on the
 * whole frame or, with Alt held, on the cells dragged over.
 */
export const evaluationHints = (type: TypeId): EvaluationHints =>
  isTerminal(type)
    ? {
        notes:
          "Add a note on the whole frame, or turn on Annotate and drag over it with Alt held to note an area of cells.",
        awaiting: "Drag over the frame with Alt held where the answer belongs",
        whole: "Whole frame",
        answerAt: "Answer on the frame",
      }
    : {
        notes:
          "Turn on Annotate, then drag on the design to note an area, or hold on it to note what is under the pointer. With the right button, a click notes what is under the pointer and a drag notes an area. Click a pin to edit its note.",
        awaiting: "Drag or hold on the design where the answer belongs",
        whole: "Whole page",
        answerAt: "Answer on the design",
      }
