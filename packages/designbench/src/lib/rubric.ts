import { CRITERIA } from "../shared/rubric.ts"
import type { Criterion } from "../shared/rubric.ts"

/** A criterion by its id. */
export const criterionOf = (id: string): Criterion | undefined =>
  CRITERIA.find((criterion) => criterion.id === id)

/** The heading of a criterion, or its id when the rubric does not know it. */
export const criterionLabel = (id: string): string => criterionOf(id)?.label ?? id
