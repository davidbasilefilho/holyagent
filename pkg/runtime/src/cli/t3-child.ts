import { realpath } from "node:fs/promises"
import { join, resolve } from "node:path"

import { t3TargetFor } from "@holyagent/core/api/host-route.ts"
import { briefNow } from "@holyagent/core/domain/aim.ts"
import { findAssignment } from "@holyagent/core/domain/project.ts"
import { routeFor } from "@holyagent/core/domain/route.ts"
import {
  type DispatchedTask,
  specialistDenial,
  stripWorkTreeLine,
  t3ChildThread,
  t3DispatchedTask,
} from "@holyagent/core/domain/t3.ts"
import {
  readDispatchNote,
  readThreadTask,
  recordThreadTask,
} from "@holyagent/core/state/delivery.ts"
import { readText } from "@holyagent/core/state/files.ts"
import { readOpenState } from "@holyagent/core/state/store.ts"
import { resolveState } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

import { hasStateFolder } from "../hooks/state-folder.ts"
import { recordedLaunch } from "./agent-launch.ts"

type Env = Readonly<Record<string, string | undefined>>

/** Fills missing folder, brief path and work tree fields from the machine's dispatch note. */
const enrichTask = (task: DispatchedTask): Effect.Effect<DispatchedTask> =>
  task.folder !== undefined && task.briefPath !== undefined && task.workTree !== undefined
    ? Effect.succeed(task)
    : readDispatchNote(task.assignmentId).pipe(
        Effect.map((note) => {
          if (note === undefined) return task
          const folder = task.folder ?? note.folder
          const briefPath = task.briefPath ?? note.briefPath
          const workTree = task.workTree ?? note.workTree
          return {
            ...task,
            folder,
            briefPath,
            workTree,
          }
        }),
      )

/**
 * The Assignment this T3 Code thread is the specialist of, from an earlier event of the thread;
 * undefined in any other session, and in a thread opened with a request of another kind.
 */
export const threadTask = (env: Env): Effect.Effect<DispatchedTask | undefined> => {
  const thread = t3ChildThread(env)
  return thread === undefined
    ? Effect.succeed(undefined)
    : readThreadTask(thread).pipe(
        Effect.flatMap((task) =>
          task === undefined ? Effect.succeed(undefined) : enrichTask(task),
        ),
      )
}

/**
 * Records this specialist thread on its Assignment when nothing has recorded it yet, so a record
 * that has its model and effort stays as it is.
 */
const recordThreadLaunch = (
  thread: string,
  task: DispatchedTask,
  env: Env,
  cwd: string,
  host: "claude" | "agy",
): Effect.Effect<void> =>
  Effect.gen(function* () {
    const folder = task.folder ?? cwd
    const { directory } = yield* resolveState(folder, env, "peek", false)
    if (!(yield* hasStateFolder(directory))) return
    const snapshot = yield* readOpenState(directory)
    const found = yield* findAssignment(snapshot.project, task.assignmentId)
    if (found.specialist?.agentId === thread) return
    // Dispatch gave the thread the model and the effort of its tier.
    const { tier } = routeFor(found.roleTask)
    const { model, options } = yield* t3TargetFor(host, host, task.agent, tier, env)
    yield* recordedLaunch({
      prompt: `Role: _ (${task.agent}). Assignment: ${task.assignmentId}.`,
      type: task.agent,
      model,
      effort: Object.values(options ?? {})[0],
      agentId: thread,
      host,
      cwd: folder,
      env,
    })
  }).pipe(Effect.ignore)

/**
 * The Assignment a message hands to this T3 Code thread, kept for the thread's later events;
 * undefined when the message is no dispatched prompt or the thread was not opened by another one. A
 * marker that cannot be written costs the later events, not the message. When `host` and `cwd` are
 * given, the thread also records itself on the Assignment if it is not already recorded.
 */
export const takeThreadTask = (
  env: Env,
  message: string | undefined,
  host?: "claude" | "agy",
  cwd?: string,
): Effect.Effect<DispatchedTask | undefined> => {
  const thread = t3ChildThread(env)
  const task = message === undefined ? undefined : t3DispatchedTask(message)
  if (thread === undefined || task === undefined) return Effect.succeed(undefined)
  return enrichTask(task).pipe(
    Effect.tap((full) => recordThreadTask(thread, full).pipe(Effect.ignore)),
    Effect.tap((full) =>
      host !== undefined && cwd !== undefined
        ? recordThreadLaunch(thread, full, env, cwd, host)
        : Effect.void,
    ),
  )
}

const realOf = (path: string) =>
  Effect.tryPromise(() => realpath(path)).pipe(Effect.orElseSucceed(() => resolve(path)))

const sameFolder = (a: string, b: string) =>
  Effect.all([realOf(a), realOf(b)]).pipe(Effect.map(([x, y]) => x === y))

/**
 * The brief of `task` for a thread starting in `cwd`, with its `Work tree:` line (and any T3 Code
 * worktree exception directly below it) dropped when `cwd` already is the Assignment's work tree.
 */
export const readThreadBrief = (
  task: DispatchedTask,
  cwd: string,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const full = yield* enrichTask(task)
    if (full.briefPath === undefined) return undefined
    const text = yield* readText(full.briefPath).pipe(Effect.orElseSucceed(() => undefined))
    if (text === undefined) return undefined
    const brief = briefNow(text)
    return full.workTree !== undefined && (yield* sameFolder(cwd, full.workTree))
      ? stripWorkTreeLine(brief, full.workTree)
      : brief
  })

/** The agent file of a specialist in a plugin's folder, on Claude Code and `agy` alike. */
export const agentFile = (folder: string, { agent }: DispatchedTask): string =>
  join(folder, "agents", `${agent.replace(/^holyagent:/, "")}.md`)

/**
 * The line that makes a thread the specialist it was opened as. T3 Code starts every thread with
 * the same agent, so on Claude Code the root text is in its prompt already.
 */
export const specialistLead = (task: DispatchedTask, folder: string): string =>
  `You are a specialist on \`${task.assignmentId}\`, not the root. Follow \`${agentFile(folder, task)}\` and make your final message the plain-text report.`

/** {@link specialistLead} followed by the Assignment's brief when its file can be read. */
export const specialistMessage = (
  task: DispatchedTask,
  folder: string,
  cwd: string,
): Effect.Effect<string> =>
  readThreadBrief(task, cwd).pipe(
    Effect.map((brief) => {
      const lead = specialistLead(task, folder)
      return brief === undefined ? lead : `${lead}\n\n${brief}`
    }),
  )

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
