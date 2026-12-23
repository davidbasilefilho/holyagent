import type { TypeId } from "../../shared/types.ts"
import { isTerminal } from "../../shared/types.ts"

/** The words of the evaluate page that depend on how a type is looked at. */
export interface EvaluationHints {
  /** The gestures, said in the empty notes list only while annotation is on. */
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
        notes: "Drag over the frame with Alt held to note an area",
        awaiting: "Drag over the frame with Alt held where the answer belongs",
        whole: "Whole frame",
        answerAt: "Answer on the frame",
      }
    : {
        notes: "Drag to note an area, hold to note an element",
        awaiting: "Drag or hold on the design where the answer belongs",
        whole: "Whole page",
        answerAt: "Answer on the design",
      }
