import { join } from "node:path"

import { Effect, Schema } from "effect"

import { loadConfig } from "../config/load.ts"
import type { Assignment } from "../domain/assignment.ts"
import { type AgentHost, launchedAgent } from "../domain/host.ts"
import { agentTypeName, type LaunchedModel } from "../domain/launch.ts"
import { Text } from "../domain/primitives.ts"
import { type Route, routeFor, type Tier } from "../domain/route.ts"
import type { T3Provider } from "../domain/t3-room.ts"
import { T3_DRIVERS, type T3Host, type T3Target, t3Target } from "../domain/t3.ts"
import { routeModel, subagentModel } from "../pi/provider.ts"
import { isSemver, parseToml, semverOrder } from "../platform/index.ts"
import { agyT3Targets, agyUserTarget } from "../setup/agy-folders.ts"
import { codexHome, type Env } from "../setup/environment.ts"
import { readText } from "../state/files.ts"
import { stateDirectory } from "../state/layout.ts"

/** What a host runs a role on: its own model name and effort, each absent when it is not known. */
export type HostRoute = Pick<LaunchedModel, "model" | "effort">

/** The keys of a Codex agent profile that say what it runs on; a profile has others. */
const CodexProfile = Schema.Struct({
  model: Schema.optionalKey(Text),
  model_reasoning_effort: Schema.optionalKey(Text),
})

/** The file of the profile a Codex home has under a launched name. */
export const codexProfileFile = (launched: string, env: Env): string =>
  join(codexHome(env), "agents", `${launched}.toml`)

/** The text of {@link codexProfileFile}; undefined when there is none. */
const codexProfile = (launched: string, env: Env) => readText(codexProfileFile(launched, env))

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
 * The agent `agy` runs a role on, by the name `invoke_subagent` takes: the role's base agent. A
 * plugin that an earlier version set up has the agents named after the roles until setup runs
 * again, so there the role's own is named, with a `note` that says to refresh it. Setup writes the
 * user's folder and those T3 Code keeps in one run, so they are read together. A plugin that is not
 * there or cannot be read counts as set up.
 */
export const agyAgent = (
  route: Route,
  env: Env,
): Effect.Effect<{ readonly agent: string; readonly note?: string }> => {
  const agent = launchedAgent("agy", route.baseAgent)
  const earlier = launchedAgent("agy", route.agent)
  return Effect.gen(function* () {
    const targets = [agyUserTarget(env), ...(yield* agyT3Targets(env))]
    const has = (name: string) =>
      Effect.forEach(targets, ({ folder }) => readText(join(folder, "agents", `${name}.md`))).pipe(
        Effect.map((texts) => texts.some((text) => text !== undefined)),
      )
    if ((yield* has(agent)) || !(yield* has(earlier))) return { agent }
    return {
      agent: earlier,
      note: `This Antigravity plugin still has the agents of an earlier HolyAgent version, one per role. ${agent} replaced ${earlier}: run \`holyagent setup agy\` and start a new conversation to get it.`,
    }
  }).pipe(Effect.orElseSucceed(() => ({ agent })))
}

/**
 * The providers of `providers` a specialist finds its rules on. `agy` reads no file outside its
 * project and Codex runs on the profile's text, so each needs HolyAgent set up there; another
 * provider reads the rules of the session's own host.
 */
export const readyForSpecialists = (
  providers: ReadonlyArray<T3Provider>,
  route: Route,
  env: Env,
): Effect.Effect<ReadonlyArray<T3Provider>> => {
  const present = (path: string) => readText(path).pipe(Effect.map((text) => text !== undefined))
  return Effect.filter(providers, ({ driver }) =>
    (driver === T3_DRIVERS.agy
      ? agyT3Targets(env).pipe(
          Effect.flatMap((targets) =>
            Effect.forEach(targets, ({ folder }) =>
              present(join(folder, "agents", `${launchedAgent("agy", route.baseAgent)}.md`)),
            ),
          ),
          Effect.map((found) => found.includes(true)),
        )
      : driver === T3_DRIVERS.codex
        ? present(codexProfileFile(launchedAgent("codex", route.baseAgent), env))
        : Effect.succeed(true)
    ).pipe(Effect.orElseSucceed(() => false)),
  )
}

/** The part of the plugin's own file that says its version. */
const decodePlugin = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ version: Text })),
  { onExcessProperty: "ignore" },
)

/** The version of the plugin whose hook hands a specialist its brief, prereleases included. */
const AGY_BRIEF_SINCE = "0.6.5-0"

/**
 * Whether the plugin in every Antigravity account of T3 Code hands a specialist its brief. The hook
 * of an earlier version gives only the rules, so its specialist has to be told where the brief is.
 */
export const agyGivesBrief = (env: Env): Effect.Effect<boolean> =>
  agyT3Targets(env).pipe(
    Effect.flatMap((targets) =>
      Effect.forEach(targets, ({ folder }) => readText(join(folder, "plugin.json"))),
    ),
    Effect.flatMap((texts) =>
      Effect.forEach(
        texts.filter((text) => text !== undefined),
        (text) => decodePlugin(text),
      ),
    ),
    Effect.map(
      (plugins) =>
        plugins.length > 0 &&
        plugins.every(
          ({ version }) => isSemver(version) && semverOrder(version, AGY_BRIEF_SINCE) >= 0,
        ),
    ),
    // A file that is not the plugin's says nothing of its hook.
    Effect.orElseSucceed(() => false),
  )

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

/**
 * The `target` a T3 Code thread of `caller` launches an agent on `host` with: the model and effort
 * of its tier, which for Codex are those of the installed profile, and for heavy work on Claude the
 * effort the person set. It never fails; what is not known is left out, and T3 Code then takes the
 * provider's own.
 */
export const t3TargetFor = (
  host: T3Host,
  caller: AgentHost,
  agent: string,
  tier: Tier,
  env: Env,
): Effect.Effect<T3Target> =>
  (host === "codex"
    ? codexRoute(agent, env).pipe(Effect.orElseSucceed((): HostRoute => ({})))
    : host === "claude" && tier === "heavy"
      ? // Only the person's own file decides the setting, so no project folder is read.
        loadConfig({ projectDirectories: [], env }).pipe(
          Effect.map(({ claude }): HostRoute => ({ effort: claude.heavyEffort })),
          Effect.orElseSucceed((): HostRoute => ({})),
        )
      : Effect.succeed<HostRoute>({})
  ).pipe(Effect.map((profile) => t3Target(host, caller, tier, profile)))
