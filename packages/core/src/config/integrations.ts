/**
 * The integrations whose own section may override a shared setting and that have an on/off switch.
 * A module of its own, so the light setup code that asks only for the switches (the SessionStart
 * hook among it) names them without loading the config schema.
 */
export const INTEGRATIONS = ["claude", "pi", "codex"] as const

/** One integration of {@link INTEGRATIONS}. */
export type Integration = (typeof INTEGRATIONS)[number]
