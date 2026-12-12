import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { userConfigFile } from "../config/user-file.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { writeFileAtomic } from "./atomic-file.ts"
import { savedChannel } from "./channel.ts"
import { integrationEnabled } from "./integration.ts"
import { cloudFix, namesCloudSetupLine } from "./settings.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The most failed lines a record keeps, and the longest each is: a notice must stay short. */
const MAX_LINES = 3
const MAX_LINE = 200

/**
 * What a cloud setup run leaves for the next session to read: when it ran, the release that ran,
 * the channel it recorded (null while none is chosen) and the `!` line of each failed step. A run
 * that failed no step has no lines.
 */
const CloudRun = Schema.Struct({
  at: Schema.String,
  version: Schema.String,
  channel: Schema.NullOr(Schema.String),
  failed: Schema.Array(Schema.String),
})
/** The record of one cloud setup run. */
export type CloudRun = typeof CloudRun.Type

const decodeRun = Schema.decodeUnknownOption(Schema.fromJsonString(CloudRun), {
  onExcessProperty: "error",
})

/**
 * The file of the last cloud setup run: `cloud-setup.json` beside the user config, in the shared
 * `.holyagent` folder of `HOLYAGENT_HOME`, else the home directory. A cloud container keeps it for
 * the session that follows the script, which reads it at its start.
 */
export const cloudRunFile = (env: Env): string =>
  join(dirname(userConfigFile(env)), "cloud-setup.json")

/** One line of a report as a notice may carry it: no control characters, one space, cut short. */
const tidy = (line: string): string => {
  const flat = line
    .replace(/\p{Cc}+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
  return flat.length > MAX_LINE ? `${flat.slice(0, MAX_LINE - 1)}…` : flat
}

/**
 * Records the outcome of a cloud setup run: the release that ran, the saved channel (null while
 * none is chosen, whatever release the run was started as) and the `!` lines of its report, which
 * are the failed steps. The file is written whole (see {@link writeFileAtomic}). A failure to write
 * is ignored: the run must still exit 0, and the next session then reports a missing run.
 */
export const recordCloudRun = (
  env: Env,
  version: string,
  lines: ReadonlyArray<string>,
): Effect.Effect<void> =>
  savedChannel(env).pipe(
    Effect.flatMap((channel) => {
      const run: CloudRun = {
        at: new Date().toISOString(),
        version,
        channel: channel ?? null,
        failed: lines
          .filter((line) => line.startsWith("! "))
          .slice(0, MAX_LINES)
          .map(tidy),
      }
      return writeFileAtomic(cloudRunFile(env), JSON.stringify(run))
    }),
    Effect.ignore,
  )

/** The record of the last cloud setup run, or undefined when there is none or it cannot be read. */
export const readCloudRun = (env: Env): Effect.Effect<CloudRun | undefined> =>
  Effect.try(() => readFileSync(cloudRunFile(env), "utf8")).pipe(
    Effect.map((text) => Option.getOrUndefined(decodeRun(text))),
    Effect.orElseSucceed((): CloudRun | undefined => undefined),
  )

/**
 * The line the SessionStart hook adds in a claude.ai cloud session about the environment's setup
 * script, or undefined when there is nothing to say. The script ends in `|| true`, so a run that
 * fails, or never starts, would otherwise go unseen:
 *
 * - No record: the script did not run `holyagent setup claude --cloud` in this container, or ran a
 *   release that keeps none; the line names the script's line, unless the setup notice of the same
 *   start (`setup`) already does: a notice that only reports a compaction override or the default
 *   window leaves it out;
 * - A record with failed steps: the line names them (their own `!` text carries each fix) and tells
 *   the root to load the setup skill;
 * - A clean record with no channel chosen: the line says the script runs `latest` and that the setup
 *   skill asks once;
 * - A clean record with a channel: nothing.
 *
 * Reads two small files and writes nothing; with the Claude Code integration off it says nothing.
 */
export const cloudRunNotice = (
  env: Env,
  setup: string | undefined,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!inCloudSession(env) || !(yield* integrationEnabled(env, "claude"))) return undefined
    const skill = "Load the holyagent:setup skill before the user's task."
    const run = yield* readCloudRun(env)
    if (run === undefined)
      return setup !== undefined && namesCloudSetupLine(setup)
        ? undefined
        : `holyagent: no record that the environment's setup script ran \`holyagent setup claude --cloud\` in this container (it did not run, or it ran a release that keeps none): ${cloudFix(yield* savedChannel(env))}.`
    if (run.failed.length > 0)
      return `holyagent: the environment's cloud setup run (release ${run.version}) failed: ${run.failed.map(tidy).join(" ")} Fix that and start a new session, which runs the script again. ${skill}`
    return run.channel === null
      ? `holyagent: the release channel of the environment's setup line is not chosen, so it runs latest. ${skill} It asks once and saves the answer on the line.`
      : undefined
  })
