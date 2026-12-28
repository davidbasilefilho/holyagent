import { followIntent, intentInUse, resolveIntent } from "@holyagent/core/api/context.ts"
import { requiresShip } from "@holyagent/core/api/intent.ts"
import { reconcileRows, statusFrom } from "@holyagent/core/api/status-views.ts"
import { wordsFor } from "@holyagent/core/domain/host.ts"
import {
  NOTICE_SHAPES,
  openIntentsNotice,
  otherOpenIntents,
} from "@holyagent/core/domain/reminder.ts"
import { dispatchedTask, inT3Thread, t3ChildThread } from "@holyagent/core/domain/t3.ts"
import { readText, writeFileAt } from "@holyagent/core/platform/index.ts"
import { setupNotice } from "@holyagent/core/setup/check.ts"
import { cloudRunNotice } from "@holyagent/core/setup/cloud-run.ts"
import { channelNotice, pluginChannel } from "@holyagent/core/setup/plugin-channel.ts"
import { cachePlace } from "@holyagent/core/setup/plugin-copy.ts"
import { Shell } from "@holyagent/core/setup/shell.ts"
import { saveReport } from "@holyagent/core/state/artifacts.ts"
import {
  isSessionId,
  markRulesDelivered,
  recordStartedVersion,
} from "@holyagent/core/state/delivery.ts"
import { io } from "@holyagent/core/state/files.ts"
import { stateDirectory } from "@holyagent/core/state/layout.ts"
import { legacyFoldersWithState } from "@holyagent/core/state/legacy.ts"
import { deadlineIn, HOOK_WAIT_MS } from "@holyagent/core/state/lock.ts"
import { endChild, readTouched, recordChild } from "@holyagent/core/state/reminders.ts"
import { readOpenState, readState, type Snapshot } from "@holyagent/core/state/store.ts"
import { stopReminder } from "@holyagent/core/state/sync.ts"
import { resolveState } from "@holyagent/core/state/tree.ts"
import { MessageRefused } from "@holyagent/core/vcs/errors.ts"
import { gitMaybe } from "@holyagent/core/vcs/git.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { cleanMessage, forbiddenPhrases } from "@holyagent/core/vcs/message.ts"
import { readSettings } from "@holyagent/core/vcs/settings.ts"
import { Clock, Effect, Option, Schema } from "effect"

import { hasStateFolder } from "../hooks/state-folder.ts"
import { sessionRecordNotice } from "../hooks/state-mode-notice.ts"
import { CLAUDE_T3_WORDS, t3Rules } from "../instructions/t3-code.ts"
import { setupGaps } from "../setup/gaps.ts"
import { scheduleNotice } from "../telemetry/notice.ts"
import { recordedLaunch, safeAgentId } from "./agent-launch.ts"
import { createdChild, endedChildren, isCreateSession, UNIDENTIFIED } from "./cloud-children.ts"
import { describeFailure } from "./errors.ts"
import { Payload } from "./hook-payload.ts"
import { putOnPath } from "./plugin-root.ts"
import { pushReply } from "./push-hook.ts"
import { isMainThread, rootCore, rootFileReadable, rootRulesReply } from "./root-rules-hook.ts"
import {
  bareContext,
  CLOUD_IDENTITY,
  CONTEXT_BUDGET,
  type IntentRequirements,
  legacyContext,
  sessionContext,
} from "./sessioncontext.ts"
import { cloudCheckoutNotice } from "./status.ts"
import { claudeSpecialistLead, threadTask } from "./t3-child.ts"
import { type Call, type Command, Verbatim } from "./types.ts"
import { BUNDLED_VERSION } from "./version.ts"
import { workflowReply } from "./workflow-hook.ts"

// The host reads a hook's stdout as JSON and treats exit 2 as a block, while any other failure
// lets the call through unless the hook asks to block on failure. So every failure here is exit 1
// with a line on stderr, and a hook that has nothing to say prints nothing and exits 0.

const NOTHING = new Verbatim("", "", 0)

/**
 * The line of a session start whose plugin is behind the marketplace Claude Code already fetched. A
 * plugin outside the cache has no channel, and nothing is asked over the network here: the doctor
 * asks.
 */
const pluginNotice = ({ env, cwd }: Pick<Call, "env" | "cwd">) => {
  const root = env.CLAUDE_PLUGIN_ROOT
  return cachePlace(root) === undefined
    ? Effect.succeed(undefined)
    : pluginChannel(env, { cwd, root, ask: false }).pipe(
        Effect.map(channelNotice),
        Effect.provide(Shell.live(env)),
      )
}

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
      Effect.catch((error) => {
        const { tag, message } = describeFailure(error)
        return Effect.succeed(new Verbatim("", `holyagent hook ${name}: ${message}\n`, 1, tag))
      }),
    ),
})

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

/**
 * The agent id of an Agent launch: `agentId` of the tool response, which a background launch
 * (`status: "async_launched"`) and a finished one (`status: "completed"`) both carry.
 */
const launchedAgent = (response: unknown): string | undefined =>
  safeAgentId(
    typeof response === "object" && response !== null && "agentId" in response
      ? response.agentId
      : undefined,
  )

const postToolUse = (additionalContext: string) =>
  output({ hookEventName: "PostToolUse", additionalContext })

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

/** The rules a session inside T3 Code gets on top of the root's (`instructions/t3-code.md`). */
const T3_RULES = t3Rules(CLAUDE_T3_WORDS)

/** The end of the id T3 Code's `delegate_task` has as a tool, whatever its server is called. */
const DELEGATE_TOOL = /__delegate_task$/

const Delegated = Schema.fromJsonString(
  Schema.Struct({
    childThreadId: Schema.String,
    model: Schema.optionalKey(Schema.Unknown),
    options: Schema.optionalKey(Schema.Unknown),
  }),
)

const Effort = Schema.Array(Schema.Struct({ id: Schema.String, value: Schema.Unknown }))

/**
 * What `delegate_task` says of the thread it opened: its id, and the model and the effort it runs
 * with, which each provider names in its own way. The tool answers with JSON as text.
 */
const delegated = (response: unknown) => {
  const found = Option.getOrUndefined(Schema.decodeUnknownOption(Delegated)(response))
  const options = Option.getOrElse(Schema.decodeUnknownOption(Effort)(found?.options), () => [])
  return {
    agentId: safeAgentId(found?.childThreadId),
    model: found?.model,
    effort: options.find(({ id }) => ["effort", "reasoningEffort", "thought_level"].includes(id))
      ?.value,
  }
}

/** The `hook` commands the plugin's hooks call. */
export const HOOK_COMMANDS: ReadonlyArray<Command> = [
  hook(
    "session-start",
    "SessionStart: add the status of the open Intents as context, with the last activity of the open Intents of other sessions (their objectives are in the status), the reconcile result and the requirements of the Intent in use after a resume or compaction (and, when the holyagent agent is not the main thread, the line that makes the main thread read the whole root agent file in one call, with the core root rules only when that file cannot be read, and the closing block of rules the root agent file also holds; the root gets neither), the rules for working in T3 Code when it started the session (`CLAUDE_CODE_ENTRYPOINT=t3-code`), in a claude.ai cloud session, `CLAUDE_CODE_REMOTE=true`, the steps that set the commit author to the user, and one line when the primary checkout is on a detached HEAD or on a branch other than the one it started on; one line that tells the root setup is incomplete and to load the holyagent:setup skill before the user's task, when ctx7 or a required settings key is missing, in the user settings and in the project and local settings of the session's folder (in a claude.ai cloud session the line names the environment's setup script, and gains one sentence when no compaction window is set, since the session then compacts at the model's default window; nothing otherwise, nothing installed or written); in a claude.ai cloud session one line about the environment's setup run, which the script's `|| true` would otherwise hide: its failed steps and the skill to load, or that no run is on record, or that the release channel is not chosen; one line when the installed plugin is behind the marketplace Claude Code last fetched, with how to update it; one more line of the same kind while the telemetry choice is not saved (neither `telemetry.enable` in the user config nor `HOLYAGENT_TELEMETRY=off`), which in a cloud session says the answers are saved on the line of the environment's setup script; one more line while no layer has chosen the project's state mode and the project holds no Intent, which asks for the holyagent:state-mode skill and an Intent before the work's first commit, push, pull request or deploy and is absent once a mode is chosen or an Intent exists; one more when the clone knows a state branch on origin and holds no Intent, which says how to bring its Intents in; in `branch` mode, one line when the clone holds no Intent and has not fetched the state branch, which names `state sync`; after a resume or a compaction with no Intent in use, one line that asks for the Intent if the work has a commit, push, pull request or deploy; for a project with no .holyagent and a .holyclaude or .holycodex folder that holds state to convert, a notice naming the folder and `holyagent-cli migrate`, with the same rules; for a project with none of the three, the takeover line and the reminder when the holyagent agent is not the main thread, otherwise nothing; it also puts `holyagent-cli` and `holyagent` on the PATH of the session's shell commands (`CLAUDE_ENV_FILE`) and records the copy of the plugin the session runs, for the root-rules hook to compare with the installed one, and adds nothing for that",
    (payload, call) => {
      // How the commit author is set matters only where git's committer is the platform's.
      const cloud = inCloudSession(call.env) ? CLOUD_IDENTITY : undefined
      const start = (core: string | undefined, rootReadable: boolean) =>
        Effect.gen(function* () {
          // Reads files and looks commands up; it installs and writes nothing (`holyagent setup` does).
          // One in-process detector finds the missing items and the open questions; the one line
          // names them, and the setup skill's `setup status` says what is known about each.
          const incomplete = yield* setupNotice(
            call.env,
            call.cwd,
            yield* setupGaps(call.env, call.cwd),
          )
          const notices = [
            incomplete,
            yield* cloudRunNotice(call.env, incomplete),
            yield* pluginNotice(call),
            yield* scheduleNotice(call.env),
            yield* cloudCheckoutNotice(call),
            // Last, so the T3 Code rules never stand between two lines the root must act on, and left
            // out where the core rules take the room, since a longer context is cut by the host.
            inT3Thread("claude", call.env) && (core === undefined || rootReadable)
              ? T3_RULES
              : undefined,
          ]
          const resumed = RESUMED.has(payload.source)
          // The lines about the record show only with no Intent in use. Reading the state mode spawns
          // git, so each path below asks for them only once one can show.
          const record = (empty: boolean) =>
            sessionRecordNotice(call.cwd, call.env, { empty, resumed })
          const joined = (extra?: string) =>
            [...notices, extra].filter((text) => text !== undefined).join("\n\n") || undefined
          if (!(yield* hasStateFolder(call.directory))) {
            const found = yield* legacyFoldersWithState(call.root)
            // Nothing to show or convert: a main thread that lacks the root rules gets them, and an
            // incomplete setup is the only other thing worth saying.
            if (found.length === 0) {
              const notice = joined(yield* record(true))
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
              additionalContext: legacyContext(found, core, cloud, joined()),
            })
          }
          // One read of the state serves the status, the reconcile result, the requirements and the
          // notice of other sessions' Intents.
          const snapshot = yield* readOpenState(call.directory)
          yield* followIntent(call.directory, snapshot)
          // A project with only closed Intents has already begun, so its missing state mode is not
          // named. The full read comes only when no Intent is open.
          const empty =
            snapshot.project.intents.length === 0 &&
            (yield* readState(call.directory).pipe(
              Effect.map((all) => all.project.intents.length === 0),
              Effect.orElseSucceed(() => false),
            ))
          const inUse = intentInUse(snapshot)
          const notice = joined(
            inUse === undefined && (empty || resumed) ? yield* record(empty) : undefined,
          )
          const touched = isSessionId(payload.session_id)
            ? yield* readTouched(call.directory, payload.session_id).pipe(
                Effect.orElseSucceed(() => ({ intents: [] as ReadonlyArray<string> })),
              )
            : { intents: [] as ReadonlyArray<string> }
          const used = new Set([inUse?.id, ...touched.intents].filter((id) => id !== undefined))
          const others = otherOpenIntents(snapshot.project, snapshot.links, used)
          // The current time lets the notice mark an Intent idle for seven days or more as stale.
          const now = new Date(yield* Clock.currentTimeMillis).toISOString()
          const reconcile = resumed
            ? reconcileRows(snapshot.project.assignments, wordsFor("claude", call.env))
            : undefined
          const requirements = resumed ? yield* requirementsFrom(snapshot) : undefined
          // A config file that cannot be read must not stop the session context: nothing is marked.
          const requireShip = yield* requiresShip(call.env, call.root)
          const build = (listed: string | undefined) =>
            sessionContext(
              statusFrom(snapshot, { requireShip }),
              core,
              reconcile,
              requirements,
              cloud,
              [notice, listed].filter((text) => text !== undefined).join("\n\n") || undefined,
            )
          // The notice is narrowed, then dropped, before the context passes the budget: the status
          // gives way to the notice's counts first, never the notice to the status.
          const additionalContext =
            NOTICE_SHAPES.map((shape) =>
              build(openIntentsNotice(others, shape, now, requireShip)),
            ).find((text) => text.length <= CONTEXT_BUDGET) ?? build(undefined)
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
      // The copy of the plugin this session runs, by its folder in the cache, for the first prompt
      // after an update to compare with the installed one (see `root-rules`). Best effort and first,
      // so a failure of the rest of the hook cannot skip it and a marker that cannot be written
      // costs only the notice.
      const recordStarted = isSessionId(payload.session_id)
        ? recordStartedVersion(
            payload.session_id,
            cachePlace(call.env.CLAUDE_PLUGIN_ROOT)?.folder ?? BUNDLED_VERSION,
          ).pipe(Effect.ignore)
        : Effect.void
      const started = recordStarted.pipe(Effect.andThen(putOnPath(call.env).pipe(Effect.ignore)))
      // A thread `delegate_task` opened learns from its first prompt whether it is a specialist (see
      // `root-rules`), so its start says nothing; one that lost its context is told again.
      const child = t3ChildThread(call.env) !== undefined
      const folder = call.env.CLAUDE_PLUGIN_ROOT
      if (child && !RESUMED.has(payload.source)) return started.pipe(Effect.as(NOTHING))
      // A main thread that is not the root is sent to the root file by the takeover line, and that
      // file opens with the core, so the core is added only where the file cannot be read.
      return Effect.gen(function* () {
        yield* started
        const task = child ? yield* threadTask(call.env) : undefined
        if (task !== undefined && folder !== undefined)
          return output({
            hookEventName: "SessionStart",
            additionalContext: claudeSpecialistLead(task, folder),
          })
        const readable = yield* rootFileReadable(call.env)
        return yield* start(rootCore(payload, call.env, !readable), readable)
      })
    },
  ),
  hook(
    "root-rules",
    "UserPromptSubmit, and PreToolUse in a claude.ai cloud session (`CLAUDE_CODE_REMOTE=true`) and in a thread T3 Code's delegate_task opened: on the first event of a main thread that is not the root and has not been given the rules (its SessionStart output never came, or came late), add the core root rules with the takeover line as context, once per session; on a UserPromptSubmit of any main thread, the root included, one line when another copy of the plugin is installed than the one the session started with (Claude Code marked that one as replaced in the plugin cache), saying the session still follows the old instructions and a restart loads the new ones, once per update, and one line with the time and how long ago the last reply was when the prompt comes five minutes or more after it; nothing for later events, a subagent, a PreToolUse outside a cloud session, a payload with no usable session id or a root with neither line to add; in a thread delegate_task opened, the line that makes it the specialist its prompt was dispatched to, and from then on a denial of the tools a specialist has no use for (launching agents, asking the user, and editing for one that only reads), or the rules for working in T3 Code when the prompt was no dispatched one",
    (payload, call) =>
      rootRulesReply(payload, call.env).pipe(
        Effect.map((stdout) => (stdout === "" ? NOTHING : new Verbatim(stdout, "", 0))),
      ),
    true,
  ),
  hook(
    "push-check",
    "PreToolUse for a shell command that runs `git push`: when the branch has an open pull request on GitHub with labels, set to merge by itself or with a comment of another person of the project, a denial that lists them, once per session for the same facts, so that the agent reads who has the pull request in hand before it sends anything and the same push then goes through; nothing for any other command, without such a pull request, or when `gh` does not answer within 8 seconds",
    (payload, call) =>
      pushReply(payload, call).pipe(
        Effect.map((stdout) => (stdout === "" ? NOTHING : new Verbatim(stdout, "", 0))),
      ),
    true,
  ),
  hook(
    "agent-launch",
    "PostToolUse for Agent and T3 Code's delegate_task: when the prompt came from assignment dispatch, record the launched agent (assignment record <id> --agent <agentId>) with the base agent, model and effort it ran as, and say so, adding that no reason is recorded when the tier is above the one dispatch printed; on failure ask the root to record it; nothing for any other launch",
    (payload, call) => {
      const task = payload.tool_input?.task
      const launch = DELEGATE_TOOL.test(payload.tool_name ?? "")
        ? {
            prompt: task,
            type: typeof task === "string" ? dispatchedTask(task)?.agent : undefined,
            ...delegated(payload.tool_response),
          }
        : {
            prompt: payload.tool_name === "Agent" ? payload.tool_input?.prompt : undefined,
            type: payload.tool_input?.subagent_type,
            effort: payload.tool_input?.effort,
            host: "claude" as const,
            agentId: launchedAgent(payload.tool_response),
          }
      return recordedLaunch({ ...launch, cwd: call.cwd, env: call.env }).pipe(
        Effect.map((text) => (text === undefined ? NOTHING : postToolUse(text))),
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
    "Stop: when the session is idle (background_tasks and session_crons present and empty, stop_hook_active false, and no child cloud session it created is still taken to be running) and an Assignment it dispatched or used is still Running and not snoozed, add a reminder that tells the root to check each agent and close the Assignment of one confirmed gone; open records that are not Running are left to the session-start status; when the user sent messages after the session last changed a record, a reminder to record what a later session needs from them, at most every 30 minutes; and, in `branch` mode, when the session used a record and records of the clone are on no branch of origin, a reminder to run `state sync`, at most every 30 minutes; at most one reminder per idle stop; nothing otherwise, and nothing when a field is absent or the state cannot be read; in a T3 Code thread that works as a specialist, save its last message as the report `assignment close --from-agent` reads, and add nothing",
    (payload, call) => {
      const report = payload.last_assistant_message
      if (t3ChildThread(call.env) !== undefined && isMainThread(payload))
        return threadTask(call.env).pipe(
          Effect.flatMap((task) =>
            task === undefined || typeof report !== "string"
              ? Effect.void
              : saveReport(task.folder ?? call.cwd, call.env, task.assignmentId, report),
          ),
          Effect.as(NOTHING),
        )
      const sessionId = payload.session_id
      if (!isIdleStop(payload) || !isSessionId(sessionId)) return Effect.succeed(NOTHING)
      // Nothing here may stop the session from ending: every failure reads as nothing to say.
      return Effect.gen(function* () {
        const tree = yield* resolveState(
          call.cwd,
          call.env,
          "peek",
          false,
          yield* deadlineIn(HOOK_WAIT_MS),
        )
        if (!(yield* hasStateFolder(tree.directory))) return NOTHING
        const text = yield* stopReminder(
          tree,
          call.env,
          sessionId,
          REMINDER_GAP_MS,
          typeof payload.transcript_path === "string" ? payload.transcript_path : undefined,
        )
        return text === undefined
          ? NOTHING
          : output({ hookEventName: "Stop", additionalContext: text })
      }).pipe(Effect.catchCause(() => Effect.succeed(NOTHING)))
    },
    true,
  ),
  {
    path: ["hook", "commit-msg"],
    usage: "hook commit-msg <message-file>",
    summary:
      "Git commit-msg hook: remove agent attribution from the message file and refuse a message that talks about the user or the agent; install it as .git/hooks/commit-msg or a commit-msg job of a hook manager",
    notes: [
      "git passes the path of the message file as the only argument, and a non-zero exit stops the commit",
      "the phrases are the ones `vcs commit` checks; words the project uses itself go in vcs.allowWords, of .holyagent/config.json for everybody or of the user's own settings for this machine",
    ],
    flags: {},
    positionals: 1,
    state: "peek",
    run: (call) =>
      Effect.gen(function* () {
        const file = call.args.positionals[0] ?? ""
        const text = yield* io(file, () => readText(file))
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
            writeFileAt(file, below === "" ? `${cleaned}\n` : `${cleaned}\n\n${cleanedBelow}\n`),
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
