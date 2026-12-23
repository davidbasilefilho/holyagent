import type { RubricGroup, TypeCriterion } from "../types/contract.ts"
/**
 * The web rubric, version `web-v6`: web-v5 with what the maintainer's notes on round
 * `2026-12-web-10` showed the judge did not look at. On `web-v5` 18 of 20 cells agreed and the two
 * runs' means were the same, and the two that parted come from a phone view that stacks the whole
 * tool into one long page and from actions that read as plain links away from their item. `web-v6`
 * adds both, with the weight of a selected tab against the main action, a palette too small to tell
 * kinds apart, icons nobody can name and movement with no spring. A short band under a screen that
 * is otherwise full costs little, since a person rated such a page 800. The scale, the groups and
 * the 15 criterion ids stay as web-v5 has them. A new version and not an edit, so the rounds judged
 * on web-v5 keep their scores and their prompt hash. The judge prompt (`prompts/judge-web-v8.md`)
 * embeds {@link renderWebV6GroupRubric} verbatim and its hash is pinned in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import type { Criterion } from "./web-v1.ts"
import { SCALE_ANCHORS_V4, SCALE_GUIDE_V4 } from "./web-v4.ts"
import { CRITERIA_V5, GROUP_NOTES_V5 } from "./web-v5.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V6 = "web-v6"

/** The anchors web-v6 words again, by criterion id; every other criterion keeps web-v5's. */
const REWORDED: Readonly<Record<string, Criterion["anchors"]>> = {
  placement: {
    0: "controls are missing or unreachable",
    500: "controls are present, but some are under 24 px, clipped, or lost on short or overlapping items, or an item's actions sit away from it or read as plain text and not as buttons",
    1000: "every control is at least 24 px (44 px on touch), looks like what it is, sits next to what it acts on, and is never lost on small or overlapping items",
  },
  density: {
    0: "an unreadable crush, an empty page, or a page so sparse that one desktop screen holds a handful of items between tall gaps (Layout then scores 100 to 300)",
    500: "readable, but titles are truncated, a region is dead, or rows and sections sit a little far apart for their size",
    1000: "one desktop screen at 1280 px shows much of the task, the space between and around items is small against their size, nothing is truncated needlessly, and the content fills the screen but for a short band",
  },
  responsiveness: {
    0: "unusable at a width",
    500: "usable at all three widths, but one has a real defect (30% of the viewport covered, an overflow, or a phone view that stacks every part into one long page, so the parts a person moves between are screens apart or what matters most is no longer first)",
    1000: "reflows deliberately; no page-level horizontal scroll; touch targets fit; at 375 each main part is a tap away and the order of importance is the desktop's; every flow works at 375, 768 and 1280",
  },
}

/** The 15 web criteria of web-v6, in the order of web-v1's, with the anchors reworded above. */
export const CRITERIA_V6: ReadonlyArray<TypeCriterion> = CRITERIA_V5.map((criterion) => {
  const anchors = REWORDED[criterion.id]
  return anchors === undefined ? criterion : { ...criterion, anchors }
})

/** The Layout note's words on an empty band, as web-v5 has them and as web-v6 does. */
const BAND_V5 =
  "and an empty band below the content when the page is shorter than the viewport are sparseness."
const BAND =
  "and an empty band of a quarter of the viewport or more below the content are sparseness. A shorter band under a screen that is otherwise full of the task is a minor point of about 50 and leads no comparison."

/** What a group's judge checks beyond its criteria's anchors: web-v5's notes and one more each. */
export const GROUP_NOTES_V6: Readonly<Record<string, string>> = {
  look: `${GROUP_NOTES_V5["look"]} The strongest contrast on a screen belongs to its main action or its focal point: a selected tab or another secondary control that outshines it is a defect. So is a palette with too few colours to tell the kinds of item apart, and an icon or a drawing whose meaning a person cannot name and nothing on the page says.`,
  arrangement: `${GROUP_NOTES_V5["arrangement"]?.replace(BAND_V5, BAND)} Look at the actions of a selected item: beside bare icons and words that read as links, the run that draws them as buttons near their item is better.`,
  adapts:
    "At 375 px, count the screens a person scrolls to go from one main part (the timeline, the waiting tasks, the timer, the selected task) to another. A phone view that keeps each part a tap away, with tabs or another control that suits the design, is better than one that stacks them all: one long page of three screens or more is a defect of about 150 to 250, and a live timer or a main action left at its end is another. Weigh this above target sizes a few pixels short.",
  feel: `${GROUP_NOTES_V5["feel"]} Watch how things settle: a sheet, a dropped task, a moving indicator. Movement with a natural, springy settle that suits the element is better than a flat fade or a linear slide, and motion with no life in it does not score 1000. A dialog that changes size as it starts to close is a defect.`,
}

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebV6GroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: WEB_RUBRIC_V6,
      scaleAnchors: SCALE_ANCHORS_V4,
      criteria: CRITERIA_V6,
      groupNotes: GROUP_NOTES_V6,
      defectGuide: SCALE_GUIDE_V4,
    },
    groups,
  )
