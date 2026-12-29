/** The oldest Node that runs the bundles when no Bun is found, as `[major, minor]`. */
export const NODE_FLOOR: readonly [number, number]

/** Whether a Node version (`process.versions.node` by default) is at or above the floor. */
export function nodeSupported(version?: string): boolean

/** Starts the CLI bundle of a surface with Bun, else with Node. */
export function launch(surface: "agent" | "public"): void
