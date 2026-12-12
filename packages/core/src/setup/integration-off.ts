import { Effect } from "effect"

import { removePiPackages } from "./pi-install.ts"
import type { Report } from "./report.ts"
import { setup } from "./steps.ts"

/** What turning an integration off was asked to do. */
export interface TurnOffOptions {
  /** Say what would be taken back and write nothing. */
  readonly dryRun: boolean
  /** The directory the run is in: where Pi's project settings are found from. */
  readonly cwd: string
}

/**
 * Turning the Claude Code or Pi integration off: takes back what its setup wrote and recorded, and
 * nothing else. Claude Code's part is `setup --undo` (the recorded keys of the user settings, each
 * removed only while it still equals what setup wrote). Pi's part is that undo for the Pi tool
 * settings and T3 Code's settings, then `pi remove` for each package setup installed
 * ({@link removePiPackages}); the HolyAgent config, Pi itself, ctx7 and the CLI stay, since the
 * user or another integration still uses them. Whatever stays because the user changed it, or
 * because setup never recorded it, gets a `~` line that says to remove it by hand. Honors `dryRun`:
 * the lines say what would go and nothing is written or run. The switch itself is the caller's to
 * write. Codex is turned off by the runtime, which owns Codex's profile.
 */
export const turnOffIntegration = Effect.fn("turnOffIntegration")(function* (
  env: Parameters<typeof setup>[0],
  integration: "claude" | "pi",
  options: TurnOffOptions,
) {
  const undone = yield* setup(env, {
    subagentCacheTtl: "1h",
    dryRun: options.dryRun,
    skipCtx7: true,
    undo: true,
    target: integration,
    scope: "user",
    cwd: options.cwd,
  })
  if (integration === "claude") return undone
  const packages = yield* removePiPackages(env, {
    scope: "user",
    cwd: options.cwd,
    dryRun: options.dryRun,
  }).pipe(
    Effect.catchTag("SetupFailure", (error) =>
      Effect.succeed([`! pi packages: ${error.message}`] as ReadonlyArray<string>),
    ),
  )
  return {
    ok: undone.ok && !packages.some((line) => line.startsWith("! ")),
    lines: [...undone.lines, ...packages],
  } satisfies Report
})
