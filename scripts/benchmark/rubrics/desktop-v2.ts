import type { RubricGroup } from "../types/contract.ts"
/**
 * The desktop rubric, version `desktop-v2`: desktop-v1's criteria and anchors, scored by the five
 * groups a person scores (Look, Layout, Adapts, Feel, Brief) instead of one by one. A new version
 * and not an edit of desktop-v1, so the rounds judged on desktop-v1 keep their scores and their
 * prompt hash. The judge prompt (`prompts/judge-desktop-v3.md`) embeds
 * {@link renderDesktopGroupRubric} verbatim and its hash is pinned in `types/desktop/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import { DESKTOP_CRITERIA, DESKTOP_SCALE_ANCHORS } from "./desktop-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const DESKTOP_RUBRIC_V2 = "desktop-v2"

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderDesktopGroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: DESKTOP_RUBRIC_V2,
      scaleAnchors: DESKTOP_SCALE_ANCHORS,
      criteria: DESKTOP_CRITERIA,
    },
    groups,
  )
