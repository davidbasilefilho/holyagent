import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import type { T3Provider } from "../domain/t3-room.ts"
import { t3Home } from "../setup/t3-settings.ts"
import { io, readText } from "./files.ts"

type Env = Readonly<Record<string, string | undefined>>

const Window = Schema.Struct({
  label: Schema.String,
  usedPercent: Schema.Finite,
  resetsAt: Schema.optionalKey(Schema.String),
  modelIds: Schema.optionalKey(Schema.Array(Schema.String)),
  providerIds: Schema.optionalKey(Schema.Array(Schema.String)),
})

/**
 * What HolyAgent reads of a provider in T3 Code's cache: whether it is on, its models and its
 * limits. The file also says whose account it is, which is left out here on purpose, so nothing can
 * print or record it.
 */
const CachedProvider = Schema.fromJsonString(
  Schema.Struct({
    instanceId: Schema.String,
    driver: Schema.String,
    enabled: Schema.Boolean,
    installed: Schema.Boolean,
    status: Schema.String,
    models: Schema.Array(Schema.Struct({ slug: Schema.String })),
    usageLimits: Schema.optionalKey(Schema.Unknown),
  }),
)

/** Read apart, so limits that read otherwise leave the provider with an unknown room. */
const Limits = Schema.Struct({ checkedAt: Schema.String, windows: Schema.Array(Window) })

/**
 * The providers that are on and ready in T3 Code, with the limits of their plans as T3 Code last
 * read them. The files are T3 Code's own and may change, so one that is missing or reads otherwise
 * is left out, one whose limits do has none, and this never fails.
 */
export const t3Providers = (env: Env): Effect.Effect<ReadonlyArray<T3Provider>> => {
  const folder = join(t3Home(env), "caches")
  return io(folder, () => readdir(folder)).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
    Effect.flatMap((names) =>
      Effect.forEach(names.filter((name) => name.endsWith(".json")).toSorted(), (name) =>
        readText(join(folder, name)).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(CachedProvider)),
          Effect.orElseSucceed(() => undefined),
        ),
      ),
    ),
    Effect.map((found) =>
      found.flatMap((provider) => {
        if (
          provider === undefined ||
          !provider.enabled ||
          !provider.installed ||
          !["ready", "warning"].includes(provider.status)
        )
          return []
        const limits = Option.getOrUndefined(
          Schema.decodeUnknownOption(Limits)(provider.usageLimits),
        )
        return [
          {
            instanceId: provider.instanceId,
            driver: provider.driver,
            models: provider.models.map(({ slug }) => slug),
            ...(limits === undefined ? {} : { limits }),
          },
        ]
      }),
    ),
  )
}
