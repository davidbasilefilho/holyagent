import { Schema } from "effect"

import type { AgentHost } from "./host.ts"
import {
  type AgentKind,
  type AgentModel,
  baseAgentNamed,
  BASE_AGENT_EFFORT,
  LaunchEffort,
  type Route,
  type Tier,
  TIER_MODELS,
} from "./route.ts"
import type { SpecialistEntry } from "./specialists.ts"

/** The plugin namespace Claude Code knows the specialists under: `holyagent:default-writer`. */
const NAMESPACE_PREFIX = "holyagent:"

/** The prefix of the profile names setup writes for Codex: `holyagent-worker-implementation`. */
const CODEX_PREFIX = "holyagent-"

/**
 * An agent type as it was launched, without the prefix its host puts on it: Claude Code's plugin
 * namespace (`holyagent:`), and on Codex the name of a profile (`holyagent-`). The Codex prefix is
 * stripped on Codex only, so another host does not accept a profile name it never launches.
 */
export const agentTypeName = (type: string, host?: AgentHost): string => {
  const prefixes = host === "codex" ? [NAMESPACE_PREFIX, CODEX_PREFIX] : [NAMESPACE_PREFIX]
  const prefix = prefixes.find((value) => type.startsWith(value))
  return prefix === undefined ? type : type.slice(prefix.length)
}

/**
 * What a launch ran as. `tier` and `kind` are the base agent's and are absent when the launch did
 * not say which agent it was (a record made by hand without `--type`); `model` and `effort` always
 * hold a value, as dispatch pinned them when nothing more is known.
 */
export interface LaunchProfile {
  readonly tier?: Tier
  readonly kind?: AgentKind
  readonly model: AgentModel
  readonly effort: LaunchEffort
}

/** What a launch tells about itself: the agent type, the effort it passed and the host it ran on. */
export interface LaunchFacts {
  /** The `subagent_type` of the launch call, with or without its plugin namespace. */
  readonly type?: string | undefined
  /** The `effort` the launch call passed; a value that is not a {@link LaunchEffort} counts as none. */
  readonly effort?: unknown
  /** The host the launch ran on; Claude Code's agent files fix an effort of their own. */
  readonly host?: AgentHost | undefined
}

/** The effort a launch passed, read as a level; undefined when it passed none or something else. */
export const passedEffort = (value: unknown): LaunchEffort | undefined => {
  const level = typeof value === "string" ? value.trim().toLowerCase() : value
  return Schema.is(LaunchEffort)(level) ? level : undefined
}

/**
 * What a launch of an Assignment's specialist really ran as, from what the launch says. The base
 * agent comes from the agent type: a base agent (`heavy-writer`) is its own tier and kind, and a
 * role-named agent (`worker-implementation`, a Pi or Codex profile or a Claude alias) is the
 * route's. The model is the tier's, opus included. The effort is the one the launch passed, else
 * the agent file's own: {@link BASE_AGENT_EFFORT} for a base agent or on Claude Code, and the
 * route's pin for a role-named agent of another host. With no agent type, only the model and effort
 * are given, as the route pins them. A launch that says nothing at all about itself and names an
 * agent the registry already holds (`warm`, a continued specialist) is what that specialist ran
 * as.
 */
export const launchProfile = (
  route: Route,
  facts: LaunchFacts,
  warm?: SpecialistEntry,
): LaunchProfile => {
  if (warm !== undefined && facts.type === undefined && passedEffort(facts.effort) === undefined)
    return {
      ...(warm.tier === undefined ? {} : { tier: warm.tier, kind: route.agentKind }),
      model: warm.model,
      effort: warm.effort,
    }
  const name = facts.type === undefined ? undefined : agentTypeName(facts.type, facts.host)
  const base = name === undefined ? undefined : baseAgentNamed(name)
  const passed = passedEffort(facts.effort)
  const tier = base?.tier ?? (name === undefined ? undefined : route.tier)
  const kind = base?.kind ?? (name === undefined ? undefined : route.agentKind)
  const fileEffort =
    base !== undefined || facts.host === "claude" ? BASE_AGENT_EFFORT : route.effort
  return {
    ...(tier === undefined ? {} : { tier }),
    ...(kind === undefined ? {} : { kind }),
    model: tier === undefined ? route.model : TIER_MODELS[tier],
    effort: passed ?? (name === undefined ? route.effort : fileEffort),
  }
}
