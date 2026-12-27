import { dirname, join } from "node:path"

import { t3ChildThread } from "@holyagent/core/domain/t3.ts"
import { fileExists, fileSize, readByteRange } from "@holyagent/core/platform/index.ts"
import {
  cachePlace,
  copyName,
  installedCopy,
  isCopyFolder,
  pluginCopy,
} from "@holyagent/core/setup/plugin-copy.ts"
import {
  claimRulesDelivery,
  isSessionId,
  readStartedVersion,
} from "@holyagent/core/state/delivery.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Clock, Effect, Option, Schema } from "effect"

import { pauseLine } from "../hooks/elapsed.ts"
import { versionChangeNotice } from "../hooks/version-notice.ts"
import { ROOT_CORE } from "../instructions/claude-5.6/root-core.ts"
import { CLAUDE_T3_WORDS, t3Rules } from "../instructions/t3-code.ts"
import type { Payload } from "./hook-payload.ts"
import { bareContext, CLOUD_IDENTITY, ROOT_TAKEOVER } from "./sessioncontext.ts"
import { claudeSpecialistLead, takeThreadTask, threadDenial, threadTask } from "./t3-child.ts"

/** The agent types of the root: the plugin's `agent` setting applied, with or without namespace. */
export const ROOT_AGENTS: ReadonlySet<string | undefined> = new Set([
  "holyagent",
  "holyagent:holyagent",
])

/** The agent types of the plugin's specialists: namespaced by the plugin, the root excepted. */
export const isSpecialist = (type: string | undefined): boolean =>
  type !== undefined && type.startsWith("holyagent:") && !ROOT_AGENTS.has(type)

/**
 * True for the main thread: the payload of a subagent carries an `agent_id`, and its `agent_type`
 * is a specialist of the plugin.
 */
export const isMainThread = (payload: typeof Payload.Type): boolean =>
  payload.agent_id === undefined && !isSpecialist(payload.agent_type)

/**
 * True when the root agent file the takeover line sends the thread to can be read: the plugin
 * folder is known and holds `agents/holyagent.md`. A failure reads as false, so the thread gets the
 * core of the root rules instead of a line that sends it to a file it cannot open.
 */
export const rootFileReadable = (
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<boolean> => {
  const root = env.CLAUDE_PLUGIN_ROOT
  if (root === undefined || root === "") return Effect.succeed(false)
  const file = join(root, "agents", "holyagent.md")
  return Effect.tryPromise(() => fileExists(file)).pipe(Effect.orElseSucceed(() => false))
}

/**
 * The takeover line for a main thread that is not the root, with the CLI form of the plugin filled
 * in; nothing for the root. With `withCore` the core of the root rules follows it: the late
 * `root-rules` hook and a session whose root file cannot be read need it, while a SessionStart that
 * can send the thread to the file leaves it out, since the file opens with the same core. The host
 * fills in `${CLAUDE_PLUGIN_ROOT}` in agent text only, and this text is context.
 */
export const rootCore = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
  withCore = true,
): string | undefined =>
  ROOT_AGENTS.has(payload.agent_type)
    ? undefined
    : [ROOT_TAKEOVER, ...(withCore ? [ROOT_CORE] : [])]
        .join("\n\n")
        .replaceAll(
          "${CLAUDE_PLUGIN_ROOT}",
          () => env.CLAUDE_PLUGIN_ROOT ?? "${CLAUDE_PLUGIN_ROOT}",
        )

const reply = (event: string, additionalContext: string): string =>
  `${JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext } })}\n`

/**
 * The line that tells a session its plugin was updated since it started, or undefined: the copy of
 * the plugin that is installed now (see {@link installedCopy}) is another one than the copy the
 * session started with (the folder `session-start` recorded, else the running one), and this
 * session has not been told of it yet. Two builds of one version are two copies, so the folders
 * compare and not the versions. It claims one marker per session and copy, through the same
 * exclusive create as the rules, so an update is announced once, even when prompts race. A few
 * small reads; no network and no git. Every failure reads as nothing to say.
 */
export const versionNoticeFor = (
  sessionId: string,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const root = env.CLAUDE_PLUGIN_ROOT
    const running = cachePlace(root)
    const installed = yield* installedCopy(root)
    if (root === undefined || running === undefined || installed === undefined) return undefined
    const recorded = yield* readStartedVersion(sessionId)
    const started = recorded !== undefined && isCopyFolder(recorded) ? recorded : running.folder
    if (installed.folder === started) return undefined
    const first = yield* claimRulesDelivery(`${sessionId}.update-${installed.folder}`)
    if (!first) return undefined
    const old = yield* pluginCopy(dirname(root), started)
    return `holyagent: ${versionChangeNotice(copyName(old), copyName(installed))} Tell the user this in one sentence.`
  }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * How much of the end of a transcript is read for the last reply. The reply ends a turn, so only a
 * few short lines follow it, and a long session costs no more than a short one.
 */
const TRANSCRIPT_TAIL = 256 * 1024

const Reply = Schema.fromJsonString(
  Schema.Struct({ type: Schema.Literal("assistant"), timestamp: Schema.String }),
)

/** When the last reply of a transcript was written, in milliseconds, or undefined with none. */
const lastReply = (tail: string): number | undefined => {
  for (const line of tail.split("\n").toReversed()) {
    if (!line.includes('"assistant"')) continue
    const entry = Option.getOrUndefined(Schema.decodeUnknownOption(Reply)(line))
    if (entry !== undefined) return Date.parse(entry.timestamp)
  }
  return undefined
}

/**
 * The line that says how long after the last reply this message came, when it was a while (see
 * {@link pauseLine}). Claude Code tells the model how long a slow call took, but not how long the
 * person was away. The time comes from the transcript the host names, so nothing is stored. Every
 * failure reads as nothing to say.
 */
export const pauseNoticeFor = (transcript: unknown): Effect.Effect<string | undefined> =>
  typeof transcript !== "string" || transcript === ""
    ? Effect.succeed(undefined)
    : Effect.gen(function* () {
        const size = yield* Effect.sync(() => fileSize(transcript))
        const bytes = yield* Effect.tryPromise(() =>
          readByteRange(transcript, Math.max(0, size - TRANSCRIPT_TAIL), size),
        )
        const line = pauseLine(
          lastReply(new TextDecoder().decode(bytes)),
          yield* Clock.currentTimeMillis,
        )
        return line === undefined ? undefined : `holyagent: ${line}`
      }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * {@link rootRulesReply} for a thread `delegate_task` opened. The prompt of a dispatched Assignment
 * makes it that specialist, and then each tool a specialist has no use for is denied, since T3 Code
 * starts the thread with every one. A thread opened with a request of another kind works as a root:
 * it gets what a root gets at its start with its first prompt, as only the prompt tells the two
 * apart.
 */
const threadReply = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string> =>
  Effect.gen(function* () {
    if (payload.hook_event_name === "PreToolUse") {
      const reason = yield* threadDenial(env, payload.tool_name)
      return reason === undefined
        ? ""
        : `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "deny",
              permissionDecisionReason: reason,
            },
          })}\n`
    }
    if (payload.hook_event_name !== "UserPromptSubmit") return ""
    const folder = env.CLAUDE_PLUGIN_ROOT
    const task = yield* takeThreadTask(env, payload.prompt)
    if (task !== undefined && folder !== undefined)
      return reply("UserPromptSubmit", claudeSpecialistLead(task, folder))
    if ((yield* threadTask(env)) !== undefined || !isSessionId(payload.session_id)) return ""
    const first = yield* claimRulesDelivery(`${payload.session_id}.t3`).pipe(
      Effect.orElseSucceed(() => true),
    )
    const rules = [rootCore(payload, env, false), t3Rules(CLAUDE_T3_WORDS)]
    return first
      ? reply("UserPromptSubmit", rules.filter((text) => text !== undefined).join("\n\n"))
      : ""
  })

/**
 * The stdout of the `root-rules` hook for a payload: on the first event of a main thread that is
 * not the root and has not been given the rules (UserPromptSubmit, or PreToolUse in a claude.ai
 * cloud session), the core root rules as context, once per session; on a UserPromptSubmit of any
 * main thread, the root included, one line when the plugin was updated since the session started,
 * once per update (see {@link versionNoticeFor}), and one when the prompt comes a while after the
 * last reply (see {@link pauseNoticeFor}); the empty text, which says nothing, for later events, a
 * subagent, a PreToolUse outside a cloud session, a payload with no usable session id and a root
 * with neither line to add. A thread `delegate_task` opened in T3 Code is answered by
 * {@link threadReply} instead. Both the CLI's `hook root-rules` and the plugin's small entry
 * (`cloud-gate.ts`) answer through here, so they cannot differ.
 */
export const rootRulesReply = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string> => {
  if (t3ChildThread(env) !== undefined && isMainThread(payload)) return threadReply(payload, env)
  const core = rootCore(payload, env)
  const event = payload.hook_event_name
  const cloud = inCloudSession(env) ? CLOUD_IDENTITY : undefined
  const sessionId = payload.session_id
  if (
    !(event === "UserPromptSubmit" || (event === "PreToolUse" && cloud !== undefined)) ||
    !isMainThread(payload) ||
    !isSessionId(sessionId)
  )
    return Effect.succeed("")
  return Effect.gen(function* () {
    // The late delivery is for a main thread that is not the root, once per session. This can run
    // on every tool call, so a marker folder that cannot be used (another account's, a link,
    // read-only or full) must not fail each call: the late delivery is skipped quietly.
    const rules =
      core !== undefined &&
      (yield* claimRulesDelivery(sessionId).pipe(Effect.orElseSucceed(() => false)))
        ? core
        : undefined
    const notices =
      event === "UserPromptSubmit"
        ? [yield* pauseNoticeFor(payload.transcript_path), yield* versionNoticeFor(sessionId, env)]
        : []
    const notice = notices.filter((text) => text !== undefined).join("\n\n") || undefined
    return rules !== undefined
      ? reply(event, bareContext(rules, cloud, notice))
      : notice === undefined
        ? ""
        : reply(event, notice)
  })
}
