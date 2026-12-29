import { Effect, Schema } from "effect"

import { loadConfigWithSource } from "../config/load.ts"
import { pinsAgents } from "../domain/host.ts"
import { IntentId } from "../domain/ids.ts"
import { recommend } from "../domain/plan.ts"
import { findIntent } from "../domain/project.ts"
import { stateDirectory } from "../state/layout.ts"
import { workTreeKey } from "../state/local.ts"
import { StateMode } from "../state/mode.ts"
import { statusTime } from "../state/status-time.ts"
import { readOpenState } from "../state/store.ts"
import {
  readStateBranch,
  readStateMode,
  requireHandoffState,
  setStateBranch,
  setStateMode,
} from "../state/tree.ts"
import {
  type Context,
  decode,
  followIntent,
  intentInUse,
  requireCapability,
  resolveIntent,
  withState,
} from "./context.ts"
import { councilFor } from "./council.ts"
import { requiresShip } from "./intent.ts"

/** Where a state setting is written: the user's entry for the project (default) or this clone. */
export const StateScope = Schema.Literals(["user", "clone"])

/** Strict operation inputs for the overview and state-mode API. */
export const schemas = {
  plan: Schema.Struct({}),
  status: Schema.Struct({}),
  reconcile: Schema.Struct({}),
  handoff: Schema.Struct({ intent: Schema.optionalKey(IntentId) }),
  stateMode: Schema.Struct({
    mode: Schema.optionalKey(StateMode),
    scope: Schema.optionalKey(StateScope),
  }),
  stateBranch: Schema.Struct({
    branch: Schema.optionalKey(Schema.String),
    scope: Schema.optionalKey(StateScope),
  }),
} as const

/** Recommends how to launch currently Ready work. */
export const plan = (context: Context, input: typeof schemas.plan.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.plan, input)
    const found = yield* withState(context, "plan", "ifPresent", ({ root, directory }) =>
      Effect.gen(function* () {
        const snapshot = yield* readOpenState(directory)
        yield* followIntent(directory, snapshot)
        const intent = yield* resolveIntent(snapshot)
        const raw = context.env.HOLYAGENT_ROUTING_PROFILE?.trim()
        const requested =
          raw === undefined || raw === ""
            ? undefined
            : yield* decode(Schema.Literals(["normal", "fast"]), raw)
        const source =
          context.host === "pi"
            ? yield* loadConfigWithSource({
                projectDirectories: [stateDirectory(root)],
                env: context.env,
              })
            : undefined
        // Codex and agy agent files pin what a specialist runs on, so a routing profile selects nothing there.
        const active =
          pinsAgents(context.host) || source?.config.pi.enable === false
            ? false
            : requested !== undefined || source?.config.pi.profile !== undefined
        const execution = active
          ? {
              ...context.execution,
              profileRouting: true as const,
              workflowsAvailable:
                context.host === "pi" ? false : context.execution.workflowsAvailable,
            }
          : context.execution
        const recommended = recommend(
          {
            intents: [intent],
            assignments: snapshot.project.assignments.filter((row) => row.intentId === intent.id),
          },
          execution,
          workTreeKey(root),
        )
        if (recommended === undefined)
          return {
            root,
            recommended: { action: "none" as const, reason: "no Ready Assignment can start now" },
            assignments: undefined,
          }
        return {
          root,
          recommended,
          assignments: snapshot.project.assignments.filter((row) =>
            recommended.assignmentIds.includes(row.id),
          ),
        }
      }),
    )
    if (found.assignments === undefined) return found.recommended
    // The council is the user's opt-in; its members are listed apart from the routing. Its login
    // checks can take seconds, so they run after the state read, which a state write fails while it
    // is held open.
    const council = yield* councilFor(context, found.root, found.assignments)
    return council === undefined ? found.recommended : { ...found.recommended, council }
  })

/**
 * Returns recorded open work and the local registry, with whether the project requires a ship
 * timing on its Intents (`intents.requireShip`), for the status view to mark those without one. A
 * config file that cannot be read counts as not required here: status stays readable, and the
 * commands that read the config report the file.
 */
export const status = (context: Context, input: typeof schemas.status.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.status, input)
    return yield* withState(context, "status", "ifPresent", ({ root, directory }) =>
      Effect.gen(function* () {
        const snapshot = yield* readOpenState(directory)
        yield* followIntent(directory, snapshot)
        const requireShip = yield* requiresShip(context.env, root)
        const statusAt = yield* statusTime(directory, intentInUse(snapshot))
        return { ...snapshot, requireShip, statusAt }
      }),
    )
  })

/** Lists the recorded Running Assignments for host reconciliation. */
export const reconcile = (context: Context, input: typeof schemas.reconcile.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.reconcile, input)
    return yield* withState(context, "reconcile", "ifPresent", ({ directory }) =>
      readOpenState(directory).pipe(
        Effect.map(({ project }) => project.assignments.filter((row) => row.state === "Running")),
      ),
    )
  })

/** Reads the open Intents and Assignments once for reconciliation views that also list stale work. */
export const reconcileSnapshot = (context: Context, input: typeof schemas.reconcile.Encoded) =>
  Effect.gen(function* () {
    yield* decode(schemas.reconcile, input)
    return yield* withState(context, "reconcile", "ifPresent", ({ directory }) =>
      readOpenState(directory).pipe(Effect.map(({ project }) => project)),
    )
  })

/** Reads a handoff snapshot only when the recorded state is known to be complete. */
export const handoff = (context: Context, input: typeof schemas.handoff.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.handoff, input)
    return yield* withState(context, "handoff", "peek", ({ directory }) =>
      Effect.gen(function* () {
        yield* requireHandoffState(context.cwd, context.env, directory)
        const snapshot = yield* readOpenState(directory)
        const intents =
          request.intent === undefined
            ? snapshot.project.intents
            : [yield* findIntent(snapshot.project, request.intent)]
        return {
          source: "recorded local state; live PR and CI status unknown",
          intents: intents
            .toSorted((a, b) => a.id.localeCompare(b.id))
            .map((intent) => ({
              ...intent,
              assignments: snapshot.project.assignments
                .filter((row) => row.intentId === intent.id)
                .toSorted((a, b) => a.id.localeCompare(b.id)),
              recordedBranches: snapshot.links.branches
                .filter((row) => row.intentId === intent.id)
                .toSorted((a, b) => a.id.localeCompare(b.id)),
              recordedPullRequests: snapshot.links.pulls
                .filter((row) => row.intentId === intent.id)
                .toSorted((a, b) => a.id.localeCompare(b.id)),
            })),
        }
      }),
    )
  })

/**
 * Reads or changes the state mode after checking its distinct host capability. A change goes to the
 * user's entry for the project unless the scope is `clone`; that one writes this clone's git config
 * alone, so it does not resolve the state, which a project file that cannot be used would refuse.
 */
export const stateMode = (context: Context, input: typeof schemas.stateMode.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.stateMode, input)
    if (request.mode !== undefined && request.scope === "clone")
      return yield* requireCapability(context, "stateMode.write").pipe(
        Effect.andThen(setStateMode(context.cwd, context.env, request.mode, "clone")),
      )
    return yield* withState(
      context,
      request.mode === undefined ? "stateMode.read" : "stateMode.write",
      "peek",
      () =>
        Effect.gen(function* () {
          if (request.mode === undefined) return yield* readStateMode(context.cwd, context.env)
          return yield* setStateMode(context.cwd, context.env, request.mode, request.scope)
        }),
    )
  })

/**
 * Reads or changes the name of the state branch after checking its distinct host capability. A
 * change goes to the user's entry for the project unless the scope is `clone`, which, as for the
 * state mode, does not resolve the state.
 */
export const stateBranch = (context: Context, input: typeof schemas.stateBranch.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.stateBranch, input)
    if (request.branch !== undefined && request.scope === "clone")
      return yield* requireCapability(context, "stateBranch.write").pipe(
        Effect.andThen(setStateBranch(context.cwd, context.env, request.branch, "clone")),
      )
    return yield* withState(
      context,
      request.branch === undefined ? "stateBranch.read" : "stateBranch.write",
      "peek",
      () =>
        Effect.gen(function* () {
          if (request.branch === undefined) return yield* readStateBranch(context.cwd, context.env)
          return yield* setStateBranch(context.cwd, context.env, request.branch, request.scope)
        }),
    )
  })
