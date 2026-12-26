import type { RubricGroup } from "../types/contract.ts"
/**
 * The web rubric, version `web-v2`: web-v1's criteria and anchors, scored by the five groups a
 * person scores (Look, Layout, Adapts, Feel, Brief) instead of one by one. A new version and not an
 * edit of web-v1, so the rounds judged on web-v1 keep their scores and their prompt hash. The judge
 * prompt (`prompts/judge-web-v3.md`) embeds {@link renderWebGroupRubric} verbatim and its hash is
 * pinned in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import { CRITERIA, SCALE_ANCHORS } from "./web-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V2 = "web-v2"

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebGroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    { version: WEB_RUBRIC_V2, scaleAnchors: SCALE_ANCHORS, criteria: CRITERIA },
    groups,
  )
