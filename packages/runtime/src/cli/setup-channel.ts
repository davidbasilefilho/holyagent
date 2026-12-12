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
   * The folder of the running package, which names the release a `bunx holyagent@<tag>` run was
   * started as: said in the line of a run that has no answer, never saved.
   */
  readonly installedPackageRoot?: string
}

/** What each channel does to the environment's setup line, in a few words. */
const implication = (channel: string) =>
  channel === "latest" || channel === "dev"
    ? `each start of a cloud environment runs what holyagent@${channel} is then`
    : `each start of a cloud environment runs ${channel}, which never changes`

/** The line of a run that has no answer: it is open, and the cloud setup line runs `latest`. */
const notChosen = (started: string | undefined) =>
  hint(
    `channel: not chosen yet${started === undefined ? "" : ` (this run was started as holyagent@${started}, which is not saved)`}; the cloud setup line runs latest. Choose with --channel latest|dev|<version>`,
  )

/**
 * Applies the release channel answer of a setup run and reports it:
 *
 * 1. `--channel`, else the answer the terminal setup asks for while none is saved, is saved as
 *    `releaseChannel` in the user config;
 * 2. With neither and none saved, a run that `remind`s says in one `~` line that the answer is open
 *    and that the cloud setup line runs `latest`, which is the cue to ask. The release a `bunx
 *    holyagent@latest` or `@dev` run was started as (see `bunxReleaseChannel`) is named in that
 *    line but never saved: it is where the run came from, not an answer, so the person is still
 *    asked and nothing is written unasked;
 * 3. A saved answer is never replaced except by `--channel`.
 *
 * A dry run reports what it would save and writes nothing. A failure to save an answer given on
 * purpose is a `!` line.
 */
export const channelStep = Effect.fn("channelStep")(function* (step: ChannelStep) {
  const { env, choice, dryRun } = step
  const saved = yield* savedChannel(env)
  const asked =
    choice === undefined && saved === undefined && step.ask === true && !dryRun
      ? yield* askChannel()
      : undefined
  const wanted = choice ?? asked
  if (wanted === undefined) {
    if (saved !== undefined || step.remind !== true) return { lines: [], ok: true } satisfies Report
    const roots =
      step.installedPackageRoot === undefined
        ? []
        : [
            step.installedPackageRoot,
            yield* Effect.try(() => realpathSync(step.installedPackageRoot as string)).pipe(
              Effect.orElseSucceed(() => step.installedPackageRoot as string),
            ),
          ]
    return { lines: [notChosen(bunxReleaseChannel(env, roots))], ok: true } satisfies Report
  }
  if (wanted === saved)
    return {
      lines: choice === undefined ? [] : [present(`channel: ${wanted} is already saved`)],
      ok: true,
    } satisfies Report
  if (dryRun) return { lines: [hint(`channel: would save ${wanted}`)], ok: true } satisfies Report
  return yield* Effect.gen(function* () {
    const core = yield* settings()
    const key = yield* core.requireSetting("releaseChannel")
    yield* core.setSetting({ env, root: undefined }, "user", key, wanted)
    return {
      lines: [added(`channel: saved ${wanted}; ${implication(wanted)}`)],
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
