import { readFileSync } from "node:fs"

import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { DEFAULT_SYNC_INTERVAL, isSyncInterval } from "@holyagent/core/config/sync-interval.ts"
import { userConfigFile } from "@holyagent/core/config/user-file.ts"
import { Effect, Option, Schema } from "effect"

import { HARNESSES } from "./folder.ts"

type Env = Readonly<Record<string, string | undefined>>

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === "object" && value !== null && !Array.isArray(value)

const objectAt = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined

const flagAt = (config: unknown, path: ReadonlyArray<string>): boolean | undefined => {
  const value = path.reduce(objectAt, config)
  return typeof value === "boolean" ? value : undefined
}

const resolved = (
  config: unknown,
  integration: string,
  name: "enable" | "autosync",
): boolean | undefined =>
  flagAt(config, [integration, "telemetry", name]) ?? flagAt(config, ["telemetry", name])

/**
 * The effective value of a boolean telemetry setting for an integration, read from the user-level
 * config file alone: the integration's own `<integration>.telemetry.<name>` when it is set, else
 * the shared `telemetry.<name>`, else `fallback`. A project file never decides it (see `USER_ONLY`
 * in the config loader), so this reads one small file and no schema: it runs in every hook and CLI
 * run. A missing, unreadable or invalid file leaves the fallback, because a run must never fail on
 * telemetry. The settings command resolves the same keys with the full schema; a test keeps the two
 * equal.
 */
export const telemetrySetting = (
  env: Env,
  integration: string,
  name: "enable" | "autosync",
  fallback: boolean,
): Effect.Effect<boolean> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) => resolved(config, integration, name) ?? fallback),
    Effect.orElseSucceed(() => fallback),
  )

/** The two settings a run reads together; see {@link telemetryFlags}. */
export interface TelemetryFlags {
  /** `telemetry.enable`: recording is on. */
  readonly enable: boolean
  /** `telemetry.autosync`: the background sync is on. */
  readonly autosync: boolean
}

/**
 * {@link telemetryEnabled} and {@link telemetryAutosync} for an integration from one read of the user
 * config, which is what a run that records and may start the sync needs: the file is read and
 * parsed once, not once for each setting.
 */
export const telemetryFlags = (env: Env, integration: string): Effect.Effect<TelemetryFlags> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) => ({
      enable: resolved(config, integration, "enable") ?? true,
      autosync: resolved(config, integration, "autosync") ?? false,
    })),
    Effect.orElseSucceed(() => ({ enable: true, autosync: false })),
  )

/**
 * Whether any integration of this machine has the background sync on: the one job a machine has
 * serves every harness, so it is wanted while one of them opted in (`telemetry.autosync`, or an
 * integration's own value of it). One read of the user config.
 */
export const telemetryAutosyncAny = (env: Env): Effect.Effect<boolean> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) =>
      HARNESSES.some((integration) => resolved(config, integration, "autosync") === true),
    ),
    Effect.orElseSucceed(() => false),
  )

/**
 * The minutes between background syncs: `telemetry.syncInterval` of the user config, which the
 * scheduled job and the cloud loop both follow, or {@link DEFAULT_SYNC_INTERVAL} when it is unset,
 * unreadable or not a period the scheduler accepts (`isSyncInterval`). A project file never decides
 * it. Read like the flags above: one small file, no schema.
 */
export const telemetrySyncInterval = (env: Env): Effect.Effect<number> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) => {
      const value = objectAt(objectAt(config, "telemetry"), "syncInterval")
      return isSyncInterval(value) ? value : DEFAULT_SYNC_INTERVAL
    }),
    Effect.orElseSucceed(() => DEFAULT_SYNC_INTERVAL),
  )

/** Whether the settings let this integration record runs: `telemetry.enable`, on by default. */
export const telemetryEnabled = (env: Env, integration: string): Effect.Effect<boolean> =>
  telemetrySetting(env, integration, "enable", true)

/**
 * Whether the settings let this integration sync in the background: `telemetry.autosync`, off until
 * the person opts in. A manual `telemetry sync` never asks.
 */
export const telemetryAutosync = (env: Env, integration: string): Effect.Effect<boolean> =>
  telemetrySetting(env, integration, "autosync", false)

/**
 * Whether the user config holds a telemetry choice: `telemetry.enable` or `telemetry.autosync`,
 * shared or an integration's own, is a boolean there. Both are choices the person makes (setup's
 * questions, `telemetry on|off`, `settings set`), and either ends the questions. A missing,
 * unreadable or invalid file holds none.
 */
export const telemetryConfigured = (env: Env): Effect.Effect<boolean> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) =>
      [undefined, "claude", "pi", "codex"].some((integration) =>
        (["enable", "autosync"] as const).some(
          (name) =>
            flagAt(config, [
              ...(integration === undefined ? [] : [integration]),
              "telemetry",
              name,
            ]) !== undefined,
        ),
      ),
    ),
    Effect.orElseSucceed(() => false),
  )

/**
 * The machine name the person set in `telemetry.machineName` (user-level config, read like the
 * flags above), or undefined when it is unset, unreadable or not a plain name (see
 * {@link isMachineName}): the machine is then known by its id.
 */
export const telemetryMachineName = (env: Env): Effect.Effect<string | undefined> =>
  Effect.try(() => JSON.parse(readFileSync(userConfigFile(env), "utf8")) as unknown).pipe(
    Effect.map((config) => {
      const value = objectAt(objectAt(config, "telemetry"), "machineName")
      return typeof value === "string" && isMachineName(value) ? value : undefined
    }),
    Effect.orElseSucceed((): string | undefined => undefined),
  )

const decodeJson = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Unknown))

/**
 * What is wrong with the user config as the recorder reads it, or undefined when it reads fine or
 * does not exist. The recorder falls back to the defaults on a file it cannot parse, because a run
 * never fails on telemetry, and cannot say so; `telemetry` shows this warning instead.
 */
export const telemetryConfigProblem = (env: Env): Effect.Effect<string | undefined> => {
  const file = userConfigFile(env)
  return Effect.try({
    try: () => readFileSync(file, "utf8"),
    catch: (cause) => cause as NodeJS.ErrnoException,
  }).pipe(
    Effect.map((text): string | undefined => {
      if (text.trim() === "") return undefined
      const parsed = decodeJson(text)
      if (Option.isNone(parsed) || !isRecord(parsed.value))
        return `${file} is not a JSON object, so telemetry uses its default settings until it is fixed`
      return undefined
    }),
    Effect.catch((cause) =>
      Effect.succeed(
        cause.code === "ENOENT"
          ? undefined
          : `${file} cannot be read (${cause.code ?? "error"}), so telemetry uses its default settings`,
      ),
    ),
  )
}
