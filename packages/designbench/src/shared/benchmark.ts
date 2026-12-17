/** The two conditions of a round, as `scripts/benchmark/schema.ts` names them. */
export const CONDITIONS = ["baseline", "holyagent"] as const

/** One condition of a round. */
export type Condition = (typeof CONDITIONS)[number]

/** The widths, in pixels, every vision of a web run is captured at. */
export const WIDTHS = [375, 768, 1280] as const

/** One capture width. */
export type Width = (typeof WIDTHS)[number]

/** How many visions a run has. */
export const VISION_COUNT = 5

/** The visions of a run, numbered from 1. */
export const VISIONS = [1, 2, 3, 4, 5] as const

/** What a condition is called on the site. */
export const CONDITION_LABELS: Readonly<Record<Condition, string>> = {
  baseline: "Baseline",
  holyagent: "HolyAgent",
}
