// The five groups a judge scores a vision on, as the site words them; a person scores the four that
// need no brief (`HUMAN_GROUPS`), since the site does not show them the brief. The ids, labels and
// member criteria are those of `GROUPS` in `scripts/benchmark/scores.ts`, which the Effect schemas
// of the export use; this copy carries no Effect so the browser does not load it, and a test keeps
// the two equal. A description is shown only to the person rating, so it says only what a person
// can see on the page (whether reusable components were used, or what a screen reader announces,
// is the judge's to check), with no example of a good or a poor one.

/** One group of criteria a person scores together. */
export interface Group {
  readonly id: string
  readonly label: string
  /** The judge's criteria the group spans, in the rubric's order. */
  readonly criteria: ReadonlyArray<string>
  /** What to look at, in the few words the scoring panel shows. */
  readonly gist: string
  /** What counts in the group, in a sentence or two, for a person who opens the detail. */
  readonly counts: string
  /** Set when only the judge scores the group: it needs the brief, which a person is not shown. */
  readonly judgeOnly?: true
}

/** The groups the judge scores, in order; a person scores {@link HUMAN_GROUPS}. */
export const GROUPS = [
  {
    id: "look",
    label: "Look",
    criteria: ["design-system", "contrast"],
    gist: "Palette, type, consistency, contrast",
    counts:
      "The visual system has character and suits the product (a palette and type with intent, not a default look), every element on the page looks like part of one family (one set of colours with none out of place, matching type, shapes, buttons and dialogs), and text and controls stay readable against what they sit on.",
  },
  {
    id: "arrangement",
    label: "Layout",
    criteria: ["composition", "layout", "spacing", "hierarchy", "placement", "density"],
    gist: "Order, alignment, spacing, sizes, density",
    counts:
      "Where things go: one clear focal point and a reading order that follows the task, aligned edges, even spacing, an obvious ranking of what matters, controls sized and placed where you need them, and a density that fits the job: one desktop screen shows much of the task, with small gaps between and around items (no tall gaps between rows or sections, no oversized padding, no empty band below the content), whatever the page is about.",
  },
  {
    id: "adapts",
    label: "Adapts",
    criteria: ["responsiveness", "accessibility"],
    gist: "Every screen size, keyboard alone",
    counts:
      "It holds up at every screen size you try, and you can do everything with the keyboard alone, always seeing where the focus is.",
  },
  {
    id: "feel",
    label: "Feel",
    criteria: ["interactivity", "motion", "data-feedback"],
    gist: "Hover, focus, press, motion, feedback",
    counts:
      "How it responds: controls react when you hover, focus and press them, motion explains a change without getting in the way (a page or route that loads enters with a short transition), and what you change shows at once, with progress and errors when they apply.",
  },
  {
    id: "brief",
    label: "Brief",
    criteria: ["brief-fit", "distinctness"],
    judgeOnly: true,
    gist: "Fit to the brief, point of view",
    counts:
      "It is the product the brief asked for, with a point of view of its own rather than a generic one.",
  },
] as const satisfies ReadonlyArray<Group>

/** The id of a group. */
export type GroupId = (typeof GROUPS)[number]["id"]

/** The ids of {@link GROUPS}, in scoring order. */
export const GROUP_IDS: ReadonlyArray<GroupId> = GROUPS.map((group) => group.id)

/**
 * The groups a person scores, in order: {@link GROUPS} without the ones only the judge scores. A
 * score a person saved under a judge-only group counts for nothing in their progress.
 */
export const HUMAN_GROUPS: ReadonlyArray<(typeof GROUPS)[number]> = GROUPS.filter(
  (group) => !("judgeOnly" in group),
)

/** The ids of {@link HUMAN_GROUPS}, in scoring order. */
export const HUMAN_GROUP_IDS: ReadonlyArray<GroupId> = HUMAN_GROUPS.map((group) => group.id)

/** A group by its id. */
export const groupById = (id: string): Group | undefined => GROUPS.find((group) => group.id === id)

/** How a vision compares with the baseline's vision of the same number, in one group. */
export const VERSUS = ["worse", "equal", "better"] as const

/** One comparison mark. */
export type Versus = (typeof VERSUS)[number]

/** The words of each comparison mark. */
export const VERSUS_LABELS: Readonly<Record<Versus, string>> = {
  worse: "Worse",
  equal: "Equal",
  better: "Better",
}

/** What a person's note stores in place of a group: it counts for every group of its vision. */
export const ALL_GROUPS = "all"

/**
 * The group a criterion or a group id belongs to, or `undefined` for anything else, such as a
 * person's note, which counts for every group ({@link ALL_GROUPS}).
 */
export const groupOf = (id: string): GroupId | undefined =>
  GROUPS.find((group) => group.id === id || (group.criteria as ReadonlyArray<string>).includes(id))
    ?.id
