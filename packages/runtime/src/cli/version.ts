import { dirname } from "node:path"

import { isSemver, readJson } from "@holyagent/core/platform/index.ts"
import { cachePlace, copyName } from "@holyagent/core/setup/plugin-copy.ts"
import { Effect, Schema } from "effect"

import { version as bundledVersion } from "../../../../package.json" with { type: "json" }

const PackageIdentity = Schema.Struct({ name: Schema.Literal("holyagent"), version: Schema.String })

/** The version this build was made from: the one a loaded hook script or extension runs as. */
export const BUNDLED_VERSION: string = bundledVersion

/** Reads the executed package version, falling back to the source build version. */
export const cliVersion = (manifest: URL | undefined) =>
  manifest === undefined
    ? Effect.succeed(bundledVersion)
    : Effect.tryPromise((): Promise<unknown> => readJson(manifest)).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PackageIdentity)),
        Effect.map(({ version }) => (isSemver(version) ? version : bundledVersion)),
        Effect.orElseSucceed(() => bundledVersion),
      )

/**
 * The version as `--version` prints it. For a script in a copy of the plugin that Claude Code
 * installed at a commit it names that commit too, since every build of a release line has the same
 * version.
 *
 * @example
 *   shownVersion(
 *     "0.5.1",
 *     "/home/me/.claude/plugins/cache/holyagent/holyagent/dea61617f012/scripts/holyagent.js",
 *   )
 *   // "0.5.1 (dea61617f012)"
 */
export const shownVersion = (version: string, script: string): string => {
  const copy = cachePlace(dirname(dirname(script)))
  return copy === undefined ? version : copyName({ folder: copy.folder, version })
}
