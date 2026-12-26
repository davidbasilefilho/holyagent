import { join } from "node:path"

import { Effect, Schema } from "effect"

import { loadConfig } from "../config/load.ts"
import type { Assignment } from "../domain/assignment.ts"
import { type AgentHost, launchedAgent } from "../domain/host.ts"
import { agentTypeName, type LaunchedModel } from "../domain/launch.ts"
import { Text } from "../domain/primitives.ts"
import { type Route, routeFor } from "../domain/route.ts"
import { routeModel, subagentModel } from "../pi/provider.ts"
import { parseToml } from "../platform/index.ts"
import { type Env, firstNonEmpty, nativeEnvValue, nativeUserHome } from "../setup/environment.ts"
import { readText } from "../state/files.ts"
import { stateDirectory } from "../state/layout.ts"

/** What a host runs a role on: its own model name and effort, each absent when it is not known. */
export type HostRoute = Pick<LaunchedModel, "model" | "effort">

/** The keys of a Codex agent profile that say what it runs on; a profile has others. */
const CodexProfile = Schema.Struct({
  model: Schema.optionalKey(Text),
  model_reasoning_effort: Schema.optionalKey(Text),
})

/** The text of the profile a Codex home has under a launched name; undefined when it has none. */
const codexProfile = (launched: string, env: Env) =>
  readText(
    join(
      firstNonEmpty(nativeEnvValue(env, "CODEX_HOME")) ?? join(nativeUserHome(env), ".codex"),
      "agents",
      `${launched}.toml`,
    ),
  )

/**
 * The profile Codex runs a role on, by the name `spawn_agent` takes: the role's base agent. A Codex
 * home that an earlier version set up has a profile per role and none for the base agents until
 * setup runs again; there the role's own profile is named, with a `note` that says to refresh it. A
 * home that cannot be read counts as set up.
 */
export const codexAgent = (
  route: Route,
  env: Env,
): Effect.Effect<{ readonly agent: string; readonly note?: string }> => {
  const agent = launchedAgent("codex", route.baseAgent)
  const earlier = launchedAgent("codex", route.agent)
  return Effect.gen(function* () {
    if ((yield* codexProfile(agent, env)) !== undefined) return { agent }
    if ((yield* codexProfile(earlier, env)) === undefined) return { agent }
    return {
      agent: earlier,
      note: `This Codex home still has the profiles of an earlier HolyAgent version, one per role. ${agent} replaced ${earlier}: run \`holyagent setup codex\` and start a new Codex session to get it.`,
    }
  }).pipe(Effect.orElseSucceed(() => ({ agent })))
}

/**
 * The model and effort an installed Codex profile pins. The file is what `spawn_agent` runs, so it
 * is read rather than the route table setup writes it from, which a later release or the user may
 * have moved away from.
 */
const codexRoute = (launched: string, env: Env) =>
  Effect.gen(function* () {
    const text = yield* codexProfile(launched, env)
    if (text === undefined) return {}
    const profile = yield* Effect.tryPromise(() => parseToml(text)).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(CodexProfile)),
    )
    return {
      ...(profile.model === undefined ? {} : { model: profile.model }),
      ...(profile.model_reasoning_effort === undefined
        ? {}
        : { effort: profile.model_reasoning_effort }),
    }
  })

/**
 * The model and effort Pi or Codex runs an Assignment's role on when its launch names none: on Pi
 * the route its dispatch selected, else the row of the route table; on Codex the installed profile
 * of the agent that was launched (`type`), else of the one dispatch names. Empty for Claude Code,
 * whose launches the tiers describe, and where nothing says it (Pi switched off, so a specialist
 * inherits the session's model, or no readable config or profile). It never fails, since a launch
 * is recorded whether or not its model is known.
 */
export const hostRoute = (
  host: AgentHost | undefined,
  assignment: Pick<Assignment, "roleTask" | "screen" | "specialist">,
  root: string,
  env: Env,
  type?: string,
): Effect.Effect<HostRoute> => {
  if (host === "codex")
    return (
      type === undefined
        ? codexAgent(routeFor(assignment.roleTask), env).pipe(Effect.map(({ agent }) => agent))
        : Effect.succeed(launchedAgent("codex", agentTypeName(type, "codex")))
    ).pipe(
      Effect.flatMap((launched) => codexRoute(launched, env)),
      Effect.orElseSucceed((): HostRoute => ({})),
    )
  if (host !== "pi") return Effect.succeed({})
  const intended = assignment.specialist?.intendedLaunch
  if (intended?.host === "pi")
    return Effect.succeed({ model: intended.model, effort: intended.effort })
  return loadConfig({ projectDirectories: [stateDirectory(root)], env }).pipe(
    Effect.map((config): HostRoute => {
      if (!config.pi.enable) return {}
      const route = routeModel(config, assignment.roleTask, { screen: assignment.screen === true })
      return { model: subagentModel(route), effort: route.thinking }
    }),
    Effect.orElseSucceed((): HostRoute => ({})),
  )
}
