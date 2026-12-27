import { basename } from "node:path"

import { Effect, Option } from "effect"

import { inCloudSession } from "../vcs/identity.ts"
import { savedChannel } from "./channel.ts"
import { managedCtx7Bin } from "./context7.ts"
import { type Env, userFiles } from "./environment.ts"
import { integrationEnabled, integrationOffText } from "./integration.ts"
import { projectSettingsFiles } from "./scope.ts"
import {
  CLOUD_WINDOW_NOTE,
  cloudFix,
  COMPACTION_KEYS,
  compactionAnswered,
  compactionKept,
  compactionOverride,
  compactionWindowDefaulted,
  missingSettingKeys,
} from "./settings.ts"
import { findCommand } from "./shell.ts"

/**
 * What a Claude Code setup lacks that setup repairs without asking: `ctx7` when it is not found (on
 * the search path, in Bun's global bin directory or in HolyAgent's tool directory), and `user
 * settings keys` when a required key is missing from the user settings, the project and local
 * settings of the session folder (`cwd`) counting towards the keys. A project or local file that
 * cannot be read adds nothing, so it never hides a gap; the user file that cannot be read says
 * nothing. Reads files and looks commands up; runs no process and writes nothing.
 */
export const setupLacks = (env: Env, cwd?: string): Effect.Effect<ReadonlyArray<string>> => {
  const cloud = inCloudSession(env)
  const ctx7 = Option.orElse(findCommand(env, "ctx7", { includeBunBin: true }), () =>
    findCommand(env, "ctx7", { directory: managedCtx7Bin(env) }),
  )
  const gaps = Effect.fn("gaps")(function* (file: string, channel: string | undefined) {
    const answered = yield* compactionAnswered(env, file).pipe(Effect.orElseSucceed(() => false))
    return (yield* missingSettingKeys(file, cloud, false, channel)).filter(
      (key) => !answered || !COMPACTION_KEYS.includes(key),
    )
  })
  const lacking = (file: string, channel: string | undefined) =>
    gaps(file, channel).pipe(
      Effect.map((found): ReadonlyArray<string> | undefined => found),
      Effect.orElseSucceed(() => undefined),
    )
  const missing = Effect.gen(function* () {
    // The plugin entries a cloud session needs depend on the channel, so it is read only there.
    const channel = cloud ? yield* savedChannel(env) : undefined
    const user = yield* gaps(userFiles(env).settings, channel)
    if (cwd === undefined || user.length === 0) return user
    const others = yield* Effect.all(
      (yield* projectSettingsFiles(cwd)).map((file) => lacking(file, channel)),
    )
    return user.filter((key) => others.every((found) => found === undefined || found.includes(key)))
  })
  return missing.pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
    Effect.map((keys) => [
      ...(Option.isNone(ctx7) ? ["ctx7"] : []),
      ...(keys.length === 0 ? [] : ["user settings keys"]),
    ]),
  )
}

/** What setup still has open, as the one detector of the setup gaps finds it. */
export interface FoundGaps {
  /** The missing items setup repairs by itself (see {@link setupLacks}). */
  readonly lacks: ReadonlyArray<string>
  /** The questions only the person can answer, by name: `telemetry` and `release channel`. */
  readonly questions: ReadonlyArray<string>
}

/** When and how the questions of setup are asked. */
const LATER =
  "They can wait: once the user's request is done, load the holyagent:setup skill and ask them with the question tool, never in the text of an answer. With no question tool, leave them for another session and say nothing about them."

/**
 * The one line a SessionStart hook adds when HolyAgent's setup is incomplete, or undefined when it
 * is complete. Incomplete means `ctx7` is not found (on the search path, in Bun's global bin
 * directory or in HolyAgent's tool directory) or a required key of the user settings is missing;
 * `includeGitInstructions` is no required key, so it is never named. The project and local settings
 * of the session's folder (`cwd`) count towards the keys too, so the line stops once `setup --scope
 * project|local` has run there. The line tells the root to load the setup skill before the user's
 * task. It reads files and looks commands up and nothing more: no process is spawned, nothing is
 * installed and nothing is written. In a claude.ai cloud session the plugin entries are required
 * only for a saved `next`, `dev` or exact-version channel, whose plugin the settings load in place
 * of the one claude.ai syncs; the line then also names the fix, adding {@link cloudFix}'s
 * environment setup script, which takes effect from the next new session. A file that is not a JSON
 * object, or a record that cannot be read, is not reported, since setup cannot repair it. A project
 * file whose compaction question was answered (the keys written, or kept out of the shared
 * settings) counts as holding the compaction keys. When the user settings override HolyAgent's
 * compaction window (a larger per-model `autoCompactWindow`, `autoCompactEnabled: false` or a
 * larger `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the settings `env`, see {@link compactionOverride}),
 * one more sentence suggests `/autocompact auto all` and offers `--compaction keep`, alone when
 * setup is otherwise complete; a window that holds adds nothing, and neither does an override once
 * a `keep` answer is recorded for the user settings or the local settings of the session folder.
 * The root `agent` counts like every other key: a user settings file without it is incomplete (a
 * value the user set is never reported). In a cloud session whose settings and process environment
 * set no compaction window (see {@link compactionWindowDefaulted}), {@link CLOUD_WINDOW_NOTE} joins
 * the line; with a window set the cloud check says nothing more than before. With the Claude Code
 * integration off (`claude.enable`, see {@link integrationEnabled}) none of this is looked up: the
 * one line says the integration is off and how to turn it on. Open questions alone wait until the
 * request is done, since they are never what the person came for. `found`, the gaps the caller's
 * detector already found (see {@link FoundGaps}), replaces the lookup of the missing items and adds
 * the questions only the person can answer (telemetry, the cloud release channel) to the one line,
 * which then names every open item and nothing else.
 */
export const setupNotice = (
  env: Env,
  cwd?: string,
  found?: FoundGaps,
): Effect.Effect<string | undefined> => {
  const cloud = inCloudSession(env)
  // A `keep` recorded for the user settings or the session's local settings means the larger window
  // is deliberate, so the line it would add every session stays out.
  const kept = Effect.gen(function* () {
    const local = cwd === undefined ? [] : yield* projectSettingsFiles(cwd)
    const files = [
      userFiles(env).settings,
      ...local.filter((file) => basename(file) === "settings.local.json"),
    ]
    return (yield* Effect.all(files.map((file) => compactionKept(env, file)))).some(Boolean)
  }).pipe(Effect.orElseSucceed(() => false))
  const override = Effect.flatMap(kept, (silenced) =>
    silenced
      ? Effect.succeed(undefined)
      : compactionOverride(userFiles(env).settings).pipe(Effect.orElseSucceed(() => undefined)),
  )
  const gapsFound: Effect.Effect<FoundGaps> =
    found === undefined
      ? setupLacks(env, cwd).pipe(Effect.map((lacks) => ({ lacks, questions: [] })))
      : Effect.succeed(found)
  // A cloud session reads its settings once, when it starts, so the line only reports the window
  // that session compacts at; the environment's setup script is what sets it. A user file that
  // cannot be read says nothing, like the keys.
  const windowless = cloud
    ? Effect.gen(function* () {
        const others = cwd === undefined ? [] : yield* projectSettingsFiles(cwd)
        return yield* compactionWindowDefaulted(env, userFiles(env).settings, others)
      }).pipe(Effect.orElseSucceed(() => false))
    : Effect.succeed(false)
  const checked = Effect.all([gapsFound, override, windowless, savedChannel(env)]).pipe(
    Effect.map(([{ lacks, questions }, overridden, defaulted, channel]) => {
      const skill = "Load the holyagent:setup skill before the user's task."
      const asks = questions.length === 0 ? "" : ` Questions open: ${questions.join(", ")}.`
      const incomplete =
        lacks.length === 0 && questions.length === 0
          ? undefined
          : lacks.length === 0
            ? `holyagent: setup has open questions (${questions.join(", ")}). ${LATER}`
            : cloud
              ? `holyagent: setup is incomplete (missing ${lacks.join(", ")}).${asks} In this claude.ai cloud session, ${cloudFix(channel)}. ${skill}`
              : `holyagent: setup is incomplete (missing ${lacks.join(", ")}).${asks} ${skill}`
      const note =
        overridden === undefined
          ? undefined
          : `holyagent: ${overridden}. Tell the user once; to keep the window, load the holyagent:setup skill and run it with --compaction keep.`
      const lines = [incomplete, note, defaulted ? CLOUD_WINDOW_NOTE : undefined].filter(
        (line) => line !== undefined,
      )
      return lines.length === 0 ? undefined : lines.join(" ")
    }),
  )
  // With the Claude Code integration off, none of the above is looked up: the one line says so.
  return integrationEnabled(env, "claude").pipe(
    Effect.flatMap((on): Effect.Effect<string | undefined> =>
      on
        ? checked
        : Effect.succeed(`holyagent: ${integrationOffText("claude")}. Tell the user once.`),
    ),
  )
}
