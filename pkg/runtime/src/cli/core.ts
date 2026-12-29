import { join } from "node:path"

import {
  assignment,
  intent,
  makeContext,
  migrate,
  plan,
  stateBranch,
  stateMode,
  StateScope,
  status,
} from "@holyagent/core"
import { reconcileSnapshot } from "@holyagent/core/api/overview.ts"
import { reconcileRows, statusFrom } from "@holyagent/core/api/status-views.ts"
import type { CouncilReport } from "@holyagent/core/council/members.ts"
import { briefNow, timeTaken } from "@holyagent/core/domain/aim.ts"
import { AssignmentState, runnerOf } from "@holyagent/core/domain/assignment.ts"
import { DEFAULT_CONFIG } from "@holyagent/core/domain/directive.ts"
import { InvalidDraft } from "@holyagent/core/domain/errors.ts"
import type { AgentHost } from "@holyagent/core/domain/host.ts"
import { wordsFor } from "@holyagent/core/domain/host.ts"
import { problemsOf } from "@holyagent/core/domain/input.ts"
import { STATUS_CHARS } from "@holyagent/core/domain/project-data.ts"
import { AgentKind, LaunchEffort } from "@holyagent/core/domain/route.ts"
import type { T3Place } from "@holyagent/core/domain/t3-room.ts"
import { inT3Thread } from "@holyagent/core/domain/t3.ts"
import { usageView } from "@holyagent/core/domain/usage.ts"
import { screenExecution } from "@holyagent/core/setup/form.ts"
import { StateMode } from "@holyagent/core/state/mode.ts"
import { readNotes } from "@holyagent/core/state/notes.ts"
import { Effect, Schema } from "effect"

import { memberStatuses } from "../council/eligibility.ts"
import { createStateModeNotice } from "../hooks/state-mode-notice.ts"
import { T3_RULES } from "../instructions/t3-code.ts"
import { signedInPiModels } from "../pi/cli-catalog.ts"
import { firstPassPrompt } from "../prompts/index.ts"
import { shellLive } from "../setup/shell.ts"
import { booleanFlag, choiceFlag, requiredFlag, stringFlag } from "./args.ts"
import { claudePlanPrice } from "./claude-plan.ts"
import { agentHostOf } from "./config.ts"
import { describeFailure, Usage } from "./errors.ts"
import { claudeRootOf, methodsFolder } from "./plugin-root.ts"
import { cloudCheckoutNotice } from "./status.ts"
import { ifGiven } from "./stdin.ts"
import { OUTCOMES, readOutcome } from "./synonyms.ts"
import { Bare, type Call, WithTrailer } from "./types.ts"
import {
  assignmentRow,
  assignmentView,
  byId,
  intentChange,
  intentRow,
  intentView,
  present,
} from "./views.ts"

/**
 * The usage lines of the commands below. The help of a command and the hint of its errors read the
 * same line, so the two cannot differ.
 */
export const USAGES = {
  stateMode: "state mode [branch|work|local] [--choose] [--scope user|clone]",
  stateBranch: "state branch [name] [--scope user|clone]",
  intentClose: "intent close --reason <text> [--cancel <reason>]",
  record:
    "assignment record <id> (--agent <agentId> [--type <agentType>] [--effort low|medium|high|xhigh|max] | --failed)",
  close:
    "assignment close <id> --outcome success|failure|errored|interrupted|stopped [--accept <rationale>] [--report-json | --from-agent]",
  accept: "assignment accept <id> --rationale <text> [--carry-forward] [--report]",
  list: "assignment list [--state <state>] [--all] [--role <words>] [--kind reader|writer|visual|inspector] [--full]",
} as const

/**
 * What a state setting write printed besides the new value: where it went, whether a clone setting
 * outranks it, and how to make it the project's default for everyone.
 */
const settingNotes = (
  changed: { readonly overridden: boolean },
  scope: "user" | "clone",
  setting: "stateMode" | "stateBranch",
  value: string,
) => ({
  written:
    scope === "clone" ? "this clone's git config" : "your global git config, for this project",
  ...(changed.overridden ? { overridden: "this clone's own setting outranks it" } : {}),
  projectFile: `for everyone, set "${setting}": "${value}" under "vcs" in .holyagent/config.json on the default branch through a PR`,
})

/**
 * What a state setting write prints when the settings cannot be read back: a write to this clone's
 * git config stands even while a project file that cannot be used blocks the read, so the reason
 * replaces the view; a write to the user's entry reports the failure.
 */
const readBack =
  (scope: "user" | "clone") =>
  <E extends { readonly message: string }>(error: E) =>
    scope === "clone" ? Effect.succeed({ unresolved: error.message }) : Effect.fail(error)

/**
 * The work tree a dispatch or start was asked for, by `--work-tree` or by the `workTree` of the
 * input; naming two different ones is refused.
 */
const workTreeOf = (call: Call, fromInput: string | undefined) => {
  const fromFlag = stringFlag(call.args, "work-tree")
  return fromFlag !== undefined && fromInput !== undefined && fromFlag !== fromInput
    ? Effect.fail(
        new Usage({
          message: `--work-tree ${fromFlag} and the input's workTree ${fromInput} name different work trees`,
          hint: "Give the work tree once.",
        }),
      )
    : Effect.succeed(fromFlag ?? fromInput)
}

/**
 * The council's part of a plan or dispatch result: the resolved launch of each member that can take
 * part, and the members that are skipped with the reason. Both are their own lists, apart from the
 * routing of the session's host. Nothing when the council is off.
 */
const councilOutput = (report: CouncilReport | undefined) =>
  report === undefined ? {} : { council: report.members, councilSkipped: report.skipped }

/** How a plan's tightest limit compares with even pace across its period. */
const formatPace = (pace: number | undefined): string => {
  if (pace === undefined) return "unknown"
  if (pace === 0) return "on pace"
  return pace > 0 ? `${pace}% spare` : `${-pace}% ahead`
}

/** The provider a T3 Code dispatch chose, why, and what is left on each one that is on. */
const roomOutput = (
  room:
    | {
        readonly places: ReadonlyArray<T3Place>
        readonly chosen: string
        readonly reason: string
      }
    | undefined,
) => ({
  provider: room?.chosen,
  why: room?.reason,
  providers: room?.places.map(({ name, left, pace, limits, use }) => ({
    name,
    left: left === undefined ? "unknown" : `${left}%`,
    pace: formatPace(pace),
    takes: { any: "any work", small: "small work only", none: "nothing until it resets" }[use],
    limits: limits
      .map(
        (limit) =>
          `${limit.label} ${limit.left}% left${limit.gone === undefined ? "" : ` (${limit.gone}% gone)`}${limit.resetsAt === undefined ? "" : `, resets ${limit.resetsAt.slice(0, 16)}Z`}`,
      )
      .join("; "),
  })),
})

/** Adapts parsed CLI values to shared core operations and renders the existing views. */
export const coreCommand = (name: string) => (call: Call) =>
  Effect.gen(function* () {
    const needsHost = [
      "assignment dispatch",
      "assignment record",
      "assignment reports",
      "plan",
      "reconcile",
    ].includes(name)
    const host = needsHost
      ? yield* agentHostOf(call.env)
      : yield* agentHostOf(call.env).pipe(Effect.orElseSucceed((): AgentHost => "claude"))
    const firstPass = {
      "Reviewer.code": firstPassPrompt("Reviewer.code") ?? "",
      "Reviewer.security": firstPassPrompt("Reviewer.security") ?? "",
    }
    const methods =
      host === "claude" && name === "assignment dispatch" ? yield* methodsFolder(call) : undefined
    const root = name === "assignment dispatch" ? yield* claudeRootOf(call) : undefined
    const context = ["assignment dispatch", "plan"].includes(name)
      ? yield* makeContext({
          cwd: call.cwd,
          env: call.env,
          host,
          authorize: () => true,
          firstPass,
          ...(methods === undefined ? {} : { methods }),
          ...(root === undefined ? {} : { agents: join(root, "agents") }),
          ...(name === "assignment dispatch"
            ? {
                signedInPiModels: signedInPiModels(call.cwd, call.env),
                claudePlanPrice: claudePlanPrice(call.cwd, call.env),
              }
            : {}),
          // The login checks of the other integrations run only when the council is on.
          council: (config) =>
            memberStatuses({ config, env: call.env, root: host }).pipe(
              Effect.provide(shellLive(call.env)),
            ),
        })
      : {
          cwd: call.cwd,
          env: call.env,
          host,
          authorize: () => true,
          firstPass,
          execution: {
            ...DEFAULT_CONFIG,
            host,
            ...(host === "pi" ? screenExecution(call.env, call.cwd) : {}),
          },
        }
    const id = call.args.positionals[0] ?? ""
    const full = booleanFlag(call.args, "full")
    switch (name) {
      case "intent create": {
        const created = yield* intent.create(context, yield* call.input(intent.schemas.create))
        // While no layer chose the state mode, the first Intent's result says which skill to load.
        const notice = yield* createStateModeNotice(context)
        return { ...intentView(created), ...(notice === undefined ? {} : { notice }) }
      }
      case "intent show": {
        const found = yield* intent.show(context, id === "" ? {} : { id })
        if (booleanFlag(call.args, "status")) {
          // Not among the lines of the status, which a caller may edit and give back.
          if (found.statusAt !== undefined)
            process.stderr.write(`holyagent: this status is from ${found.statusAt}\n`)
          return new Bare(
            found.status === undefined ? "no status recorded" : found.status.trimEnd(),
          )
        }
        // A note nobody can read must not hide the Intent.
        const notes = (yield* readNotes(call.env).pipe(Effect.orElseSucceed(() => [])))
          .filter((note) => note.intent === found.id)
          .map(({ id: note, text, path }) => ({ id: note, text, path: path ?? "" }))
        return {
          ...intentView(found, found.links, found.spend, found.statusAt),
          ...(notes.length === 0 ? {} : { notesOnThisMachine: notes }),
        }
      }
      case "intent list": {
        const found = yield* intent.list(context, {})
        return {
          intents: byId(found.intents).map((row) => intentRow(row, row.id === found.activeIntent)),
        }
      }
      case "intent update": {
        const {
          id: _id,
          material: _material,
          personInsists: _insists,
          ...fields
        } = intent.schemas.update.fields
        const edit = yield* call.input(Schema.Struct(fields))
        const updated = yield* intent.update(context, {
          ...edit,
          ...(id === "" ? {} : { id }),
          material: booleanFlag(call.args, "material"),
          personInsists: booleanFlag(call.args, "person-insists"),
        })
        return full ? intentView(updated) : intentChange(updated, Object.keys(edit))
      }
      case "intent baseline": {
        const { id: _id, ...fields } = intent.schemas.baseline.fields
        const given = yield* call.input(Schema.Struct(fields))
        const recorded = yield* intent.baseline(context, { ...given, ...(id === "" ? {} : { id }) })
        return present({
          ...intentView(recorded),
          stretch: recorded.stretch,
          next: recorded.next,
        })
      }
      case "intent close": {
        const reason = yield* requiredFlag(call.args, "reason", USAGES.intentClose)
        const cancel = stringFlag(call.args, "cancel")
        const closed = yield* intent.close(context, {
          reason,
          ...(cancel === undefined ? {} : { cancel }),
        })
        return present({
          ...intentView(closed.intent),
          dropped: closed.assignments.map((row) => row.id),
          unremoved: closed.unremoved,
        })
      }
      case "intent reopen":
        return intentView(yield* intent.reopen(context, id === "" ? {} : { id }))
      case "intent use":
        return intentView(yield* intent.use(context, { id }))
      case "assignment create": {
        const made = yield* assignment.create(context, yield* call.input(assignment.schemas.create))
        return booleanFlag(call.args, "id-only")
          ? new Bare(made.id)
          : { id: made.id, state: made.state }
      }
      case "assignment update": {
        const { id: _id, ...fields } = assignment.schemas.update.fields
        const edit = yield* call.input(Schema.Struct(fields))
        const edited = yield* assignment.update(context, { ...edit, id })
        return full
          ? assignmentView(edited)
          : {
              id: edited.id,
              state: edited.state,
              revision: edited.intentRevision,
              changed: Object.keys(edit),
            }
      }
      case "assignment dispatch": {
        const dispatchOne = (given: unknown) =>
          Effect.gen(function* () {
            const asked = yield* workTreeOf(call, (given as { workTree?: string }).workTree)
            const input = {
              ...(given as object),
              ...(asked === undefined ? {} : { workTree: asked }),
            }
            const started = yield* assignment.dispatch(context, input as never)
            // The checkout the brief sends the specialist to is the one dispatch ran in, so the root
            // sees it here and can dispatch again from the writer's own worktree when it is wrong.
            const workTree = `${started.workTree.root}${started.workTree.branch === undefined ? "" : ` (branch ${started.workTree.branch})`}${started.workTree.threadsOwn ? ", or the one T3 Code makes for the thread" : ""}`
            const why =
              started.why === undefined
                ? started.room?.reason
                : started.room === undefined
                  ? started.why
                  : `${started.why}; ${started.room.reason}`
            const directive = present({
              tool: started.target === undefined ? undefined : wordsFor(host, call.env).agentTool,
              agent: started.agent,
              target: started.target,
              ...roomOutput(started.room),
              why,
              model: "model" in started.launch ? started.launch.model : undefined,
              effort: "effort" in started.launch ? started.launch.effort : undefined,
              workTree,
              note: started.note,
              ...("kind" in started.launch ? { routing: started.launch } : {}),
              ...councilOutput(started.council),
            })
            return {
              fields: { id: started.assignment.id, state: started.assignment.state, ...directive },
              prompt: started.prompt,
            }
          })
        const single = (given: unknown) =>
          dispatchOne(given).pipe(
            Effect.map(({ fields, prompt }) => new WithTrailer(fields, "prompt", prompt)),
          )
        const items = yield* call
          .inputBy(
            (raw) =>
              (Array.isArray(raw)
                ? Schema.NonEmptyArray(Schema.Unknown)
                : typeof raw === "object" && raw !== null && "id" in raw
                  ? assignment.schemas.dispatch.members[0]
                  : assignment.schemas.dispatch.members[1]) as Schema.Decoder<unknown>,
          )
          .pipe(
            Effect.mapError((error) =>
              error instanceof InvalidDraft
                ? new InvalidDraft({
                    message:
                      call.surface === "agent"
                        ? `${error.message}. To dispatch an existing Assignment use --id <id>.`
                        : `${error.message}. To dispatch an existing Assignment send {"id": "<id>"}`,
                  })
                : error,
            ),
          )
        if (!Array.isArray(items)) return yield* single(items)
        // Every item is checked before the first starts, so a misspelt one leaves nothing half done.
        const drafts = yield* Effect.forEach(items, (item, index) =>
          Schema.decodeUnknownEffect(
            typeof item === "object" && item !== null && "id" in item
              ? assignment.schemas.dispatch.members[0]
              : assignment.schemas.dispatch.members[1],
            { onExcessProperty: "error", errors: "all" },
          )(item).pipe(
            Effect.mapError(
              (error) =>
                new InvalidDraft({ message: `Dispatch item ${index + 1}: ${problemsOf(error)}` }),
            ),
          ),
        )
        // Several in one call, in order, since each start checks the ownership and the budget
        // against the ones running before it. One that cannot start is reported and the rest go
        // on, because the ones already started are Running and their launches must be printed.
        const launches: Array<Record<string, unknown>> = []
        const failed: Array<Record<string, unknown>> = []
        let firstFailure: unknown
        for (const [index, decoded] of drafts.entries()) {
          const done = yield* Effect.result(dispatchOne(decoded))
          if (done._tag === "Success") {
            launches.push({ ...done.success.fields, prompt: done.success.prompt })
            continue
          }
          firstFailure ??= done.failure
          const { tag, message } = describeFailure(done.failure, wordsFor(host, call.env))
          failed.push({
            item: index + 1,
            ...("id" in decoded ? { id: decoded.id } : {}),
            tag,
            message,
          })
        }
        if (launches.length === 0) return yield* Effect.fail(firstFailure)
        return present({
          dispatched: launches.length,
          launches,
          failed: failed.length === 0 ? undefined : failed,
        })
      }
      case "assignment start": {
        const workTree = yield* workTreeOf(call, undefined)
        const found = yield* assignment.start(context, {
          id,
          ...(workTree === undefined ? {} : { workTree }),
        })
        return { id, state: found.state, agent: runnerOf(found) }
      }
      case "assignment record": {
        const agent = stringFlag(call.args, "agent")
        const failed = booleanFlag(call.args, "failed")
        if ((agent !== undefined) === failed)
          return yield* new Usage({
            message: "Give exactly one of --agent and --failed",
            hint: "Usage: holyagent-cli assignment record <id> (--agent <agentId> | --failed)",
          })
        const type = stringFlag(call.args, "type")
        const rawEffort = stringFlag(call.args, "effort")
        if (agent === undefined && (type !== undefined || rawEffort !== undefined))
          return yield* new Usage({
            message: "--type and --effort go with --agent",
            hint: `Usage: holyagent-cli ${USAGES.record}`,
          })
        const effort =
          rawEffort === undefined
            ? undefined
            : yield* choiceFlag(LaunchEffort, "effort", rawEffort, USAGES.record)
        // An agent already written into the record, with nothing to add, writes nothing. A note the
        // launch hook left is still written in, since every read lays it over the record.
        if (agent !== undefined && type === undefined && effort === undefined) {
          const known = yield* assignment.show(context, { id })
          if (
            known.state === "Running" &&
            known.specialist?.agentId === agent &&
            !(yield* assignment.launchPending(context, id))
          )
            return present({ id, state: known.state, agent, alreadyRecorded: true })
        }
        const found = yield* assignment.record(
          context,
          agent === undefined
            ? { id, failed: true }
            : {
                id,
                agent,
                ...(type === undefined ? {} : { type }),
                ...(effort === undefined ? {} : { effort }),
              },
        )
        return present({ id, state: found.state, agent: found.specialist?.agentId })
      }
      case "assignment close": {
        const given = yield* requiredFlag(call.args, "outcome", USAGES.close)
        const outcome = yield* choiceFlag(
          Schema.Literals(OUTCOMES),
          "outcome",
          readOutcome(given)?.value ?? given,
          USAGES.close,
        )
        const accept = stringFlag(call.args, "accept")
        const jsonMode = booleanFlag(call.args, "report-json")
        const fromAgent = booleanFlag(call.args, "from-agent")
        if (fromAgent && jsonMode)
          return yield* new Usage({
            message: "--from-agent and --report-json both name where the report comes from",
            hint: "Give one of them.",
          })
        const report =
          jsonMode || fromAgent
            ? undefined
            : outcome === "success"
              ? yield* call.text
              : ((yield* ifGiven(call.text)) ?? "")
        const json = jsonMode
          ? outcome === "success"
            ? yield* call.input(Schema.Unknown)
            : yield* ifGiven(call.input(Schema.Unknown))
          : undefined
        const found = yield* assignment.close(context, {
          id,
          outcome,
          ...(accept === undefined ? {} : { accept }),
          ...(report === undefined ? {} : { report }),
          ...(json === undefined ? {} : { reportJson: json as never }),
          ...(fromAgent ? { fromAgent } : {}),
        })
        return present({
          id,
          state: found.state,
          accepted: found.acceptance !== undefined,
          took: timeTaken(found),
          notice: found.notice,
        })
      }
      case "assignment accept": {
        const rationale = yield* requiredFlag(call.args, "rationale", USAGES.accept)
        const report = booleanFlag(call.args, "report") ? yield* call.text : undefined
        const found = yield* assignment.accept(context, {
          id,
          rationale,
          carryForward: booleanFlag(call.args, "carry-forward"),
          ...(report === undefined ? {} : { report }),
        })
        return present({
          id,
          state: found.state,
          accepted: true,
          revision: found.acceptance?.revision,
          carriedFrom: found.acceptance?.carriedFrom,
          notice: found.notice,
        })
      }
      case "assignment reports":
        return yield* assignment
          .reports(context, { source: id })
          .pipe(
            Effect.mapError((error) =>
              error instanceof InvalidDraft
                ? new Usage({ message: error.message, hint: "Check the journal format." })
                : error,
            ),
          )
      case "assignment brief": {
        const text = yield* assignment.brief(context, { id })
        if (text === undefined)
          return yield* new Usage({
            message: `Assignment ${id} has no brief in this clone`,
            hint: "`assignment dispatch` writes it, and closing the Intent removes it.",
          })
        return new Bare(briefNow(text))
      }
      case "assignment show": {
        const found = yield* assignment.show(context, { id })
        return full
          ? assignmentView(found)
          : {
              assignments: [
                {
                  ...assignmentRow(found),
                  ...(found.usage === undefined ? {} : { spend: usageView(found.usage) }),
                },
              ],
            }
      }
      case "assignment list": {
        const raw = stringFlag(call.args, "state")
        const state =
          raw === undefined
            ? undefined
            : yield* choiceFlag(AssignmentState, "state", raw, USAGES.list)
        const rawKind = stringFlag(call.args, "kind")
        const kind =
          rawKind === undefined
            ? undefined
            : yield* choiceFlag(AgentKind, "kind", rawKind, USAGES.list)
        const role = stringFlag(call.args, "role")
        const found = yield* assignment.list(context, {
          all: booleanFlag(call.args, "all"),
          ...(state === undefined ? {} : { state }),
          ...(kind === undefined ? {} : { kind }),
          ...(role === undefined ? {} : { role }),
        })
        return { assignments: found.map(full ? assignmentView : assignmentRow) }
      }
      case "plan": {
        const result = yield* plan(context, {})
        if (result.action === "none") return result
        return present({
          action: result.action,
          assignments: result.assignmentIds,
          parallel: result.assignmentIds.length > 1 ? true : undefined,
          fallback:
            result.action === "workflow"
              ? present({
                  action: "subagent",
                  when: `only if ${wordsFor(host, call.env).workflowsUnavailable}`,
                  assignments: result.fallback.assignmentIds,
                  parallel: result.fallback.assignmentIds.length > 1 ? true : undefined,
                  afterwards: result.fallback.afterwards,
                })
              : undefined,
          reason: result.reason,
          ...councilOutput("council" in result ? result.council : undefined),
        })
      }
      case "status": {
        const snapshot = yield* status(context, {})
        const notice = yield* cloudCheckoutNotice(call)
        const view = statusFrom(snapshot, {
          spend: true,
          requireShip: snapshot.requireShip,
          statusChars: STATUS_CHARS,
          statusAt: snapshot.statusAt,
        })
        const shown = notice === undefined ? view : { ...view, notice }
        // Codex runs no hook of HolyAgent, and its root asks for the status when a session starts.
        return host === "codex" && inT3Thread(host, call.env)
          ? new WithTrailer(shown, "rules", T3_RULES)
          : shown
      }
      case "reconcile": {
        const project = yield* reconcileSnapshot(context, {})
        return reconcileRows(project.assignments, wordsFor(host, call.env), project.intents)
      }
      case "state mode": {
        const given = call.args.positionals[0]
        const scope = yield* choiceFlag(
          StateScope,
          "scope",
          stringFlag(call.args, "scope") ?? "user",
          USAGES.stateMode,
        )
        if (given === undefined) return present({ ...(yield* stateMode(context, {})) })
        const mode = yield* Schema.decodeUnknownEffect(StateMode)(given).pipe(
          Effect.mapError(
            () =>
              new Usage({
                message: `"${given}" is not a state mode`,
                hint: `Usage: holyagent-cli ${USAGES.stateMode}`,
              }),
          ),
        )
        const changed = yield* stateMode(context, { mode, scope })
        return present({
          ...(yield* stateMode(context, {}).pipe(Effect.catchTag("StateIo", readBack(scope)))),
          ...("previous" in changed
            ? changed.notPersisted === undefined
              ? { previous: changed.previous, ...settingNotes(changed, scope, "stateMode", mode) }
              : {
                  previous: changed.previous,
                  notPersisted: changed.notPersisted,
                  projectFile: settingNotes(changed, scope, "stateMode", mode).projectFile,
                }
            : {}),
        })
      }
      case "state branch": {
        const given = call.args.positionals[0]
        const scope = yield* choiceFlag(
          StateScope,
          "scope",
          stringFlag(call.args, "scope") ?? "user",
          USAGES.stateBranch,
        )
        if (given === undefined) return present({ ...(yield* stateBranch(context, {})) })
        const changed = yield* stateBranch(context, { branch: given, scope })
        return present({
          ...(yield* stateBranch(context, {}).pipe(Effect.catchTag("StateIo", readBack(scope)))),
          ...("previous" in changed
            ? { previous: changed.previous, ...settingNotes(changed, scope, "stateBranch", given) }
            : {}),
        })
      }
      case "migrate": {
        const result = yield* migrate(context, { dryRun: booleanFlag(call.args, "dry-run") })
        if ("dryRun" in result)
          return present({
            dryRun: true,
            ...result.counts,
            unconvertible: result.unconvertible,
            stops: result.stops,
            conflicts: result.conflicts,
            mentions: result.mentions,
            verdict:
              result.problems.length === 0
                ? "a real run would write these records"
                : "a real run would refuse until the problems above are cleared",
          })
        const folders = Object.keys(result.counts).map((source) =>
          source === "holyclaude" ? ".holyclaude" : ".holycodex",
        )
        return present({
          migrated: true,
          ...result.counts,
          reloaded: result.reloaded,
          mentions: result.mentions,
          next: `Nothing was deleted; the records are written where the state mode keeps them (on the state branch in the branch mode, committed there; in the work tree otherwise, where the work mode commits them with the work and the local mode keeps them out of git). Check the result with \`holyagent-cli intent list\`, point the files under mentions at .holyagent/, then delete ${folders.join(" and ")} (the root does it)`,
        })
      }
      default:
        return yield* new Usage({
          message: `Unknown core operation ${name}`,
          hint: "Run holyagent --help.",
        })
    }
  })
