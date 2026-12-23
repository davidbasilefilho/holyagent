import { savedChannel } from "@holyagent/core/setup/channel.ts"
import { type FoundGaps, setupLacks } from "@holyagent/core/setup/check.ts"
import { userFiles } from "@holyagent/core/setup/environment.ts"
import { integrationEnabled } from "@holyagent/core/setup/integration.ts"
import { isJsonObject, readJsonObject } from "@holyagent/core/setup/json-file.ts"
import { projectSettingsFiles } from "@holyagent/core/setup/scope.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Effect } from "effect"

import { telemetryDecided } from "../telemetry/decided.ts"
import { optedOut } from "../telemetry/record.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The name of the telemetry question in {@link FoundGaps.questions}. */
export const TELEMETRY_QUESTION = "telemetry"

/** The name of the release channel question in {@link FoundGaps.questions}. */
export const CHANNEL_QUESTION = "release channel"

/**
 * The name of the council question in the open items of `setup status`. Unlike the other questions
 * it is not in {@link FoundGaps.questions}, which the SessionStart hook finds without running a
 * process: whether a member could take part depends on logins that only a command can check, so
 * `setup status` raises it (see `setupStatus`), and only while no answer is saved
 * (`councilDecided`). Nothing about the council is raised at session start, since it is optional
 * and the user has to ask for it first.
 */
export const COUNCIL_QUESTION = "council"

/** The Claude Code variable that overrides the effort of every specialist. */
export const EFFORT_VARIABLE = "CLAUDE_CODE_EFFORT_LEVEL"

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

/**
 * The finding `holyagent doctor` and `setup status` share when {@link EFFORT_VARIABLE} is set, in
 * the process environment or in the `env` of the user, project or local settings of `cwd`, or
 * undefined when it is not (an empty value counts as unset). The variable overrides the effort that
 * each route sets for its specialist, and nothing in setup can repair it, so it is a finding for
 * the person and not one of the {@link setupGaps}. A settings file that cannot be read adds
 * nothing. With the Claude Code integration off it finds nothing. Reads files and writes nothing.
 *
 * @example
 *   effortOverride({ HOME: home, CLAUDE_CODE_EFFORT_LEVEL: "max" }) // "CLAUDE_CODE_EFFORT_LEVEL is set in the environment; ..."
 */
export const effortOverride = (env: Env, cwd?: string): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    if (!(yield* integrationEnabled(env, "claude"))) return undefined
    const files = [
      userFiles(env).settings,
      ...(cwd === undefined ? [] : yield* projectSettingsFiles(cwd)),
    ]
    const inSettings = yield* Effect.all(
      files.map((file) =>
        readJsonObject(file).pipe(
          Effect.map((settings) => {
            const given = isJsonObject(settings["env"])
              ? settings["env"][EFFORT_VARIABLE]
              : undefined
            return typeof given === "string" && given.trim() !== "" ? [`the env of ${file}`] : []
          }),
          Effect.orElseSucceed((): ReadonlyArray<string> => []),
        ),
      ),
    )
    const places = [
      ...((env[EFFORT_VARIABLE] ?? "").trim() === "" ? [] : ["the environment"]),
      ...inSettings.flat(),
    ]
    return places.length === 0
      ? undefined
      : `${EFFORT_VARIABLE} is set in ${places.join(" and ")}; it overrides the effort of every specialist, which the routes set, so unset it`
  })
