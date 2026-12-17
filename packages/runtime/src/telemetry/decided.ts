import { Effect } from "effect"

import { mainScript } from "../../../core/src/platform/index.ts"
import { HARNESSES, telemetryFolder } from "./folder.ts"
import { telemetryConfigured } from "./setting.ts"
import { hasOrigin, readSharedRemote } from "./shared-remote.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * Whether the person has already made a telemetry choice, so setup asks nothing about it: the user
 * config holds `telemetry.enable` or `telemetry.autosync` (see {@link telemetryConfigured}), or a
 * remote is set, which only `telemetry remote <url>` and setup's `--telemetry-remote` do: the URL
 * saved for the machine, or an `origin` in the telemetry repository of any harness. A person who
 * set a remote and never wrote `telemetry.enable` has chosen, because recording is on by default.
 * Reads a few small files and runs no process.
 */
export const telemetryDecided = (env: Env): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    if (yield* telemetryConfigured(env)) return true
    if ((yield* readSharedRemote(env)) !== undefined) return true
    for (const harness of HARNESSES)
      if (yield* hasOrigin(telemetryFolder(harness, env, mainScript()))) return true
    return false
  })
