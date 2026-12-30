import { readFile, realpath, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { basename, dirname, join, resolve } from "node:path"

import { Clock, Data, Effect, Schema } from "effect"

import { loadConfig, loadConfigWithSource } from "../config/load.ts"
import { accept as acceptDomain, type AcceptanceInput } from "../domain/acceptance.ts"
import { aimFor } from "../domain/aim.ts"
import {
  type Assignment,
  AssignmentDraft,
  AssignmentUpdate,
  AssignmentState,
  createAssignment,
  updateAssignment,
} from "../domain/assignment.ts"
import { BUDGET_VARIABLE, pinnedBudget, writerBudget } from "../domain/budget.ts"
import { InvalidDraft } from "../domain/errors.ts"
import { type AgentHost, launchedAgent, pinsAgents, wordsFor } from "../domain/host.ts"
import { AssignmentId, IntentId, newId } from "../domain/ids.ts"
import { agentTypeName, launchedModel, launchProfile, passedEffort } from "../domain/launch.ts"
import {
  closeAssignment,
  dispatch as dispatchDomain,
  record as recordDomain,
  startDirect,
} from "../domain/lifecycle.ts"
import type { Reports } from "../domain/personal-fact.ts"
import { recordSwapper } from "../domain/portable-text.ts"
import { Revision, Text } from "../domain/primitives.ts"
import { findAssignment, findIntent, type Project } from "../domain/project.ts"
import { workTreeParts } from "../domain/readiness.ts"
import { roleMatches } from "../domain/role.ts"
import {
  AgentKind,
  agentFor,
  agentsFor,
  isAgentFor,
  isWriter,
  LaunchEffort,
  type RoleTask,
  routeFor,
} from "../domain/route.ts"
import { recommendedPlace, type T3Place, t3Places } from "../domain/t3-room.ts"
import {
  driverOf,
  inT3Thread,
  isT3Child,
  recordsLine,
  T3_DRIVERS,
  type T3Host,
} from "../domain/t3.ts"
import { leaseDirectory, readMachine } from "../lease/lease.ts"
import { workTreeBranch } from "../lease/worktree.ts"
import { profiledRoute, routeModel, subagentModel } from "../pi/provider.ts"
import { artifactFile } from "../state/artifacts.ts"
import { recordDispatchNote } from "../state/delivery.ts"
import { commitFile, io, readText } from "../state/files.ts"
import { pendingLaunches } from "../state/launches.ts"
import { stateDirectory } from "../state/layout.ts"
import { keepAskedWorkTree, readAskedWorkTree, workTreeKey } from "../state/local.ts"
import { validateOperationalResources } from "../state/operational.ts"
import type { Snapshot } from "../state/store.ts"
import { t3Providers } from "../state/t3-providers.ts"
import { isWorkTreeTop, operationalGitDirectory, operationalWorktrees } from "../state/tree.ts"
import { agyThreadReport } from "../usage/agy-thread.ts"
import { claudeAgentReport, claudeLaunchFor, measureClaudeAgent } from "../usage/claude-agent.ts"
import { type Context, decode, requireCapability, resolveIntent, withState } from "./context.ts"
import { councilFor } from "./council.ts"
import {
  agyAgent,
  agyGivesBrief,
  codexAgent,
  codexProfileFile,
  hostRoute,
  readyForSpecialists,
  t3TargetFor,
} from "./host-route.ts"
import { JsonReport, renderJsonReport } from "./jsonreport.ts"
import {
  acceptanceFrom,
  briefText,
  dispatchedCalls,
  dispatchPrompt,
  journalResults,
  piJournalReports,
  piRecordReports,
} from "./report.ts"

const Draft = Schema.Struct({
  ...AssignmentDraft.fields,
  intentId: Schema.optionalKey(IntentId),
  intentRevision: Schema.optionalKey(Revision),
})
const Reference = Schema.Struct({ id: AssignmentId })
/**
 * The work tree a dispatch or start runs for, when it is not the one the command runs in: a folder
 * (absolute, or relative to the command's folder) that is the top of a work tree, of any
 * repository.
 */
const WorkTreeField = { workTree: Schema.optionalKey(Schema.String) } as const
/**
 * Where a dispatch in a T3 Code thread launches the specialist, when the choice by role and room is
 * not wanted: a name of {@link t3Places}.
 */
const ProviderField = {
  provider: Schema.optionalKey(Schema.String),
} as const
/**
 * What the specialist has to judge for itself on a new draft; absent moves `Worker.implementation`
 * to `Worker.mechanical` (default tier).
 */
const DecidesField = { decides: Schema.optionalKey(Text) } as const
/** What the printed `why` says when a `Worker.implementation` draft moves to default. */
const MOVED_WHY =
  "the brief leaves nothing to decide, so it runs on default; --decides names what is left"
/** Strict operation inputs for the Assignment API. */
export const schemas = {
  create: Draft,
  update: Schema.Struct({ ...AssignmentUpdate.fields, id: AssignmentId }),
  dispatch: Schema.Union([
    Schema.Struct({ ...Reference.fields, ...WorkTreeField, ...ProviderField }),
    Schema.Struct({ ...Draft.fields, ...DecidesField, ...WorkTreeField, ...ProviderField }),
  ]),
  start: Schema.Struct({ ...Reference.fields, ...WorkTreeField }),
  record: Schema.Union([
    Schema.Struct({
      id: AssignmentId,
      agent: Schema.String,
      /** The agent type that was launched, as `default-writer`: what the launch ran as. */
      type: Schema.optionalKey(Schema.String),
      /** The effort the launch passed; absent, the agent file's own. */
      effort: Schema.optionalKey(LaunchEffort),
    }),
    Schema.Struct({ id: AssignmentId, failed: Schema.Literal(true) }),
  ]),
  close: Schema.Struct({
    id: AssignmentId,
    outcome: Schema.Literals(["success", "failure", "errored", "interrupted", "stopped"]),
    accept: Schema.optionalKey(Schema.String),
    report: Schema.optionalKey(Schema.String),
    reportJson: Schema.optionalKey(JsonReport),
    /** Take the report from the agent's own transcript instead of from `report`. */
    fromAgent: Schema.optionalKey(Schema.Boolean),
  }),
  accept: Schema.Struct({
    id: AssignmentId,
    rationale: Schema.String,
    carryForward: Schema.optionalKey(Schema.Boolean),
    report: Schema.optionalKey(Schema.String),
  }),
  show: Reference,
  list: Schema.Struct({
    state: Schema.optionalKey(AssignmentState),
    all: Schema.optionalKey(Schema.Boolean),
    /** Only Assignments whose role name or focus holds these words, ignoring case. */
    role: Schema.optionalKey(Schema.String),
    /** Only Assignments whose role is of this kind of work. */
    kind: Schema.optionalKey(AgentKind),
  }),
  reports: Schema.Struct({ source: Schema.String }),
} as const

/** A required host presentation asset was not made available. */
export class MissingAsset extends Data.TaggedError("MissingAsset")<{ readonly role: string }> {}

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))
/** The goal criteria the Assignment serves that its Intent still holds, with their live text. */
const servedGoal = (project: Project, assignment: Assignment) =>
  Effect.gen(function* () {
    const intent = yield* findIntent(project, assignment.intentId)
    return intent.goal?.criteria.filter(({ id }) => assignment.serves?.includes(id) === true) ?? []
  })
const complete = (
  snapshot: Snapshot,
  input: typeof Draft.Type & { readonly workTree?: string; readonly provider?: string },
) =>
  Effect.gen(function* () {
    // The work tree and the provider are no fields of the record: they only say where the dispatch
    // works and what it launches.
    const { intentId, intentRevision, workTree: _workTree, provider: _provider, ...rest } = input
    if (intentId !== undefined && intentRevision !== undefined)
      return { ...rest, intentId, intentRevision }
    const intent =
      intentId === undefined
        ? yield* resolveIntent(snapshot)
        : yield* findIntent(snapshot.project, intentId)
    return { ...rest, intentId: intent.id, intentRevision: intentRevision ?? intent.revision }
  })
/**
 * Applies `decides` to a new draft before it is planned and routed: a `Worker.implementation` draft
 * without `decides` moves to `Worker.mechanical` (default tier); with `decides`, the text is
 * appended to the objective as a last paragraph so the brief shows it without changing the saved
 * format.
 */
const routeDraft = (draft: (typeof schemas.dispatch.members)[1]["Type"]) => {
  const { decides, ...rest } = draft
  if (decides !== undefined)
    return {
      moved: false,
      draft: {
        ...rest,
        objective: `${rest.objective.trimEnd()}\n\nLeft to you to decide: ${decides}`,
      },
    }
  if (rest.roleTask === "Worker.implementation")
    return {
      moved: true,
      draft: { ...rest, roleTask: "Worker.mechanical" as const },
    }
  return { moved: false, draft: rest }
}
const validateResources = (
  context: Context,
  root: string,
  assignment: Pick<Assignment, "operationalResources">,
) =>
  assignment.operationalResources?.length
    ? Effect.all([
        operationalWorktrees(root, context.env),
        operationalGitDirectory(root, context.env),
      ]).pipe(
        Effect.flatMap(([roots, gitDirectory]) =>
          validateOperationalResources(assignment.operationalResources ?? [], roots, gitDirectory),
        ),
      )
    : Effect.void

/**
 * The work tree a dispatch or start is for: the one the command runs in unless `given` names
 * another, which must be there and be the top folder of a work tree, of this repository or of
 * another one (a fix that this work needs in a second repository). The state and the Intent in use
 * always come from the folder the command runs in; only the work the brief and the start point to
 * moves.
 */
const requestedWorkTree = (context: Context, root: string, given: string | undefined) =>
  Effect.gen(function* () {
    if (given === undefined) return root
    const refuse = (reason: string) => new InvalidDraft({ message: `Work tree ${given} ${reason}` })
    const real = (path: string) => io(path, () => realpath(path))
    const wanted = yield* real(resolve(context.cwd, given)).pipe(
      Effect.mapError(() => refuse("does not exist")),
    )
    if (wanted === (yield* real(root).pipe(Effect.orElseSucceed(() => root)))) return root
    const listed = yield* operationalWorktrees(root, context.env)
    for (const path of listed)
      if ((yield* real(path).pipe(Effect.orElseSucceed(() => path))) === wanted) return path
    if (yield* isWorkTreeTop(wanted, context.env)) return wanted
    return yield* refuse(
      `is not the top folder of a git work tree; those of this repository are ${listed.join(", ")}`,
    )
  })

/** Creates a Ready Assignment. */
export const create = (context: Context, input: typeof schemas.create.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.create, input)
    const id = yield* newId("assignment")
    const at = yield* now
    return yield* withState(context, "assignment.create", "ifPresent", ({ root, update }) =>
      update((snapshot) =>
        Effect.gen(function* () {
          const draft = yield* complete(snapshot, request)
          yield* validateResources(context, root, draft)
          return yield* createAssignment(snapshot.project, draft, { id, now: at })
        }),
      ).pipe(Effect.map(({ assignment }) => assignment)),
    )
  })

/**
 * Edits a Ready Assignment field by field, or the wording of a finished one (see
 * {@link updateAssignment}). Operational resources the edit adds are checked against the clone's
 * work trees as a new Assignment's are.
 */
export const update = (context: Context, input: typeof schemas.update.Encoded) =>
  Effect.gen(function* () {
    const { id, ...request } = yield* decode(schemas.update, input)
    return yield* withState(context, "assignment.update", "ifPresent", ({ root, update }) =>
      update((snapshot) =>
        Effect.gen(function* () {
          const change = yield* updateAssignment(snapshot.project, id, request)
          if (request.operationalResources !== undefined)
            yield* validateResources(context, root, change.assignment)
          return change
        }),
      ).pipe(Effect.map(({ assignment }) => assignment)),
    )
  })

/**
 * Where a dispatch launches its specialist: the place the input names, else the one its role and
 * the room of each plan recommend, else the session's own provider. A name T3 Code's cache does not
 * hold still works for the integrations HolyAgent has there.
 */
const launchPlace = (
  context: Context,
  places: ReadonlyArray<T3Place>,
  role: RoleTask | undefined,
  asked: string | undefined,
): Effect.Effect<
  { readonly launchHost: AgentHost; readonly place?: T3Place; readonly reason: string },
  InvalidDraft
> => {
  if (asked === undefined) {
    const best =
      role === undefined ? undefined : recommendedPlace(places, role, driverOf(context.host))
    return Effect.succeed(
      best === undefined
        ? { launchHost: context.host, reason: "no plan has room for this work" }
        : { launchHost: best.place.host, ...best },
    )
  }
  const place = places.find(({ name }) => name === asked)
  if (place !== undefined)
    return Effect.succeed({ launchHost: place.host, place, reason: "you asked for it" })
  const hosts = Object.keys(T3_DRIVERS) as ReadonlyArray<T3Host>
  const host = hosts.find((name) => name === asked)
  return host === undefined
    ? Effect.fail(
        new InvalidDraft({
          message: `T3 Code has no provider ${asked} for this role. Use one of: ${[...new Set([...places.map(({ name }) => name), ...hosts])].join(", ")}`,
        }),
      )
    : Effect.succeed({ launchHost: host, reason: "you asked for it" })
}

/**
 * The line that sends a specialist to its rules where no hook may give them: Codex runs none, and
 * another provider may have no HolyAgent. Undefined on the session's own provider, whose hooks do.
 */
const rulesElsewhere = (
  context: Context,
  launchHost: AgentHost,
  place: T3Place | undefined,
  agent: string,
  baseAgent: string,
): string | undefined => {
  if (launchHost === "codex")
    return `Before it, read ${codexProfileFile(agent, context.env)}: its developer_instructions are your rules here.`
  if (launchHost === context.host) return undefined
  const own = launchedAgent(context.host, baseAgent).replace(/^holyagent:/, "")
  const file =
    context.host === "codex"
      ? codexProfileFile(own, context.env)
      : context.agents === undefined
        ? undefined
        : join(context.agents, `${own}.md`)
  return file === undefined
    ? undefined
    : `Unless a hook already gave you the rules of ${agent}, read ${file} before it: they are your rules here, and those of a HolyAgent root are not.`
}

/**
 * Starts an Assignment and writes the brief before committing its Running state. The brief and the
 * start name the work tree the command runs in, or `workTree` when the input gives one (see
 * {@link requestedWorkTree}), which a later dispatch of the same Assignment keeps; the state, the
 * Intent and the brief file stay where the command runs.
 */
export const dispatch = (context: Context, input: typeof schemas.dispatch.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.dispatch, input)
    const routed = "id" in request ? undefined : routeDraft(request)
    const moved = routed?.moved ?? false
    // In a T3 Code thread a specialist is a thread of its own, on any provider T3 Code runs.
    const inThread = inT3Thread(context.host, context.env)
    if (request.provider !== undefined && !inThread)
      return yield* new InvalidDraft({
        message: `provider picks where T3 Code runs the specialist, and this is no T3 Code thread. Dispatch the Assignment without provider`,
      })
    const generated = yield* newId("assignment")
    const at = yield* now
    return yield* withState(
      context,
      "assignment.dispatch",
      "ifPresent",
      ({ root, directory, read, update }) =>
        Effect.gen(function* () {
          const rawProfile = context.env.HOLYAGENT_ROUTING_PROFILE?.trim()
          // Codex and agy agent files pin what a specialist runs on, and a T3 Code thread is launched
          // with its tier's, so a routing profile selects nothing there.
          const requested =
            pinsAgents(context.host) || inThread || rawProfile === undefined || rawProfile === ""
              ? undefined
              : yield* decode(Schema.Literals(["normal", "fast"]), rawProfile)
          const source =
            context.host === "pi" || requested !== undefined
              ? yield* loadConfigWithSource({
                  projectDirectories: [stateDirectory(root)],
                  env: context.env,
                })
              : undefined
          const profile =
            requested ?? (context.host === "pi" ? source?.config.pi.profile : undefined)
          // The machine is read now, at dispatch time, and the numbers are used and dropped. Only a
          // writer is held to the budget (see budgetBlock), so a reader's dispatch spends no
          // sample of the CPU; an Assignment that cannot be read here is held to it, as a writer is.
          const roleTask =
            "id" in request
              ? yield* read(directory).pipe(
                  Effect.map(
                    ({ project }) =>
                      project.assignments.find(({ id }) => id === request.id)?.roleTask,
                  ),
                  Effect.orElseSucceed(() => undefined),
                )
              : routed?.draft.roleTask
          const providers =
            inThread && roleTask !== undefined
              ? yield* readyForSpecialists(
                  yield* t3Providers(context.env),
                  routeFor(roleTask),
                  context.env,
                )
              : []
          const piModels =
            context.signedInPiModels !== undefined &&
            providers.some(({ driver }) => driver === driverOf("pi"))
              ? yield* context.signedInPiModels
              : []
          const places =
            roleTask === undefined
              ? []
              : t3Places(
                  providers,
                  roleTask,
                  piModels,
                  new Date(at),
                  // A config that cannot be read leaves the plans the same size: it stops no work.
                  providers.length < 2
                    ? {}
                    : yield* loadConfig({
                        projectDirectories: [stateDirectory(root)],
                        env: context.env,
                      }).pipe(
                        Effect.flatMap(({ t3: { plans } }) => {
                          // One price says nothing alone, so the lookup waits for another plan's.
                          const lookup =
                            Object.keys(plans).length > 0 &&
                            plans["claude"] === undefined &&
                            providers.some(({ driver }) => driver === T3_DRIVERS.claude)
                              ? context.claudePlanPrice
                              : undefined
                          return (lookup ?? Effect.succeed(undefined)).pipe(
                            Effect.map((claude) =>
                              claude === undefined ? plans : { ...plans, claude },
                            ),
                          )
                        }),
                        Effect.orElseSucceed(() => ({})),
                      ),
                )
          const { launchHost, place, reason } = yield* launchPlace(
            context,
            places,
            roleTask,
            request.provider,
          )
          const budget =
            pinnedBudget(context.env[BUDGET_VARIABLE] ?? process.env[BUDGET_VARIABLE]) ??
            (roleTask !== undefined && !isWriter(roleTask)
              ? undefined
              : writerBudget(yield* readMachine(leaseDirectory(context.env, tmpdir()))))
          const asked = "workTree" in request ? request.workTree : undefined
          const given =
            asked ?? ("id" in request ? yield* readAskedWorkTree(directory, request.id) : undefined)
          const workTree = yield* requestedWorkTree(context, root, given)
          // T3 Code can make a work tree for the thread, after this brief is written. Those there
          // are now tell it from the folder of the thread that opened it.
          const known =
            inThread && given === undefined
              ? yield* operationalWorktrees(root, context.env).pipe(
                  // The state worktree is no place to work, and no thread starts there.
                  Effect.map((paths) =>
                    paths.filter((path) => path === root || path !== dirname(directory)),
                  ),
                  Effect.orElseSucceed(() => undefined),
                )
              : undefined
          const branch = yield* workTreeBranch(workTree, context.env)
          const result = yield* update((snapshot) =>
            Effect.gen(function* () {
              const id = "id" in request ? request.id : generated
              let project: Project = snapshot.project
              if (routed !== undefined) {
                const draft = yield* complete(snapshot, routed.draft)
                yield* validateResources(context, root, draft)
                const planned = yield* createAssignment(project, draft, { id, now: at })
                project = { ...project, assignments: [...project.assignments, planned.assignment] }
              }
              const assignment = yield* findAssignment(project, id)
              yield* validateResources(context, root, assignment)
              if (context.host !== "pi" && assignment.screen === true)
                return yield* new InvalidDraft({
                  message: `The screen capability is available under the pi host only; this is the ${context.host} host. Dispatch the Assignment without screen`,
                })
              const selected =
                context.host === "pi" && profile !== undefined && source !== undefined
                  ? profiledRoute(
                      source.config,
                      source.written,
                      assignment.roleTask,
                      assignment.screen === true,
                      profile,
                    )
                  : undefined
              if (selected !== undefined && !selected.ok)
                return yield* new InvalidDraft({ message: selected.error })
              const route =
                selected !== undefined
                  ? selected.route
                  : context.host === "pi" && source !== undefined
                    ? routeModel(source.config, assignment.roleTask, {
                        screen: assignment.screen === true,
                      })
                    : undefined
              const launch =
                route === undefined
                  ? routeFor(assignment.roleTask)
                  : { model: subagentModel(route), effort: route.thinking }
              const execution =
                selected === undefined
                  ? context.execution
                  : {
                      ...context.execution,
                      profileRouting: true as const,
                      intendedLaunch: {
                        host: "pi" as const,
                        provider: selected.route.provider,
                        model: subagentModel(selected.route),
                        effort: selected.route.thinking,
                        profile: profile ?? "normal",
                      },
                    }
              if (asked !== undefined) yield* keepAskedWorkTree(directory, id, workTree)
              const aim = aimFor(project.assignments, assignment)
              const aimed =
                aim === undefined ? assignment : { ...assignment, objective: aim.objective }
              const attempt = yield* dispatchDomain(
                {
                  ...project,
                  assignments: project.assignments.map((row) => (row.id === id ? aimed : row)),
                },
                id,
                at,
                { ...execution, host: launchHost },
                workTreeKey(workTree),
                { workTreeRoot: workTree, ...(budget === undefined ? {} : { budget }) },
              ).pipe(
                Effect.map((started) => ({ started })),
                // A new draft that does not fit is kept Ready, so the id in the refusal exists and
                // `dispatch {id}` starts it later; a Ready Assignment is already kept.
                Effect.catchTag("OverBudget", (over) =>
                  "id" in request ? Effect.fail(over) : Effect.succeed({ over }),
                ),
              )
              // It is kept without the aim, which its start takes from what is finished by then.
              if ("over" in attempt) return { over: attempt.over, assignments: [assignment] }
              const started = attempt.started
              const role = routeFor(assignment.roleTask)
              const { agent, note } =
                launchHost === "codex"
                  ? yield* codexAgent(role, context.env)
                  : launchHost === "agy"
                    ? yield* agyAgent(role, context.env)
                    : {
                        agent: launchedAgent(
                          launchHost,
                          agentFor(role, assignment.screen, context.execution.screenForm),
                        ),
                        note: undefined,
                      }
              const firstPass = context.firstPass?.[assignment.roleTask]
              if (
                context.host === "pi" &&
                ["Reviewer.code", "Reviewer.security"].includes(assignment.roleTask) &&
                firstPass === undefined
              )
                return yield* new MissingAsset({ role: assignment.roleTask })
              const sharedTree =
                isWriter(started.assignment.roleTask) &&
                project.assignments.some((running) => {
                  if (
                    running.id === started.assignment.id ||
                    running.state !== "Running" ||
                    !isWriter(running.roleTask)
                  )
                    return false
                  const there =
                    running.specialist?.workTree === undefined
                      ? undefined
                      : workTreeParts(running.specialist.workTree)
                  return there === undefined || there.key === workTreeKey(workTree)
                })
              const brief = briefText(
                started.assignment,
                agent,
                launchHost,
                firstPass,
                yield* servedGoal(project, started.assignment),
                { root: workTree, branch, known },
                (yield* findIntent(project, started.assignment.intentId)).requirements,
                context.execution.systemScreen,
                sharedTree,
              )
              const path = yield* artifactFile(context.env, root, directory, "briefs", id)
              yield* requireCapability(context, "assignment.dispatch")
              yield* commitFile(path, `${brief}\n`)
              // A report an earlier thread of the Assignment saved is not this one's.
              if (inThread) {
                const saved = yield* artifactFile(context.env, root, directory, "reports", id)
                yield* io(saved, () => rm(saved, { force: true }))
                yield* recordDispatchNote(id, { folder: root, briefPath: path, workTree }).pipe(
                  Effect.ignore,
                )
              }
              const hasHook =
                launchHost === "claude" ||
                (launchHost === "agy" && inThread && (yield* agyGivesBrief(context.env)))
              const prompt =
                inThread && hasHook
                  ? `Role: ${started.assignment.roleTask} (${agent}). Assignment: ${started.assignment.id}.`
                  : [
                      dispatchPrompt(started.assignment, agent, path, wordsFor(launchHost)),
                      inThread ? recordsLine(root) : undefined,
                      inThread
                        ? rulesElsewhere(context, launchHost, place, agent, role.baseAgent)
                        : undefined,
                    ]
                      .filter((line) => line !== undefined)
                      .join("\n")
              return {
                ...started,
                briefPath: path,
                workTree: {
                  root: workTree,
                  ...(branch === undefined ? {} : { branch }),
                  threadsOwn: known !== undefined,
                },
                aim: aim?.said,
                prompt,
                agent,
                target: inThread
                  ? {
                      ...(launchHost === "pi"
                        ? {}
                        : yield* t3TargetFor(
                            launchHost,
                            context.host,
                            agent,
                            role.tier,
                            context.env,
                          )),
                      ...place?.target,
                    }
                  : undefined,
                ...(places.length === 0
                  ? {}
                  : { room: { places, chosen: place?.name ?? launchHost, reason } }),
                ...(moved ? { why: MOVED_WHY } : {}),
                launch:
                  inThread ||
                  pinsAgents(context.host) ||
                  (context.host === "pi" && source?.config.pi.enable === false)
                    ? {}
                    : launch,
                ...(note === undefined ? {} : { note }),
              }
            }),
          )
          // The refusal comes after the kept draft is committed.
          if ("over" in result) return yield* result.over
          // The council is the user's opt-in; its members are listed apart from the routing.
          const council = yield* councilFor(context, root, [
            {
              id: result.assignment.id,
              roleTask: result.assignment.roleTask,
              screen: result.assignment.screen,
            },
          ])
          const dispatched: typeof result & { readonly council?: NonNullable<typeof council> } =
            council === undefined ? result : { ...result, council }
          return dispatched
        }),
    )
  })

/**
 * Starts a Ready Assignment as direct work of the root: no brief, agent or launch to record. It
 * checks the ownership, dependencies and resources as a dispatch does, and closes with evidence and
 * acceptance as delegated work does. Like a dispatch it works in the work tree the command runs in,
 * in `workTree` when the input gives one, or in the one an earlier dispatch of it asked for.
 */
export const start = (context: Context, input: typeof schemas.start.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.start, input)
    const at = yield* now
    return yield* withState(
      context,
      "assignment.start",
      "ifPresent",
      ({ root, directory, update }) =>
        Effect.gen(function* () {
          const workTree = yield* requestedWorkTree(
            context,
            root,
            request.workTree ?? (yield* readAskedWorkTree(directory, request.id)),
          )
          return yield* update((snapshot) =>
            Effect.gen(function* () {
              yield* validateResources(
                context,
                root,
                yield* findAssignment(snapshot.project, request.id),
              )
              return yield* startDirect(
                snapshot.project,
                request.id,
                at,
                workTreeKey(workTree),
                workTree,
              )
            }),
          )
        }).pipe(Effect.map(({ assignment }) => assignment)),
    )
  })

/** {@link record} for a decoded request, with the model the launch passed when that is known. */
const recordAs = (context: Context, request: typeof schemas.record.Type, model?: string) =>
  withState(context, "assignment.record", "ifPresent", ({ root, update }) =>
    update((snapshot) =>
      Effect.gen(function* () {
        const found = yield* findAssignment(snapshot.project, request.id)
        const route = routeFor(found.roleTask)
        // A T3 Code thread runs on the host its Assignment was dispatched to, not on this one.
        const inThread = "agent" in request && isT3Child(request.agent)
        const host = inThread ? (found.specialist?.host ?? "claude") : context.host
        if ("agent" in request) {
          const agent = request.agent
          if (
            request.type !== undefined &&
            !isAgentFor(route, found.screen, agentTypeName(request.type, host))
          )
            return yield* new InvalidDraft({
              message: `${request.type} is not an agent that can run ${found.roleTask}: launch ${agentsFor(
                route,
                found.screen,
              )
                .map((name) => launchedAgent(host, name))
                .join(" or ")}`,
            })
          const prefix = ["workflow:", "pi-workflow:"].find((value) => agent.startsWith(value))
          const pieces = prefix === undefined ? [] : agent.slice(prefix.length).split("/")
          if (
            !/\S/.test(agent) ||
            (context.host === "pi" &&
              !(agent.startsWith("pi:") || agent.startsWith("pi-workflow:"))) ||
            (context.host === "pi" && prefix === "workflow:") ||
            (pinsAgents(context.host) && prefix !== undefined) ||
            (prefix !== undefined &&
              (pieces.length !== 2 ||
                !/^\S+$/.test(pieces[0] ?? "") ||
                pieces[1] !== request.id)) ||
            (agent.startsWith("pi:") && !/^\S+$/.test(agent.slice(3)))
          )
            return yield* new InvalidDraft({
              message:
                pinsAgents(context.host) && prefix !== undefined
                  ? `${wordsFor(context.host).workflowsUnavailable}: record an agent as the id ${wordsFor(context.host).agentTool} returns, as it is`
                  : context.host === "pi" && prefix === "workflow:"
                    ? `Under the pi host an agent is recorded as pi:<agent-id>, or as pi-workflow:<run-id>/${request.id} for a workflow's agent`
                    : prefix !== undefined
                      ? `A workflow agent is recorded as ${prefix}<run-id>/${request.id}`
                      : !pinsAgents(context.host) && agent.startsWith("pi:")
                        ? "A pi agent is recorded as pi:<agent-id>"
                        : pinsAgents(context.host)
                          ? `Under the ${context.host} host an agent is recorded as the id ${wordsFor(context.host).agentTool} returns, as it is`
                          : `Under the pi host an agent is recorded as pi:<agent-id>, or as pi-workflow:<run-id>/${request.id} for a workflow's agent`,
            })
        }
        return yield* recordDomain(
          snapshot.project,
          snapshot.specialists,
          request.id,
          "agent" in request
            ? {
                launched: true,
                agentId: request.agent,
                ...launchProfile(
                  route,
                  {
                    type: request.type,
                    effort: request.effort,
                    model,
                    host,
                    route:
                      inThread && host !== "pi"
                        ? yield* t3TargetFor(
                            host,
                            host,
                            launchedAgent(host, route.baseAgent),
                            route.tier,
                            context.env,
                          ).pipe(
                            Effect.map(({ model, options }) =>
                              launchedModel({ model, effort: Object.values(options ?? {})[0] }),
                            ),
                          )
                        : yield* hostRoute(host, found, root, context.env, request.type),
                  },
                  snapshot.specialists.find((entry) => entry.agentId === request.agent),
                ),
              }
            : { launched: false },
        )
      }),
    ).pipe(Effect.map(({ assignment }) => assignment)),
  )

/** Records a launch or returns a failed launch to Ready. */
export const record = (context: Context, input: typeof schemas.record.Encoded) =>
  decode(schemas.record, input).pipe(Effect.flatMap((request) => recordAs(context, request)))

/**
 * What the agent of an Assignment spent, measured from its Claude Code transcript when the
 * Assignment closes; undefined where there is nothing to measure or add: another host (Pi and Codex
 * give no per-agent totals), direct work, a workflow agent (its id is no transcript name), an
 * Assignment already measured, a missing or unreadable transcript. Only measures, and never fails.
 */
const spentBy = (context: Context, found: Assignment) =>
  context.host !== "claude" || found.usage !== undefined || found.specialist?.agentId === undefined
    ? Effect.succeed(undefined)
    : measureClaudeAgent(context.env, found.specialist.agentId)

/**
 * Records the agent of a Running Assignment that Claude Code launched and nobody recorded, as its
 * transcript and the file beside it tell. One that cannot run the Assignment is refused for a
 * success, and is left out of any other end.
 */
const recordLaunched = (context: Context, id: string, required: boolean) =>
  Effect.gen(function* () {
    if (context.host !== "claude") return
    const { state, specialist } = yield* show(context, { id })
    if (
      state !== "Running" ||
      specialist === undefined ||
      specialist.agentId !== undefined ||
      specialist.direct === true ||
      specialist.host !== undefined
    )
      return
    const launch = yield* claudeLaunchFor(context.env, id, specialist.startedAt)
    if (launch === undefined) return
    const effort = passedEffort(launch.effort)
    const recorded = recordAs(
      context,
      {
        id,
        agent: launch.agentId,
        ...(launch.type === undefined ? {} : { type: launch.type }),
        ...(effort === undefined ? {} : { effort }),
      },
      launch.model,
    )
    yield* required ? recorded : recorded.pipe(Effect.catchTag("InvalidDraft", () => Effect.void))
  })

/**
 * The final report of the Assignment's agent, so the root never copies it: from the agent's
 * transcript, or from the file a T3 Code thread saved it to (see `saveReport`), else from the
 * transcript of a thread on `agy`. A success needs one and is refused with the reason when there is
 * none; any other outcome takes the report when it is there and none when it is not, since a
 * stopped or errored agent often has nothing to return.
 */
const agentsReport = (context: Context, id: string, required: boolean) =>
  withState(context, "assignment.show", "ifPresent", ({ root, directory, read }) =>
    Effect.gen(function* () {
      const found = yield* read(directory).pipe(
        Effect.flatMap(({ project }) => findAssignment(project, id)),
      )
      const refuse = (reason: string) =>
        required
          ? Effect.fail(
              new InvalidDraft({
                message: `--from-agent cannot read the report of ${id}: ${reason}. Pass the report with --report-file`,
              }),
            )
          : Effect.succeed(undefined)
      const agentId = found.specialist?.agentId
      if (isT3Child(agentId))
        return (
          (yield* readText(yield* artifactFile(context.env, root, directory, "reports", id))) ??
          (found.specialist?.host === "agy"
            ? yield* agyThreadReport(context.env, id, found.specialist.startedAt)
            : undefined) ??
          (yield* refuse(
            "its T3 Code thread has saved none (it has not finished, or it runs without HolyAgent's hooks, as Codex does; task_status gives its last message)",
          ))
        )
      if (context.host !== "claude")
        return yield* refuse(
          `only a Claude Code agent's transcript is read, and this is the ${context.host} host`,
        )
      if (agentId === undefined)
        return yield* refuse(
          found.specialist?.direct === true
            ? "it ran as the root's direct work, which has no agent"
            : "no agent is recorded for it, and no session here launched one with its prompt (`assignment record` records one)",
        )
      const returned = yield* claudeAgentReport(context.env, agentId)
      if ("report" in returned) return returned.report
      return yield* refuse(
        returned.missing === "unfinished"
          ? `agent ${agentId} has returned no final report yet`
          : `agent ${agentId} has no readable transcript here (a workflow's agent has none)`,
      )
    }),
  )

/** The acceptance with what it quotes from the report as `reports` takes it in. */
const withNeutralSupport = (draft: AcceptanceInput, reports: Reports): AcceptanceInput => {
  const said = <A extends { readonly support: string }>(rows: ReadonlyArray<A>) =>
    rows.map((row) => ({ ...row, support: reports.neutral(row.support) }))
  return {
    ...draft,
    criteria: said(draft.criteria),
    evidence: said(draft.evidence),
    ...(draft.goal === undefined ? {} : { goal: said(draft.goal) }),
  }
}

/** The changed Assignment, with the notice that goes with the answer where there is one. */
const withNotice = ({
  assignment,
  notice,
}: {
  readonly assignment: Assignment
  readonly notice: string | undefined
}): Assignment & { readonly notice?: string } =>
  notice === undefined ? assignment : { ...assignment, notice }

/** Closes an Assignment, optionally validating report evidence and accepting it. */
export const close = (context: Context, input: typeof schemas.close.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.close, input)
    if (request.report !== undefined && request.reportJson !== undefined)
      return yield* new InvalidDraft({ message: "Provide report or reportJson, not both" })
    if (
      request.fromAgent === true &&
      (request.report !== undefined || request.reportJson !== undefined)
    )
      return yield* new InvalidDraft({
        message: "Provide the report or fromAgent, not both",
      })
    if (request.fromAgent === true)
      yield* recordLaunched(context, request.id, request.outcome === "success")
    const fromAgent =
      request.fromAgent === true
        ? yield* agentsReport(context, request.id, request.outcome === "success")
        : undefined
    if (
      request.accept !== undefined &&
      (request.outcome !== "success" ||
        (request.reportJson !== undefined && request.reportJson.status !== "done"))
    )
      return yield* new InvalidDraft({
        message: `--accept needs a report with status done, but the report says ${request.reportJson?.status ?? request.outcome}`,
      })
    const report =
      request.reportJson === undefined
        ? (request.report ?? fromAgent ?? "")
        : renderJsonReport(request.reportJson)
    if (request.outcome === "success" && report.trim() === "")
      return yield* new InvalidDraft({ message: "Successful work needs a report" })
    const outcome =
      request.outcome === "success"
        ? "Succeeded"
        : request.outcome === "interrupted" || request.outcome === "stopped"
          ? "Cancelled"
          : "Failed"
    const result =
      outcome === "Succeeded"
        ? report
        : report.trim() === ""
          ? request.outcome
          : `${request.outcome}: ${report}`
    const at = yield* now
    return yield* withState(context, "assignment.close", "ifPresent", ({ root, update }) => {
      // The report, its evidence and the rationale are free text a state record keeps, so a path in
      // them is written as another clone can read it. The acceptance matches the declared criteria
      // and labels in the same form (`fold`), so a criterion that names a local path is still
      // accepted.
      const portable = recordSwapper(context.env, root)
      return update((snapshot, reports) =>
        Effect.gen(function* () {
          const found = yield* findAssignment(snapshot.project, request.id)
          const acceptance =
            request.accept === undefined
              ? undefined
              : withNeutralSupport(
                  yield* acceptanceFrom(
                    found,
                    portable(result),
                    portable(request.accept),
                    false,
                    yield* servedGoal(snapshot.project, found),
                    portable,
                  ),
                  reports,
                )
          const usage = yield* spentBy(context, found)
          const closed = yield* closeAssignment(
            snapshot.project,
            snapshot.specialists,
            request.id,
            {
              outcome,
              result: reports.neutral(portable(result)),
              ...(acceptance === undefined ? {} : { accept: acceptance }),
              ...(usage === undefined ? {} : { usage }),
            },
            at,
          )
          return { ...closed, notice: reports.notice() }
        }),
      ).pipe(Effect.map(withNotice))
    })
  })

/** Accepts completed work using its stored or corrected report. */
export const accept = (context: Context, input: typeof schemas.accept.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.accept, input)
    const at = yield* now
    return yield* withState(context, "assignment.accept", "ifPresent", ({ root, update }) => {
      // Written as in `close`, with the declared criteria and labels matched in the same form.
      const portable = recordSwapper(context.env, root)
      const report = request.report === undefined ? undefined : portable(request.report)
      return update((snapshot, reports) =>
        Effect.gen(function* () {
          const found = yield* findAssignment(snapshot.project, request.id)
          const acceptance = withNeutralSupport(
            yield* acceptanceFrom(
              found,
              report ?? found.result ?? "",
              portable(request.rationale),
              request.carryForward ?? false,
              yield* servedGoal(snapshot.project, found),
              // The report that is kept may have lost what a criterion of an older record still says.
              (text) => reports.form(portable(text)),
            ),
            reports,
          )
          if (report === undefined)
            return {
              ...(yield* acceptDomain(snapshot.project, request.id, acceptance)),
              notice: reports.notice(),
            }
          const usage = yield* spentBy(context, found)
          const closed = yield* closeAssignment(
            snapshot.project,
            snapshot.specialists,
            request.id,
            {
              outcome: "Succeeded",
              result: reports.neutral(report),
              accept: acceptance,
              again: true,
              ...(usage === undefined ? {} : { usage }),
            },
            at,
          )
          return { ...closed, notice: reports.notice() }
        }),
      ).pipe(Effect.map(withNotice))
    })
  })

/** Reads one recorded Assignment. */
export const show = (context: Context, input: typeof schemas.show.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.show, input)
    return yield* withState(context, "assignment.show", "ifPresent", ({ directory, read }) =>
      read(directory).pipe(Effect.flatMap(({ project }) => findAssignment(project, request.id))),
    )
  })

/** Reads the brief a dispatch wrote for one Assignment; undefined when this clone holds none. */
export const brief = (context: Context, input: typeof schemas.show.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.show, input)
    return yield* withState(context, "assignment.show", "ifPresent", ({ root, directory, read }) =>
      Effect.gen(function* () {
        const { project } = yield* read(directory)
        const { id } = yield* findAssignment(project, request.id)
        return yield* readText(yield* artifactFile(context.env, root, directory, "briefs", id))
      }),
    )
  })

/**
 * True when a launch note for the Assignment still waits to be written into its record: every read
 * lays the note over the record, so only this tells a recorded agent from one that was noted.
 */
export const launchPending = (context: Context, id: string) =>
  withState(context, "assignment.show", "ifPresent", ({ directory }) =>
    pendingLaunches(directory).pipe(
      Effect.map((notes) => notes.some(({ note }) => note.assignmentId === id)),
    ),
  )

/** Lists Assignments in the active Intent or all Intents. */
export const list = (context: Context, input: typeof schemas.list.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.list, input)
    return yield* withState(context, "assignment.list", "ifPresent", ({ directory, read }) =>
      Effect.gen(function* () {
        const snapshot = yield* read(directory)
        const id = request.all ? undefined : (yield* resolveIntent(snapshot)).id
        return snapshot.project.assignments
          .filter(
            (row) =>
              (id === undefined || row.intentId === id) &&
              (request.state === undefined || row.state === request.state) &&
              roleMatches(row.role, { kind: request.kind, words: request.role }),
          )
          .toSorted((a, b) => a.id.localeCompare(b.id))
      }),
    )
  })

/** Imports reports from a local host journal and writes their assignment report artifacts. */
export const reports = (context: Context, input: typeof schemas.reports.Encoded) =>
  Effect.gen(function* () {
    const request = yield* decode(schemas.reports, input)
    if (pinsAgents(context.host))
      return yield* new InvalidDraft({
        message: `The ${context.host} host has no workflow journal to import reports from: pass each report to assignment close`,
      })
    if (
      request.source.trim() === "" ||
      request.source.includes("\0") ||
      /^[a-z][a-z0-9+.-]*:\/\//i.test(request.source)
    )
      return yield* new InvalidDraft({ message: "Report source must name a local file" })
    return yield* withState(context, "assignment.reports", "peek", ({ root, directory, read }) =>
      Effect.gen(function* () {
        const path = resolve(context.cwd, request.source)
        const source = yield* io(path, () => realpath(path))
        if (!(yield* io(source, () => stat(source))).isFile())
          return yield* new InvalidDraft({ message: "Report source must be a regular local file" })
        const text = yield* io(source, () => readFile(source, "utf8"))
        const snapshot = yield* read(directory)
        let found: {
          readonly reports: ReadonlyArray<{ readonly id: string; readonly report: string }>
          readonly notAssignmentIds: ReadonlyArray<{
            readonly label: string
            readonly agentId: string
          }>
        }
        if (context.host === "claude") {
          const results = yield* journalResults(text, source)
          const selected = new Map<string, string>()
          const rejected: Array<{ label: string; agentId: string }> = []
          for (const entry of results) {
            if (entry.label !== undefined && Schema.is(AssignmentId)(entry.label))
              selected.set(entry.label, entry.report)
            else rejected.push({ label: entry.label ?? "", agentId: entry.agentId })
          }
          found = {
            reports: [...selected].map(([id, report]) => ({ id, report })),
            notAssignmentIds: rejected,
          }
        } else if (!basename(source).endsWith(".workflow.jsonl")) {
          found = yield* piRecordReports(
            text,
            source,
            snapshot.project.assignments.flatMap(({ id, specialist }) =>
              specialist?.agentId !== undefined &&
              (specialist.agentId.startsWith("pi:") ||
                specialist.agentId.startsWith("pi-workflow:"))
                ? [{ id, agentId: specialist.agentId }]
                : [],
            ),
          )
        } else {
          const settings = yield* loadConfigWithSource({
            projectDirectories: [stateDirectory(root)],
            env: context.env,
          })
          const calls = (yield* Effect.forEach(snapshot.project.assignments, (item) =>
            Effect.gen(function* () {
              const route = routeModel(settings.config, item.roleTask, {
                screen: item.screen === true,
              })
              const selected = item.specialist?.intendedLaunch
              const launch =
                selected === undefined
                  ? settings.config.pi.enable
                    ? { model: subagentModel(route), effort: route.thinking }
                    : {}
                  : { model: selected.model, effort: selected.effort }
              const path = yield* artifactFile(context.env, root, directory, "briefs", item.id)
              return dispatchedCalls(item, path, launch, context.execution.screenForm)
            }),
          )).flat()
          found = yield* piJournalReports(text, source, calls)
        }
        yield* requireCapability(context, "assignment.reports")
        return yield* Effect.uninterruptible(
          Effect.gen(function* () {
            const reports = yield* Effect.forEach(found.reports, ({ id, report }) =>
              Effect.gen(function* () {
                const path = yield* artifactFile(context.env, root, directory, "reports", id)
                yield* commitFile(path, `${report}\n`)
                return { id, path, words: report.split(/\s+/).filter(Boolean).length }
              }),
            )
            return { reports, notAssignmentIds: found.notAssignmentIds }
          }),
        )
      }),
    )
  })
