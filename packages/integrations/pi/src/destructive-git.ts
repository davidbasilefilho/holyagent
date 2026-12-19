import { resolve } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Effect } from "effect"

import { destructiveGitReason } from "../../../runtime/src/cli/destructive-git-hook.ts"

/** The tools of Pi whose `command` input is a shell command line. */
const SHELL_TOOLS: ReadonlySet<string> = new Set(["bash", "powershell"])

/** What {@link registerDestructiveGit} needs from the extension. */
export interface DestructiveGitOptions {
  /** The environment the state is found with. */
  readonly env: Readonly<Record<string, string | undefined>>
  /** True while HolyAgent is switched off for the session, which asks nothing. */
  readonly off: () => boolean
}

/**
 * Registers the Pi counterpart of the Claude `destructive-git` hook: before a `bash` or
 * `powershell` call that runs destructive Git (`git reset --hard`, a forced push and the rest of
 * `destructiveGitReason`), it shows the one-line reason in Pi's confirmation dialog and runs the
 * call only when the user confirms. Every other call, and a catch-up drop's clean-up of what the
 * Intent recorded, runs with no dialog. Where nobody can answer (a session without a UI: print and
 * JSON mode) the call does not run, as with Claude's prompt in a run with no one to answer it, and
 * the result says why. A session with HolyAgent switched off is left alone.
 */
export const registerDestructiveGit = (pi: ExtensionAPI, options: DestructiveGitOptions): void => {
  pi.on("tool_call", async (event, ctx) => {
    if (!SHELL_TOOLS.has(event.toolName) || !("command" in event.input) || options.off())
      return undefined
    const command: unknown = event.input.command
    if (typeof command !== "string") return undefined
    const reason = await Effect.runPromise(
      destructiveGitReason(
        command,
        resolve(ctx.cwd),
        options.env,
        event.toolName === "powershell" ? "powershell" : "bash",
      ),
    )
    if (reason === undefined) return undefined
    if (!ctx.hasUI)
      return { block: true, reason: `${reason} Nobody could be asked, so it did not run.` }
    return (await ctx.ui.confirm("Destructive Git", reason))
      ? undefined
      : { block: true, reason: `${reason} It was not confirmed, so it did not run.` }
  })
}
