import { join } from "node:path"

import { claimRulesDelivery, isSessionId } from "@holyagent/core/state/delivery.ts"
import { Effect } from "effect"

import { ROOT_CORE } from "../instructions/claude-5.5/root-core.ts"
import { inCloudSession } from "../vcs/identity.ts"
import type { Payload } from "./hook-payload.ts"
import { bareContext, CLOUD_IDENTITY, ROOT_TAKEOVER } from "./sessioncontext.ts"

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
  return Effect.tryPromise(() => Bun.file(file).exists()).pipe(Effect.orElseSucceed(() => false))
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

/**
 * The stdout of the `root-rules` hook for a payload: on the first event of a main thread that is
 * not the root and has not been given the rules (UserPromptSubmit, or PreToolUse in a claude.ai
 * cloud session), the core root rules as context, once per session; the empty text, which says
 * nothing, for later events, the root, a subagent, a PreToolUse outside a cloud session and a
 * payload with no usable session id. Both the CLI's `hook root-rules` and the plugin's small entry
 * (`cloud-gate.ts`) answer through here, so they cannot differ.
 */
export const rootRulesReply = (
  payload: typeof Payload.Type,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string> => {
  const core = rootCore(payload, env)
  const event = payload.hook_event_name
  const cloud = inCloudSession(env) ? CLOUD_IDENTITY : undefined
  if (
    core === undefined ||
    !(event === "UserPromptSubmit" || (event === "PreToolUse" && cloud !== undefined)) ||
    !isMainThread(payload) ||
    !isSessionId(payload.session_id)
  )
    return Effect.succeed("")
  return claimRulesDelivery(payload.session_id).pipe(
    Effect.map((first) =>
      first
        ? `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: event,
              additionalContext: bareContext(core, cloud),
            },
          })}\n`
        : "",
    ),
    // This can run on every tool call, so a marker folder that cannot be used (another account's,
    // a link, read-only or full) must not fail each call: the late delivery is skipped quietly.
    Effect.catch(() => Effect.succeed("")),
  )
}
