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

/**
 * The git ref of the HolyAgent repository a cloud session loads its plugin from for `channel`: the
 * branch of the same name for `next` and `dev`, the release tag `holyagent-<version>` for an exact
 * version. `latest`, and no channel at all, have none: claude.ai syncs the plugin itself, from the
 * repository's main branch, which is what `latest` follows.
 */
export const pluginRef = (channel: string | undefined): string | undefined =>
  channel === undefined || channel === "latest"
    ? undefined
    : channel === "next" || channel === "dev"
      ? channel
      : `holyagent-${channel}`

/**
 * The `major.minor.patch` of a version, without its prerelease: a dev build is published as
 * `0.5.1-dev.<date>.<commit>` while the plugin built from the same source says `0.5.1`, so the two
 * are the same release for the cloud plugin check. Undefined when the text is no version.
 */
export const releaseCore = (version: string): string | undefined =>
  /^(\d+\.\d+\.\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(version)?.[1]
