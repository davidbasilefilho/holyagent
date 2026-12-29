import { tmpdir } from "node:os"
import { dirname } from "node:path"

import { t3ChildThread } from "@holyagent/core/domain/t3.ts"
import { conversationOf, noteSpoken } from "@holyagent/core/lease/conversation.ts"
import { leaseDirectory } from "@holyagent/core/lease/lease.ts"
import { fileSize, readByteRange } from "@holyagent/core/platform/index.ts"
import {
  cachePlace,
  copyName,
  installedCopy,
  isCopyFolder,
  pluginCopy,
} from "@holyagent/core/setup/plugin-copy.ts"
import {
  claimRulesDelivery,
  endPause,
  isSessionId,
  readStartedVersion,
} from "@holyagent/core/state/delivery.ts"
import { inCloudSession } from "@holyagent/core/vcs/identity.ts"
import { Clock, Effect, Option, Schema } from "effect"

import { pauseLine } from "../hooks/elapsed.ts"
import { versionChangeNotice } from "../hooks/version-notice.ts"
import { transcriptVisualsLine } from "../hooks/visuals.ts"
import { T3_RULES } from "../instructions/t3-code.ts"
import type { Payload } from "./hook-payload.ts"
import { bareContext, CLOUD_IDENTITY, ROOT_TAKEOVER } from "./sessioncontext.ts"
import { specialistMessage, takeThreadTask, threadDenial, threadTask } from "./t3-child.ts"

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
 * What makes a main thread the root: the takeover line with the plugin's folder filled in.
 * Undefined for the root, which has the text as its prompt.
 */
export const rootLead = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): string | undefined =>
  ROOT_AGENTS.has(payload.agent_type)
    ? undefined
    : ROOT_TAKEOVER.replaceAll(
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
    return versionChangeNotice(copyName(old), copyName(installed))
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
        return pauseLine(lastReply(new TextDecoder().decode(bytes)), yield* Clock.currentTimeMillis)
      }).pipe(Effect.orElseSucceed(() => undefined))

/**
 * How much of the end of a transcript is read for the last answers. Pictures a tool gave back are
 * in it, so it is larger than the text alone would need.
 */
const ANSWERS_TAIL = 8 * 1024 * 1024

/** The line of {@link transcriptVisualsLine}, in T3 Code only. Every failure reads as nothing to say. */
const visualsNoticeFor = (
  transcript: unknown,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | undefined> =>
  typeof transcript !== "string" ||
  !env.T3CODE_THREAD_ID ||
  env.CLAUDE_CODE_ENTRYPOINT !== "t3-code"
    ? Effect.succeed(undefined)
    : Effect.gen(function* () {
        const size = yield* Effect.sync(() => fileSize(transcript))
        const bytes = yield* Effect.tryPromise(() =>
          readByteRange(transcript, Math.max(0, size - ANSWERS_TAIL), size),
        )
        return transcriptVisualsLine(new TextDecoder().decode(bytes))
      }).pipe(Effect.orElseSucceed(() => undefined))

/** How a prompt starts that a program or another agent wrote, which the host gives as the person's. */
const NOT_PERSON =
  /^\s*(?:\[T3 Code: |\[SYSTEM NOTIFICATION|<task-notification>|<system-reminder>|Delegated task|Update on pull request)/

/**
 * Notes that the person wrote to this conversation, which moves its heavy work up in the line that
 * the sessions of the machine share. Every failure is ignored, since a message must never wait for
 * it.
 */
const noteMessage = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<void> =>
  payload.prompt === undefined || NOT_PERSON.test(payload.prompt)
    ? Effect.void
    : conversationOf(
        env.CLAUDE_PROJECT_DIR ?? payload.cwd ?? process.cwd(),
        payload.session_id,
      ).pipe(
        Effect.flatMap((conversation) => noteSpoken(leaseDirectory(env, tmpdir()), conversation)),
        Effect.ignore,
      )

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
  cwd: string,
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
    const here = payload.cwd ?? cwd
    const task = yield* takeThreadTask(env, payload.prompt, "claude", here)
    if (task !== undefined && folder !== undefined)
      return reply("UserPromptSubmit", yield* specialistMessage(task, folder, here))
    if ((yield* threadTask(env)) !== undefined || !isSessionId(payload.session_id)) return ""
    const first = yield* claimRulesDelivery(`${payload.session_id}.t3`).pipe(
      Effect.orElseSucceed(() => true),
    )
    if (!first) return ""
    const lead = rootLead(payload, env)
    return reply("UserPromptSubmit", lead === undefined ? T3_RULES : `${lead}\n\n${T3_RULES}`)
  })

/**
 * The stdout of the `root-rules` hook for a payload: on the first prompt of a main thread that is
 * not the root and has not been given the rules, what {@link rootLead} gives as context, once per
 * session; on a prompt of any main thread, the root included, one line when the plugin was updated
 * since the session started, once per update (see {@link versionNoticeFor}), one when the prompt
 * comes a while after the last reply (see {@link pauseNoticeFor}), and in T3 Code one when the last
 * longer answers had no visual (see {@link visualsNoticeFor}); the empty text, which says nothing,
 * for later prompts, a subagent, a payload with no usable session id and a root with no line to
 * add. A thread `delegate_task` opened in T3 Code is answered by {@link threadReply} instead,
 * before a tool too. A prompt the person wrote is noted for the line of the heavy work (see
 * {@link noteMessage}). Any prompt ends the pause of `session pause`. Both the CLI's `hook
 * root-rules` and the plugin's small entry (`root-rules-main.ts`) answer through here, so they
 * cannot differ.
 */
export const rootRulesReply = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
  cwd: string = process.cwd(),
): Effect.Effect<string> => {
  if (t3ChildThread(env) !== undefined && isMainThread(payload))
    return threadReply(payload, env, cwd)
  const event = payload.hook_event_name
  const sessionId = payload.session_id
  if (event !== "UserPromptSubmit" || !isMainThread(payload) || !isSessionId(sessionId))
    return Effect.succeed("")
  return Effect.gen(function* () {
    yield* endPause(sessionId)
    yield* noteMessage(payload, env)
    // The late delivery is for a main thread that is not the root, once per session. A marker folder
    // that cannot be used (another account's, a link, read-only or full) must not fail each prompt:
    // the late delivery is skipped quietly.
    const lead =
      !ROOT_AGENTS.has(payload.agent_type) &&
      (yield* claimRulesDelivery(sessionId).pipe(Effect.orElseSucceed(() => false)))
        ? rootLead(payload, env)
        : undefined
    const notices = [
      yield* pauseNoticeFor(payload.transcript_path),
      yield* visualsNoticeFor(payload.transcript_path, env),
      yield* versionNoticeFor(sessionId, env),
    ]
    const notice = notices.filter((text) => text !== undefined).join("\n\n") || undefined
    const cloud = inCloudSession(env) ? CLOUD_IDENTITY : undefined
    return lead !== undefined
      ? reply(event, bareContext(lead, cloud, notice))
      : notice === undefined
        ? ""
        : reply(event, notice)
  })
}
