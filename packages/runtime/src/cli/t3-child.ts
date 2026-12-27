import { join } from "node:path"

import {
  type DispatchedTask,
  specialistDenial,
  t3ChildThread,
  t3DispatchedTask,
} from "@holyagent/core/domain/t3.ts"
import { readThreadTask, recordThreadTask } from "@holyagent/core/state/delivery.ts"
import { Effect } from "effect"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The Assignment this T3 Code thread is the specialist of, from an earlier event of the thread;
 * undefined in any other session, and in a thread opened with a request of another kind.
 */
export const threadTask = (env: Env): Effect.Effect<DispatchedTask | undefined> => {
  const thread = t3ChildThread(env)
  return thread === undefined ? Effect.succeed(undefined) : readThreadTask(thread)
}

/**
 * The Assignment a message hands to this T3 Code thread, kept for the thread's later events;
 * undefined when the message is no dispatched prompt or the thread was not opened by another one. A
 * marker that cannot be written costs the later events, not the message.
 */
export const takeThreadTask = (
  env: Env,
  message: string | undefined,
): Effect.Effect<DispatchedTask | undefined> => {
  const thread = t3ChildThread(env)
  const task = message === undefined ? undefined : t3DispatchedTask(message)
  return thread === undefined || task === undefined
    ? Effect.succeed(undefined)
    : recordThreadTask(thread, task).pipe(Effect.ignore, Effect.as(task))
}

/** The agent file of a specialist in a plugin's folder, on Claude Code and `agy` alike. */
export const agentFile = (folder: string, { agent }: DispatchedTask): string =>
  join(folder, "agents", `${agent.replace(/^holyagent:/, "")}.md`)

/** What a thread that works as a specialist is told on every host, after where its rules are. */
const CONDUCT =
  "The root and the user both read your last message, which is your report. The user can also write here: do what they ask, and say in the report what it changed."

/**
 * What makes a Claude Code thread the specialist it was opened as. T3 Code starts every thread with
 * the same agent, so the root's rules are in its prompt already and this line sets them aside.
 */
export const claudeSpecialistLead = (task: DispatchedTask, folder: string): string =>
  `holyagent: another thread, the root, opened this one to work as its specialist ${task.agent} on ${task.assignmentId}, so here you are that specialist and not the root. The rules of the holyagent root in your instructions are for the thread that opened this one: leave its planning, delegating, version control and records to it. Yours are in \`${agentFile(folder, task)}\` (\`\${CLAUDE_PLUGIN_ROOT}\` in it is \`${folder}\`): read that file whole and the brief, both in your first message. ${CONDUCT}`

/** The same for an `agy` thread, whose rules follow this line, so nothing is left to read. */
export const agySpecialistLead = (task: DispatchedTask): string =>
  `Another conversation, the HolyAgent root, opened this one to work as its specialist ${task.agent} on ${task.assignmentId}. These are your rules. ${CONDUCT}`

/** Why this thread may not use a tool, or undefined when it may or is no specialist's. */
export const threadDenial = (
  env: Env,
  tool: string | undefined,
): Effect.Effect<string | undefined> =>
  tool === undefined
    ? Effect.succeed(undefined)
    : threadTask(env).pipe(
        Effect.map((task) => (task === undefined ? undefined : specialistDenial(task.agent, tool))),
      )
