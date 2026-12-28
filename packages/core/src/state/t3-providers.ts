import { join } from "node:path"

import { Effect, Option, Schema } from "effect"

import type { T3Provider } from "../domain/t3-room.ts"
import { T3_DRIVERS } from "../domain/t3.ts"
import { t3Home, t3SettingsFile } from "../setup/t3-settings.ts"
import { readText } from "./files.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The switches of each provider in T3 Code's settings, and nothing else of them. */
const Instance = Schema.Struct({
  driver: Schema.String,
  enabled: Schema.optionalKey(Schema.Boolean),
  config: Schema.optionalKey(Schema.Struct({ enabled: Schema.optionalKey(Schema.Boolean) })),
})
const Settings = Schema.fromJsonString(
  Schema.Struct({
    providerInstances: Schema.optionalKey(Schema.Record(Schema.String, Schema.Unknown)),
  }),
)

/**
 * The limits of a plan, which are all HolyAgent reads of a provider's file in T3 Code's cache. The
 * file also says whose account it is, so nothing else of it is decoded, printed or recorded.
 */
const Cached = Schema.fromJsonString(
  Schema.Struct({
    usageLimits: Schema.Struct({
      checkedAt: Schema.String,
      windows: Schema.Array(
        Schema.Struct({
          id: Schema.optionalKey(Schema.String),
          label: Schema.String,
          usedPercent: Schema.Finite,
          resetsAt: Schema.optionalKey(Schema.String),
          kind: Schema.optionalKey(Schema.String),
          windowDurationMins: Schema.optionalKey(Schema.Finite),
          modelIds: Schema.optionalKey(Schema.Array(Schema.String)),
          providerIds: Schema.optionalKey(Schema.Array(Schema.String)),
        }),
      ),
    }),
  }),
)

/** The drivers T3 Code has on until the user turns them off; it has every other one off. */
const ON_BY_DEFAULT: ReadonlyArray<string> = [T3_DRIVERS.claude, T3_DRIVERS.codex]

/** The providers that are on by T3 Code's settings; none when the file is there and unreadable. */
const turnedOn = (env: Env): Effect.Effect<ReadonlyArray<Omit<T3Provider, "limits">>> =>
  readText(t3SettingsFile(env)).pipe(
    Effect.flatMap((text) => Schema.decodeUnknownEffect(Settings)(text ?? "{}")),
    Effect.map(({ providerInstances = {} }) => {
      const untouched = Object.fromEntries(ON_BY_DEFAULT.map((driver) => [driver, { driver }]))
      return Object.entries({ ...untouched, ...providerInstances }).flatMap(([instanceId, raw]) => {
        const instance = Option.getOrUndefined(Schema.decodeUnknownOption(Instance)(raw))
        if (instance === undefined) return []
        const { driver, enabled, config } = instance
        const off = enabled === false || config?.enabled === false
        const on = enabled ?? config?.enabled ?? ON_BY_DEFAULT.includes(driver)
        return !off && on ? [{ instanceId, driver }] : []
      })
    }),
    Effect.orElseSucceed(() => []),
  )

/**
 * The providers that are on in T3 Code, with the limits of their plans as T3 Code last read them.
 * The files are T3 Code's own and may change, so limits that are missing or read otherwise are left
 * out, and this never fails.
 */
export const t3Providers = (env: Env): Effect.Effect<ReadonlyArray<T3Provider>> =>
  turnedOn(env).pipe(
    Effect.flatMap((providers) =>
      Effect.forEach(providers, (provider) =>
        readText(join(t3Home(env), "caches", `${provider.instanceId}.json`)).pipe(
          Effect.flatMap(Schema.decodeUnknownEffect(Cached)),
          Effect.map(({ usageLimits }): T3Provider => ({ ...provider, limits: usageLimits })),
          Effect.orElseSucceed(() => provider),
        ),
      ),
    ),
  )
