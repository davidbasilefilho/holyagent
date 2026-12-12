import { readFileSync } from "node:fs"

import { Effect, Option, Schema } from "effect"

import { isReleaseChannel } from "../config/release-channel.ts"
import { userConfigFile } from "../config/user-file.ts"

// The one key this reads. The config loader checks the whole file strictly; this decode ignores the
// other keys on purpose, so a key an older or newer HolyAgent knows never hides the channel.
const decodeConfig = Schema.decodeUnknownOption(
  Schema.fromJsonString(Schema.Struct({ releaseChannel: Schema.optionalKey(Schema.String) })),
)

/**
 * The release channel the person chose (`releaseChannel` in the user-level config), or undefined
 * when none is saved: the cloud setup lines then run `latest`, the recommended default, and the
 * setup skill asks. Decodes only that key of the one small file, because the SessionStart check
 * runs it on every session. A missing, unreadable or invalid file, and a value that is no channel,
 * read as not chosen.
 */
export const savedChannel = (
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | undefined> =>
  Effect.try(() => readFileSync(userConfigFile(env), "utf8")).pipe(
    Effect.map((text) => {
      const value = Option.getOrUndefined(decodeConfig(text))?.releaseChannel
      return value !== undefined && isReleaseChannel(value) ? value : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )
