/** The oldest Node that runs the bundles when no Bun is found, as `[major, minor]`. */
export const NODE_FLOOR: readonly [number, number]

/** Whether a Node version (`process.versions.node` by default) is at or above the floor. */
export function nodeSupported(version?: string): boolean

/**
 * The `bun.cmd` shim on a Windows `PATH`, or undefined elsewhere and when there is none; `exists`
 * answers whether a file is there.
 */
export function findBunShim(
  env?: Readonly<Record<string, string | undefined>>,
  platform?: NodeJS.Platform,
  exists?: (path: string) => boolean,
): string | undefined

/** Starts the CLI bundle of a surface with Bun, else with Node. */
export function launch(surface: "agent" | "public"): void
