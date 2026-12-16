// The rubric lives with the benchmark; the site reads the same constants so a score here means what
// it means in `scripts/benchmark/scores.ts`. The rubric file imports nothing, so it is safe to ship.
export {
  CRITERIA,
  CRITERION_IDS,
  MAX_SCORE,
  SCALE_ANCHORS,
  WEB_RUBRIC,
} from "../../../../scripts/benchmark/rubrics/web-v1.ts"
export type { Criterion, CriterionId } from "../../../../scripts/benchmark/rubrics/web-v1.ts"
