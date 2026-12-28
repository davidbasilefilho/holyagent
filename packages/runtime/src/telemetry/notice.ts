import { integrationEnabled } from "@holyagent/core/setup/integration.ts"
import { Effect } from "effect"

import { inCloud, userTelemetryFolder } from "./cloud.ts"
import { LAUNCHER_REFUSED, registrationFailure } from "./job.ts"
import { optedOut } from "./record.ts"
import { telemetryAutosyncAny } from "./setting.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The one line the SessionStart hook adds while the background sync job that a session registers
 * after an upgrade (see `record.ts`) or a setup run could not be registered, or while the job's
 * launcher refused a file it would read or run (a CLI or a record that another account owns or that
 * others can write), or undefined when neither, or nothing needs it (the sync is off, a cloud
 * container, the integration is off). It says why; the next session start tries a registration
 * again once the period has passed. Reads two small files; writes nothing.
 */
export const scheduleNotice = (env: Env): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const folder = userTelemetryFolder(env)
    if (
      folder === undefined ||
      optedOut(env) ||
      inCloud(env) ||
      !(yield* integrationEnabled(env, "claude")) ||
      !(yield* telemetryAutosyncAny(env))
    )
      return undefined
    const failure = yield* registrationFailure(folder)
    if (failure === undefined) return undefined
    return `Telemetry sync job failed${failure.startsWith(LAUNCHER_REFUSED) ? "" : " to register"}: ${failure}.`
  })
