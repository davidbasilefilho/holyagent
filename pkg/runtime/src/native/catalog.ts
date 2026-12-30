import {
  assignment,
  type Capability as Authority,
  type Context,
  intent,
  migrate,
  migrationSchema,
  overviewSchemas,
  plan,
  stateBranch,
  stateMode,
  status,
} from "@holyagent/core"
import * as hillclimb from "@holyagent/core/api/hillclimb.ts"
import { reconcileSnapshot } from "@holyagent/core/api/overview.ts"
import { reconcileRows, statusFrom } from "@holyagent/core/api/status-views.ts"
import { wordsFor } from "@holyagent/core/domain/host.ts"
import { decodeInput } from "@holyagent/core/domain/input.ts"
import { STATUS_CHARS } from "@holyagent/core/domain/project-data.ts"
import { Data, Effect, type Schema } from "effect"

import { createStateModeNotice } from "../hooks/state-mode-notice.ts"
import { saveWithNotice } from "./hillclimb.ts"
import { askProgram } from "./program.ts"

/** Native operation availability; privilege is supplied only by the host adapter. */
export type Capability =
  | {
      readonly kind: "supported"
      readonly schema: Schema.Top
      readonly run: (context: Context, input: unknown) => Effect.Effect<unknown, unknown>
    }
  | { readonly kind: "unsupported"; readonly reason: string }

const supported = <A>(
  schema: Schema.Top,
  run: (context: Context, input: A) => Effect.Effect<unknown, unknown>,
): Capability => ({ kind: "supported", schema, run: (context, input) => run(context, input as A) })
const setup = {
  kind: "unsupported",
  reason: "Interactive setup and installation changes require terminal and approval contracts.",
} as const
const hook = {
  kind: "unsupported",
  reason: "Host hook payloads require the host lifecycle, not a model tool call.",
} as const

const reminderApproval = {
  kind: "unsupported",
  reason:
    "Silencing the end-of-work reminder needs the user's own answer in --user-answer, which the CLI takes; a native call has no equivalent approval contract.",
} as const

const hillclimbApproval = {
  kind: "unsupported",
  reason:
    "Approving a hillclimb that came from another clone needs the user's own words in --user-answer, which the CLI takes; a native call has no equivalent approval contract.",
} as const

const reminderResume = {
  kind: "unsupported",
  reason:
    "Resuming a parked Intent takes no user answer, but the reminder controls (snooze, park and resume) stay together in the CLI; the native tools expose none of them.",
} as const

const councilRecord = {
  kind: "unsupported",
  reason:
    "Council steps are recorded only through the CLI, beside the run of the member in its own harness; run `holyagent-cli assignment council` or `holyagent-cli intent council`.",
} as const

const councilRun = {
  kind: "unsupported",
  reason:
    "Running a council member starts another harness's program with that harness's own permissions, which a native call has no approval contract for; run `holyagent-cli assignment council run` or `holyagent-cli intent council run`.",
} as const

/** Every CLI identity is classified, with unknown operations denied. */
export const CAPABILITIES: Readonly<Record<string, Capability>> = {
  "intent create": supported(
    intent.schemas.create,
    (context, input: typeof intent.schemas.create.Encoded) =>
      // The host has no session-start line, so the result says which skill to load while the mode is unset.
      Effect.gen(function* () {
        const created = yield* intent.create(context, input)
        const notice = yield* createStateModeNotice(context)
        return notice === undefined ? created : { ...created, notice }
      }),
  ),
  "intent show": supported(intent.schemas.show, intent.show),
  "intent list": supported(intent.schemas.list, intent.list),
  "intent update": supported(intent.schemas.update, intent.update),
  "intent baseline": supported(intent.schemas.baseline, intent.baseline),
  "intent close": supported(intent.schemas.close, intent.close),
  "intent reopen": supported(intent.schemas.reopen, intent.reopen),
  "intent use": supported(intent.schemas.use, intent.use),
  "intent snooze": reminderApproval,
  "intent park": reminderApproval,
  "intent resume": reminderResume,
  "hillclimb save": supported(hillclimb.schemas.save, saveWithNotice),
  "hillclimb list": supported(hillclimb.schemas.list, hillclimb.list),
  "hillclimb show": supported(hillclimb.schemas.show, hillclimb.show),
  "hillclimb approve": hillclimbApproval,
  "hillclimb remove": supported(hillclimb.schemas.remove, hillclimb.remove),
  "hillclimb start": supported(hillclimb.schemas.start, hillclimb.start),
  "assignment create": supported(assignment.schemas.create, assignment.create),
  "assignment update": supported(assignment.schemas.update, assignment.update),
  "assignment dispatch": supported(assignment.schemas.dispatch, assignment.dispatch),
  "assignment start": supported(assignment.schemas.start, assignment.start),
  "assignment record": supported(assignment.schemas.record, assignment.record),
  "assignment close": supported(assignment.schemas.close, assignment.close),
  "assignment accept": supported(assignment.schemas.accept, assignment.accept),
  "assignment reports": supported(assignment.schemas.reports, assignment.reports),
  "assignment brief": {
    kind: "unsupported",
    reason: "Only an Antigravity specialist needs it; elsewhere it reads the brief's file.",
  },
  "assignment show": supported(assignment.schemas.show, assignment.show),
  "assignment list": supported(assignment.schemas.list, assignment.list),
  "assignment snooze": reminderApproval,
  "assignment council": councilRecord,
  "assignment council run": councilRun,
  "intent council": councilRecord,
  "intent council run": councilRun,
  "assignment raise": {
    kind: "unsupported",
    reason:
      "Recording why a launch goes above the dispatched tier is a CLI step beside the launch; run `holyagent-cli assignment raise`.",
  },
  plan: supported(overviewSchemas.plan, plan),
  status: supported(
    overviewSchemas.status,
    (context, input: typeof overviewSchemas.status.Encoded) =>
      status(context, input).pipe(
        Effect.map((snapshot) =>
          statusFrom(snapshot, {
            spend: true,
            requireShip: snapshot.requireShip,
            statusChars: STATUS_CHARS,
            statusAt: snapshot.statusAt,
          }),
        ),
      ),
  ),
  reconcile: supported(
    overviewSchemas.reconcile,
    (context, input: typeof overviewSchemas.reconcile.Encoded) =>
      reconcileSnapshot(context, input).pipe(
        Effect.map((project) =>
          reconcileRows(project.assignments, wordsFor(context.host, context.env), project.intents),
        ),
      ),
  ),
  migrate: supported(migrationSchema, migrate),
  "state mode": supported(overviewSchemas.stateMode, stateMode),
  "state branch": supported(overviewSchemas.stateBranch, stateBranch),
  "state sync": {
    kind: "unsupported",
    reason:
      "Syncing publishes the state branch to the remote, a remote publication without a native approval contract; run `holyagent-cli state sync`.",
  },
  setup,
  "setup agy": setup,
  "setup claude": setup,
  "setup codex": setup,
  "setup pi": setup,
  "setup t3-code": {
    kind: "unsupported",
    reason:
      "T3 Code's settings are the owner's to choose; run `holyagent setup t3-code`, which lists them.",
  },
  "setup status": {
    kind: "unsupported",
    reason:
      "Setup status runs gh to read the account's telemetry repository and prints the setup questions for the CLI's own setup flow; run `holyagent-cli setup status`.",
  },
  doctor: {
    kind: "unsupported",
    reason:
      "Doctor --fix changes installation settings without an equivalent native approval contract.",
  },
  machine: {
    kind: "unsupported",
    reason:
      "The look at the machine starts the agents and SDK tools the environment names, which a native call has no approval contract for; run `holyagent-cli machine`.",
  },
  "render detect": {
    kind: "unsupported",
    reason:
      "Probing for a browser starts the programs the environment names, which a native call has no approval contract for; run `holyagent-cli render detect`.",
  },
  "browser-server": {
    kind: "unsupported",
    reason: "A long-lived stdio server is not a model tool call.",
  },
  telemetry: {
    kind: "unsupported",
    reason: "Telemetry settings are the owner's to change through the CLI, not a model tool call.",
  },
  "telemetry remote": {
    kind: "unsupported",
    reason:
      "Setting where telemetry is pushed needs the owner's own choice; a native call has no approval contract for it.",
  },
  "telemetry on": {
    kind: "unsupported",
    reason: "Telemetry settings are the owner's to change through the CLI, not a model tool call.",
  },
  "telemetry off": {
    kind: "unsupported",
    reason: "Telemetry settings are the owner's to change through the CLI, not a model tool call.",
  },
  "telemetry sync": {
    kind: "unsupported",
    reason: "Pushing telemetry is a remote publication without a native approval contract.",
  },
  "telemetry register": {
    kind: "unsupported",
    reason:
      "Registering the background sync job changes the operating system's scheduler for the account, which the owner does through the CLI, not a model tool call.",
  },
  "telemetry scheduled": {
    kind: "unsupported",
    reason:
      "The scheduled sync is the operating system's job pushing telemetry, a remote publication without a native approval contract.",
  },
  "telemetry collect": {
    kind: "unsupported",
    reason:
      "Reading the sessions of this machine writes to the owner's telemetry repository, which the background job does and the owner can start through the CLI.",
  },
  "telemetry report": {
    kind: "unsupported",
    reason:
      "The telemetry report is the owner's diagnostic of local run records, printed as text or JSON by the CLI; a native call has no schema for it.",
  },
  "telemetry usage": {
    kind: "unsupported",
    reason:
      "Token usage reads the host's own session files for the owner; the CLI prints it, and a native call has no schema for it.",
  },
  "telemetry context": {
    kind: "unsupported",
    reason:
      "The context meter measures the instruction text the CLI ships for the owner; a native call has no schema for it.",
  },
  settings: {
    kind: "unsupported",
    reason:
      "Settings are read and changed through the `holyagent-cli settings` command, with the user's permission; a native call has no schema or approval contract for them.",
  },
  "settings set": {
    kind: "unsupported",
    reason:
      "Changing a setting needs the user's permission, which a native call has no approval contract for; use `holyagent-cli settings set`.",
  },
  "settings unset": {
    kind: "unsupported",
    reason:
      "Removing a setting needs the user's permission, which a native call has no approval contract for; use `holyagent-cli settings unset`.",
  },
  "settings get": {
    kind: "unsupported",
    reason: "The CLI prints settings for the reader; a native call has no schema for it.",
  },
  "settings list": {
    kind: "unsupported",
    reason: "The CLI prints settings for the reader; a native call has no schema for it.",
  },
  "settings ls": {
    kind: "unsupported",
    reason: "The CLI prints settings for the reader; a native call has no schema for it.",
  },
  "settings help": {
    kind: "unsupported",
    reason: "The CLI prints settings help for the reader; a native call has no schema for it.",
  },
  "lease run": {
    kind: "unsupported",
    reason:
      "Running an arbitrary command under the heavy-check lease belongs to the host's shell, not a model tool call.",
  },
  "lease status": {
    kind: "unsupported",
    reason: "It is read beside `lease run`, which runs from the host's shell.",
  },
  "lease reserve": {
    kind: "unsupported",
    reason: "It keeps a turn for `lease run`, which runs from the host's shell.",
  },
  "lease order": {
    kind: "unsupported",
    reason: "It sets the line of `lease run`, which runs from the host's shell.",
  },
  "lease hold": {
    kind: "unsupported",
    reason: "It keeps the line of `lease run` for one project, from the host's shell.",
  },
  "session pause": {
    kind: "unsupported",
    reason: "It names the session by the host's shell it runs from.",
  },
  "aim start": {
    kind: "unsupported",
    reason: "The aims of a session are kept from the host's shell, which names the session.",
  },
  "aim end": {
    kind: "unsupported",
    reason: "The aims of a session are kept from the host's shell, which names the session.",
  },
  "note add": {
    kind: "unsupported",
    reason: "Notes of this machine are kept from the host's shell, and `intent show` lists them.",
  },
  "note list": {
    kind: "unsupported",
    reason: "Notes of this machine are kept from the host's shell, and `intent show` lists them.",
  },
  "note remove": {
    kind: "unsupported",
    reason: "Notes of this machine are kept from the host's shell, and `intent show` lists them.",
  },
  "vcs commit": {
    kind: "unsupported",
    reason: "Writing repository history lacks a proven equivalent native approval contract.",
  },
  "vcs identity": {
    kind: "unsupported",
    reason: "Changing Git identity lacks a proven equivalent native approval contract.",
  },
  "vcs pr": {
    kind: "unsupported",
    reason: "Remote publication lacks a proven equivalent native approval contract.",
  },
  "hook session-start": hook,
  "hook root-rules": hook,
  "hook stop-reminder": hook,
  "hook commit-msg": hook,
}

/** A denied or unknown native operation. */
export class NativeDenied extends Data.TaggedError("NativeDenied")<{
  readonly command: string
  readonly reason: string
}> {
  /** The supported host action and why this call is unavailable. */
  override get message() {
    return this.reason
  }
}

/** Returns supported identities only for the host-established root capability. */
export const inventory = (root: boolean): ReadonlyArray<string> =>
  root
    ? Object.entries(CAPABILITIES).flatMap(([name, capability]) =>
        capability.kind === "supported" ? [name] : [],
      )
    : []

/** Whether the host authorizes an operation, by the names its API asks for (see `withState`). */
const isAuthorized = (context: Context, command: string): boolean => {
  const name =
    command === "state mode"
      ? "stateMode.read"
      : command === "state branch"
        ? "stateBranch.read"
        : (command.replace(" ", ".") as Authority)
  return context.authorize(name) === true && context.authorize("state.initialize") === true
}

/**
 * What the program written in Blood answers, or undefined when it leaves the operation to this
 * code. It gets the input as the operation's own schema reads it, which spells out the short forms
 * and the defaults; an input the schema refuses, and a host without the authority, are for the
 * operation here to tell.
 */
const askedOf = (
  program: string,
  context: Context,
  command: string,
  schema: Schema.Top,
  input: unknown,
) =>
  decodeInput(schema as Schema.Decoder<unknown>, input).pipe(
    Effect.orElseSucceed(() => undefined),
    Effect.flatMap((request) =>
      request === undefined || !isAuthorized(context, command)
        ? Effect.succeed(undefined)
        : askProgram({
            program,
            host: context.host,
            cwd: context.cwd,
            env:
              command === "plan"
                ? // Only the host sees which tools the session has.
                  {
                    ...context.env,
                    HOLYAGENT_WORKFLOWS: context.execution.workflowsAvailable ? "1" : "0",
                  }
                : context.env,
            command,
            input: request,
          }),
    ),
  )

/**
 * Runs a classified operation: by the program written in Blood when `program` names one and it
 * knows the operation, else directly with its shared core decoder.
 */
export const executeNative = (
  context: Context,
  command: string,
  input: unknown,
  program?: string,
): Effect.Effect<unknown, unknown> => {
  const capability = CAPABILITIES[command]
  if (capability?.kind !== "supported")
    return new NativeDenied({ command, reason: capability?.reason ?? "Unknown operation" })
  const changes = command === "state mode" ? "mode" : command === "state branch" ? "branch" : ""
  if (changes !== "" && typeof input === "object" && input !== null && changes in input)
    return new NativeDenied({
      command,
      reason: `Changing the Git state ${changes} requires an approval contract unavailable to this native host; use the CLI.`,
    })
  if (program === undefined) return capability.run(context, input)
  return askedOf(program, context, command, capability.schema, input).pipe(
    Effect.flatMap((answer) =>
      answer === undefined ? capability.run(context, input) : Effect.succeed(answer.done),
    ),
  )
}
