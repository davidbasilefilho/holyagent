import { resolveIntent } from "@holyagent/core/api/context.ts"
import { droppableBranches } from "@holyagent/core/domain/links.ts"
import { dropInProgress } from "@holyagent/core/state/drops.ts"
import { Effect } from "effect"

import { hasStateFolder } from "../hooks/state-folder.ts"
import { WorkTree } from "../state/local.ts"
import { deadlineIn, HOOK_WAIT_MS } from "../state/lock.ts"
import { readOpenState } from "../state/store.ts"
import { resolveState } from "../state/tree.ts"
import { type DestructiveGit, destructiveGit } from "../vcs/destructive.ts"
import type { Payload } from "./hook-payload.ts"

/** The tools whose `command` input is a shell command line. */
const SHELL_TOOLS: ReadonlySet<string> = new Set(["Bash", "PowerShell"])

/**
 * The branches a catch-up that is dropping the Intent in use may delete (`droppableBranches`).
 * Undefined when no drop of the Intent in use is in progress, and on any failure to read the state,
 * so the caller asks.
 */
const droppedBranches = (cwd: string, env: Readonly<Record<string, string | undefined>>) =>
  Effect.gen(function* () {
    const { root, directory } = yield* resolveState(
      cwd,
      env,
      "peek",
      false,
      yield* deadlineIn(HOOK_WAIT_MS),
    )
    if (!(yield* hasStateFolder(directory))) return undefined
    const snapshot = yield* readOpenState(directory).pipe(Effect.provideService(WorkTree, root))
    const intent = yield* resolveIntent(snapshot)
    return (yield* dropInProgress(directory, intent))
      ? new Set(droppableBranches(snapshot.links, intent.id))
      : undefined
  }).pipe(Effect.catchCause(() => Effect.succeed(undefined)))

/** Whether a step names branches, and runs in this repository, so a recorded handle can cover it. */
const nameable = (step: DestructiveGit): boolean => !step.elsewhere && step.branches.length > 0

/**
 * What to ask the person before a shell command runs, in one line, or undefined when nothing needs
 * asking. It asks about each destructive Git step (see `destructiveGit`) except one whose every
 * target is a branch that the Intent in use recorded, while a catch-up drop of that Intent is in
 * progress (`holyagent-cli intent drop`): the user's request to catch up counts as the request for
 * the clean-up of what the task itself made. A step that names no branch, a branch the Intent did
 * not record or another repository (`git -C`) is asked about as usual.
 */
export const destructiveGitReason = (
  command: string,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const steps = destructiveGit(command)
    const handles = steps.some(nameable) ? yield* droppedBranches(cwd, env) : undefined
    const asked = steps.filter(
      (step) =>
        handles === undefined || !nameable(step) || !step.branches.every((b) => handles.has(b)),
    )
    if (asked.length === 0) return undefined
    const effects = [...new Set(asked.map(({ reason }) => reason))]
    return `Destructive Git: ${effects.join("; ")}. Allow it only if you asked for it.`
  })

/**
 * The stdout of the `destructive-git` hook for a payload: an `ask` decision with the one-line
 * reason when a shell tool call runs destructive Git that the user has to confirm (see
 * {@link destructiveGitReason}); the empty text, which says nothing and leaves the call to the
 * normal permission flow, for every other call. It never denies and never allows. Both the CLI's
 * `hook destructive-git` and the plugin's small entry (`destructive-git-main.ts`) answer through
 * here, so they cannot differ.
 */
export const destructiveGitReply = (payload: typeof Payload.Type): Effect.Effect<string> => {
  const command = payload.tool_input?.command
  if (!SHELL_TOOLS.has(payload.tool_name ?? "") || typeof command !== "string")
    return Effect.succeed("")
  return destructiveGitReason(command, payload.cwd ?? process.cwd(), process.env).pipe(
    Effect.map((reason) =>
      reason === undefined
        ? ""
        : `${JSON.stringify({
            hookSpecificOutput: {
              hookEventName: "PreToolUse",
              permissionDecision: "ask",
              permissionDecisionReason: reason,
            },
          })}\n`,
    ),
  )
}
