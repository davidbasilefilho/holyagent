import { Schema } from "effect"

import type { Specialist } from "./assignment.ts"
import { type AgentHost, pinsAgents } from "./host.ts"
import { Text } from "./primitives.ts"
import {
  type AgentKind,
  AgentModel,
  baseAgentNamed,
  LaunchEffort,
  type Route,
  ROUTES,
  RecordedTier,
  TIER_EFFORTS,
  TIER_MODELS,
} from "./route.ts"
import type { SpecialistEntry } from "./specialists.ts"

/** The plugin namespace Claude Code knows the specialists under: `holyagent:default-writer`. */
const NAMESPACE_PREFIX = "holyagent:"

/** The prefix of the agent names setup writes for Codex and `agy`: `holyagent-default-writer`. */
const FILE_PREFIX = "holyagent-"

/** The end of the name `agy` had for the heavy copy of a role's agent: `worker-debugging-heavy`. */
const AGY_HEAVY_SUFFIX = "-heavy"

/**
 * An agent type as it was launched, without the prefix its host puts on it: Claude Code's plugin
 * namespace (`holyagent:`), and on Codex and `agy` the name of an agent file (`holyagent-`). That
 * prefix is stripped there only, so another host does not accept a name it never launches. A plugin
 * an earlier version set up for `agy` has a heavy copy of each role's agent, which is the heavy
 * agent of the role's kind.
 */
export const agentTypeName = (type: string, host?: AgentHost): string => {
  const prefixes =
    host !== undefined && pinsAgents(host) ? [NAMESPACE_PREFIX, FILE_PREFIX] : [NAMESPACE_PREFIX]
  const prefix = prefixes.find((value) => type.startsWith(value))
  const name = prefix === undefined ? type : type.slice(prefix.length)
  const copied =
    host === "agy" ? ROUTES.find(({ agent }) => name === agent + AGY_HEAVY_SUFFIX) : undefined
  return copied === undefined ? name : `heavy-${copied.agentKind}`
}

/** The hosts whose launches run on models of their own, which a record names as the host does. */
export const ModelHost = Schema.Literals(["pi", "codex", "agy"])
/** One host with models of its own. */
export type ModelHost = typeof ModelHost.Type

/**
 * The model and effort of a launch as every record of one holds them. With no `host` they are
 * Claude Code's: a model alias and an effort level, both present. With a `host` they are that
 * host's own names (`openai-codex/gpt-6.3-astra`), and one that is not known is left out.
 */
export const launchedFields = {
  host: Schema.optionalKey(ModelHost),
  model: Schema.optionalKey(Text),
  effort: Schema.optionalKey(Text),
}

/** The model and effort of a launch, with the host they belong to when it is not Claude Code. */
export interface LaunchedModel {
  readonly host?: ModelHost
  readonly model?: string
  readonly effort?: string
}

/** The fields of {@link LaunchedModel} alone, without the keys that hold nothing. */
export const launchedModel = ({
  host,
  model,
  effort,
}: {
  readonly [K in keyof LaunchedModel]: LaunchedModel[K] | undefined
}): LaunchedModel => ({
  ...(host === undefined ? {} : { host }),
  ...(model === undefined ? {} : { model }),
  ...(effort === undefined ? {} : { effort }),
})

/** The check of {@link launchedFields}: a launch with no `host` names a Claude alias and level. */
export const claudeLaunchCheck = Schema.makeFilter((launch: LaunchedModel) =>
  launch.host !== undefined ||
  (Schema.is(AgentModel)(launch.model) && Schema.is(LaunchEffort)(launch.effort))
    ? undefined
    : "a launch without a host has a Claude model alias and an effort level",
)

/** The form of the agent ids Codex gives: a thread id, or the path of a named agent. */
const CODEX_AGENT_ID = /^(?:[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|\/root\/.+)$/i

/**
 * The model and effort a recorded launch ran on. A record written before `host` was kept holds the
 * Claude alias on every host, so one that its agent id or its intended launch shows to be Pi's or
 * Codex's gives the host alone: what ran there was never recorded.
 */
export const ranOn = (
  specialist: Pick<Specialist, "agentId" | "host" | "model" | "effort" | "intendedLaunch">,
): LaunchedModel => {
  const { agentId, intendedLaunch } = specialist
  if (specialist.host !== undefined) return launchedModel(specialist)
  if (agentId?.startsWith("pi:") || agentId?.startsWith("pi-workflow:")) return { host: "pi" }
  if (intendedLaunch !== undefined && intendedLaunch.host !== "claude")
    return { host: intendedLaunch.host }
  if (agentId !== undefined && CODEX_AGENT_ID.test(agentId)) return { host: "codex" }
  return launchedModel(specialist)
}

/**
 * What a launch ran as. `tier` and `kind` are the base agent's and are absent when the launch did
 * not say which agent it was (a record made by hand without `--type`). Under Claude Code `model`
 * and `effort` always hold a value, as dispatch pinned them when nothing more is known; on another
 * host each is absent when it is not known.
 */
export interface LaunchProfile extends LaunchedModel {
  readonly tier?: RecordedTier
  readonly kind?: AgentKind
}

/** What a launch tells about itself: the agent type, the effort it passed and the host it ran on. */
export interface LaunchFacts {
  /** The `subagent_type` of the launch call, with or without its plugin namespace. */
  readonly type?: string | undefined
  /** The `effort` the launch call passed; a value that is not a {@link LaunchEffort} counts as none. */
  readonly effort?: unknown
  /** The host the launch ran on, which decides its agent type's prefix and whose model it ran on. */
  readonly host?: AgentHost | undefined
  /** The model the launch passed: an alias or a full name on Claude Code, else the host's own. */
  readonly model?: unknown
  /** What Pi or Codex runs the role on when the launch passes nothing (see `hostRoute`). */
  readonly route?: Pick<LaunchedModel, "model" | "effort"> | undefined
}

/** The effort a launch passed, read as a level; undefined when it passed none or something else. */
export const passedEffort = (value: unknown): LaunchEffort | undefined => {
  const level = typeof value === "string" ? value.trim().toLowerCase() : value
  return Schema.is(LaunchEffort)(level) ? level : undefined
}

/** The alias of the Claude model a launch passed (`claude-opus-5-6` is `opus`), or undefined. */
const passedAlias = (value: unknown): AgentModel | undefined =>
  typeof value === "string"
    ? AgentModel.literals.find((alias) => value.toLowerCase().includes(alias))
    : undefined

/** Pi and Codex can also run a model with less thought than any {@link LaunchEffort}. */
const HostEffort = Schema.Literals(["off", "minimal", ...LaunchEffort.literals])

/** What a launch on Pi or Codex ran on: what it passed, else what is known of the agent or role. */
const hostModel = (
  host: ModelHost,
  facts: LaunchFacts,
  known: SpecialistEntry | undefined,
): LaunchedModel => {
  const model = typeof facts.model === "string" ? facts.model.trim() : ""
  const effort = typeof facts.effort === "string" ? facts.effort.trim().toLowerCase() : undefined
  // An entry from before the host was kept holds the Claude alias, which says nothing here.
  const earlier = known?.host === host ? known : undefined
  return launchedModel({
    host,
    model: model === "" ? (earlier?.model ?? facts.route?.model) : model,
    effort: Schema.is(HostEffort)(effort) ? effort : (earlier?.effort ?? facts.route?.effort),
  })
}

/**
 * What a launch of an Assignment's specialist really ran as, from what the launch says. The base
 * agent comes from the agent type: a base agent (`heavy-writer`) is its own tier and kind, and an
 * agent named after a role (`worker-implementation`, from an earlier version) is the route's. The
 * model is the tier's ({@link TIER_MODELS}), and the effort is the one the launch passed, else the
 * tier's ({@link TIER_EFFORTS}). With no agent type, only the model and effort are given, as the
 * route pins them. A launch that says nothing at all about itself and names an agent the registry
 * already holds (`known`) is what that specialist ran as. On Pi and Codex the tier says nothing of
 * the model, so the model and effort are the host's own: what the launch passed, else what the
 * registry or the host's route holds, else nothing.
 */
export const launchProfile = (
  route: Route,
  facts: LaunchFacts,
  known?: SpecialistEntry,
): LaunchProfile => {
  const host = Schema.is(ModelHost)(facts.host) ? facts.host : undefined
  if (
    host === undefined &&
    known !== undefined &&
    facts.type === undefined &&
    passedEffort(facts.effort) === undefined
  )
    return {
      ...(known.tier === undefined ? {} : { tier: known.tier, kind: route.agentKind }),
      ...launchedModel(known),
    }
  const name = facts.type === undefined ? undefined : agentTypeName(facts.type, facts.host)
  const base = name === undefined ? undefined : baseAgentNamed(name)
  const passed = passedEffort(facts.effort)
  // Claude Code's known specialist that says nothing returned above; another host's is met here.
  const unnamed = host === undefined ? undefined : known?.tier
  const tier = base?.tier ?? (name === undefined ? unnamed : route.tier)
  // A tier of three times is only in a record, and what Claude Code runs is named by the agent.
  const own = base?.tier ?? (tier === undefined ? undefined : route.tier)
  const kind = base?.kind ?? (tier === undefined ? undefined : route.agentKind)
  return {
    ...(tier === undefined ? {} : { tier }),
    ...(kind === undefined ? {} : { kind }),
    ...(host === undefined
      ? {
          model: passedAlias(facts.model) ?? (own === undefined ? route.model : TIER_MODELS[own]),
          effort: passed ?? (own === undefined ? route.effort : TIER_EFFORTS[own]),
        }
      : hostModel(host, facts, known)),
  }
}

/** A launch above the tier dispatch printed: the tier it printed and the tier that ran. */
export interface TierRaiseFound {
  readonly from: RecordedTier
  readonly to: RecordedTier
}

/**
 * The move to a higher tier that a recorded launch made with no reason recorded for it, which the
 * root is told about; nothing for a launch at the dispatched tier or below it, for one whose reason
 * is recorded, and for a record that lacks either tier (an older one, or a launch recorded without
 * its agent type), since nothing can be compared there.
 */
export const unexplainedRaise = (
  specialist: Pick<Specialist, "tier" | "dispatchedTier" | "raiseReason">,
): TierRaiseFound | undefined => {
  const { tier, dispatchedTier, raiseReason } = specialist
  if (tier === undefined || dispatchedTier === undefined || raiseReason !== undefined)
    return undefined
  return RecordedTier.literals.indexOf(tier) > RecordedTier.literals.indexOf(dispatchedTier)
    ? { from: dispatchedTier, to: tier }
    : undefined
}
