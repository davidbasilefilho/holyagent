import { resolveIntent } from "@holyagent/core/api/context.ts"
import { droppedBranches } from "@holyagent/core/state/drops.ts"
import { WorkTree } from "@holyagent/core/state/local.ts"
import { deadlineIn, HOOK_WAIT_MS } from "@holyagent/core/state/lock.ts"
import { readOpenState } from "@holyagent/core/state/store.ts"
import { resolveState } from "@holyagent/core/state/tree.ts"
import { Effect } from "effect"

import { hasStateFolder } from "../hooks/state-folder.ts"
import { type DestructiveGit, destructiveGit, type Shell } from "../vcs/destructive.ts"
import type { Payload } from "./hook-payload.ts"

/** The tools whose `command` input is a shell command line. */
const SHELL_TOOLS: ReadonlySet<string> = new Set(["Bash", "PowerShell"])

/**
 * The branches a catch-up that is dropping the Intent in use may delete, as frozen when `intent
 * drop` marked it. Undefined when no drop of the Intent in use is in progress, and on any failure
 * to read the state, so the caller asks.
 */
const markedBranches = (cwd: string, env: Readonly<Record<string, string | undefined>>) =>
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
    const branches = yield* droppedBranches(directory, intent)
    return branches === undefined ? undefined : new Set(branches)
  }).pipe(Effect.catchCause(() => Effect.succeed(undefined)))

/** Whether a step names branches, and runs in this repository, so a recorded handle can cover it. */
const nameable = (step: DestructiveGit): boolean => !step.elsewhere && step.branches.length > 0

/**
 * What to ask the person before a shell command runs, in one line, or undefined when nothing needs
 * asking. It asks about each destructive Git step (see `destructiveGit`) except one whose every
 * target is a branch in the set frozen when a catch-up drop of the Intent in use was marked
 * (`holyagent-cli intent drop`): the user's request to catch up counts as the request for the
 * clean-up of what the task itself made. A step that names no branch, a branch outside that set
 * (one recorded after the mark included) or another repository (`git -C`, `GIT_DIR`, an earlier
 * `cd`) is asked about as usual. Branch names are matched whatever remote a push goes to.
 *
 * With `auto`, a command whose steps only touch this machine is left to the classifier of Claude
 * Code's auto mode, which a question from here would overrule. One that also changes a remote is
 * asked about with every step named, since the answer covers the whole command.
 *
 * @param shell The dialect `command` is written in, `"powershell"` for the PowerShell tool.
 * @param auto Whether the host reviews each call itself, as Claude Code's auto mode does.
 */
export const destructiveGitReason = (
  command: string,
  cwd: string,
  env: Readonly<Record<string, string | undefined>>,
  shell: Shell = "bash",
  auto = false,
): Effect.Effect<string | undefined> =>
  Effect.gen(function* () {
    const steps = destructiveGit(command, shell)
    const handles = steps.some(nameable) ? yield* markedBranches(cwd, env) : undefined
    const asked = steps.filter(
      (step) =>
        handles === undefined || !nameable(step) || !step.branches.every((b) => handles.has(b)),
    )
    if (asked.length === 0) return undefined
    if (auto && !asked.some(({ remote }) => remote)) return undefined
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
  const shell = payload.tool_name === "PowerShell" ? "powershell" : "bash"
  const auto = payload.permission_mode === "auto"
  return destructiveGitReason(command, payload.cwd ?? process.cwd(), process.env, shell, auto).pipe(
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
