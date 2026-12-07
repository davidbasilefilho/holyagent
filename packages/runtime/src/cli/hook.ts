import {
  NOTICE_SHAPES,
  openIntentsNotice,
  otherOpenIntents,
} from "@holyagent/core/domain/reminder.ts"
import { idleReminder } from "@holyagent/core/state/idle-reminder.ts"
import { endChild, readTouched, recordChild } from "@holyagent/core/state/reminders.ts"
import { Clock, Effect, Schema } from "effect"

import { InvalidTransition } from "../domain/errors.ts"
import { CLAUDE_WORDS } from "../domain/host.ts"
import { hasStateFolder } from "../hooks/state-folder.ts"
import { ROOT_CORE } from "../instructions/claude-5.5/root-core.ts"
import stateChanges from "../instructions/claude-5.5/specialist/state-changes.md" with { type: "text" }
import { setupNotice } from "../setup/check.ts"
import { claimRulesDelivery, isSessionId, markRulesDelivered } from "../state/delivery.ts"
import { io } from "../state/files.ts"
import { writeLaunchNote } from "../state/launches.ts"
import { stateDirectory } from "../state/layout.ts"
import { legacyFoldersWithState } from "../state/legacy.ts"
import { deadlineIn, HOOK_WAIT_MS } from "../state/lock.ts"
import { readOpenState, type Snapshot } from "../state/store.ts"
import { resolveState } from "../state/tree.ts"
import { MessageRefused } from "../vcs/errors.ts"
import { gitMaybe } from "../vcs/git.ts"
import { inCloudSession } from "../vcs/identity.ts"
import { cleanMessage, forbiddenPhrases } from "../vcs/message.ts"
import { readSettings } from "../vcs/settings.ts"
import { launchTransition } from "./assignment.ts"
import { createdChild, endedChildren, isCreateSession, UNIDENTIFIED } from "./cloud-children.ts"
import { AgentIdMissing, describeFailure, StateFolderMissing } from "./errors.ts"
import { Payload } from "./hook-payload.ts"
import { intentInUse, resolveIntent } from "./intent.ts"
import { dispatchedAssignment } from "./report.ts"
import {
  bareContext,
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  type IntentRequirements,
  legacyContext,
  ROOT_TAKEOVER,
  sessionContext,
} from "./sessioncontext.ts"
import { reconcileRows, statusFrom } from "./status-views.ts"
import { cloudCheckoutNotice } from "./status.ts"
import { type Call, type Command, Verbatim } from "./types.ts"
import { workflowReply } from "./workflow-hook.ts"

// The host reads a hook's stdout as JSON and treats exit 2 as a block, while any other failure
// lets the call through unless the hook asks to block on failure. So every failure here is exit 1
// with a line on stderr, and a hook that has nothing to say prints nothing and exits 0.

const NOTHING = new Verbatim("", "", 0)

const output = (hookSpecificOutput: Readonly<Record<string, unknown>>) =>
  new Verbatim(`${JSON.stringify({ hookSpecificOutput })}\n`, "", 0)

/**
 * Runs a hook: a failure becomes one stderr line and exit 1, a notice that authorizes nothing. A
 * `stateless` hook never looks for the state root, so a git failure cannot stop it; `agent-launch`
 * finds the root itself, inside its own failure handling, to report a git failure as context.
 */
const hook = (
  name: string,
  summary: string,
  run: (payload: typeof Payload.Type, call: Call) => Effect.Effect<Verbatim, unknown>,
  stateless?: true,
): Command => ({
  path: ["hook", name],
  usage: `hook ${name}`,
  summary,
  hosts: ["claude"],
  input: "the host's hook payload as JSON",
  output: "the JSON the host reads, or nothing; exit 1 with a stderr line on failure",
  flags: {},
  positionals: 0,
  ...(stateless === undefined ? {} : { stateless }),
  run: (call) =>
    call.text.pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(Schema.fromJsonString(Payload))),
      Effect.flatMap((payload) => run(payload, call)),
      Effect.catch((error) =>
        Effect.succeed(
          new Verbatim("", `holyagent hook ${name}: ${describeFailure(error).message}\n`, 1),
        ),
      ),
    ),
})

/** The agent types of the root: the plugin's `agent` setting applied, with or without namespace. */
const ROOT_AGENTS: ReadonlySet<string | undefined> = new Set(["holyagent", "holyagent:holyagent"])

/** The SessionStart sources after which pending notices are lost and the Running rows need a check. */
export const RESUMED: ReadonlySet<string | undefined> = new Set(["resume", "compact"])

/**
 * The requirements of the Intent in use, as `intent show` resolves it, for a session that lost
 * them; nothing when no Intent is in use.
 */
export const requirementsOf = (
  directory: string,
): Effect.Effect<IntentRequirements | undefined, unknown> =>
  readOpenState(directory).pipe(Effect.flatMap(requirementsFrom))

/** The requirements of the Intent in use in a snapshot already read; see {@link requirementsOf}. */
const requirementsFrom = (
  snapshot: Snapshot,
): Effect.Effect<IntentRequirements | undefined, unknown> =>
  resolveIntent(snapshot).pipe(
    Effect.map(({ id, revision, requirements }) => ({ id, revision, requirements })),
    Effect.catchTag("NoActiveIntent", () => Effect.succeed(undefined)),
  )

/** Ids the host makes are short words; anything else is not echoed into a command to run. */
const SAFE_ID = /^[\w.:-]{1,80}$/

/**
 * The agent id of an Agent launch: `agentId` of the tool response, which a background launch
 * (`status: "async_launched"`) and a finished one (`status: "completed"`) both carry.
 */
const launchedAgent = (response: unknown): string | undefined => {
  const agentId =
    typeof response === "object" && response !== null && "agentId" in response
      ? response.agentId
      : undefined
  return typeof agentId === "string" && SAFE_ID.test(agentId) ? agentId : undefined
}

/**
 * What the root does about a launch the hook could not record, for the failures where recording by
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

const postToolUse = (additionalContext: string) =>
  output({ hookEventName: "PostToolUse", additionalContext })

/**
 * The version-control rules of the specialist text, which a SubagentStart hook adds to the context
 * of every holyagent specialist at its start; the text is the specialist section itself, so the
 * rule has one owner.
 */
const SPECIALIST_RULES: string = stateChanges.trim()

/** The agent types of the plugin's specialists: namespaced by the plugin, the root excepted. */
const isSpecialist = (type: string | undefined): boolean =>
  type !== undefined && type.startsWith("holyagent:") && !ROOT_AGENTS.has(type)

/**
 * The value of a git setting from the repository's own files, not from a `-c` on the command line
 * (or `GIT_CONFIG_PARAMETERS`), which the caller of `git commit` could set to hide text.
 */
const fileSetting = (key: string) =>
  gitMaybe(["config", "--show-origin", "--get", key]).pipe(
    Effect.map((line) => {
      if (line === undefined) return undefined
      const [origin = "", ...value] = line.split("\t")
      return origin.startsWith("command line:") ? undefined : value.join("\t")
    }),
  )

/**
 * The text that starts a comment line in a commit message file: `core.commentString` or
 * `core.commentChar` of the repository's files, else `#` (`auto` too, which only picks another
 * character when the message already uses `#`).
 */
const commentPrefix = Effect.gen(function* () {
  const configured =
    (yield* fileSetting("core.commentString")) ?? (yield* fileSetting("core.commentChar"))
  return configured === undefined || configured === "" || configured === "auto" ? "#" : configured
})

/**
 * The takeover block and then the core of the root rules, with the CLI form of the plugin filled
 * in, for a main thread that is not the root; nothing for the root. The host fills in
 * `${CLAUDE_PLUGIN_ROOT}` in agent text only, and this text is context.
 */
const rootCore = (payload: typeof Payload.Type, call: Call): string | undefined =>
  ROOT_AGENTS.has(payload.agent_type)
    ? undefined
    : [ROOT_TAKEOVER, ROOT_CORE]
        .join("\n\n")
        .replaceAll(
          "${CLAUDE_PLUGIN_ROOT}",
          () => call.env.CLAUDE_PLUGIN_ROOT ?? "${CLAUDE_PLUGIN_ROOT}",
        )

/**
 * True for the main thread: the payload of a subagent carries an `agent_id`, and its `agent_type`
 * is a specialist of the plugin.
 */
const isMainThread = (payload: typeof Payload.Type): boolean =>
  payload.agent_id === undefined && !isSpecialist(payload.agent_type)

/**
 * How long after a reminder the same session gets none, whatever the host says about continuations:
 * the second guard behind `stop_hook_active`, so a host that misreports it cannot make the reminder
 * loop.
 */
const REMINDER_GAP_MS = 30_000

const isEmptyList = (value: unknown): boolean => Array.isArray(value) && value.length === 0

/**
 * True when a Stop payload shows the session is idle: the main thread stopped and both task lists
 * are present and empty, so no shell, subagent, monitor, workflow, teammate, cloud session, MCP
 * task or scheduled wakeup is left, and the stop does not end a turn that a stop hook started. A
 * field that is absent or has another shape means the host did not say, which reads as not idle.
 */
export const isIdleStop = (payload: typeof Payload.Type): boolean =>
  payload.hook_event_name === "Stop" &&
  payload.stop_hook_active === false &&
  isEmptyList(payload.background_tasks) &&
  isEmptyList(payload.session_crons) &&
  isMainThread(payload)

/** The `hook` commands the plugin's hooks call. */
export const HOOK_COMMANDS: ReadonlyArray<Command> = [
  hook(
    "session-start",
    "SessionStart: add the status of the open Intents as context, with the reconcile result and the requirements of the Intent in use after a resume or compaction (and the core root rules with a line that makes the main thread the root, when the holyagent agent is not the main thread, and in a claude.ai cloud session, `CLAUDE_CODE_REMOTE=true`, the steps that set the commit author to the user, and one line when the primary checkout is on a detached HEAD or on a branch other than the one it started on), always ending with a short block of the rules the core root rules leave out; one line that tells the root setup is incomplete and to load the holyagent:setup skill before the user's task, when ctx7 or a required settings key is missing, or the includeGitInstructions recommendation is unanswered, in the user settings and in the project and local settings of the session's folder (nothing otherwise, nothing in a cloud session, nothing installed or written); for a project with no .holyagent and a .holyclaude or .holycodex folder that holds state to convert, a notice naming the folder and `holyagent-cli migrate`, with the same rules; for a project with none of the three, the core root rules with that line and the reminder when the holyagent agent is not the main thread, otherwise nothing",
    (payload, call) => {
      const core = rootCore(payload, call)
      // How the commit author is set matters only where git's committer is the platform's.
      const cloud = inCloudSession(call.env) ? CLOUD_IDENTITY : undefined
      return Effect.gen(function* () {
        // Reads files and looks commands up; it installs and writes nothing (`holyagent setup` does).
        const notices = [yield* setupNotice(call.env, call.cwd), yield* cloudCheckoutNotice(call)]
        const notice = notices.filter((text) => text !== undefined).join("\n\n") || undefined
        if (!(yield* hasStateFolder(call.directory))) {
          const found = yield* legacyFoldersWithState(call.root)
          // Nothing to show or convert: a main thread that lacks the root rules gets them, and an
          // incomplete setup is the only other thing worth saying.
          if (found.length === 0) {
            if (core === undefined)
              return notice === undefined
                ? NOTHING
                : output({ hookEventName: "SessionStart", additionalContext: notice })
            return output({
              hookEventName: "SessionStart",
              additionalContext: bareContext(core, cloud, notice),
            })
          }
          return output({
            hookEventName: "SessionStart",
            additionalContext: legacyContext(found, core, cloud, notice),
          })
        }
        // One read of the state serves the status, the reconcile result, the requirements and the
        // notice of other sessions' Intents.
        const snapshot = yield* readOpenState(call.directory)
        const resumed = RESUMED.has(payload.source)
        const touched = isSessionId(payload.session_id)
          ? yield* readTouched(call.directory, payload.session_id).pipe(
              Effect.orElseSucceed(() => ({ intents: [] as ReadonlyArray<string> })),
            )
          : { intents: [] as ReadonlyArray<string> }
        const used = new Set(
          [intentInUse(snapshot), ...touched.intents].filter((id) => id !== undefined),
        )
        const others = otherOpenIntents(snapshot.project, snapshot.links, used)
        const reconcile = resumed
          ? reconcileRows(snapshot.project.assignments, CLAUDE_WORDS)
          : undefined
        const requirements = resumed ? yield* requirementsFrom(snapshot) : undefined
        const build = (listed: string | undefined) =>
          sessionContext(
            statusFrom(snapshot),
            core,
            reconcile,
            requirements,
            cloud,
            [notice, listed].filter((text) => text !== undefined).join("\n\n") || undefined,
          )
        // The notice is narrowed, then dropped, before the context passes the budget: the status
        // gives way to the notice's counts first, never the notice to the status.
        const additionalContext =
          NOTICE_SHAPES.map((shape) => build(openIntentsNotice(others, shape))).find(
            (text) => text.length <= CONTEXT_BUDGET,
          ) ?? build(undefined)
        return output({ hookEventName: "SessionStart", additionalContext })
      }).pipe(
        // A main thread that is not the root still gets the rules and is told what failed, since
        // exit 1 would leave it with nothing; the root has the rules in its prompt, so it keeps the
        // visible failure.
        core === undefined
          ? (effect) => effect
          : Effect.catch((error) =>
              Effect.succeed(
                output({
                  hookEventName: "SessionStart",
                  additionalContext: [
                    bareContext(core, cloud),
                    `holyagent: the project state could not be read (${describeFailure(error).tag}), so no status is shown. Run \`holyagent-cli status\` to see the error.`,
                  ].join("\n\n"),
                }),
              ),
            ),
        // Later events of the session skip the rules once this event has carried them; a marker
        // that cannot be written costs one more delivery, never the hook.
        Effect.tap(() =>
          core !== undefined && isSessionId(payload.session_id)
            ? markRulesDelivered(payload.session_id).pipe(Effect.ignore)
            : Effect.void,
        ),
      )
    },
  ),
  hook(
    "root-rules",
    "UserPromptSubmit, and PreToolUse in a claude.ai cloud session (`CLAUDE_CODE_REMOTE=true`): on the first event of a main thread that is not the root and has not been given the rules (its SessionStart output never came, or came late), add the core root rules with the takeover line as context, once per session; nothing for later events, the root, a subagent, a PreToolUse outside a cloud session or a payload with no usable session id",
    (payload, call) => {
      const core = rootCore(payload, call)
      const event = payload.hook_event_name
      const cloud = inCloudSession(call.env) ? CLOUD_IDENTITY : undefined
      if (
        core === undefined ||
        !(event === "UserPromptSubmit" || (event === "PreToolUse" && cloud !== undefined)) ||
        !isMainThread(payload) ||
        !isSessionId(payload.session_id)
      )
        return Effect.succeed(NOTHING)
      return claimRulesDelivery(payload.session_id).pipe(
        Effect.map((first) =>
          first
            ? output({ hookEventName: event, additionalContext: bareContext(core, cloud) })
            : NOTHING,
        ),
        // This can run on every tool call, so a marker folder that cannot be used (another account's,
        // a link, read-only or full) must not fail each call: the late delivery is skipped quietly.
        Effect.catch(() => Effect.succeed(NOTHING)),
      )
    },
    true,
  ),
  hook(
    "agent-launch",
    "PostToolUse for Agent: when the prompt came from assignment dispatch, record the launched agent (assignment record <id> --agent <agentId>) and say so; on failure ask the root to record it; nothing for any other launch",
    (payload, call) => {
      const prompt = payload.tool_name === "Agent" ? payload.tool_input?.prompt : undefined
      const id = typeof prompt === "string" ? dispatchedAssignment(prompt) : undefined
      if (id === undefined) return Effect.succeed(NOTHING)
      const agentId = launchedAgent(payload.tool_response)
      // Recording is bookkeeping and authorizes nothing, so any failure only hands the step back.
      return Effect.gen(function* () {
        if (agentId === undefined) return yield* new AgentIdMissing()
        // Peek: nothing is made and no lock is taken, since launches run in parallel and the host
        // ends the hook after ten seconds. The state worktree exists, as `assignment dispatch` made it.
        const { directory } = yield* resolveState(call.cwd, call.env, "peek", false)
        // The state folder is not made here: a project without one has no Assignment to record.
        if (!(yield* hasStateFolder(directory))) return yield* new StateFolderMissing()
        const type = payload.tool_input?.subagent_type
        // The checks of `assignment record` on a read of the state, then a note that every read
        // lays over the Assignment and the next state transition writes into its record.
        const { assignment } = yield* readOpenState(directory).pipe(
          Effect.flatMap((snapshot) =>
            launchTransition(snapshot, id, agentId, {
              type: typeof type === "string" ? type : undefined,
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
          model: specialist.model,
          effort: specialist.effort,
        })
        return postToolUse(`holyagent: recorded agent ${agentId} for ${id}.`)
      }).pipe(
        Effect.catch((error) => {
          const { tag } = describeFailure(error)
          const next =
            HAND_BACK[tag] ??
            `Run \`holyagent-cli assignment record ${id} --agent ${agentId ?? "<agentId>"}\` yourself.`
          return Effect.succeed(
            postToolUse(`holyagent: could not record the launch of ${id} (${tag}). ${next}`),
          )
        }),
      )
    },
    true,
  ),
  hook(
    "cloud-child",
    "PostToolUse for the host's cloud-session tools (create_session, archive_session, get_session, list_sessions): record each child cloud session the session creates as running, and forget one that was archived or that a result shows completed or failed, so the Stop reminder stays silent while a child works; nothing is said to the model, nothing for a session with no id or a project with no state folder, and every failure is silent",
    (payload, call) => {
      const tool = payload.tool_name
      const sessionId = payload.session_id
      if (tool === undefined || !isSessionId(sessionId)) return Effect.succeed(NOTHING)
      const create = isCreateSession(tool)
      const ended = create ? [] : endedChildren(tool, payload.tool_input, payload.tool_response)
      const child = create ? createdChild(payload.tool_response) : undefined
      if (child === undefined && ended.length === 0) return Effect.succeed(NOTHING)
      return Effect.gen(function* () {
        const { directory } = yield* resolveState(
          call.cwd,
          call.env,
          "peek",
          false,
          yield* deadlineIn(HOOK_WAIT_MS),
        )
        if (!(yield* hasStateFolder(directory))) return NOTHING
        if (child !== undefined) {
          // A child the result did not name still keeps the reminder quiet, under an id of its own.
          const name =
            child === UNIDENTIFIED
              ? `unidentified-${yield* Clock.currentTimeMillis}-${crypto.randomUUID().slice(0, 8)}`
              : child
          yield* recordChild(directory, sessionId, name)
        }
        yield* Effect.forEach(ended, (id) => endChild(directory, id), { discard: true })
        return NOTHING
      }).pipe(Effect.catchCause(() => Effect.succeed(NOTHING)))
    },
    true,
  ),
  hook(
    "stop-reminder",
    "Stop: when the session is idle (background_tasks and session_crons present and empty, stop_hook_active false, and no child cloud session it created is still taken to be running) and the Intents and Assignments it opened or used are still open, not snoozed and not parked, add a reminder that makes the root settle them or ask the user to snooze or park them; at most one reminder per idle stop; nothing otherwise, and nothing when a field is absent or the state cannot be read",
    (payload, call) => {
      const sessionId = payload.session_id
      if (!isIdleStop(payload) || !isSessionId(sessionId)) return Effect.succeed(NOTHING)
      // Nothing here may stop the session from ending: every failure reads as nothing to say.
      return Effect.gen(function* () {
        const { directory } = yield* resolveState(
          call.cwd,
          call.env,
          "peek",
          false,
          yield* deadlineIn(HOOK_WAIT_MS),
        )
        if (!(yield* hasStateFolder(directory))) return NOTHING
        const text = yield* idleReminder(directory, sessionId, REMINDER_GAP_MS)
        return text === undefined
          ? NOTHING
          : output({ hookEventName: "Stop", additionalContext: text })
      }).pipe(Effect.catchCause(() => Effect.succeed(NOTHING)))
    },
    true,
  ),
  hook(
    "subagent-start",
    "SubagentStart: add the version-control rules of the specialist text to the context of a holyagent specialist at its start; nothing for the root or any other agent",
    (payload) =>
      Effect.succeed(
        isSpecialist(payload.agent_type)
          ? output({ hookEventName: "SubagentStart", additionalContext: SPECIALIST_RULES })
          : NOTHING,
      ),
    true,
  ),
  {
    path: ["hook", "commit-msg"],
    usage: "hook commit-msg <message-file>",
    summary:
      "Git commit-msg hook: remove agent attribution from the message file and refuse a message that talks about the user or the agent; install it as .git/hooks/commit-msg or a commit-msg job of a hook manager",
    notes: [
      "git passes the path of the message file as the only argument, and a non-zero exit stops the commit",
      "the phrases are the ones `vcs commit` checks; a project lists words its domain uses in vcs.allowWords of .holyagent/config.json",
    ],
    flags: {},
    positionals: 1,
    state: "peek",
    run: (call) =>
      Effect.gen(function* () {
        const file = call.args.positionals[0] ?? ""
        const text = yield* io(file, () => Bun.file(file).text())
        const comment = yield* commentPrefix.pipe(Effect.provide(call.vcs))
        // `git commit -v` appends the staged diff after a scissors line; none of it is the message.
        const scissors = `${comment} ------------------------ >8 ------------------------`
        const lines = text.split("\n")
        const cut = lines.findIndex((line) => line.trimEnd() === scissors)
        const above = (cut === -1 ? lines : lines.slice(0, cut)).join("\n")
        const below = cut === -1 ? "" : lines.slice(cut).join("\n")
        const cleaned = cleanMessage(above)
        // Below the scissors line git itself keeps only a staged diff, but a message made by hand
        // keeps everything: agent attribution goes from there too, and the phrase check stays above.
        const cleanedBelow = below === "" ? "" : cleanMessage(below)
        const message = cleaned
          .split("\n")
          .filter((line) => !line.startsWith(comment))
          .join("\n")
        const phrases = forbiddenPhrases(
          message,
          (yield* readSettings([stateDirectory(call.root)], call.env)).allowWords,
        )
        if (phrases.length > 0) return yield* new MessageRefused({ phrases })
        if (cleaned !== above.trim() || cleanedBelow !== below.trim())
          yield* io(file, () =>
            Bun.write(file, below === "" ? `${cleaned}\n` : `${cleaned}\n\n${cleanedBelow}\n`),
          )
        return NOTHING
      }),
  },
  hook(
    "workflow",
    "PreToolUse for Workflow: allow an inline script whose every agent() call names one of this plugin's specialists by a string-literal agentType, with no script path, name or resume; say nothing otherwise",
    (payload) =>
      workflowReply(payload).pipe(
        Effect.map((stdout) => (stdout === "" ? NOTHING : new Verbatim(stdout, "", 0))),
      ),
    true,
  ),
]
