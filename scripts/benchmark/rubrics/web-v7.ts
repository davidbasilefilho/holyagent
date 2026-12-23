import type { RubricGroup, TypeCriterion } from "../types/contract.ts"
/**
 * The web rubric, version `web-v7`: web-v6 with what the maintainer's grades of round
 * `2026-12-web-11` showed. The judge gave vision 2 and vision 4 of `holyagent-web-r1` 800 to 950 in
 * Layout and the maintainer 400 and 500, because the judge scored Layout at 1280 px alone and the
 * maintainer also at 375 px. The judge saw a page or a timeline scroll sideways and took little for
 * it, and it looked at scrolling only as a distance. So `web-v7` scores Layout at both sizes, makes
 * sideways scrolling a named defect, and has the judge scroll each view and watch it. The scale,
 * the groups and the 15 criterion ids stay as web-v6 has them. A new version and not an edit, so
 * the rounds judged on web-v6 keep their scores and their prompt hash. The judge prompt
 * (`prompts/judge-web-v9.md`) embeds {@link renderWebV7GroupRubric} verbatim and its hash is pinned
 * in `types/web/spec.ts`.
 */
import { renderGroupRubric } from "./by-group.ts"
import type { Criterion } from "./web-v1.ts"
import { SCALE_ANCHORS_V4, SCALE_GUIDE_V4 } from "./web-v4.ts"
import { CRITERIA_V6, GROUP_NOTES_V6 } from "./web-v6.ts"

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC_V7 = "web-v7"

/** The anchors web-v7 words again, by criterion id; every other criterion keeps web-v6's. */
const REWORDED: Readonly<Record<string, Criterion["anchors"]>> = {
  responsiveness: {
    0: "unusable at a width",
    500: "usable at all three widths, but one has a real defect (the page scrolls sideways, 30% of the viewport is covered, an overflow, or a phone view that stacks every part into one long page, so the parts a person moves between are screens apart or what matters most is no longer first)",
    1000: "reflows deliberately; nothing makes the page scroll sideways, a drag included; touch targets fit; at 375 each main part is a tap away and the order of importance is the desktop's; every flow works at 375, 768 and 1280",
  },
}

/** The 15 web criteria of web-v7, in the order of web-v1's, with the anchors reworded above. */
export const CRITERIA_V7: ReadonlyArray<TypeCriterion> = CRITERIA_V6.map((criterion) => {
  const anchors = REWORDED[criterion.id]
  return anchors === undefined ? criterion : { ...criterion, anchors }
})

/** What a group's judge checks beyond its criteria's anchors: web-v6's notes and one more each. */
const GROUP_NOTES: Readonly<Record<string, string>> = {
  look: `${GROUP_NOTES_V6["look"]} Look at how text is ranked and set: a weekday and its date run together as one long heading, typefaces that do not belong together, and form fields left as the browser draws them each cost about 50 to 100.`,
  arrangement: `${GROUP_NOTES_V6["arrangement"]} Then judge the phone view at 375 by 812 in the same way, and score the group on the weaker of the two, at most 100 above it: a person holds the phone view to the same bar. There, what matters now (the running timer, the selected task and its actions) far down the page, buttons stretched wider than their words need, two rows of buttons for one item and a crowded or unranked stack are defects of Layout.`,
  adapts: `${GROUP_NOTES_V6["adapts"]} A page that scrolls sideways as a whole at any width holds Adapts at 500 or below. A timeline or a list behind a sideways scroll bar on the phone is a defect of about 150; one that moves part by part with a swipe, with no bar and the next part showing at the edge, is not.`,
  feel: `${GROUP_NOTES_V6["feel"]} Scroll every view, by wheel at 1280 px and by touch at 375 px, the page and each panel that scrolls. It should follow the hand at the browser's own speed, keep in view what a person needs while they scroll, and stop where the content ends. A panel that traps the wheel, a bar that jumps or covers content, a scroll bar that appears while an item is dragged and a scroll bar that does not match its panel are each a defect of about 50 to 150. Open an item's actions: a menu or a small panel at the item is better than a panel across the screen.`,
}

/** The rubric as the judge prompt prints it, grouped under the groups it is given. */
export const renderWebV7GroupRubric = (groups: ReadonlyArray<RubricGroup>) =>
  renderGroupRubric(
    {
      version: WEB_RUBRIC_V7,
      scaleAnchors: SCALE_ANCHORS_V4,
      criteria: CRITERIA_V7,
      groupNotes: GROUP_NOTES,
      defectGuide: SCALE_GUIDE_V4,
    },
    groups,
  )
