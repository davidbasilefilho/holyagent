import { Data, Effect, type Schema } from "effect"

import type { Config } from "../config/schema.ts"
import type { MemberStatus } from "../council/members.ts"
import type { ExecutionConfig } from "../domain/directive.ts"
import type { AgentHost } from "../domain/host.ts"
import { decodeInput } from "../domain/input.ts"
import type { Intent } from "../domain/intent.ts"
import { oneLine } from "../domain/project-data.ts"
import type { RoleTask } from "../domain/route.ts"
import { StateIo } from "../state/errors.ts"
import { keepSessionIntent, Session, WorkTree } from "../state/local.ts"
import { sessionOf } from "../state/reminders.ts"
import {
  readState,
  type Snapshot,
  type StateChange,
  type Transition,
  updateState,
} from "../state/store.ts"
import { type Ensure, migrationReadCheckpoint, type Resolved, resolveState } from "../state/tree.ts"

/** The named action a trusted host must explicitly authorize. */
export type Capability =
  | "intent.create"
  | "intent.show"
  | "intent.list"
  | "intent.update"
  | "intent.baseline"
  | "intent.close"
  | "intent.reopen"
  | "intent.use"
  | "hillclimb.save"
  | "hillclimb.list"
  | "hillclimb.show"
  | "hillclimb.approve"
  | "hillclimb.remove"
  | "hillclimb.start"
  | "assignment.create"
  | "assignment.update"
  | "assignment.dispatch"
  | "assignment.start"
  | "assignment.record"
  | "assignment.close"
  | "assignment.accept"
  | "assignment.reports"
  | "assignment.show"
  | "assignment.list"
  | "plan"
  | "status"
  | "reconcile"
  | "handoff"
  | "migrate"
  | "state.initialize"
  | "stateMode.read"
  | "stateMode.write"
  | "stateBranch.read"
  | "stateBranch.write"
  | "vcs.commit"
  | "vcs.identity"
  | "vcs.pr"
  | "setup"
  | "doctor.read"
  | "doctor.fix"

/** Authority and host settings constructed by the host adapter, never from model input. */
export interface Context {
  readonly cwd: string
  readonly env: Readonly<Record<string, string | undefined>>
  readonly host: AgentHost
  readonly execution: ExecutionConfig
  /**
   * Which of the configured council members can take part now: each integration's login is checked
   * by the host adapter, which runs the other integrations' commands. Absent, the plan and dispatch
   * print no council, since a member counts only while it is known to be logged in.
   */
  readonly council?: (config: Config) => Effect.Effect<ReadonlyArray<MemberStatus>>
  readonly authorize: (capability: Capability) => boolean
  /** Host-provided prompt text assets; missing Pi first-pass templates fail closed. */
  readonly firstPass?: Readonly<Partial<Record<RoleTask, string>>>
  /**
   * The folder of the host's method references, which a brief sends its role to by path. Absent, a
   * brief names none.
   */
  readonly methods?: string
  /**
   * The folder of the host's agent files, which a specialist that runs on another provider's model
   * is sent to for its rules.
   */
  readonly agents?: string
  /** The `provider/model` ids Pi is signed in to, asked only when Pi is on in T3 Code. */
  readonly signedInPiModels?: Effect.Effect<ReadonlyArray<string>>
  /** What the user's Claude plan costs a month; undefined when Claude Code does not say. */
  readonly claudePlanPrice?: Effect.Effect<number | undefined>
}

/** A host did not establish authority for an operation. */
export class Unauthorized extends Data.TaggedError("Unauthorized")<{
  readonly capability: Capability
}> {
  /** Names the specific operation whose authority the host did not establish. */
  override get message() {
    return `The current host does not authorize ${this.capability}.`
  }
}

/** Checks current host authority at an operation boundary. */
export const requireCapability = (context: Context, capability: Capability) =>
  Effect.suspend(() =>
    context.authorize(capability) === true
      ? Effect.void
      : Effect.fail(new Unauthorized({ capability })),
  )

/** No unambiguous active open Intent was found. */
export class NoActiveIntent extends Data.TaggedError("NoActiveIntent")<{
  readonly open: ReadonlyArray<{ readonly id: string; readonly objective: string }>
}> {
  /** Explains which open records need an explicit selection. */
  override get message() {
    return this.open.length === 0
      ? "No Intent is open"
      : `${this.open.length} Intents are open and none is in use: ${this.open.map(({ id, objective }) => `${id} (${objective})`).join("; ")}`
  }
}

/** Decodes one operation input with strict excess-property checking. */
export const decode = <S extends Schema.Decoder<unknown>>(schema: S, input: unknown) =>
  decodeInput(schema, input)

/** Resolves state after checking current host authority, and scopes the worktree for the operation. */
export const withState = <A, E, R>(
  context: Context,
  capability: Capability,
  ensure: Ensure,
  use: (state: {
    readonly root: string
    readonly directory: string
    /**
     * What `resolveState` found, for a writer that commits its own records (see
     * `updateHillclimbs`).
     */
    readonly resolved: Resolved | undefined
    /** Checks that the host still authorizes the operation and state initialization. */
    readonly authorize: Effect.Effect<void, Unauthorized>
    readonly read: typeof readState
    readonly update: <B extends StateChange, F>(
      transition: Transition<B, F>,
      after?: (result: B) => Effect.Effect<void>,
    ) => ReturnType<typeof updateState<B, F | Unauthorized>>
  }) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    if (context.authorize(capability) !== true) return yield* new Unauthorized({ capability })
    const readOnly = [
      "intent.show",
      "intent.list",
      "hillclimb.list",
      "hillclimb.show",
      "assignment.show",
      "assignment.list",
      "assignment.reports",
      "plan",
      "status",
      "reconcile",
      "handoff",
    ].includes(capability)
    const canInitialize = context.authorize("state.initialize") === true
    if (!canInitialize && !readOnly && ensure !== "peek")
      return yield* new Unauthorized({ capability: "state.initialize" })
    const authorizeInitialization = requireCapability(context, capability).pipe(
      Effect.andThen(requireCapability(context, "state.initialize")),
    )
    const state = yield* resolveState(
      context.cwd,
      context.env,
      canInitialize ? ensure : "peek",
      capability !== "handoff",
      undefined,
      authorizeInitialization,
      () =>
        context.authorize(capability) === true && context.authorize("state.initialize") === true,
    )
    const branch = readOnly && state.resolved?.mode === "branch" ? state.resolved.branch : undefined
    const before =
      branch === undefined
        ? undefined
        : yield* migrationReadCheckpoint(state.root, context.env, branch)
    const result = yield* use({
      root: state.root,
      directory: state.directory,
      resolved: state.resolved,
      authorize: authorizeInitialization,
      read: (...input) =>
        readState(...input).pipe(Effect.tap((snapshot) => followIntent(state.directory, snapshot))),
      update: (transition, after) =>
        updateState(
          state.directory,
          (snapshot, reports) =>
            Effect.gen(function* () {
              if (context.authorize(capability) !== true)
                return yield* new Unauthorized({ capability })
              yield* followIntent(state.directory, snapshot)
              const result = yield* transition(snapshot, reports)
              yield* requireCapability(context, capability)
              return result
            }),
          context.env,
          undefined,
          state.resolved,
          after,
          authorizeInitialization,
        ),
    }).pipe(
      Effect.provideService(WorkTree, state.root),
      Effect.provideService(Session, sessionOf(context.env)),
    )
    if (branch !== undefined && before !== undefined) {
      const after = yield* migrationReadCheckpoint(state.root, context.env, branch)
      if (before.common !== after.common || before.head !== after.head)
        return yield* new StateIo({
          path: state.directory,
          cause: "state changed during the read; retry",
        })
    }
    return result
  })

/** The open Intents, oldest id first. */
export const openIntents = (snapshot: Snapshot): ReadonlyArray<Intent> =>
  snapshot.project.intents
    .filter((item) => item.state === "Open")
    .toSorted((a, b) => a.id.localeCompare(b.id))

/**
 * Makes the Intent chosen in this work tree the session's own when the session has no open one, so
 * the work it takes to another work tree stays on it. A choice of the session itself always wins. A
 * file that cannot be written only leaves the other work tree without an Intent, as before.
 */
export const followIntent = (directory: string, snapshot: Snapshot): Effect.Effect<void> =>
  Effect.gen(function* () {
    const session = yield* Session
    const open = openIntents(snapshot)
    const chosen = open.find(({ id }) => id === snapshot.activeIntent)
    if (
      session !== undefined &&
      chosen !== undefined &&
      !open.some(({ id }) => id === snapshot.sessionIntent)
    )
      yield* keepSessionIntent(directory, session, chosen.id)
  }).pipe(Effect.ignore)

/** The open Intent chosen in this work tree, else the one this session chose or found in another. */
export const chosenIntent = (snapshot: Snapshot): Intent | undefined => {
  const open = openIntents(snapshot)
  return (
    open.find((item) => item.id === snapshot.activeIntent) ??
    open.find((item) => item.id === snapshot.sessionIntent)
  )
}

/** The Intent in use: the {@link chosenIntent}, else the only one open. */
export const intentInUse = (snapshot: Snapshot): Intent | undefined => {
  const open = openIntents(snapshot)
  return chosenIntent(snapshot) ?? (open.length === 1 ? open[0] : undefined)
}

/**
 * The Intent a command works on: the one in use, see {@link intentInUse}. With none open, or several
 * open and none in use, it fails listing the open ones, so it never guesses.
 */
export const resolveIntent = (snapshot: Snapshot): Effect.Effect<Intent, NoActiveIntent> => {
  const chosen = intentInUse(snapshot)
  return chosen === undefined
    ? Effect.fail(
        new NoActiveIntent({
          open: openIntents(snapshot).map(({ id, objective }) => ({
            id,
            objective: oneLine(objective),
          })),
        }),
      )
    : Effect.succeed(chosen)
}
