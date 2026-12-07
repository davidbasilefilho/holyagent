import { Effect } from "effect"

import { spawn } from "../state/process.ts"
import { gitEnvironment } from "../state/tree.ts"

/**
 * The branch checked out in the work tree at `root`, or undefined for a detached HEAD, a folder
 * that is no repository or a git that cannot run: a brief names the branch when there is one.
 */
export const workTreeBranch = (root: string, env: Readonly<Record<string, string | undefined>>) =>
  spawn("git", ["symbolic-ref", "--short", "-q", "HEAD"], {
    cwd: root,
    env: gitEnvironment(env),
  }).pipe(
    Effect.map(
      (ran) => (ran.code === 0 ? new TextDecoder().decode(ran.stdout).trim() : "") || undefined,
    ),
    Effect.catchDefect(() => Effect.succeed(undefined)),
  )
