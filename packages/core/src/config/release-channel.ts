import { Schema } from "effect"

/** The release the cloud setup lines run when the person has chosen none. */
export const DEFAULT_RELEASE_CHANNEL = "latest"

/** An exact release: `0.5.0`, or a prerelease such as `0.5.1-dev.20261212.ab12cd3`. */
const EXACT_VERSION =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/

/**
 * Whether a value names a release channel: the dist-tag `latest` (stable releases), `next` (the
 * release being finished) or `dev` (the one after it), or an exact version. The value goes into the
 * command a cloud environment runs as root (`bunx holyagent@<channel> ...`), so it takes nothing a
 * shell reads as more than a word: no range, no URL, no path.
 */
export const isReleaseChannel = (value: string): boolean =>
  value === "latest" || value === "next" || value === "dev" || EXACT_VERSION.test(value)

/** The reason a value is no release channel, for a usage error or a schema failure. */
export const RELEASE_CHANNEL_RULE =
  "a release channel is latest, next, dev or an exact version such as 0.5.0"

/**
 * The release channel as a schema: the setting `releaseChannel` and the `--channel` flag decode
 * through it, so both refuse the same values.
 */
export const ReleaseChannel = Schema.String.check(
  Schema.makeFilter((value: string) =>
    isReleaseChannel(value) ? undefined : RELEASE_CHANNEL_RULE,
  ),
)
