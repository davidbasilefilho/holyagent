import type { RubricGroup, TypeCriterion } from "../types/contract.ts"
/**
 * The web rubric, version `web-v5`: web-v3's five groups, 15 criterion ids and Look, with the
 * anchors and notes reworded for where the maintainer's ratings of round `2026-12-web-4` parted
 * from the judge's on `web-v3` and `web-v4` (`benchmark/rounds/2026-12-web-4/rejudge-web-v3/` and
 * `rejudge-web-v4/`). `web-v4` read sparseness as empty area at 1280 px and capped Layout on it,
 * which scored a dense grid beside an empty panel at 200 and a single list with tall gaps between
 * its rows at 600. `web-v5` scores Layout by content density, as the person saw it: what one
 * desktop screen shows and the space between and around items. It keeps `web-v4`'s whole scale and
 * holds Feel at least as strict as `web-v3`: a route that brings in a new main view and loads with
 * no entry transition puts Motion at 500 or below, whichever run has one. A new version and not an
 * edit of web-v4, so the rounds judged on web-v4 keep their scores and their prompt hash. The judge
 * prompt (`prompts/judge-web-v6.md`) embeds {@link renderWebV5GroupRubric} verbatim and its hash is
 * pinned in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import type { Criterion } from "./web-v1.ts"
import { CRITERIA_V3 } from "./web-v3.ts"
import { SCALE_ANCHORS_V4, SCALE_GUIDE_V4 } from "./web-v4.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V5 = "web-v5"

/** The anchors web-v5 words again, by criterion id; every other criterion keeps web-v3's. */
const REWORDED: Readonly<Record<string, Criterion["anchors"]>> = {
  composition: {
    0: "no ordered regions",
    500: "one focal point, but a competing element or an unbalanced region (an empty area beside a dense, well-filled panel at 1280)",
    1000: "one focal point, a reading order that follows the task, weight spread on purpose at all three widths and on the desktop screen at 1280 px, with no empty area the design does not justify",
  },
  density: {
    0: "an unreadable crush, an empty page, or a page so sparse that one desktop screen holds a handful of items between tall gaps (Layout then scores 100 to 300)",
    500: "readable, but titles are truncated, a region is dead, or rows and sections sit a little far apart for their size",
    1000: "one desktop screen at 1280 px shows much of the task, the space between and around items is small against their size, nothing is truncated needlessly, and no empty band follows the content",
  },
  motion: {
    0: "none and jarring, or it breaks the page",
    500: "motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured, or a route that brings in a new main view loads with no entry transition",
    1000: "motion explains each change and is fluid with no jank; a short entry transition plays when a page or route loads; reduced motion swaps in a non-motion cue",
  },
}

/** The 15 web criteria of web-v5, in the order of web-v1's, with the anchors reworded above. */
export const CRITERIA_V5: ReadonlyArray<TypeCriterion> = CRITERIA_V3.map((criterion) => {
  const anchors = REWORDED[criterion.id]
  return anchors === undefined ? criterion : { ...criterion, anchors }
})

/** What a group's judge checks beyond its criteria's anchors, printed under the group's heading. */
export const GROUP_NOTES_V5: Readonly<Record<string, string>> = {
  look: "Score the quality and character of the design system, not its consistency alone. A system that is consistent but lifeless (a default palette, type with no point of view, nothing a person would remember) stays at 500 or below on design-system and pulls Look down. A colour used outside the vision's one set (a different red, blue or accent in one dialog, band or button) is a defect on the vision.",
  arrangement:
    "Judge Layout by content density, on the desktop screen at 1280 px wide (open each vision unscrolled at 1280 by 900): how much of the task one screen shows, and the space between and around items against their size. Tall gaps between rows or sections, oversized padding that leaves a screen holding a handful of items, and an empty band below the content when the page is shorter than the viewport are sparseness. Sparseness scores Layout 100 to 300, however well the parts are aligned, spaced and ranked, and neither the vision's brief nor its theme (a book column, a calm page, a poster) excuses it, since a person judges the UI and not the brief. An empty area beside a dense, well-filled panel is a minor point of about 50 to 100, not a cap, and so is space that is empty only at 1440 by 900, the second check. A Layout with no sparseness and no visible defect scores 900 to 1000.",
  feel: "When a page or route loads, watch its first second (reload it, or capture right after navigating). A short entry transition is part of Motion on every route where it makes sense, one that brings in a new main view (each vision's route does), and not on a redirect or a change of filter or tab within the same view: such a route that loads without one is a defect that holds Motion at 500 or below, whether or not the other run has one.",
}

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebV5GroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: WEB_RUBRIC_V5,
      scaleAnchors: SCALE_ANCHORS_V4,
      criteria: CRITERIA_V5,
      groupNotes: GROUP_NOTES_V5,
      defectGuide: SCALE_GUIDE_V4,
    },
    groups,
  )
