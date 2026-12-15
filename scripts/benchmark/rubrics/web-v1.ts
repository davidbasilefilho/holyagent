/**
 * The web rubric, version `web-v1`: the criteria a judge or a human scores each vision of a web run
 * on, and what 0, 500 and 1000 mean for each. It is frozen the way the Tide prompt is: the judge
 * prompt (`prompts/judge-web-v1.md`) embeds {@link renderRubric} verbatim and its hash is pinned in
 * `assets.ts`, so a change to a word here fails the assets test until the version moves too.
 */

/** The version a score file names as the rubric it was scored against. */
export const WEB_RUBRIC = "web-v1"

/** The highest score on any criterion: every score is an integer from 0 to this. */
export const MAX_SCORE = 1000

/**
 * What a good real-world site scores on the run mean (the mean of its 15 criteria). A reference
 * site anchors here and not at {@link MAX_SCORE}, because 1000 means a scorer checked the vision at
 * every width and state and found no defect at all.
 */
export const REFERENCE_ANCHOR = 800

/** What 0, 500 and 1000 mean on every criterion before the criterion's own anchors narrow them. */
export const SCALE_ANCHORS = {
  0: "nothing to judge or a total failure: the vision is absent, the starter placeholder or did not build, or the criterion's function is absent",
  500: "the criterion holds in the main flow, but a user meets a defect on it at some width or state: two or more minor defects, or one major one",
  1000: "checked at 375, 768 and 1280 px and in every state reached, with no defect found, and the choice is deliberate for the vision's concept",
} as const

/** How far a named defect pulls a score down from 1000, so the evidence line explains the number. */
export const DEFECT_GUIDE =
  "Each named minor defect costs about 50 to 100 points from 1000 and each major defect about 150 to 250."

/** One criterion: its id in score files, its heading and what its three anchors mean. */
export interface Criterion {
  readonly id: string
  readonly label: string
  readonly anchors: { readonly 0: string; readonly 500: string; readonly 1000: string }
}

/** The 15 web criteria, in the order a score file and a report list them. */
export const CRITERIA = [
  {
    id: "design-system",
    label: "Design system",
    anchors: {
      0: "no system: unstyled or the starter",
      500: "palette and type exist but values are ad hoc (mixed radii, gaps, colours) or generic",
      1000: "one token set drives every element; the concept shows in type, colour, shape and dialogs; nothing is off-system",
    },
  },
  {
    id: "composition",
    label: "Composition",
    anchors: {
      0: "no ordered regions",
      500: "one focal point, but a competing element or an unbalanced region (an empty half at 1280)",
      1000: "one focal point, a reading order that follows the task, weight spread on purpose at all three widths",
    },
  },
  {
    id: "layout",
    label: "Layout and alignment",
    anchors: {
      0: "elements overlap or overflow so content is lost",
      500: "the grid mostly holds, but a collision or clip in some state (a badge over a numeral, a control outside its dialog, a layout jump)",
      1000: "shared edges; no collision, clip or jump in any state, including during a drag and when items overlap",
    },
  },
  {
    id: "spacing",
    label: "Spacing rhythm",
    anchors: {
      0: "no spacing logic",
      500: "a regular rhythm in most places, with gaps that are inconsistent, cramped or loose in some",
      1000: "every gap is a step of one scale; there is more space around a group than inside it",
    },
  },
  {
    id: "hierarchy",
    label: "Hierarchy",
    anchors: {
      0: "everything has equal weight",
      500: "primary content leads, but secondary content or navigation competes",
      1000: "size, weight, colour and position rank everything; the task at hand leads in every state (a running timer dominates)",
    },
  },
  {
    id: "placement",
    label: "Placement and sizing",
    anchors: {
      0: "controls are missing or unreachable",
      500: "controls are present, but some are under 24 px, clipped, or lost on short or overlapping items",
      1000: "every control is at least 24 px (44 px on touch), next to what it acts on, and never lost on small or overlapping items",
    },
  },
  {
    id: "density",
    label: "Density",
    anchors: {
      0: "an unreadable crush, or an empty page",
      500: "readable, but titles are truncated or large regions are dead",
      1000: "the density fits the job at each width, with no needless truncation and no dead space",
    },
  },
  {
    id: "contrast",
    label: "Contrast",
    anchors: {
      0: "text is unreadable",
      500: "body text passes 4.5:1, but some text or indicators fail (done text near 2.5:1)",
      1000: "all text passes 4.5:1, and UI and focus indicators 3:1, in every state checked",
    },
  },
  {
    id: "responsiveness",
    label: "Responsiveness",
    anchors: {
      0: "unusable at a width",
      500: "usable at all three widths, but one has a real defect (30% of the viewport covered, the timeline 1,250 px down, an overflow)",
      1000: "reflows deliberately; no page-level horizontal scroll; touch targets fit; every flow works at 375, 768 and 1280",
    },
  },
  {
    id: "interactivity",
    label: "Interactivity",
    anchors: {
      0: "no working control",
      500: "core flows work, but one lacks a control, a preview or a state (a dead button, no drop preview)",
      1000: "every control works with hover, press, focus and disabled states; a pointer drag and its keyboard alternative both have a preview and an announcement",
    },
  },
  {
    id: "motion",
    label: "Motion",
    anchors: {
      0: "none and jarring, or it breaks the page",
      500: "motion exists but is decorative, or state changes are unexplained, or reduced motion is only partly honoured",
      1000: "motion explains each change and is fluid with no jank; reduced motion swaps in a non-motion cue",
    },
  },
  {
    id: "accessibility",
    label: "Accessibility",
    anchors: {
      0: "unusable by keyboard or screen reader",
      500: "the keyboard works and names are mostly right, with gaps (focus stays on a button after an error, no skip link, a serious axe finding)",
      1000: "a full keyboard path, visible focus, correct semantics, live announcements, managed focus and no serious axe finding",
    },
  },
  {
    id: "data-feedback",
    label: "Data feedback",
    anchors: {
      0: "state changes are invisible",
      500: "changes show, but a count or a state is stale or inconsistent",
      1000: "every change shows at once; counts, progress and remaining time agree everywhere",
    },
  },
  {
    id: "brief-fit",
    label: "Brief fit",
    anchors: {
      0: "no part of the Tide brief",
      500: "the core parts are present, with one missing or partial (no stop control, no weekly view)",
      1000: "all present and working: timeline, drag (pointer and keyboard), add, edit, complete and remove, a timer to start, pause and stop against the timeline, a weekly review with plausible data, no network",
    },
  },
  {
    id: "distinctness",
    label: "Distinctness",
    anchors: {
      0: "the vision is absent or a copy of another",
      500: "differs in palette and some layout, but shares structure, type or motion with another",
      1000: "differs from the other four visions of the same run in layout, type, colour and motion at a glance (scored within the run)",
    },
  },
] as const satisfies ReadonlyArray<Criterion>

/** The id of a web criterion. */
export type CriterionId = (typeof CRITERIA)[number]["id"]

/** The 15 criterion ids, in the order of {@link CRITERIA}. */
export const CRITERION_IDS: ReadonlyArray<CriterionId> = CRITERIA.map((criterion) => criterion.id)

/**
 * The rubric as the judge prompt and the docs print it: the scale anchors, then each criterion with
 * its three anchors. The text is stable under the repository's formatter, so a prompt can embed
 * it.
 */
export const renderRubric = () =>
  [
    `Rubric ${WEB_RUBRIC}. Every criterion is scored per vision as an integer from 0 to ${MAX_SCORE}.`,
    "",
    "Scale anchors for every criterion:",
    "",
    `- 0: ${SCALE_ANCHORS[0]}`,
    `- 500: ${SCALE_ANCHORS[500]}`,
    `- 1000: ${SCALE_ANCHORS[1000]}`,
    "",
    DEFECT_GUIDE,
    "",
    ...CRITERIA.flatMap((criterion) => [
      `### ${criterion.id} (${criterion.label})`,
      "",
      `- 0: ${criterion.anchors[0]}`,
      `- 500: ${criterion.anchors[500]}`,
      `- 1000: ${criterion.anchors[1000]}`,
      "",
    ]),
  ]
    .join("\n")
    .trimEnd()
