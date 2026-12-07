import type { ToolCallEventResult } from "@earendil-works/pi-coding-agent"
import {
  assignment,
  loadConfigWithSource,
  makeContext,
  resolveState,
  stateDirectory,
} from "@holyagent/core"
import { dispatchedAssignment } from "@holyagent/core/api/report.ts"
import { agentFor, routeFor } from "@holyagent/core/domain/route.ts"
import {
  type PiRoutingAvailability,
  piRoutingProfile,
  selectConfiguredRoute,
} from "@holyagent/core/routing/selection.ts"
import {
  activeCooldowns,
  classifyProviderFailure,
  writeProviderCooldown,
} from "@holyagent/core/state/cooldowns.ts"
import { Effect } from "effect"

import { AGENT_TYPES } from "./specialists.ts"

/** Matches the names Pi resolves after trimming and case folding. */
export const isManagedProfileAgent = (value: unknown): boolean =>
  typeof value === "string" && AGENT_TYPES.includes(value.trim().toLowerCase())

/**
 * Read Pi's authenticated model catalog without trusting model/tool input. A registry that cannot
 * be read (it is missing, or `getAvailable` throws) is `undefined`, never an empty list: an empty
 * catalog says no model is authenticated, an unreadable one says nothing about the models.
 */
export const authenticatedPiModels = (
  getRegistry: () => { readonly getAvailable: () => PiRoutingAvailability } | undefined,
): PiRoutingAvailability | undefined =>
  Effect.runSync(
    Effect.try(() => getRegistry()?.getAvailable()).pipe(Effect.orElseSucceed(() => undefined)),
  )

/** Refuse fuzzy provider fallback on profile launches; workflows lack a per-child veto. */
export const refuseProfileLaunch = (
  event: { readonly toolName: string; readonly input: Readonly<Record<string, unknown>> },
  active: boolean,
  registry:
    | {
        readonly getAvailable: () => ReadonlyArray<{
          readonly provider: string
          readonly id: string
        }>
      }
    | undefined,
): ToolCallEventResult | undefined => {
  if (!active) return undefined
  if (event.toolName === "SubagentWorkflow" || event.toolName === "subagent_workflow")
    return {
      block: true,
      reason:
        "Profile routing requires direct Agent calls: this workflow host may substitute a different provider. Run plan and use its direct-agent fallback.",
    }
  if (event.toolName !== "Agent" && event.toolName !== "agent") return undefined
  if (typeof event.input["resume"] === "string" && event.input["resume"] !== "")
    return {
      block: true,
      reason: "Profile routing cannot verify a resumed Agent. Redispatch the Assignment.",
    }
  if (!isManagedProfileAgent(event.input["subagent_type"])) return undefined
  const model = event.input["model"]
  if (typeof model !== "string" || !model.includes("/"))
    return {
      block: true,
      reason:
        "Profile routing requires the exact provider/model from assignment dispatch; no inherited or fuzzy model is allowed.",
    }
  const slash = model.indexOf("/")
  const provider = model.slice(0, slash)
  const id = model.slice(slash + 1)
  const available = authenticatedPiModels(() => registry)
  if (available === undefined)
    return {
      block: true,
      reason: `Pi's model catalog could not be read, so ${model} cannot be verified. Check the Pi installation and sign-ins, then redispatch the Assignment.`,
    }
  if (!available.some((entry) => entry.provider === provider && entry.id === id))
    return {
      block: true,
      reason: `Exact model ${model} is not available with configured authentication. Check the provider, model and login; entitlement remains unverified.`,
    }
  return undefined
}

/** Reads the user's current enable flag without consulting a project's configuration. */
export const currentUserDisabled = (env: Readonly<Record<string, string | undefined>>) =>
  loadConfigWithSource({ projectDirectories: [], env }).pipe(
    Effect.map(({ config }) => !config.pi.enable),
    Effect.catch(() => Effect.succeed(undefined)),
  )

/** Reads the current profile flag without initializing project state. */
export const currentProfileRouting = (
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
) =>
  Effect.gen(function* () {
    if (env.HOLYAGENT_ROUTING_PROFILE?.trim()) return true
    const { root } = yield* resolveState(cwd, env, "peek", false)
    const { config } = yield* loadConfigWithSource({
      projectDirectories: [stateDirectory(root)],
      env,
    })
    return piRoutingProfile(config.pi) !== undefined
  }).pipe(Effect.catch(() => Effect.succeed(undefined)))

/** Validates a managed launch against fresh read-only Core state and configuration. */
export const checkProfileLaunch = (
  input: Readonly<Record<string, unknown>>,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
  available?: PiRoutingAvailability,
) =>
  Effect.gen(function* () {
    const prompt = input["prompt"]
    const id = typeof prompt === "string" ? dispatchedAssignment(prompt) : undefined
    if (id === undefined)
      return "The Agent prompt does not identify a dispatched Assignment. Redispatch it."
    const context = yield* makeContext({
      cwd,
      env,
      host: "pi",
      authorize: (capability) => capability === "assignment.show",
      deferRouting: true,
    })
    const found = yield* assignment.show(context, { id })
    if (found.state !== "Running" || found.specialist?.intendedLaunch === undefined)
      return "The Assignment has no current profiled dispatch. Redispatch it."
    const form = context.execution.screenForm
    if (input["subagent_type"] !== agentFor(routeFor(found.roleTask), found.screen, form))
      return "The Agent role or screen capability does not match the current Assignment. Redispatch it."
    const { root } = yield* resolveState(cwd, env, "peek", false)
    const { config, written } = yield* loadConfigWithSource({
      projectDirectories: [stateDirectory(root)],
      env,
    })
    const raw = env.HOLYAGENT_ROUTING_PROFILE?.trim()
    const profile = raw ? raw : piRoutingProfile(config.pi)
    if ((profile !== "normal" && profile !== "fast") || !config.pi.enable)
      return "The current routing profile is unavailable. Redispatch the Assignment."
    const now = new Date()
    const cooldowns = yield* activeCooldowns(stateDirectory(root), now)
    const selected = selectConfiguredRoute(
      config,
      written,
      "pi",
      found.roleTask,
      found.screen === true,
      profile,
      now.toISOString(),
      available,
      { cooldowns },
    )
    const saved = found.specialist.intendedLaunch
    if (
      selected.error !== undefined ||
      saved.host !== "pi" ||
      saved.profile !== selected.profile ||
      saved.evidenceRevision !== selected.evidenceRevision
    )
      return "The Assignment routing selection is stale or conflicts with current configuration. Redispatch it."
    // The call must be the first route that is eligible now. That is the dispatched route while it
    // stays eligible, and the next one of its fallback chain once its model left the catalog or its
    // provider is cooling down, so a failover launch is accepted and a skipped provider is not.
    if (input["model"] !== selected.model || input["thinking"] !== selected.effort)
      return `The Agent model or thinking does not match the first eligible route ${selected.model} at ${selected.effort}. ${selected.reason} Launch that route, or redispatch the Assignment.`
    return undefined
  }).pipe(
    Effect.catch(() =>
      Effect.succeed(
        "Trusted Assignment routing state is unavailable. Redispatch the Assignment and retry.",
      ),
    ),
  )

/**
 * Records a provider's cooldown when its response is a 401, 402 or 429 (see
 * `classifyProviderFailure`), so the next dispatch picks the next provider and shows the reason. It
 * writes only while profile routing is active, and its own failure is swallowed: a hook that fails
 * must not break the provider call it observes. The result says whether a cooldown was written.
 */
export const recordProviderFailure = (
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
  provider: string | undefined,
  response: { readonly status: number; readonly headers: Readonly<Record<string, string>> },
  now: Date = new Date(),
) =>
  Effect.gen(function* () {
    if (provider === undefined) return false
    const cooldown = classifyProviderFailure(provider, response, now)
    if (cooldown === undefined) return false
    const { root } = yield* resolveState(cwd, env, "peek", false)
    const { config } = yield* loadConfigWithSource({
      projectDirectories: [stateDirectory(root)],
      env,
    })
    if (piRoutingProfile(config.pi) === undefined) return false
    yield* writeProviderCooldown(stateDirectory(root), cooldown)
    return true
  }).pipe(Effect.catch(() => Effect.succeed(false)))
