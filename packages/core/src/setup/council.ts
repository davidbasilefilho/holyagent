import { readFileSync } from "node:fs"

import { Effect, Option, Schema } from "effect"

import { userConfigFile } from "../config/user-file.ts"

// The one key this reads. The config loader checks the whole file strictly; this decode ignores the
// other keys on purpose, so a key an older or newer HolyAgent knows never hides the answer.
const decodeConfig = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Struct({
      council: Schema.optionalKey(Schema.Struct({ enable: Schema.optionalKey(Schema.Boolean) })),
    }),
  ),
)

/**
 * Whether the person already answered the council question: the user-level config holds
 * `council.enable`, true or false (a project file never holds it, see `USER_ONLY`), so setup asks
 * nothing more about it. A missing, unreadable or invalid file reads as not answered. Reads one
 * small file and runs no process.
 */
export const councilDecided = (
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<boolean> =>
  Effect.try(() => readFileSync(userConfigFile(env), "utf8")).pipe(
    Effect.map((text) => Option.getOrUndefined(decodeConfig(text))?.council?.enable !== undefined),
    Effect.orElseSucceed(() => false),
  )
