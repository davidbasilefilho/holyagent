import { basename } from "node:path"

import { Effect, Option } from "effect"

import { inCloudSession } from "../vcs/identity.ts"
import { savedChannel } from "./channel.ts"
import { managedCtx7Bin } from "./context7.ts"
import { type Env, userFiles } from "./environment.ts"
import { integrationEnabled } from "./integration.ts"
import { projectSettingsFiles } from "./scope.ts"
import {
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

/**
 * The one line a SessionStart hook adds when HolyAgent's setup needs something, or undefined when
 * it is complete. It needs something when `ctx7` is not found (on the search path, in Bun's global
 * bin directory or in HolyAgent's tool directory) or a required key of the user settings is
 * missing; the project and local settings of the session's folder (`cwd`) count towards the keys
 * too. In a claude.ai cloud session the plugin entries are required only for a saved `next`, `dev`
 * or exact-version channel. A file that is not a JSON object, or a record that cannot be read, is
 * not reported, since setup cannot repair it. A user setting that overrides HolyAgent's compaction
 * window (see {@link compactionOverride}) is named until a `keep` answer is recorded for the user
 * settings or the local settings of the session folder, and a cloud session that has no window at
 * all says so (see {@link compactionWindowDefaulted}). `found`, the gaps the caller's detector
 * already found (see {@link FoundGaps}), replaces the lookup of the missing items and adds the
 * questions only the person can answer (telemetry, the cloud release channel), which wait until the
 * request is done. With the Claude Code integration off (`claude.enable`, see
 * {@link integrationEnabled}) nothing is looked up or said. It reads files and looks commands up; no
 * process is spawned, nothing is installed and nothing is written.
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
  const checked = Effect.all([gapsFound, override, windowless]).pipe(
    Effect.map(([{ lacks, questions }, overridden, defaulted]) => {
      const failing = [
        ...(lacks.length === 0 ? [] : [`missing ${lacks.join(", ")}`]),
        ...(overridden === undefined ? [] : [overridden]),
        ...(defaulted ? ["no compaction window is set"] : []),
        ...(questions.length === 0 ? [] : [`open questions: ${questions.join(", ")}`]),
      ]
      if (failing.length === 0) return undefined
      const needed = `holyagent setup needed: ${failing.join("; ")}.`
      return questions.length === 0
        ? needed
        : `${needed} Hold open preference questions like telemetry or release channel until after the current request.`
    }),
  )
  return integrationEnabled(env, "claude").pipe(
    Effect.flatMap((on): Effect.Effect<string | undefined> =>
      on ? checked : Effect.succeed(undefined),
    ),
  )
}
