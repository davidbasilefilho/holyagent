import { Effect } from "effect"

import { telemetryDecided } from "../telemetry/decided.ts"
import { optedOut } from "../telemetry/record.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { savedChannel } from "./channel.ts"
import { type FoundGaps, setupLacks } from "./check.ts"
import { integrationEnabled } from "./integration.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The name of the telemetry question in {@link FoundGaps.questions}. */
export const TELEMETRY_QUESTION = "telemetry"

/** The name of the release channel question in {@link FoundGaps.questions}. */
export const CHANNEL_QUESTION = "release channel"

/**
 * The one detector of what Claude Code setup still has open, shared by the SessionStart hook and
 * `setup status`. It finds the missing items setup repairs by itself (`ctx7`, required settings
 * keys; see `setupLacks`) and the questions only the person can answer:
 *
 * - `telemetry`, while the person has made no telemetry choice (see `telemetryDecided`) and
 *   `HOLYAGENT_TELEMETRY=off` does not already say it;
 * - `release channel`, in a claude.ai cloud session only and while none is saved: the cloud
 *   environment's setup line runs as root and takes the channel, while a local session has no such
 *   line and is never asked.
 *
 * It reads a few small files and looks commands up, runs no process (so it never runs `gh`) and
 * writes nothing. With the Claude Code integration off it finds nothing, because the hook says only
 * that the integration is off.
 */
export const setupGaps = (env: Env, cwd?: string): Effect.Effect<FoundGaps> =>
  Effect.gen(function* () {
    if (!(yield* integrationEnabled(env, "claude"))) return { lacks: [], questions: [] }
    const lacks = yield* setupLacks(env, cwd)
    const telemetry = !optedOut(env) && !(yield* telemetryDecided(env))
    const channel = inCloudSession(env) && (yield* savedChannel(env)) === undefined
    return {
      lacks,
      questions: [
        ...(telemetry ? [TELEMETRY_QUESTION] : []),
        ...(channel ? [CHANNEL_QUESTION] : []),
      ],
    }
  })
