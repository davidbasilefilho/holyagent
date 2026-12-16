import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { Effect, Option, Schema } from "effect"

import { userConfigFile } from "../config/user-file.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { writeFileAtomic } from "./atomic-file.ts"
import { pluginRef, releaseCore, savedChannel } from "./channel.ts"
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

// Only the version is read; the manifest's other keys are the plugin loader's, so they stay out of
// the decode instead of failing it.
const decodeManifest = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ version: Schema.String })),
)

/**
 * The version of the HolyAgent plugin whose hook is running, read from the manifest of the plugin
 * folder Claude Code gives its hooks (`CLAUDE_PLUGIN_ROOT`), or undefined when there is no such
 * folder or no version in it: a session reads it once, at its start, which is what it loaded.
 */
export const loadedPluginVersion = (env: Env): Effect.Effect<string | undefined> => {
  const root = env.CLAUDE_PLUGIN_ROOT
  return root === undefined || root === ""
    ? Effect.succeed(undefined)
    : Effect.try(() => readFileSync(join(root, ".claude-plugin", "plugin.json"), "utf8")).pipe(
        Effect.map((text) => Option.getOrUndefined(decodeManifest(text))?.version),
        Effect.orElseSucceed((): string | undefined => undefined),
      )
}

/** What {@link cloudPluginCheck} found: whether the loaded plugin is the channel's, and the words. */
export interface PluginCheck {
  readonly ok: boolean
  readonly text: string
}

/**
 * Whether the HolyAgent plugin a claude.ai cloud session loaded is the release of the channel the
 * person chose. The loaded version is the one {@link loadedPluginVersion} reads, else `running`,
 * the version of the caller's own bundle when that bundle is the plugin's. Undefined when there is
 * nothing to compare: not a cloud session, no loaded version, no run on record, a channel with no
 * plugin of its own (`latest`, or none: claude.ai syncs the plugin from main, which need not be the
 * release the CLI of that channel is), or a version that is not `major.minor.patch`. A dev build is
 * published as `0.5.1-dev.<date>.<commit>` while its plugin says `0.5.1`, so only the numbers
 * compare. The release compared is the one the environment's setup run recorded (the `bunx
 * holyagent@<channel>` it ran), which is what the channel was when the session started.
 *
 * A mismatch names the fix: the setup line of the channel, whose run writes the settings that load
 * its plugin, and, when that line is already the setup script, the copy claude.ai syncs from the
 * account, which loads in place of the channel's (or beside it) until it is turned off there. Reads
 * one small file and writes nothing.
 */
export const cloudPluginCheck = (
  env: Env,
  running?: string,
): Effect.Effect<PluginCheck | undefined> =>
  inCloudSession(env)
    ? Effect.gen(function* () {
        const loaded = (yield* loadedPluginVersion(env)) ?? running
        return loaded === undefined ? undefined : comparePlugin(yield* readCloudRun(env), loaded)
      })
    : Effect.succeed(undefined)

/** The comparison of {@link cloudPluginCheck} for a run already read. */
const comparePlugin = (run: CloudRun | undefined, loaded: string): PluginCheck | undefined => {
  const channel = run?.channel ?? undefined
  if (run === undefined || channel === undefined || pluginRef(channel) === undefined)
    return undefined
  const have = releaseCore(loaded)
  const want = releaseCore(run.version)
  if (have === undefined || want === undefined) return undefined
  if (have === want)
    return {
      ok: true,
      text: `the loaded plugin ${loaded} is the one channel ${channel} runs (${run.version})`,
    }
  return {
    ok: false,
    text: `this session loaded the HolyAgent plugin ${loaded}, but channel ${channel} runs ${run.version}; ${cloudFix(channel)}, which writes the settings that load that plugin; if that line is already the setup script, turn off the HolyAgent plugin that claude.ai syncs from the account (it follows main) and start a new session`,
  }
}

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
 * - A clean record: nothing, unless the plugin this session loaded (see {@link loadedPluginVersion})
 *   differs from the release of the channel the run was on (see {@link cloudPluginCheck}), when the
 *   line names the fix. An unchosen release channel is no failure of the run; the setup gaps report
 *   it as a question (see `setupGaps`).
 *
 * Reads three small files and writes nothing; with the Claude Code integration off it says nothing.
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
    const loaded = yield* loadedPluginVersion(env)
    const plugin = loaded === undefined ? undefined : comparePlugin(run, loaded)
    return plugin === undefined || plugin.ok
      ? undefined
      : `holyagent: ${plugin.text}. Tell the user once.`
  })
