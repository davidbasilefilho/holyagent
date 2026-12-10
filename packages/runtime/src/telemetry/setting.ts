import { readFileSync } from "node:fs"

import { isMachineName } from "@holyagent/core/config/machine-name.ts"
import { userConfigFile } from "@holyagent/core/config/user-file.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

const objectAt = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Readonly<Record<string, unknown>>)[key]
    : undefined

const flagAt = (config: unknown, path: ReadonlyArray<string>): boolean | undefined => {
  const value = path.reduce(objectAt, config)
  return typeof value === "boolean" ? value : undefined
}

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
    Effect.map(
      (config) =>
        flagAt(config, [integration, "telemetry", name]) ??
        flagAt(config, ["telemetry", name]) ??
        fallback,
    ),
    Effect.orElseSucceed(() => fallback),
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
