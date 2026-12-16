/** The two conditions of a round, as `scripts/benchmark/schema.ts` names them. */
export const CONDITIONS = ["baseline", "holyagent"] as const

/** One condition of a round. */
export type Condition = (typeof CONDITIONS)[number]

/** The widths, in pixels, every vision is captured at. */
export const WIDTHS = [375, 768, 1280] as const

/** One capture width. */
export type Width = (typeof WIDTHS)[number]

/** How many visions a run has. */
export const VISION_COUNT = 5

/** The visions of a run, numbered from 1. */
export const VISIONS = [1, 2, 3, 4, 5] as const

/** The gates every run is checked against, in the order they are shown. */
export const GATES = ["build", "typecheck", "lint", "console", "axe", "visions"] as const

/** One automatic gate. */
export type GateName = (typeof GATES)[number]

/** What each gate asks, as the viewer words it. */
export const GATE_LABELS: Readonly<Record<GateName, string>> = {
  build: "Build",
  typecheck: "Type check",
  lint: "Lint",
  console: "No console errors",
  axe: "No serious axe violation",
  visions: "Five visions present, each renders",
}

/** What a condition is called on the site. */
export const CONDITION_LABELS: Readonly<Record<Condition, string>> = {
  baseline: "Baseline",
  holyagent: "HolyAgent",
}
