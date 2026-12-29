import { readdir } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { Effect } from "effect"

import { hasCode, io } from "../state/files.ts"
import { type Env, nativeUserHome } from "./environment.ts"
import { t3SettingsFile } from "./t3-settings.ts"

/** The name of HolyAgent's plugin for `agy`, which is also the name of its folder and root agent. */
export const AGY_PLUGIN = "holyagent"

/** One Antigravity configuration folder that can hold the plugin. */
export interface AgyTarget {
  /** What the report calls it. */
  readonly label: string
  /** The plugin's folder below it. */
  readonly folder: string
}

/** The user's own configuration, which `agy` in a terminal reads. */
export const agyUserTarget = (env: Env): AgyTarget => ({
  label: "Antigravity plugin",
  folder: join(nativeUserHome(env), ".gemini", "config", "plugins", AGY_PLUGIN),
})

/**
 * The folders T3 Code keeps for its Antigravity accounts. T3 Code runs `agy` on one of them and
 * never on `~/.gemini`, and names each by a digest of the account, so they are found by looking;
 * there are none before T3 Code has started `agy` once.
 */
export const agyT3Profiles = (env: Env) => {
  const root = join(dirname(t3SettingsFile(env)), "providers", "antigravity")
  return io(root, () => readdir(root, { withFileTypes: true })).pipe(
    Effect.catchIf(
      ({ cause }) => hasCode(cause, "ENOENT") || hasCode(cause, "ENOTDIR"),
      () => Effect.succeed([]),
    ),
    Effect.map((entries) =>
      entries
        .filter((entry) => entry.isDirectory() && /^[0-9a-f]{64}$/.test(entry.name))
        .map(({ name }) => join(root, name))
        .toSorted((a, b) => a.localeCompare(b)),
    ),
  )
}

/** The configuration folders below {@link agyT3Profiles}. */
export const agyT3Targets = (env: Env): Effect.Effect<ReadonlyArray<AgyTarget>, unknown> =>
  agyT3Profiles(env).pipe(
    Effect.map((profiles) =>
      profiles.map((profile) => ({
        label: `Antigravity plugin in T3 Code (${basename(profile).slice(0, 8)})`,
        folder: join(profile, "config", "plugins", AGY_PLUGIN),
      })),
    ),
  )
