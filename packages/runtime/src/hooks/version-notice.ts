import { readdir, readFile } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { Effect, Schema } from "effect"

import { matchedVersionOrder } from "../../../core/src/platform/index.ts"

/**
 * A version the notice compares: three numbers and an optional prerelease, no build metadata. The
 * text is also put into a line the model reads and into a marker's file name, so only this shape is
 * ever used, and the length is capped by {@link isVersion}.
 */
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/

/** The longest version text accepted: a development version with its date, time and commit fits. */
const LONGEST_VERSION = 64

/**
 * True for a version the notice can compare and print: `major.minor.patch` with an optional
 * prerelease (`0.5.0`, `0.5.1-dev.2026-12-14.10-00-00.gabc1234`), at most 64 characters.
 */
export const isVersion = (text: string | undefined): text is string =>
  text !== undefined && text.length <= LONGEST_VERSION && VERSION.test(text)

/**
 * Orders two versions as semver does: negative when `left` is older, positive when it is newer, 0
 * when they match. A text that is not a version compares as 0, so it never makes a notice.
 */
export const compareVersions = (left: string, right: string): number => {
  const a = VERSION.exec(left)
  const b = VERSION.exec(right)
  return a === null || b === null ? 0 : matchedVersionOrder(a, b)
}

/** The newest of the names that are versions; undefined when none is. */
export const newestVersion = (names: ReadonlyArray<string>): string | undefined =>
  names
    .filter(isVersion)
    .reduce<string | undefined>(
      (newest, name) => (newest === undefined || compareVersions(name, newest) > 0 ? name : newest),
      undefined,
    )

/**
 * The newest version installed beside the running one in Claude Code's plugin cache, or undefined.
 * `root` is the plugin folder of the running hook (`CLAUDE_PLUGIN_ROOT`), which in the cache is
 * `<claude>/plugins/cache/<marketplace>/<plugin>/<version>`: the versions installed are the folders
 * beside it that are named for one. A plugin folder that is not named for a version (a checkout,
 * `--plugin-dir`, a folder the host synced) has no versions beside it to compare, so it gives
 * undefined, as does a folder that cannot be read. One directory read, no network, no git.
 */
export const newestInstalledVersion = (
  root: string | undefined,
): Effect.Effect<string | undefined> =>
  root === undefined || root === "" || !isVersion(basename(root))
    ? Effect.succeed(undefined)
    : Effect.tryPromise(() => readdir(dirname(root), { withFileTypes: true })).pipe(
        // A file named like a version is not an installed one.
        Effect.map((entries) =>
          newestVersion(entries.filter((entry) => !entry.isFile()).map((entry) => entry.name)),
        ),
        Effect.orElseSucceed(() => undefined),
      )

const PackageIdentity = Schema.Struct({ name: Schema.Literal("holyagent"), version: Schema.String })

/**
 * The version in the `package.json` of an installed package folder (the Pi package), or undefined
 * when the file is missing, is not HolyAgent's or holds no version the notice can compare.
 */
export const installedPackageVersion = (folder: string): Effect.Effect<string | undefined> =>
  Effect.tryPromise(() => readFile(join(folder, "package.json"), "utf8")).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(PackageIdentity))),
    Effect.map(({ version }) => (isVersion(version) ? version : undefined)),
    Effect.orElseSucceed(() => undefined),
  )

/**
 * The text that tells an open session its HolyAgent is older than the installed one: the session
 * still follows the instructions it loaded, and only a restart loads the new version. The caller
 * adds the `holyagent: ` prefix its host's notices carry.
 */
export const versionChangeNotice = (running: string, installed: string): string =>
  `this session runs HolyAgent ${running}, but ${installed} is installed. The session still follows the ${running} instructions; restart it to load ${installed}.`
