import { Effect } from "effect"

import type { Env } from "./environment.ts"
import { removePiPackages } from "./pi-install.ts"
import { recordedProjectToolSettings } from "./pi-settings.ts"
import { readRecorded } from "./record.ts"
import { hint, type Report } from "./report.ts"
import { settingsFile } from "./scope.ts"
import { DEFAULT_CACHE_TTL, undoUserSettings } from "./settings.ts"
import { asStep, setup } from "./steps.ts"

/** What turning an integration off was asked to do. */
export interface TurnOffOptions {
  /** Say what would be taken back and write nothing. */
  readonly dryRun: boolean
  /** The directory the run is in: where Pi's project settings are found from. */
  readonly cwd: string
}

/**
 * Claude Code's settings of the current project, beyond the user's: the untracked `local` file is
 * the user's own, so its recorded keys are undone like the user's; the shared `project` file is the
 * project's collaborators' too, so a record there only gets a `~` line naming the command that
 * undoes it. A scope with no record prints nothing, and one whose file cannot be located (a
 * symlink) is a `~` line and nothing is touched through it.
 */
const projectScopes = Effect.fn("turnOffProjectScopes")(function* (
  env: Env,
  options: TurnOffOptions,
) {
  const lines: Array<string> = []
  const recorded = (scope: "local" | "project") =>
    Effect.gen(function* () {
      const target = yield* settingsFile(env, scope, options.cwd)
      return { ...target, held: (yield* readRecorded(env, target.file)).length > 0 }
    }).pipe(Effect.result)
  const local = yield* recorded("local")
  if (local._tag === "Failure")
    lines.push(hint(`Claude Code local settings: ${local.failure.message}; not checked`))
  else if (local.success.held) {
    if (local.success.notice !== undefined)
      lines.push(hint(`local settings: ${local.success.notice}`))
    lines.push(
      ...(yield* asStep(
        "local settings",
        undoUserSettings({ env, file: local.success.file, dryRun: options.dryRun }),
      )),
    )
  }
  const project = yield* recorded("project")
  if (project._tag === "Failure")
    lines.push(hint(`Claude Code project settings: ${project.failure.message}; not checked`))
  else if (project.success.held)
    lines.push(
      hint(
        `Claude Code project settings: ${project.success.file} holds keys setup recorded and stays, since the project's collaborators share it; \`holyagent setup claude --undo --scope project\` takes them back`,
      ),
    )
  return lines
})

/**
 * Turning the Claude Code or Pi integration off: takes back what its setup wrote and recorded, and
 * nothing else. Claude Code's part is `setup --undo` (the recorded keys of the user settings, each
 * removed only while it still equals what setup wrote), then the same for the current project's
 * untracked `local` settings when setup recorded keys there; a record in the shared `project`
 * settings stays, with a `~` line that names the command that undoes it. Pi's part is that undo for
 * the Pi tool settings and T3 Code's settings, then `pi remove` for each package setup installed
 * ({@link removePiPackages}), which waits for the settings: when undoing them failed the packages
 * stay and a `~` line says so; Pi tool settings recorded in the current project's `.pi` stay with a
 * `~` line naming the command that undoes them. The HolyAgent config, Pi itself, ctx7 and the CLI
 * stay, since the user or another integration still uses them. Whatever stays because the user
 * changed it, or because setup never recorded it, gets a `~` line that says to remove it by hand.
 * Honors `dryRun`: the lines say what would go and nothing is written or run. The switch itself is
 * the caller's to write. Codex is turned off by the runtime, which owns Codex's profile.
 */
export const turnOffIntegration = Effect.fn("turnOffIntegration")(function* (
  env: Parameters<typeof setup>[0],
  integration: "claude" | "pi",
  options: TurnOffOptions,
) {
  const undone = yield* setup(env, {
    subagentCacheTtl: DEFAULT_CACHE_TTL,
    dryRun: options.dryRun,
    skipCtx7: true,
    undo: true,
    target: integration,
    scope: "user",
    cwd: options.cwd,
  })
  if (integration === "claude") {
    const scopes = yield* projectScopes(env, options)
    return {
      ok: undone.ok && !scopes.some((line) => line.startsWith("! ")),
      lines: [...undone.lines, ...scopes],
    } satisfies Report
  }
  // The project's own Pi tool settings stay where setup recorded keys: they are the project's, so
  // a `~` line names the command that takes them back.
  const held = yield* recordedProjectToolSettings(env, options.cwd).pipe(
    Effect.catchTag("SetupFailure", () => Effect.succeed([] as ReadonlyArray<string>)),
  )
  const projectLines = held.map((file) =>
    hint(
      `Pi project settings: ${file} holds keys setup recorded and stays, since the project may share it; \`holyagent setup pi --undo --scope project\` in ${options.cwd} takes them back`,
    ),
  )
  if (!undone.ok)
    return {
      ok: false,
      lines: [
        ...undone.lines,
        ...projectLines,
        hint(
          "pi packages: left installed, because undoing the Pi settings above failed; fix that, then turn Pi off again",
        ),
      ],
    } satisfies Report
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
    ok: !packages.some((line) => line.startsWith("! ")),
    lines: [...undone.lines, ...projectLines, ...packages],
  } satisfies Report
})
