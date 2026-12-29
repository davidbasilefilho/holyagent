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
import { profiledRoute, subagentModel } from "@holyagent/core/pi/provider.ts"
import { Effect } from "effect"

import { AGENT_TYPES, isResume } from "./specialists.ts"

/** The authenticated model catalog supplied by Pi, never by tool arguments. */
export type PiModelAvailability = ReadonlyArray<{
  readonly provider: string
  readonly id: string
}>

/** Matches the names Pi resolves after trimming and case folding. */
export const isManagedProfileAgent = (value: unknown): boolean =>
  typeof value === "string" && AGENT_TYPES.includes(value.trim().toLowerCase())

/**
 * Read Pi's authenticated model catalog without trusting model/tool input. A registry that cannot
 * be read (it is missing, or `getAvailable` throws) is `undefined`, never an empty list: an empty
 * catalog says no model is authenticated, an unreadable one says nothing about the models.
 */
export const authenticatedPiModels = (
  getRegistry: () => { readonly getAvailable: () => PiModelAvailability } | undefined,
): PiModelAvailability | undefined =>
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
        "Profile routing requires direct agent calls: this workflow host may substitute a different provider. Run plan and use its direct-agent fallback.",
    }
  if (event.toolName !== "Agent" && event.toolName !== "agent") return undefined
  if (isResume(event.input))
    return {
      block: true,
      reason: "Profile routing cannot verify a resumed agent. Redispatch the Assignment.",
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
    return config.pi.profile !== undefined
  }).pipe(Effect.catch(() => Effect.succeed(undefined)))

/** Validates a managed launch against fresh read-only Core state and configuration. */
export const checkProfileLaunch = (
  input: Readonly<Record<string, unknown>>,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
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
      return "The Agent type or screen capability does not match the current Assignment. Redispatch it."
    const { root } = yield* resolveState(cwd, env, "peek", false)
    const { config, written } = yield* loadConfigWithSource({
      projectDirectories: [stateDirectory(root)],
      env,
    })
    const raw = env.HOLYAGENT_ROUTING_PROFILE?.trim()
    const profile = raw ? raw : config.pi.profile
    if ((profile !== "normal" && profile !== "fast") || !config.pi.enable)
      return "The current routing profile is unavailable. Redispatch the Assignment."
    const saved = found.specialist.intendedLaunch
    const selected = profiledRoute(config, written, found.roleTask, found.screen === true, profile)
    if (!selected.ok || saved.host !== "pi" || saved.profile !== profile)
      return "The Assignment routing selection is stale or conflicts with current configuration. Redispatch it."
    const expectedModel = subagentModel(selected.route)
    if (input["model"] !== expectedModel || input["thinking"] !== selected.route.thinking)
      return `The Agent model or thinking does not match the first eligible route ${expectedModel} at ${selected.route.thinking}. Launch that route, or redispatch the Assignment.`
    return undefined
  }).pipe(
    Effect.catch(() =>
      Effect.succeed(
        "Trusted Assignment routing state is unavailable. Redispatch the Assignment and retry.",
      ),
    ),
  )
