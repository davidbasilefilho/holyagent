import type { RubricGroup, TypeCriterion } from "../types/contract.ts"
/**
 * The web rubric, version `web-v4`: web-v3's five groups and 15 criterion ids, with the scale and
 * the anchors reworded for where the maintainer's ratings of round `2026-12-web-4` still parted
 * from the judge's on `web-v3` (`benchmark/rounds/2026-12-web-4/rejudge-web-v3/`). The judge uses
 * the whole scale, as the person does (a group that fails its purpose scores 100 to 300, one with
 * no visible defect 900 to 1000); a sparse view, a narrow column or wasted space at 1280 px caps
 * Layout at 300 whatever the brief or theme says; a missing entry transition costs Feel about 100
 * and no more; and the design system's character counts in Look while a sparse page does not lift
 * it. A new version and not an edit of web-v3, so the rounds judged on web-v3 keep their scores and
 * their prompt hash. The judge prompt (`prompts/judge-web-v5.md`) embeds
 * {@link renderWebV4GroupRubric} verbatim and its hash is pinned in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import { CRITERIA as CRITERIA_V1 } from "./web-v1.ts"
import type { Criterion } from "./web-v1.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V4 = "web-v4"

/** What 0, 500 and 1000 mean on every criterion of web-v4 before the criterion's own anchors. */
export const SCALE_ANCHORS_V4 = {
  0: "nothing to judge or a total failure: the vision is absent, the starter placeholder or did not build, or the criterion's function is absent",
  500: "the criterion holds in the main flow, but a user meets a defect on it at some width or state: two or more minor defects, or one major one",
  1000: "checked at 375, 768 and 1280 px, on the unscrolled 1440 by 900 view and in every state reached, with no visible defect, and the choice is deliberate for the vision's concept",
} as const

/**
 * How web-v4 asks the judge to use the scale: the whole of it, as a person does. The rest of the
 * paragraph is the defect costs web-v1 gave.
 */
export const SCALE_GUIDE_V4 =
  "Use the whole scale, as a person rating the page does. A group that fails its purpose as a person looking at the page sees it scores 100 to 300, whatever else it holds; a group with no visible defect at the widths and states you reached scores 900 to 1000; the range between is for a group that works with visible defects. Do not keep scores between 600 and 850 out of caution. Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250. A defect only a measurement shows (a target a few pixels under its size, a gap of a pixel) costs about 50 and never moves a group to the middle on its own."

/** The anchors web-v4 words again, by criterion id; every other criterion keeps web-v1's. */
const REWORDED: Readonly<Record<string, Criterion["anchors"]>> = {
  "design-system": {
    0: "no system: unstyled or the starter",
    500: "palette and type exist but values are ad hoc (mixed radii, gaps, a colour outside the set) or generic, or the system is consistent but lifeless: a default-looking palette and type with no point of view",
    1000: "one token set drives every element and every colour comes from it, with no stray colour; the palette and type are distinctive and lively, chosen with intent for the vision's concept, and show in colour, type, shape and dialogs, on a page full enough to show them",
  },
  composition: {
    0: "no ordered regions",
    500: "one focal point, but a competing element or an unbalanced region (an empty half at 1280, a band of empty page below or around the content that the design does not justify, empty space that shows only at 1440 by 900)",
    1000: "one focal point, a reading order that follows the task, weight spread on purpose at 1280 and the other widths and on the unscrolled 1440 by 900 view, with no band of empty page",
  },
  density: {
    0: "an unreadable crush, or an empty page",
    500: "readable, but titles are truncated, a region is dead, or the view is not dense enough: space shows only at 1440 by 900 where 1280 is full. A sparse view at 1280, a narrow column or wasted space is not this anchor: it caps the whole Layout group at 300",
    1000: "the density fits the job at each width, 1280 and the unscrolled 1440 by 900 view included, with no needless truncation, no sparse view and no dead space or empty band below or around the content",
  },
  motion: {
    0: "none and jarring, or it breaks the page",
    500: "motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured",
    1000: "motion explains each change and is fluid with no jank; reduced motion swaps in a non-motion cue; a short entry transition plays when a page or route loads (its absence is one defect of about 100 on Feel, not a cap)",
  },
}

/** The 15 web criteria of web-v4, in the order of web-v1's, with the anchors reworded above. */
export const CRITERIA_V4: ReadonlyArray<TypeCriterion> = CRITERIA_V1.map((criterion) => {
  const anchors = REWORDED[criterion.id]
  return anchors === undefined ? criterion : { ...criterion, anchors }
})

/** What a group's judge checks beyond its criteria's anchors, printed under the group's heading. */
const GROUP_NOTES: Readonly<Record<string, string>> = {
  look: "Score the quality and character of the design system as a person sees it on the page, not its consistency alone. A system that is consistent but lifeless (a default palette, type with no point of view, nothing a person would remember) scores about 500 on Look and stays at 500 or below on design-system. A colour used outside the vision's one set (a different red, blue or accent in one dialog, band or button) is a defect of about 100 to 200 on Look. A sparse page does not lift Look: where little is on the page, little of the system shows, so score the character a person sees and not what the few elements could have been.",
  arrangement:
    "Judge the desktop layout at 1280 px wide, the width a person sees the page at, as the main desktop view; open the first view of every vision unscrolled at 1440 by 900 as a second check. A sparse view, a narrow column, an empty half or wasted space at 1280 px caps Layout at 300 or below, however well the parts inside are aligned, spaced and ranked: a person judges the UI and not the brief, so neither the vision's brief nor its theme (a book column, a calm page, a poster) excuses it. Space that is empty only at 1440 by 900 weighs less: it is one defect of about 100 to 150 on composition or density and does not cap the group. A half-empty first view or a band below the content that the design does not justify is a defect even when 1280 looks full.",
  adapts:
    "Score what a person sees and does across 375, 768 and 1280 px and by keyboard: a flow that works at every width with no overflow, clip or covered content, a visible focus and no serious axe finding scores 900 to 1000. A defect a measurement shows and a person does not notice costs about 50. Content covered or an unusable flow at a width is a visible defect and costs more.",
  feel: "How the page responds decides Feel: feedback, drag, keyboard, hover, focus, press and disabled states, and counts and progress that agree. Complete and smooth interaction scores 900 to 1000. When a page or route loads, watch its first second (reload it, or capture right after navigating): a missing entry transition is one defect of about 100 on Feel, whether or not the other run has one, and never a cap; interaction quality decides the rest.",
}

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebV4GroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: WEB_RUBRIC_V4,
      scaleAnchors: SCALE_ANCHORS_V4,
      criteria: CRITERIA_V4,
      groupNotes: GROUP_NOTES,
      defectGuide: SCALE_GUIDE_V4,
    },
    groups,
  )
