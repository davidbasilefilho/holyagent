import { realpathSync } from "node:fs"

import { Effect } from "effect"

import { bunxReleaseChannel } from "../../../core/src/setup/package-runner.ts"
import { savedChannel } from "../setup/channel.ts"
import { added, hint, present, type Report } from "../setup/report.ts"
import { askChannel } from "../telemetry/choices.ts"

type Env = Readonly<Record<string, string | undefined>>

// The settings module carries the config schema, so only a run that writes the channel loads it.
const settings = () => Effect.promise(() => import("@holyagent/core/config/settings.ts"))

/** What one setup run does about the release channel. */
export interface ChannelStep {
  readonly env: Env
  /** The `--channel` value, already checked, or undefined when the flag is not given. */
  readonly choice: string | undefined
  readonly dryRun: boolean
  /** Interactive setup in a terminal: put the question while no answer is saved. */
  readonly ask?: boolean
  /** Say in one `~` line that no answer is saved, which is the skill's and a cloud run's cue. */
  readonly remind?: boolean
  /**
   * The folder of the running package, which names the channel a `bunx holyagent@<tag>` run asked
   * for.
   */
  readonly installedPackageRoot?: string
}

/** What each channel does to the environment's setup line, in a few words. */
const implication = (channel: string) =>
  channel === "latest" || channel === "dev"
    ? `each start of a cloud environment runs what holyagent@${channel} is then`
    : `each start of a cloud environment runs ${channel}, which never changes`

/**
 * Applies the release channel answer of a setup run and reports it:
 *
 * 1. `--channel`, else the answer the terminal setup asks for while none is saved, else the channel a
 *    `bunx holyagent@latest` or `@dev` run was started as (see `bunxReleaseChannel`), while none is
 *    saved, is saved as `releaseChannel` in the user config;
 * 2. With none of them and none saved, a run that `remind`s says in one `~` line that the answer is
 *    open and that the cloud setup line runs `latest`;
 * 3. A saved answer is never replaced except by `--channel`.
 *
 * A dry run reports what it would save and writes nothing. A failure to write is a `!` line.
 */
export const channelStep = Effect.fn("channelStep")(function* (step: ChannelStep) {
  const { env, choice, dryRun } = step
  const saved = yield* savedChannel(env)
  const asked =
    choice === undefined && saved === undefined && step.ask === true && !dryRun
      ? yield* askChannel()
      : undefined
  const roots =
    step.installedPackageRoot === undefined
      ? []
      : [
          step.installedPackageRoot,
          yield* Effect.try(() => realpathSync(step.installedPackageRoot as string)).pipe(
            Effect.orElseSucceed(() => step.installedPackageRoot as string),
          ),
        ]
  const detected =
    choice === undefined && saved === undefined ? bunxReleaseChannel(env, roots) : undefined
  const wanted = choice ?? asked ?? detected
  if (wanted === undefined)
    return {
      lines:
        saved === undefined && step.remind === true
          ? [
              hint(
                "channel: not chosen yet; the cloud setup line runs latest. Choose with --channel latest|dev|<version>",
              ),
            ]
          : [],
      ok: true,
    } satisfies Report
  if (wanted === saved)
    return {
      lines: choice === undefined ? [] : [present(`channel: ${wanted} is already saved`)],
      ok: true,
    } satisfies Report
  if (dryRun) return { lines: [hint(`channel: would save ${wanted}`)], ok: true } satisfies Report
  const source =
    choice !== undefined
      ? ""
      : detected !== undefined
        ? " (the release this run was started as)"
        : ""
  return yield* Effect.gen(function* () {
    const core = yield* settings()
    const key = yield* core.requireSetting("releaseChannel")
    yield* core.setSetting({ env, root: undefined }, "user", key, wanted)
    return {
      lines: [added(`channel: saved ${wanted}${source}; ${implication(wanted)}`)],
      ok: true,
    } satisfies Report
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed({
        lines: [
          `! channel: could not save ${wanted}: ${error instanceof Error ? error.message : String(error)}`,
        ],
        ok: false,
      } satisfies Report),
    ),
  )
})
