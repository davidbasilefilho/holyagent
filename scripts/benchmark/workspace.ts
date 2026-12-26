import { appendFile, rmdir } from "node:fs/promises"
import { basename, dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { copyStarter } from "./assets.ts"
import { type ConditionSetup, WORKSPACE_SETTINGS } from "./conditions.ts"
import { BenchmarkFile, WorkspaceFailed } from "./errors.ts"
import { pathExists, removePath, writeText } from "./store.ts"

/** The workspace's own Git settings, so a run commits as on a set-up machine whatever this one has. */
const GIT_SETTINGS = {
  "user.name": "benchmark",
  "user.email": "benchmark@example.invalid",
  "commit.gpgsign": "false",
}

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
 * agent's changes show as a diff; the commit is named for the starter's folder, `Tide tui starter`
 * for `starters/tui`) and whose identity is its own, and its locked dependencies installed. Nothing
 * of an earlier run is reused: the folder must not exist yet. The install goes through
 * `cacheDirectory`, the round's shared install cache, so the dependencies download once for the
 * round.
 */
export const prepareWorkspace = (starter: string, workspace: string, cacheDirectory: string) =>
  Effect.gen(function* () {
    yield* copyStarter(starter, workspace).pipe(
      Effect.mapError((error) => new WorkspaceFailed({ detail: error.detail })),
    )
    yield* step("git init", () => $`git init -q`.cwd(workspace).quiet().nothrow())
    yield* Effect.forEach(Object.entries(GIT_SETTINGS), ([key, value]) =>
      step("git config", () => $`git config ${key} ${value}`.cwd(workspace).quiet().nothrow()),
    )
    yield* step("git add", () => $`git add -A`.cwd(workspace).quiet().nothrow())
    yield* step("git commit", () =>
      $`git -c core.hooksPath= commit -q --no-verify -m ${`Tide ${basename(starter)} starter`}`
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

/**
 * Writes the condition's set-up project settings ({@link ConditionSetup.workspaceSettings}) into
 * the workspace before its session, as {@link WORKSPACE_SETTINGS}. In a git workspace the file is
 * also listed in `.git/info/exclude`, as local settings are kept out of a repository, so the
 * agent's commits and diff never carry it. A condition with none writes nothing.
 */
export const writeSetupPosture = (workspace: string, setup: ConditionSetup) =>
  Effect.gen(function* () {
    if (setup.workspaceSettings === undefined) return
    yield* writeText(
      join(workspace, WORKSPACE_SETTINGS),
      `${JSON.stringify(setup.workspaceSettings, undefined, 2)}\n`,
    )
    const info = join(workspace, ".git", "info")
    if (!(yield* pathExists(info))) return
    const exclude = join(info, "exclude")
    yield* Effect.tryPromise({
      try: () => appendFile(exclude, `/${WORKSPACE_SETTINGS}\n`),
      catch: (cause) => new BenchmarkFile({ path: exclude, cause }),
    })
  })

/**
 * Removes what {@link writeSetupPosture} wrote once the session ended, so the captured and exported
 * workspace holds only what the agent made: the settings file, and its folder when nothing else is
 * in it.
 */
export const clearSetupPosture = (workspace: string, setup: ConditionSetup) =>
  Effect.gen(function* () {
    if (setup.workspaceSettings === undefined) return
    const file = join(workspace, WORKSPACE_SETTINGS)
    yield* removePath(file)
    // A folder the agent put something in stays; rmdir refuses one that is not empty.
    yield* Effect.promise(() => rmdir(dirname(file)).catch(() => undefined))
  })
