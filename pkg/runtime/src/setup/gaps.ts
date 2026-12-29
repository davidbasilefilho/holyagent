import { savedChannel } from "@holyagent/core/setup/channel.ts"
import { type FoundGaps, setupLacks } from "@holyagent/core/setup/check.ts"
import { userFiles } from "@holyagent/core/setup/environment.ts"
import { integrationEnabled } from "@holyagent/core/setup/integration.ts"
import { isJsonObject, readJsonObject } from "@holyagent/core/setup/json-file.ts"
import { projectSettingsFiles } from "@holyagent/core/setup/scope.ts"
import { HISTORY_KEY } from "@holyagent/core/setup/settings.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Effect } from "effect"

import { telemetryDecided } from "../telemetry/decided.ts"
import { optedOut } from "../telemetry/record.ts"

type Env = Readonly<Record<string, string | undefined>>

/** The name of the telemetry question in {@link FoundGaps.questions}. */
export const TELEMETRY_QUESTION = "telemetry"

/** The name of the release channel question in {@link FoundGaps.questions}. */
export const CHANNEL_QUESTION = "release channel"

/** The name of the question on how long to keep conversations in {@link FoundGaps.questions}. */
export const HISTORY_QUESTION = "conversation history"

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

/** The settings files Claude Code reads for `cwd`: the user's, then the project's and the local one. */
const settingsFiles = (env: Env, cwd?: string) =>
  (cwd === undefined ? Effect.succeed<ReadonlyArray<string>>([]) : projectSettingsFiles(cwd)).pipe(
    Effect.map((files) => [userFiles(env).settings, ...files]),
  )

/**
 * Whether a settings file says how long Claude Code keeps conversations ({@link HISTORY_KEY}). A
 * file that cannot be read counts as set, so nobody is asked to add a key to a file that needs
 * repair first.
 */
const historySet = (env: Env, cwd?: string) =>
  settingsFiles(env, cwd).pipe(
    Effect.flatMap(
      Effect.forEach((file) =>
        readJsonObject(file).pipe(
          Effect.map((settings) => settings[HISTORY_KEY] !== undefined),
          Effect.orElseSucceed(() => true),
        ),
      ),
    ),
    Effect.map((found) => found.some(Boolean)),
  )

/**
 * The one detector of what Claude Code setup still has open, shared by the SessionStart hook and
 * `setup status`. It finds the missing items setup repairs by itself (`ctx7`, required settings
 * keys; see `setupLacks`) and the questions only the person can answer:
 *
 * - `telemetry`, while the person has made no telemetry choice (see `telemetryDecided`) and
 *   `HOLYAGENT_TELEMETRY=off` does not already say it;
 * - `release channel`, in a claude.ai cloud session only and while none is saved: the cloud
 *   environment's setup line runs as root and takes the channel, while a local session has no such
 *   line and is never asked;
 * - `conversation history`, on the person's own machine and while no settings file sets how long
 *   Claude Code keeps it: a cloud session's history goes with its container.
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
    const cloud = inCloudSession(env)
    const channel = cloud && (yield* savedChannel(env)) === undefined
    const history = !cloud && !(yield* historySet(env, cwd))
    return {
      lacks,
      questions: [
        ...(telemetry ? [TELEMETRY_QUESTION] : []),
        ...(channel ? [CHANNEL_QUESTION] : []),
        ...(history ? [HISTORY_QUESTION] : []),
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
    const files = yield* settingsFiles(env, cwd)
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
