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
 * The one line a SessionStart hook adds when HolyAgent's setup is incomplete, or undefined when it
 * is complete. Incomplete means `ctx7` is not found (on the search path, in Bun's global bin
 * directory or in HolyAgent's tool directory) or a required key of the user settings is missing;
 * `includeGitInstructions` is no required key, so it is never named. The project and local settings
 * of the session's folder (`cwd`) count towards the keys too, so the line stops once `setup --scope
 * project|local` has run there. The line tells the root to load the setup skill before the user's
 * task. It reads files and looks commands up and nothing more: no process is spawned, nothing is
 * installed and nothing is written. In a claude.ai cloud session the plugin entries are not
 * required (claude.ai installs the plugin); the line then also names the fix, adding
 * {@link cloudFix}'s environment setup script, which takes effect from the next new session. A file
 * that is not a JSON object, or a record that cannot be read, is not reported, since setup cannot
 * repair it. A project file whose compaction question was answered (the keys written, or kept out
 * of the shared settings) counts as holding the compaction keys. When the user settings override
 * HolyAgent's compaction window (a larger per-model `autoCompactWindow`, `autoCompactEnabled:
 * false` or a larger `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the settings `env`, see
 * {@link compactionOverride}), one more sentence suggests `/autocompact auto all` and offers
 * `--compaction keep`, alone when setup is otherwise complete; a window that holds adds nothing,
 * and neither does an override once a `keep` answer is recorded for the user settings or the local
 * settings of the session folder. The root `agent` counts like every other key: a user settings
 * file without it is incomplete (a value the user set is never reported). In a cloud session whose
 * settings and process environment set no compaction window (see
 * {@link compactionWindowDefaulted}), {@link CLOUD_WINDOW_NOTE} joins the line; with a window set
 * the cloud check says nothing more than before. With the Claude Code integration off
 * (`claude.enable`, see {@link integrationEnabled}) none of this is looked up: the one line says
 * the integration is off and how to turn it on.
 */
export const setupNotice = (env: Env, cwd?: string): Effect.Effect<string | undefined> => {
  const cloud = inCloudSession(env)
  const ctx7 = Option.orElse(findCommand(env, "ctx7", { includeBunBin: true }), () =>
    findCommand(env, "ctx7", { directory: managedCtx7Bin(env) }),
  )
  const gaps = Effect.fn("gaps")(function* (file: string) {
    const answered = yield* compactionAnswered(env, file).pipe(Effect.orElseSucceed(() => false))
    return (yield* missingSettingKeys(file, cloud)).filter(
      (key) => !answered || !COMPACTION_KEYS.includes(key),
    )
  })
  // A project or local file that cannot be read (or is no JSON object) adds nothing, so it never
  // hides a gap; the user file that cannot be read silences the check, as before.
  const lacking = (file: string) =>
    gaps(file).pipe(
      Effect.map((found): ReadonlyArray<string> | undefined => found),
      Effect.orElseSucceed(() => undefined),
    )
  const missing = Effect.gen(function* () {
    const user = yield* gaps(userFiles(env).settings)
    if (cwd === undefined || user.length === 0) return user
    const others = yield* Effect.all((yield* projectSettingsFiles(cwd)).map(lacking))
    return user.filter((key) => others.every((found) => found === undefined || found.includes(key)))
  })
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
  const gapsFound = missing.pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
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
    Effect.map(([keys, overridden, defaulted, channel]) => {
      const lacks = [
        ...(Option.isNone(ctx7) ? ["ctx7"] : []),
        ...(keys.length === 0 ? [] : ["user settings keys"]),
      ]
      const skill = "Load the holyagent:setup skill before the user's task."
      const incomplete =
        lacks.length === 0
          ? undefined
          : cloud
            ? `holyagent: setup is incomplete (missing ${lacks.join(", ")}). In this claude.ai cloud session, ${cloudFix(channel)}. ${skill}`
            : `holyagent: setup is incomplete (missing ${lacks.join(", ")}). ${skill}`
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
