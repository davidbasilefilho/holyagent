import { realpathSync } from "node:fs"

import { loadSettings } from "@holyagent/core/config/settings-lazy.ts"
import { savedChannel } from "@holyagent/core/setup/channel.ts"
import { errorMessage } from "@holyagent/core/setup/errors.ts"
import { bunxReleaseChannel } from "@holyagent/core/setup/package-runner.ts"
import { added, hint, present, type Report } from "@holyagent/core/setup/report.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

/** What one setup run does about the release channel. */
export interface ChannelStep {
  readonly env: Env
  /** The `--channel` value, already checked, or undefined when the flag is not given. */
  readonly choice: string | undefined
  readonly dryRun: boolean
  /** Say in one `~` line that no answer is saved: a cloud run's note, which is never asked here. */
  readonly remind?: boolean
  /**
   * The folder of the running package, which names the release a `bunx holyagent@<tag>` run was
   * started as: said in the line of a run that has no answer, never saved.
   */
  readonly installedPackageRoot?: string
}

/** What each channel does to the environment's setup line, in a few words. */
const implication = (channel: string) =>
  channel === "latest" || channel === "next" || channel === "dev"
    ? `each start of a cloud environment runs what holyagent@${channel} is then`
    : `each start of a cloud environment runs ${channel}, which never changes`

/** The line of a run that has no answer: it is open, and the cloud setup line runs `latest`. */
const notChosen = (started: string | undefined) =>
  hint(
    `channel: not chosen yet${started === undefined ? "" : ` (this run was started as holyagent@${started}, which is not saved)`}; the cloud setup line runs latest. Choose with --channel latest|next|dev|<version>`,
  )

/**
 * Applies the release channel answer of a setup run and reports it:
 *
 * 1. `--channel` is saved as `releaseChannel` in the user config. No terminal setup asks for it: the
 *    channel picks the line of a cloud environment, so only a cloud session is asked (by the setup
 *    skill, which `setup status` tells to);
 * 2. With no flag and none saved, a run that `remind`s says in one `~` line that the answer is open
 *    and that the cloud setup line runs `latest`. The release a `bunx holyagent@latest`, `@next` or
 *    `@dev` run was started as (see `bunxReleaseChannel`) is named in that line but never saved: it
 *    is where the run came from, not an answer, so nothing is written unasked;
 * 3. A saved answer is never replaced except by `--channel`.
 *
 * A dry run reports what it would save and writes nothing. A failure to save an answer given on
 * purpose is a `!` line.
 */
export const channelStep = Effect.fn("channelStep")(function* (step: ChannelStep) {
  const { env, choice, dryRun } = step
  const saved = yield* savedChannel(env)
  const wanted = choice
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
    const core = yield* loadSettings()
    const key = yield* core.requireSetting("releaseChannel")
    yield* core.setSetting({ env, root: undefined }, "user", key, wanted)
    return {
      lines: [added(`channel: saved ${wanted}; ${implication(wanted)}`)],
      ok: true,
    } satisfies Report
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed({
        lines: [`! channel: could not save ${wanted}: ${errorMessage(error)}`],
        ok: false,
      } satisfies Report),
    ),
  )
})
