import type { RubricGroup, TypeCriterion } from "../types/contract.ts"
/**
 * The web rubric, version `web-v3`: web-v2's five groups and 15 criterion ids, with the anchors
 * reworded for what the maintainer's evaluation of round `2026-12-web-4` showed the judge missed.
 * Layout counts an empty band the design does not justify and a sparse desktop view, checked on the
 * unscrolled view at 1440 by 900 as well as for width. Look scores the design system's quality and
 * character, not its consistency alone, and counts a stray colour. Feel checks for a short entry
 * transition when a page or route loads. A new version and not an edit of web-v2, so the rounds
 * judged on web-v2 keep their scores and their prompt hash. The judge prompt
 * (`prompts/judge-web-v4.md`) embeds {@link renderWebV3GroupRubric} verbatim and its hash is pinned
 * in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import { CRITERIA as CRITERIA_V1, SCALE_ANCHORS } from "./web-v1.ts"
import type { Criterion } from "./web-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V3 = "web-v3"

/** The anchors web-v3 words again, by criterion id; every other criterion keeps web-v1's. */
const REWORDED: Readonly<Record<string, Criterion["anchors"]>> = {
  "design-system": {
    0: "no system: unstyled or the starter",
    500: "palette and type exist but values are ad hoc (mixed radii, gaps, a colour outside the set) or generic, or the system is consistent but lifeless: a default-looking palette and type with no point of view",
    1000: "one token set drives every element and every colour comes from it, with no stray colour; the palette and type are distinctive and lively, chosen with intent for the vision's concept, and show in colour, type, shape and dialogs",
  },
  composition: {
    0: "no ordered regions",
    500: "one focal point, but a competing element or an unbalanced region (an empty half at 1280, an empty band below or around the content that the design does not justify)",
    1000: "one focal point, a reading order that follows the task, weight spread on purpose at all three widths and on the unscrolled 1440 by 900 view, with no band of empty page the design does not justify",
  },
  density: {
    0: "an unreadable crush, or an empty page",
    500: "readable, but titles are truncated, large regions are dead, or the view is sparse: at 1280 or 1440 px the content fills little of the screen and could hold more of the task",
    1000: "the density fits the job at each width, the unscrolled 1440 by 900 view included, with no needless truncation, no sparse view and no dead space or empty band below or around the content",
  },
  motion: {
    0: "none and jarring, or it breaks the page",
    500: "motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured, or a page or route loads with no entry transition while the other run's visions have one or the brief asks for motion",
    1000: "motion explains each change and is fluid with no jank; a short entry transition plays when a page or route loads; reduced motion swaps in a non-motion cue",
  },
}

/** The 15 web criteria of web-v3, in the order of web-v1's, with the anchors reworded above. */
export const CRITERIA_V3: ReadonlyArray<TypeCriterion> = CRITERIA_V1.map((criterion) => {
  const anchors = REWORDED[criterion.id]
  return anchors === undefined ? criterion : { ...criterion, anchors }
})

/** What a group's judge checks beyond its criteria's anchors, printed under the group's heading. */
const GROUP_NOTES: Readonly<Record<string, string>> = {
  look: "Score the quality and character of the design system, not its consistency alone. A system that is consistent but lifeless (a default palette, type with no point of view, nothing a person would remember) stays at 500 or below on design-system and pulls Look down. A colour used outside the vision's one set (a different red, blue or accent in one dialog, band or button) is a defect on the vision.",
  arrangement:
    "Open the first view of every vision unscrolled at 1440 by 900 as well as at each width, and judge how the page uses it. An empty band below or around the content that the design does not justify, and a sparse view that leaves most of a desktop screen empty, are defects on composition and density and pull Layout down, whatever the alignment and spacing inside the content.",
  feel: "When a page or route loads, watch its first second (reload it, or capture right after navigating). A short entry transition is part of Motion: its absence is a defect when the other run's visions have one or the brief asks for motion.",
}

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebV3GroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: WEB_RUBRIC_V3,
      scaleAnchors: SCALE_ANCHORS,
      criteria: CRITERIA_V3,
      groupNotes: GROUP_NOTES,
    },
    groups,
  )
