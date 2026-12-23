import { isSemver, readJson } from "@holyagent/core/platform/index.ts"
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
