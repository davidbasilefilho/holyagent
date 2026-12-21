import {
  assignment,
  intent,
  makeContext,
  migrate,
  plan,
  reconcile,
  stateBranch,
  stateMode,
  status,
} from "@holyagent/core"
import type { CouncilReport } from "@holyagent/core/council/members.ts"
import { Effect, Schema } from "effect"

import { memberStatuses } from "../council/eligibility.ts"
import { AssignmentState, runnerOf } from "../domain/assignment.ts"
import { DEFAULT_CONFIG } from "../domain/directive.ts"
import { InvalidDraft } from "../domain/errors.ts"
import type { AgentHost } from "../domain/host.ts"
import { wordsFor } from "../domain/host.ts"
import { AgentKind, LaunchEffort } from "../domain/route.ts"
import { usageView } from "../domain/usage.ts"
import { createStateModeNotice } from "../hooks/state-mode-notice.ts"
import { cliPiModelCatalog } from "../pi/cli-catalog.ts"
import { firstPassPrompt } from "../prompts/index.ts"
import { detectForm } from "../setup/form.ts"
import { shellLive } from "../setup/shell.ts"
import { StateMode } from "../state/mode.ts"
import { booleanFlag, choiceFlag, requiredFlag, stringFlag } from "./args.ts"
import { agentHostOf } from "./config.ts"
import { Usage } from "./errors.ts"
import { reconcileRows, statusFrom } from "./status-views.ts"
import { cloudCheckoutNotice } from "./status.ts"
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
    const context = ["assignment dispatch", "plan"].includes(name)
      ? yield* makeContext({
          cwd: call.cwd,
          env: call.env,
          host,
          authorize: () => true,
          firstPass,
          ...(host === "pi" && name === "assignment dispatch"
            ? { piModels: cliPiModelCatalog(call.cwd, call.env) }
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
          execution: { ...DEFAULT_CONFIG, host, screenForm: detectForm(call.env).form },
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
        return intentView(found, found.links, found.spend)
      }
      case "intent list": {
        const found = yield* intent.list(context, {})
        return {
          intents: byId(found.intents).map((row) => intentRow(row, row.id === found.activeIntent)),
        }
      }
      case "intent update": {
        const { id: _id, material: _material, ...fields } = intent.schemas.update.fields
        const edit = yield* call.input(Schema.Struct(fields))
        const updated = yield* intent.update(context, {
          ...edit,
          ...(id === "" ? {} : { id }),
          material: booleanFlag(call.args, "material"),
        })
        return full ? intentView(updated) : intentChange(updated, Object.keys(edit))
      }
      case "intent baseline": {
        const { id: _id, ...fields } = intent.schemas.baseline.fields
        const given = yield* call.input(Schema.Struct(fields))
        return intentView(
          yield* intent.baseline(context, { ...given, ...(id === "" ? {} : { id }) }),
        )
      }
      case "intent close": {
        const reason = yield* requiredFlag(call.args, "reason", "intent close --reason <text>")
        const drop = stringFlag(call.args, "drop")
        const closed = yield* intent.close(context, {
          reason,
          ...(drop === undefined ? {} : { drop }),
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
      case "assignment edit": {
        const { id: _id, ...fields } = assignment.schemas.edit.fields
        const edit = yield* call.input(Schema.Struct(fields))
        const edited = yield* assignment.edit(context, { ...edit, id })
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
        const given = yield* call
          .inputBy(
            (raw) =>
              (typeof raw === "object" && raw !== null && "id" in raw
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
        const asked = yield* workTreeOf(call, (given as { workTree?: string }).workTree)
        const input = { ...(given as object), ...(asked === undefined ? {} : { workTree: asked }) }
        const started = yield* assignment.dispatch(context, input as never)
        // The checkout the brief sends the specialist to is the one dispatch ran in, so the root
        // sees it here and can dispatch again from the writer's own worktree when it is wrong.
        const workTree = `${started.workTree.root}${started.workTree.branch === undefined ? "" : ` (branch ${started.workTree.branch})`}`
        const directive = present({
          agent: started.agent,
          model: "model" in started.launch ? started.launch.model : undefined,
          effort: "effort" in started.launch ? started.launch.effort : undefined,
          workTree,
          ...("kind" in started.launch ? { routing: started.launch } : {}),
          ...councilOutput("council" in started ? started.council : undefined),
        })
        return new WithTrailer(
          { id: started.assignment.id, state: started.assignment.state, ...directive },
          "prompt",
          started.prompt,
        )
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
            hint: "Usage: holyagent assignment record <id> (--agent <agentId> | --failed)",
          })
        const type = stringFlag(call.args, "type")
        const rawEffort = stringFlag(call.args, "effort")
        if (agent === undefined && (type !== undefined || rawEffort !== undefined))
          return yield* new Usage({
            message: "--type and --effort go with --agent",
            hint: "Usage: holyagent assignment record <id> (--agent <agentId> [--type <agentType>] [--effort <level>] | --failed)",
          })
        const effort =
          rawEffort === undefined
            ? undefined
            : yield* choiceFlag(
                LaunchEffort,
                "effort",
                rawEffort,
                "assignment record <id> --agent <agentId> --effort low|medium|high|xhigh|max",
              )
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
        const outcome = yield* choiceFlag(
          Schema.Literals(["success", "failure", "errored", "interrupted", "stopped"]),
          "outcome",
          yield* requiredFlag(call.args, "outcome", "assignment close <id> --outcome <outcome>"),
          "assignment close <id> --outcome <outcome>",
        )
        const accept = stringFlag(call.args, "accept")
        const jsonMode = booleanFlag(call.args, "report-json")
        const report = jsonMode
          ? undefined
          : outcome === "success"
            ? yield* call.text
            : yield* call.text.pipe(Effect.orElseSucceed(() => ""))
        const json = jsonMode
          ? outcome === "success"
            ? yield* call.input(Schema.Unknown)
            : yield* call.input(Schema.Unknown).pipe(Effect.orElseSucceed(() => undefined))
          : undefined
        const found = yield* assignment.close(context, {
          id,
          outcome,
          ...(accept === undefined ? {} : { accept }),
          ...(report === undefined ? {} : { report }),
          ...(json === undefined ? {} : { reportJson: json as never }),
        })
        return { id, state: found.state, accepted: found.acceptance !== undefined }
      }
      case "assignment accept": {
        const rationale = yield* requiredFlag(
          call.args,
          "rationale",
          "assignment accept <id> --rationale <text>",
        )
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
            : yield* choiceFlag(
                AssignmentState,
                "state",
                raw,
                "assignment list [--state <state>] [--all] [--full]",
              )
        const rawKind = stringFlag(call.args, "kind")
        const kind =
          rawKind === undefined
            ? undefined
            : yield* choiceFlag(
                AgentKind,
                "kind",
                rawKind,
                "assignment list --kind reader|writer|visual|inspector",
              )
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
                  when: `only if ${wordsFor(host).workflowsUnavailable}`,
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
        const view = statusFrom(snapshot, { spend: true, requireShip: snapshot.requireShip })
        return notice === undefined ? view : { ...view, notice }
      }
      case "reconcile":
        return reconcileRows(yield* reconcile(context, {}), wordsFor(host))
      case "state mode": {
        const given = call.args.positionals[0]
        const scope = booleanFlag(call.args, "clone") ? "clone" : "user"
        if (given === undefined) return present({ ...(yield* stateMode(context, {})) })
        const mode = yield* Schema.decodeUnknownEffect(StateMode)(given).pipe(
          Effect.mapError(
            () =>
              new Usage({
                message: `"${given}" is not a state mode`,
                hint: "Usage: holyagent state mode [branch|work|local]",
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
        const scope = booleanFlag(call.args, "clone") ? "clone" : "user"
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
          next: `Nothing was deleted; the records are written where the state mode keeps them (on the state branch in the branch mode, committed there; in the work tree otherwise, where the work mode commits them with the work and the local mode keeps them out of git). Check the result with \`holyagent intent list\`, point the files under mentions at .holyagent/, then delete ${folders.join(" and ")} (the root does it)`,
        })
      }
      default:
        return yield* new Usage({
          message: `Unknown core operation ${name}`,
          hint: "Run holyagent --help.",
        })
    }
  })
