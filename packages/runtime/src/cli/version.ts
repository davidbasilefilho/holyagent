import { Effect, Schema } from "effect"

import { version as bundledVersion } from "../../../../package.json" with { type: "json" }

const PackageIdentity = Schema.Struct({ name: Schema.Literal("holyagent"), version: Schema.String })

/** Reads the executed package version, falling back to the source build version. */
export const cliVersion = (manifest: URL | undefined) =>
  manifest === undefined
    ? Effect.succeed(bundledVersion)
    : Effect.tryPromise((): Promise<unknown> => Bun.file(manifest).json()).pipe(
        Effect.flatMap(Schema.decodeUnknownEffect(PackageIdentity)),
        Effect.map(({ version }) =>
          Bun.semver.satisfies(version, version) ? version : bundledVersion,
        ),
        Effect.orElseSucceed(() => bundledVersion),
      )
