/**
 * The two conditions every round compares, as `scripts/benchmark/schema.ts` names them. A round may
 * also hold the Sonnet-builder arm ({@link ARM_CONDITION}).
 */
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

/**
 * The Sonnet-builder arm: the HolyAgent build with every subagent on the default tier. It is
 * recorded beside the two conditions above, and a round that ran it shows it as one more column of
 * its run table.
 */
export const ARM_CONDITION = "holyagent-sonnet"

/** The arm's condition id. */
export type ArmCondition = typeof ARM_CONDITION

/** The condition of a run: one of the two of {@link Condition}, or the Sonnet-builder arm. */
export type RunCondition = Condition | ArmCondition

/** Every condition a run folder may be of, the two of a round first and the arm after them. */
export const RUN_CONDITIONS: ReadonlyArray<RunCondition> = [...CONDITIONS, ARM_CONDITION]

/** What a run's condition is called on the site, the arm included. */
export const RUN_CONDITION_LABELS: Readonly<Record<RunCondition, string>> = {
  baseline: "Baseline",
  holyagent: "HolyAgent",
  "holyagent-sonnet": "HolyAgent (Sonnet builders)",
}

/** What a condition is called on the site. */
export const CONDITION_LABELS: Readonly<Record<Condition, string>> = {
  baseline: "Baseline",
  holyagent: "HolyAgent",
}
