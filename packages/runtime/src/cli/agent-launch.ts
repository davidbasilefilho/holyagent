import { hostRoute } from "@holyagent/core/api/host-route.ts"
import { dispatchedAssignment } from "@holyagent/core/api/report.ts"
import { InvalidTransition } from "@holyagent/core/domain/errors.ts"
import type { AgentHost } from "@holyagent/core/domain/host.ts"
import {
  agentTypeName,
  type LaunchFacts,
  launchedModel,
  launchProfile,
  unexplainedRaise,
} from "@holyagent/core/domain/launch.ts"
import { record } from "@holyagent/core/domain/lifecycle.ts"
import { findAssignment } from "@holyagent/core/domain/project.ts"
import { agentsFor, isAgentFor, routeFor } from "@holyagent/core/domain/route.ts"
import { writeLaunchNote } from "@holyagent/core/state/launches.ts"
import { readOpenState, type Snapshot } from "@holyagent/core/state/store.ts"
import { resolveState } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

import { hasStateFolder } from "../hooks/state-folder.ts"
import { AgentIdMissing, AgentMismatch, describeFailure, StateFolderMissing } from "./errors.ts"

/** The plugin namespace the host knows the specialists under. */
export const PLUGIN_NAMESPACE = "holyagent"

/**
 * The transition that records the launch of a Running Assignment: binds the agent id, or with none
 * returns the Assignment to Ready because the launch failed. The `record` command and the launch
 * hook both come through here, so they cannot differ. With `launchedAs` (the hook's case) the agent
 * type that was launched must be one the Assignment's route allows, and the record keeps what the
 * launch really ran as: the base agent's tier and kind from that type, the model of the tier (opus
 * included) and the effort the launch passed, else the agent file's own; on Pi or Codex the model
 * and effort are that host's (see `launchProfile`). The tier dispatch printed stays on the record
 * beside it.
 */
export const launchTransition = (
  snapshot: Snapshot,
  id: string,
  agentId: string | undefined,
  launchedAs?: {
    readonly type: string | undefined
    /** The `effort` of the launch call, as the host reports it. */
    readonly effort?: unknown
    /** The host the launch ran on. */
    readonly host?: AgentHost | undefined
    /** The `model` of the launch call, as the host reports it. */
    readonly model?: unknown
    /** What the host runs the role on when the launch passes nothing. */
    readonly route?: LaunchFacts["route"]
  },
) =>
  Effect.gen(function* () {
    const assignment = yield* findAssignment(snapshot.project, id)
    const route = routeFor(assignment.roleTask)
    // A screen Assignment may be launched as the agent file of either form; the one a machine
    // uses is decided at dispatch, and a plain agent never carries the screen tools.
    const launched =
      launchedAs?.type === undefined ? undefined : agentTypeName(launchedAs.type, launchedAs.host)
    if (
      launchedAs !== undefined &&
      (launched === undefined || !isAgentFor(route, assignment.screen, launched))
    )
      return yield* new AgentMismatch({
        expected: agentsFor(route, assignment.screen).join(" or "),
        launched: launchedAs.type,
      })
    const profile = launchProfile(route, launchedAs ?? {})
    return yield* record(
      snapshot.project,
      snapshot.specialists,
      id,
      agentId === undefined ? { launched: false } : { launched: true, agentId, ...profile },
    )
  })

/**
 * Ids the host makes are short words, and a T3 Code thread's is a longer one with `%` in it;
 * anything else is not echoed into a command to run.
 */
const SAFE_ID = /^[\w.:%-]{1,240}$/

/** The id as it may be recorded and echoed into a command; nothing for a value that is not one word. */
export const safeAgentId = (value: unknown): string | undefined =>
  typeof value === "string" && SAFE_ID.test(value) ? value : undefined

/**
 * What the root does about a launch that could not be recorded, for the failures where recording by
 * hand cannot succeed; any other failure may pass on a retry, so it gets the record command.
 */
const HAND_BACK: Readonly<Record<string, string>> = {
  AgentMismatch:
    "The wrong agent was launched: dispatch the Assignment again with the printed agent.",
  StateFolderMissing: "Run the command from the project that holds the Assignment.",
  InvalidTransition:
    "Check the Assignment with `holyagent-cli assignment show`; it is not Running.",
  UnknownRecord: "Check the id with `holyagent-cli assignment list --all`.",
}

/** One launch of a specialist, as a host reports it after the call returned. */
export interface LaunchedAgent {
  /** The `prompt` of the launch call: only one whose first line is the dispatch marker is recorded. */
  readonly prompt: unknown
  /** The `subagent_type` of the launch call, checked against the Assignment's route. */
  readonly type: unknown
  /**
   * The `effort` of the launch call: what the launch passed, which the record keeps. A value that
   * is not an effort level, or none, records the agent file's own effort.
   */
  readonly effort?: unknown
  /** The `model` of the launch call, recorded on a host with models of its own. */
  readonly model?: unknown
  /**
   * The host the launch ran on, which decides its agent type's prefix and whose model it ran on;
   * the one the Assignment was dispatched to when not given.
   */
  readonly host?: AgentHost
  /**
   * The agent id to record, already checked with {@link safeAgentId}; nothing when the result named
   * none.
   */
  readonly agentId: string | undefined
  /** The working directory the launch ran in. */
  readonly cwd: string
  /** The environment the state is found with. */
  readonly env: Readonly<Record<string, string | undefined>>
  /**
   * The text that stands for the agent id in the record command of a hand-back when the result
   * named none; `<agentId>` when not given.
   */
  readonly placeholder?: string
  /** A bound on the recording in milliseconds; a host that ends the hook itself does not set one. */
  readonly waitMs?: number
}

/**
 * Records the launch of a dispatched Assignment's specialist and returns the line to add to the
 * root's context: that the agent was recorded, or why it was not and what the root does about it.
 * The Claude hook and the Pi launcher both come through here, so the marker test, the checks and
 * the hand-back texts cannot differ. A launch whose prompt does not start with the dispatch marker
 * gives `undefined` and records nothing. Recording is bookkeeping and authorizes nothing, so every
 * failure only hands the step back; the effect itself never fails.
 */
export const recordedLaunch = (launch: LaunchedAgent): Effect.Effect<string | undefined> => {
  const id = typeof launch.prompt === "string" ? dispatchedAssignment(launch.prompt) : undefined
  if (id === undefined) return Effect.succeed(undefined)
  const { agentId } = launch
  const attempt = Effect.gen(function* () {
    if (agentId === undefined) return yield* new AgentIdMissing()
    // Peek: nothing is made and no lock is taken, since launches run in parallel and the host
    // ends the hook after ten seconds. The state worktree exists, as `assignment dispatch` made it.
    const { root, directory } = yield* resolveState(launch.cwd, launch.env, "peek", false)
    // The state folder is not made here: a project without one has no Assignment to record.
    if (!(yield* hasStateFolder(directory))) return yield* new StateFolderMissing()
    const type = launch.type
    // The checks of `assignment record` on a read of the state, then a note that every read
    // lays over the Assignment and the next state transition writes into its record.
    const { assignment } = yield* readOpenState(directory).pipe(
      Effect.flatMap((snapshot) =>
        Effect.gen(function* () {
          const found = yield* findAssignment(snapshot.project, id)
          const host = launch.host ?? found.specialist?.host
          return yield* launchTransition(snapshot, id, agentId, {
            type: typeof type === "string" ? type : undefined,
            effort: launch.effort,
            model: launch.model,
            host,
            route: yield* hostRoute(
              host,
              found,
              root,
              launch.env,
              typeof type === "string" ? type : undefined,
            ),
          })
        }),
      ),
    )
    const { specialist } = assignment
    if (specialist === undefined)
      return yield* new InvalidTransition({
        id: assignment.id,
        state: assignment.state,
        action: "record the launch of",
      })
    yield* writeLaunchNote(directory, {
      assignmentId: assignment.id,
      agentId,
      ...launchedModel(specialist),
      ...(specialist.tier === undefined ? {} : { tier: specialist.tier }),
      ...(specialist.kind === undefined ? {} : { kind: specialist.kind }),
    })
    const recorded = `holyagent: recorded agent ${agentId} for ${id}.`
    // Context only: the launch stands, and the root decides whether it was warranted.
    const raised = unexplainedRaise(specialist)
    return raised === undefined
      ? recorded
      : `${recorded} It launched on the ${raised.to} tier, above the ${raised.from} agent dispatch printed, and no reason is recorded. Go above the dispatched tier when the work is open-ended, a miss is costly or an attempt fell short, never from caution alone: record the reason with \`holyagent-cli assignment raise ${id} --reason "<why>"\`, or stop it and launch the dispatched agent.`
  })
  return (launch.waitMs === undefined ? attempt : attempt.pipe(Effect.timeout(launch.waitMs))).pipe(
    Effect.catch((error) => {
      const { tag } = describeFailure(error)
      const next =
        HAND_BACK[tag] ??
        `Run \`holyagent-cli assignment record ${id} --agent ${agentId ?? launch.placeholder ?? "<agentId>"}\` yourself.` +
          // A result with no agent id can be a launch that failed without an error (Pi's subagent
          // package reports an unresolved model that way), and no agent exists to record then.
          (tag === "AgentIdMissing"
            ? ` If the launch failed, run \`holyagent-cli assignment record ${id} --failed\` instead.`
            : "")
      return Effect.succeed(`holyagent: could not record the launch of ${id} (${tag}). ${next}`)
    }),
  )
}
