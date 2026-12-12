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
import { Effect, Schema } from "effect"

import { AssignmentState, runnerOf } from "../domain/assignment.ts"
import { DEFAULT_CONFIG } from "../domain/directive.ts"
import { InvalidDraft } from "../domain/errors.ts"
import type { AgentHost } from "../domain/host.ts"
import { wordsFor } from "../domain/host.ts"
import { AssignmentId } from "../domain/ids.ts"
import { AgentKind, LaunchEffort } from "../domain/route.ts"
import { homeAsTildeIn } from "../hooks/portable-records.ts"
import { createStateModeNotice } from "../hooks/state-mode-notice.ts"
import { cliPiModelCatalog } from "../pi/cli-catalog.ts"
import { firstPassPrompt } from "../prompts/index.ts"
import { detectForm } from "../setup/form.ts"
import { StateMode } from "../state/mode.ts"
import { booleanFlag, choiceFlag, requiredFlag, stringFlag } from "./args.ts"
import { agentHostOf } from "./config.ts"
import { Usage } from "./errors.ts"
import { reconcileRows, statusFrom } from "./status-views.ts"
import { cloudCheckoutNotice } from "./status.ts"
import { type Call, WithTrailer } from "./types.ts"
import { assignmentRow, assignmentView, byId, intentRow, intentView, present } from "./views.ts"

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
        return intentView(found, found.links)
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
        return intentView(
          yield* intent.update(context, {
            ...edit,
            ...(id === "" ? {} : { id }),
            material: booleanFlag(call.args, "material"),
          }),
        )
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
        return { id: made.id, state: made.state }
      }
      case "assignment edit": {
        const { id: _id, ...fields } = assignment.schemas.edit.fields
        const edit = yield* call.input(Schema.Struct(fields))
        return assignmentView(yield* assignment.edit(context, { ...edit, id }))
      }
      case "assignment dispatch": {
        const input = yield* call
          .inputBy(
            (raw) =>
              (typeof raw === "object" && raw !== null && "id" in raw
                ? Schema.Struct({ id: AssignmentId })
                : assignment.schemas.create) as Schema.Decoder<unknown>,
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
        const started = yield* assignment.dispatch(context, input as never)
        const directive =
          started.directive.action === "continue"
            ? { continue: started.directive.agentId, reason: started.directive.reason }
            : present({
                agent: started.agent,
                model: "model" in started.launch ? started.launch.model : undefined,
                effort: "effort" in started.launch ? started.launch.effort : undefined,
                reason: started.directive.reason,
                ...("kind" in started.launch ? { routing: started.launch } : {}),
              })
        return new WithTrailer(
          { id: started.assignment.id, state: started.assignment.state, ...directive },
          "prompt",
          started.prompt,
        )
      }
      case "assignment start": {
        const found = yield* assignment.start(context, { id })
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
        // The report, its evidence and the acceptance rationale are free text a state record keeps.
        const found = yield* assignment.close(
          context,
          homeAsTildeIn(
            {
              id,
              outcome,
              ...(accept === undefined ? {} : { accept }),
              ...(report === undefined ? {} : { report }),
              ...(json === undefined ? {} : { reportJson: json as never }),
            },
            ["accept", "report", "reportJson"],
            call.env,
          ),
        )
        return { id, state: found.state, accepted: found.acceptance !== undefined }
      }
      case "assignment accept": {
        const rationale = yield* requiredFlag(
          call.args,
          "rationale",
          "assignment accept <id> --rationale <text>",
        )
        const report = booleanFlag(call.args, "report") ? yield* call.text : undefined
        const found = yield* assignment.accept(
          context,
          homeAsTildeIn(
            {
              id,
              rationale,
              carryForward: booleanFlag(call.args, "carry-forward"),
              ...(report === undefined ? {} : { report }),
            },
            ["rationale", "report"],
            call.env,
          ),
        )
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
        return full ? assignmentView(found) : { assignments: [assignmentRow(found)] }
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
                "assignment list --kind reader|writer|visual",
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
        const continues = "continues" in result ? result.continues : []
        return present({
          action: result.action,
          continue:
            result.action === "continue" && continues.length === 1
              ? continues[0]?.agentId
              : undefined,
          continues:
            result.action === "subagent" ||
            continues.length === 0 ||
            (result.action === "continue" && continues.length === 1)
              ? undefined
              : continues.map(({ assignmentId, agentId }) => ({
                  assignment: assignmentId,
                  agent: agentId,
                })),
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
        })
      }
      case "status": {
        const snapshot = yield* status(context, {})
        const notice = yield* cloudCheckoutNotice(call)
        return notice === undefined ? statusFrom(snapshot) : { ...statusFrom(snapshot), notice }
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
            ? { previous: changed.previous, ...settingNotes(changed, scope, "stateMode", mode) }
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
