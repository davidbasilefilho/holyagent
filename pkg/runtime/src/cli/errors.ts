import { Usage } from "@holyagent/core/api/usage.ts"
import { CLAUDE_WORDS, type HostWords } from "@holyagent/core/domain/host.ts"
import { VCS_HINTS, VCS_REFUSED_ERRORS } from "@holyagent/core/vcs/errors.ts"
import { Data } from "effect"

/** The command line does not match the command's usage. */
export { Usage }

/** A command that reads stdin found a terminal or nothing. */
export class StdinMissing extends Data.TaggedError("StdinMissing")<{
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `This command needs input on stdin: ${this.reason}`
  }
}

/** The Agent result named no agent id that could be recorded. */
export class AgentIdMissing extends Data.TaggedError("AgentIdMissing")<Record<never, never>> {
  /** The description shown to the user. */
  override get message() {
    return "The tool response has no usable agent id"
  }
}

/** A launch cannot be recorded because the project has no state folder. */
export class StateFolderMissing extends Data.TaggedError("StateFolderMissing")<
  Record<never, never>
> {
  /** The description shown to the user. */
  override get message() {
    return "This project has no .holyagent folder"
  }
}

/** The agent that was launched is not the one the Assignment was dispatched to. */
export class AgentMismatch extends Data.TaggedError("AgentMismatch")<{
  readonly expected: string
  readonly launched: string | undefined
}> {
  /** The description shown to the user. */
  override get message() {
    return `The Assignment was dispatched to ${this.expected}, but ${this.launched ?? "no agent type"} was launched`
  }
}

/** The exit codes of a failed command. */
export const EXIT = { usage: 2, refused: 3, state: 4 } as const

const USAGE_ERRORS = new Set([
  "Usage",
  "StdinMissing",
  "NoActiveIntent",
  "NoReopenTarget",
  "InvalidDraft",
  "InvalidPath",
  "MissingOwnership",
  "PersonalFact",
  "UnknownRecord",
  "UnknownCriterion",
  "AdditionWithoutWhy",
  "ShipRequired",
  "VersionRefused",
  "UnknownHillclimb",
])

const REFUSED_ERRORS = new Set([
  "DuplicateRecord",
  "StaleRevision",
  "IntentClosed",
  "IntentHasOpenWork",
  "InvalidTransition",
  "DirectStartRefused",
  "OwnershipConflict",
  "OverBudget",
  "DependencyNotAccepted",
  "InsufficientAcceptance",
  "CriterionLocked",
  "CriteriaChangeNotMaterial",
  "BaselineAlreadyRecorded",
  "NoGoalCriteria",
  "FinishedPartWaits",
  "SpecialistMismatch",
  "SpecialistNotRecorded",
  "MigrationRefused",
  "NothingToMigrate",
  "StateModeRefused",
  "StateConfigReadOnly",
  "StateSyncRefused",
  "Unauthorized",
  "SettingRefused",
  "HillclimbPending",
  "HillclimbSkillRefused",
  "CouncilRefused",
  ...VCS_REFUSED_ERRORS,
])

const insufficientAcceptanceHint = (words: HostWords, id: string) =>
  `Nothing was recorded. Get the missing support for the report, then run \`holyagent-cli assignment close ${id} --outcome success --report-file <path> --accept <rationale>\` with the corrected report. For a succeeded, unaccepted Assignment, run \`holyagent-cli assignment accept ${id} --rationale <text> --report-file <path>\`.${words.workflowTool === undefined ? "" : " For a workflow agent, draft a follow-up with followUpOf."}`

const HINTS: Readonly<Record<string, string>> = {
  StdinMissing:
    "Give the input as --input '<json>' or pipe it in, for example: echo '...' | holyagent <command>; see --help.",
  NoActiveIntent:
    "Pick one with `holyagent-cli intent use <id>`, or start one with `holyagent-cli intent create`.",
  InvalidDraft:
    "Send JSON in the shape `holyagent <command> --help` shows; unknown fields are refused.",
  InvalidPath: "Use relative portable paths such as pkg/runtime/src.",
  MissingOwnership:
    "Give a writing role task an ownershipPaths entry or operationalResources entry.",
  PersonalFact:
    "Nothing was written. Change that text and run the command again; what only this machine needs to know goes into `holyagent-cli note add`.",
  UnknownRecord:
    "List ids with `holyagent-cli intent list` or `holyagent-cli assignment list --all`.",
  DuplicateRecord: "Retry the command; ids are generated.",
  StaleRevision:
    "Reread with `holyagent-cli intent show` and reassess the work at the live revision. Finished work that still holds is accepted with `holyagent-cli assignment accept <id> --carry-forward --rationale <why it holds>`, after a close without `--accept`. Work that has not started is closed with `holyagent-cli assignment close <id> --outcome stopped` and created again.",
  NoReopenTarget:
    "Name the one to reopen, with `holyagent-cli intent reopen <id>`; `holyagent-cli intent list` has the ids.",
  IntentClosed: "Reopen it with `holyagent-cli intent reopen <id>`, or use an open Intent.",
  IntentHasOpenWork:
    "Settle those Assignments, or close again with `--cancel <reason>` to cancel the Ready and Running ones.",
  InvalidTransition:
    "Check the state with `holyagent-cli assignment show <id>` and use the command that fits it.",
  DirectStartRefused:
    "Dispatch it to a specialist with `holyagent-cli assignment dispatch <id>`; direct work is for the root's own writing.",
  OwnershipConflict: "Wait for the Running writer to close, or narrow the ownership paths.",
  OverBudget:
    "The Assignment is still Ready. Wait for what the message names, then dispatch it again; a session on any machine can resume it.",
  DependencyNotAccepted:
    "Close and accept the dependency first (`holyagent-cli assignment accept <id>`), then dispatch.",
  UnknownCriterion:
    "List the goal criterion ids with `holyagent-cli intent show`; an Intent without a goal holds none.",
  AdditionWithoutWhy:
    "Say why the addition is there: checkable (the user's words imply a check) or guardrail (it guards against harm).",
  ShipRequired:
    "Pass --ship <release version|future|whenever> (ship in the JSON input), asking the user which when it is not clear; this project sets intents.requireShip, and the setting can be turned off in .holyagent/config.json.",
  VersionRefused: "Nothing was written. In JSON input the field is ship.",
  FinishedPartWaits: "Nothing was written. In JSON input the flag is personInsists: true.",
  CriterionLocked:
    "Run the same `holyagent-cli intent update` again with --material; it moves the revision, and clears the baseline when the text or kind of a criterion changes.",
  CriteriaChangeNotMaterial:
    "Run the same `holyagent-cli intent update` again with --material; it moves the revision, and clears the baseline when the text or kind of a criterion changes.",
  BaselineAlreadyRecorded:
    "Keep the recorded baseline, or change the criteria materially first (`holyagent-cli intent update --material`) to record a new one.",
  NoGoalCriteria:
    "Give the Intent goal criteria first, with `holyagent-cli intent update --criterion <text> --material`.",
  SpecialistMismatch: "Record the agent that was actually launched, or dispatch again.",
  SpecialistNotRecorded:
    "Run `holyagent-cli assignment record <id> --agent <agentId>` first, or close with another outcome.",
  MigrationRefused:
    "Run `holyagent-cli migrate --dry-run` to see everything that blocks it. Settle a Running legacy Assignment with the legacy tool first; the command never overwrites an existing .holyagent record.",
  NothingToMigrate:
    "Run it in a project that has a .holyclaude or .holycodex folder with state in it, or check that you are in the project root.",
  MigrationUnverified:
    "The records were written but do not load back: delete the files this run wrote (git status lists them), fix the cause the message names and run `holyagent-cli migrate --dry-run` again.",
  BrowserLaunchFailed:
    "Check the message: install uv (uvx) and a Chromium as `holyagent doctor` says, then restart the session; run `holyagent doctor` to see what the headless browser-use form needs.",
  StateModeRefused:
    "Nothing was moved or changed. Settle what the message names, then run the command again. A user-wide write needs an origin; without one, add --scope clone.",
  StateConfigReadOnly:
    "The git config that would hold the choice cannot be written (a sandbox can make .git/config read-only). Choose local, which needs no record and is what a project with no recorded mode gets; for work or branch, make the git config writable or set vcs.stateMode in .holyagent/config.json on the default branch through a PR.",
  UnknownHillclimb: "List the saved hillclimbs with `holyagent-cli hillclimb list`.",
  HillclimbPending:
    "Show it with `holyagent-cli hillclimb show <name>`, ask the user, then approve it with `holyagent-cli hillclimb approve <name> --user-answer <what they answered>`.",
  HillclimbSkillRefused:
    "Move the file aside, or pass --force to replace a generated skill that was edited by hand; change what a hillclimb says in its definition and save it again.",
  CouncilRefused:
    "Nothing was launched or recorded. Fix what the message names, then run the command again: the council is on only when the user's own config says so (council.enable), members are listed in council.members, and `holyagent doctor` says which members can take part and why a skipped one cannot.",
  CodexCloudExportFailure:
    "Check the output path and run `holyagent-cli setup codex cloud --help`.",
  CodexCloudProfileFailure:
    "Keep the selected startup profile and review the native Codex setup diagnostic. Setup does not install or update the managed CLI.",
  StateSyncRefused:
    "Nothing was forced or lost. Fix what the message names (resolve the conflict by hand in the state worktree, commit or discard the changes it lists, or have the remote accept the push), then run `holyagent-cli state sync` again.",
  StateLocked: "Another process holds the state lock; retry in a moment.",
  Unauthorized: "Use the operation only through a host that grants the required authority.",
  StateIo:
    "Check the path, permissions and Git state named in the error. Resolve any branch name conflict and retry.",
  CorruptRecord: "Fix or delete the file the message names, or restore it from version control.",
  ConfigInvalid:
    "Fix the field the message names in that config.json (the keys and values are listed in docs/guide/settings.md), or delete the file to use the defaults.",
  ...VCS_HINTS,
}

const hasHint = (error: unknown): error is { readonly hint: string } =>
  typeof error === "object" && error !== null && "hint" in error && typeof error.hint === "string"

/** What the caller prints for a failed command: the tag, message, hint and exit code. */
export interface Failure {
  readonly tag: string
  readonly message: string
  readonly hint: string
  readonly code: number
}

/** Renders terminal controls visibly while keeping line breaks and tabs. */
export const plainText = (text: string): string => {
  let result = ""
  for (const character of text) {
    const code = character.charCodeAt(0)
    result +=
      (code < 32 && code !== 9 && code !== 10) || (code >= 127 && code <= 159)
        ? `\\u${code.toString(16).padStart(4, "0")}`
        : character
  }
  return result
}

/**
 * Describes any failure of a command. Anything that is not a known error exits as a state error.
 * The hints that name a host's tools use its `words` (Claude's by default).
 */
export const describeFailure = (error: unknown, words: HostWords = CLAUDE_WORDS): Failure => {
  const tag =
    typeof error === "object" && error !== null && "_tag" in error ? String(error._tag) : "Defect"
  const message = (
    typeof error === "object" && error !== null && "message" in error
      ? String(error.message)
      : String(error)
  )
    .replace(/\s+/g, " ")
    .trim()
  return {
    tag,
    message: plainText(message),
    hint: plainText(
      error instanceof Usage || (tag === "SettingRefused" && hasHint(error))
        ? error.hint
        : tag === "InsufficientAcceptance"
          ? insufficientAcceptanceHint(
              words,
              typeof error === "object" && error !== null && "id" in error
                ? String(error.id)
                : "<id>",
            )
          : (HINTS[tag] ?? "Run `holyagent --help` for the commands."),
    ),
    code: USAGE_ERRORS.has(tag) ? EXIT.usage : REFUSED_ERRORS.has(tag) ? EXIT.refused : EXIT.state,
  }
}
