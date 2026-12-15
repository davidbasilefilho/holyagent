import { Effect } from "effect"

import { integrationEnabled } from "../setup/integration.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { inCloud, userTelemetryFolder } from "./cloud.ts"
import { registrationFailure } from "./job.ts"
import { optedOut } from "./record.ts"
import { telemetryAutosyncAny, telemetryDecided } from "./setting.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The one line the SessionStart hook adds while the person has not chosen about telemetry (see
 * {@link telemetryDecided}), or undefined once they have. It tells the root to load the setup skill
 * before the task, which asks the three questions once and saves the answers, so a later session is
 * not asked: in the user config on this machine, and in a claude.ai cloud session on the line of
 * the environment's setup script, because the container the session runs in is thrown away after
 * it. `HOLYAGENT_TELEMETRY=off` is a choice too, and with the Claude Code integration off
 * (`claude.enable`) the hook says only that. Reads two small files; writes nothing.
 */
export const telemetryNotice = (env: Env): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (
      optedOut(env) ||
      !(yield* integrationEnabled(env, "claude")) ||
      (yield* telemetryDecided(env))
    )
      return undefined
    const skill = "Load the holyagent:setup skill before the user's task"
    return inCloudSession(env)
      ? `holyagent: telemetry is not chosen yet (recording is on by default, into this container only, which is lost when the session ends). ${skill}: it asks once, applies the answers here and saves them as flags on the line of the claude.ai environment's setup script, so a new session does not ask again.`
      : `holyagent: telemetry is not chosen yet (recording is on by default and nothing leaves this machine until a remote is set). ${skill}: it asks once and saves the answers, so a later session does not ask again.`
  })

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
