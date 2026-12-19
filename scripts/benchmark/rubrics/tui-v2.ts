import type { RubricGroup } from "../types/contract.ts"
/**
 * The terminal rubric, version `tui-v2`: tui-v1's criteria and anchors, scored by the five groups a
 * person scores (Look, Layout, Adapts, Feel, Brief) instead of one by one. A new version and not an
 * edit of tui-v1, so the rounds judged on tui-v1 keep their scores and their prompt hash. The judge
 * prompt (`prompts/judge-tui-v3.md`) embeds {@link renderTuiGroupRubric} verbatim and its hash is
 * pinned in `types/tui/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import { TUI_CRITERIA, TUI_SCALE_ANCHORS } from "./tui-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const TUI_RUBRIC_V2 = "tui-v2"

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderTuiGroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    { version: TUI_RUBRIC_V2, scaleAnchors: TUI_SCALE_ANCHORS, criteria: TUI_CRITERIA },
    groups,
  )
