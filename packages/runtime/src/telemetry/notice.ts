import { Effect } from "effect"

import { integrationEnabled } from "../setup/integration.ts"
import { inCloud, userTelemetryFolder } from "./cloud.ts"
import { registrationFailure } from "./job.ts"
import { optedOut } from "./record.ts"
import { telemetryAutosyncAny } from "./setting.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The one line the SessionStart hook adds while the background sync job that a session registers
 * after an upgrade (see `record.ts`) or a setup run could not be registered, or undefined when it
 * could, or nothing needs it (the sync is off, a cloud container, the integration is off). It says
 * why and where to look; the next session start tries again once the period has passed. Reads two
 * small files; writes nothing.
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
    return failure === undefined
      ? undefined
      : `holyagent: the background telemetry sync job could not be registered (${failure}); \`holyagent telemetry\` shows it and \`holyagent setup\` tries again.`
  })
