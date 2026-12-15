import { $ } from "bun"
import { Effect } from "effect"

import { copyStarter } from "./assets.ts"
import { WorkspaceFailed } from "./errors.ts"

const GIT_IDENTITY = [
  "-c",
  "user.name=benchmark",
  "-c",
  "user.email=benchmark@example.invalid",
  "-c",
  "commit.gpgsign=false",
  "-c",
  "core.hooksPath=",
]

const step = (what: string, run: () => Promise<{ exitCode: number; stderr: Buffer }>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new WorkspaceFailed({ detail: `${what}: ${String(cause)}` }),
  }).pipe(
    Effect.flatMap((result) =>
      result.exitCode === 0
        ? Effect.void
        : Effect.fail(
            new WorkspaceFailed({ detail: `${what}: ${result.stderr.toString().trim()}` }),
          ),
    ),
  )

/**
 * Makes the folder a run works in: a fresh copy of the starter, a git repository whose one commit
 * is the starter (so every run, of either condition, starts from the same recorded state and the
 * agent's changes show as a diff), and its locked dependencies installed. Nothing of an earlier run
 * is reused: the folder must not exist yet. The install goes through `cacheDirectory`, the round's
 * shared install cache, so the dependencies download once for the round.
 */
export const prepareWorkspace = (starter: string, workspace: string, cacheDirectory: string) =>
  Effect.gen(function* () {
    yield* copyStarter(starter, workspace).pipe(
      Effect.mapError((error) => new WorkspaceFailed({ detail: error.detail })),
    )
    yield* step("git init", () => $`git init -q`.cwd(workspace).quiet().nothrow())
    yield* step("git add", () => $`git add -A`.cwd(workspace).quiet().nothrow())
    yield* step("git commit", () =>
      $`git ${GIT_IDENTITY} commit -q --no-verify -m ${"Tide web starter"}`
        .cwd(workspace)
        .quiet()
        .nothrow(),
    )
    yield* step("bun install", () =>
      $`bun install --frozen-lockfile`
        .cwd(workspace)
        .env({ ...process.env, BUN_INSTALL_CACHE_DIR: cacheDirectory })
        .quiet()
        .nothrow(),
    )
    return workspace
  })
