import { Data, Effect, Schema } from "effect"

import {
  bareContext,
  CONTEXT_BUDGET,
  type IntentRequirements,
  legacyContext,
  SESSION_REMINDER,
  sessionContext,
} from "../cli/sessioncontext.ts"
import type { PiFamily } from "../instructions/families.ts"
import glmReminder from "../instructions/glm-5.4/session-reminder.md" with { type: "text" }
import gpt62Reminder from "../instructions/gpt-6.2/session-reminder.md" with { type: "text" }
import gptReminder from "../instructions/gpt-6/session-reminder.md" with { type: "text" }
import kimiReminder from "../instructions/kimi-k3.1/session-reminder.md" with { type: "text" }
import minimaxReminder from "../instructions/minimax-m4/session-reminder.md" with { type: "text" }
import { stripCitations } from "../instructions/skills.ts"
import { fillPackageRoot } from "../pi/bun-flags.ts"
import { rootSection } from "../pi/root-prompt.ts"
import { decodeRecord } from "../toon.ts"

export { PI_ROOT_PLACEHOLDER } from "../pi/bun-flags.ts"

/**
 * What a Pi session is for, which decides the context it gets at start: `root` is the default
 * session that carries the root rules in its system prompt and gets the status only; `specialist`
 * is a child the root launches, which gets the status and no root rules; `session` is any other Pi
 * session, which gets the core of the root rules and the status.
 */
export const PI_ROLES = ["root", "specialist", "session"] as const

/** One role of a Pi session: an entry of {@link PI_ROLES}. */
export type PiRole = (typeof PI_ROLES)[number]

/** The role of a session that is not given one: plain `pi` starts the HolyAgent root. */
export const DEFAULT_PI_ROLE: PiRole = "root"

/** The schema of a role, for decoding the value of the launch flag. */
export const PiRoleSchema = Schema.Literals(PI_ROLES)

const defaultFamily: PiFamily = "kimi-k3.1"

// Match the opening sections of the root system prompt, with no context or tools specific to
// the launch. Keep this order aligned with the Claude core (checked in the Pi context tests).
const coreSections = [
  "identity.md",
  "../shared/precedence.md",
  "../shared/writing.md",
  "delegating.md",
  "dispatch.md",
  "task-list.md",
]
const coreOf = (family: PiFamily): string =>
  coreSections.map((file) => rootSection(family, file)).join("\n\n")

/** The session reminder of each Pi family, with its citations stripped. */
export const PI_REMINDERS: Readonly<Record<PiFamily, string>> = {
  "kimi-k3.1": stripCitations(kimiReminder).trim(),
  "gpt-6": stripCitations(gptReminder).trim(),
  "gpt-6.2": stripCitations(gpt62Reminder).trim(),
  "minimax-m4": stripCitations(minimaxReminder).trim(),
  "glm-5.4": stripCitations(glmReminder).trim(),
}

/** The Kimi root’s core rules, with the package-root placeholder unfilled. */
export const PI_ROOT_CORE: string = coreOf(defaultFamily)

/** The Kimi reminder restated with a root or session role’s context. */
export const PI_SESSION_REMINDER: string = PI_REMINDERS[defaultFamily]

/**
 * The family’s core rules with its installed agent CLI command and paths filled in. The install
 * path is named once in each command, as a variable the command sets, because the context a session
 * starts with is held to {@link CONTEXT_BUDGET} and every character of a long path counts twice in
 * the plain form. `node` names the Node that runs the CLI when no Bun is found, and `bun` the full
 * path of a Bun that a shell would not find by its name (see {@link fillPackageRoot}).
 */
export const piRootCore = (
  piRoot: string,
  family: PiFamily = defaultFamily,
  node?: string,
  bun?: string,
): string => fillPackageRoot(coreOf(family), piRoot, undefined, { rootOnce: true, node, bun })

/**
 * What the CLI printed for a status or reconcile call, as the context builders read it: the decoded
 * fields of the TOON output.
 */
export type CommandOutput = Readonly<Record<string, unknown>>

/** A command's output that is not TOON, or not an object of fields. */
export class OutputUnreadable extends Data.TaggedError("OutputUnreadable")<{
  readonly command: string
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `the output of \`holyagent ${this.command}\` could not be read: ${this.reason}`
  }
}

const Fields = Schema.Record(Schema.String, Schema.Unknown)

/** Decodes the TOON on a command's stdout into its fields, or fails with OutputUnreadable. */
export const parseOutput = (
  command: string,
  text: string,
): Effect.Effect<CommandOutput, OutputUnreadable> =>
  Effect.try({
    try: (): unknown => decodeRecord(text),
    catch: (cause) => new OutputUnreadable({ command, reason: String(cause) }),
  }).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(Fields)),
    Effect.mapError((error) =>
      error instanceof OutputUnreadable
        ? error
        : new OutputUnreadable({ command, reason: error.message }),
    ),
  )

/** The state of a project that has a `.holyagent` folder, as `status` and `reconcile` print it. */
export interface ProjectState {
  readonly status: CommandOutput
  /** The `reconcile` result, read after a resume or a compaction only. */
  readonly reconcile?: CommandOutput
  /** The requirements of the Intent in use, read after a resume or a compaction only. */
  readonly requirements?: IntentRequirements
}

// The shared builder ends every context with the Claude reminder; the Pi reminder, or none for a
// specialist, takes its place. A text that does not end with it is returned as it is.
const withReminder = (text: string, replacement: string | undefined): string => {
  if (!text.endsWith(SESSION_REMINDER)) return text
  const head = text.slice(0, text.length - SESSION_REMINDER.length).trimEnd()
  return replacement === undefined ? head : `${head}\n\n${replacement}`
}

/**
 * The context a Pi session gets at its start or after a compaction, as the Claude `session-start`
 * hook builds it and within its character budget: the status, the Running rows of the reconcile
 * result and the requirements of the Intent in use when given, led by the core of the root rules
 * for a `session` role. A project with no state folder (`state` undefined) gets nothing, except
 * that a `session` role still gets the core, as the Claude hook gives it to a main thread that is
 * not the root, and that a root or `session` role in a project that holds only the `legacy` state
 * folders (the names `legacyFoldersWithState` finds) is told to run `migrate`. A `session` role
 * whose core leaves no room for the requirements within the budget gets the context without them. A
 * `specialist` gets no reminder, since the reminder restates root rules, and no legacy notice,
 * since the root converts the state. `piRoot` fills the core's placeholder. `runtime.node` names
 * the Node that runs the agent CLI in the core's commands when no Bun is found, and `runtime.bun`
 * the full path of a Bun that the model's shell would not find by its name.
 */
export const piContext = (
  role: PiRole,
  piRoot: string,
  state: ProjectState | undefined,
  family: PiFamily = defaultFamily,
  legacy: ReadonlyArray<string> = [],
  runtime: { readonly node?: string; readonly bun?: string } = {},
): string | undefined => {
  const core =
    role === "session" ? piRootCore(piRoot, family, runtime.node, runtime.bun) : undefined
  const closing = role === "specialist" ? undefined : PI_REMINDERS[family]
  if (state === undefined) {
    if (legacy.length > 0 && role !== "specialist")
      return withReminder(legacyContext(legacy, core), closing)
    return core === undefined ? undefined : withReminder(bareContext(core), closing)
  }
  // Sized against the reminder it ends with, so a family reminder longer than Claude's cannot push
  // the whole past the budget.
  const build = (requirements: IntentRequirements | undefined) =>
    sessionContext(
      state.status,
      core,
      state.reconcile,
      requirements,
      undefined,
      undefined,
      closing ?? "",
    )
  // A specialist never gets the requirements: they restate the root's work, whoever calls this.
  const requirements = role === "specialist" ? undefined : state.requirements
  const text = build(requirements)
  // A core that leaves no room for even the head of the requirements gets the context it would
  // have without them: the budget holds before the requirements do.
  return text.length > CONTEXT_BUDGET && requirements !== undefined ? build(undefined) : text
}
