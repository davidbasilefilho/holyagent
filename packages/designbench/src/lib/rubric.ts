import type { Criterion } from "../shared/rubric.ts"
import { rubricCriteria, scaleAnchorsOf } from "../shared/types.ts"
import type { TypeId } from "../shared/types.ts"

export { scaleAnchorsOf }

/** A criterion by its id, in the rubric of a round's type. */
export const criterionOf = (id: string, type: TypeId): Criterion | undefined =>
  rubricCriteria(type).find((criterion) => criterion.id === id)

/**
 * The heading of a criterion in the rubric of a round's type (a terminal round reads the terminal
 * rubric's), or its id when that rubric does not know it.
 */
export const criterionLabel = (id: string, type: TypeId): string =>
  criterionOf(id, type)?.label ?? id
