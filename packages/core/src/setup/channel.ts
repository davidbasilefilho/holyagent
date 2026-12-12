import { readFileSync } from "node:fs"

import { Effect } from "effect"

import { isReleaseChannel } from "../config/release-channel.ts"
import { userConfigFile } from "../config/user-file.ts"

/**
 * The release channel the person chose (`releaseChannel` in the user-level config), or undefined
 * when none is saved: the cloud setup lines then run `latest`, the recommended default, and the
 * setup skill asks. Reads the one small file with no schema, like the telemetry settings, because
 * the SessionStart check runs it on every session. A missing, unreadable or invalid file, and a
 * value that is no channel, read as not chosen.
 */
export const savedChannel = (
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | undefined> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) => {
      const value =
        typeof config === "object" && config !== null && !Array.isArray(config)
          ? (config as Readonly<Record<string, unknown>>)["releaseChannel"]
          : undefined
      return typeof value === "string" && isReleaseChannel(value) ? value : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )
