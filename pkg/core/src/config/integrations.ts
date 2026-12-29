/**
 * The integrations whose own section may override a shared setting and that have an on/off switch.
 * A module of its own, so the light setup code that asks only for the switches (the SessionStart
 * hook among it) names them without loading the config schema.
 */
export const INTEGRATIONS = ["claude", "pi", "codex", "agy"] as const

/** One integration of {@link INTEGRATIONS}. */
export type Integration = (typeof INTEGRATIONS)[number]

/**
 * The integrations whose models can sit on the council. `agy` is not one yet: no read-only headless
 * run of it has been checked.
 */
export const COUNCIL_INTEGRATIONS = [
  "claude",
  "pi",
  "codex",
] as const satisfies ReadonlyArray<Integration>

/** One integration of {@link COUNCIL_INTEGRATIONS}. */
export type CouncilIntegration = (typeof COUNCIL_INTEGRATIONS)[number]

/** The integrations whose runs telemetry records. A run under `agy` is not recorded yet. */
export const RECORDED_INTEGRATIONS = [
  "claude",
  "pi",
  "codex",
] as const satisfies ReadonlyArray<Integration>
