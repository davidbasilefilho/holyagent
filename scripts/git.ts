import { devNull } from "node:os"

import { $ } from "bun"
import { Data, Effect } from "effect"

/** A Git command failed, or printed something the caller cannot use. */
export class GitError extends Data.TaggedError("GitError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A local clone and the environment every Git command in it runs with. */
export interface GitRepo {
  readonly dir: string
  readonly env: Readonly<Record<string, string>>
}

/** The exit code and output of one Git command. */
export interface GitResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * The environment of a Git command in a test: a fixed identity, no prompt, no hooks, and no user or
 * system configuration, so a run does not depend on the machine.
 */
export const isolatedGitEnv: Readonly<Record<string, string>> = {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_GLOBAL: devNull,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: "2",
  GIT_CONFIG_KEY_0: "core.hooksPath",
  GIT_CONFIG_VALUE_0: devNull,
  GIT_CONFIG_KEY_1: "commit.gpgsign",
  GIT_CONFIG_VALUE_1: "false",
}

/**
 * Runs `git <args>` in the clone, with the process environment and then the clone's own. A non-zero
 * exit is a result, not an error.
 */
export const git = (repo: GitRepo, args: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async (): Promise<GitResult> => {
      const result = await $`git -C ${repo.dir} ${args}`
        .env({ ...process.env, ...repo.env })
        .quiet()
        .nothrow()
      return {
        code: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
      }
    },
    catch: () => new GitError({ detail: `Cannot run git ${args[0] ?? ""}` }),
  })

/** Runs `git <args>` and returns its trimmed output; a non-zero exit fails with the output's tail. */
export const gitOut = (repo: GitRepo, args: ReadonlyArray<string>) =>
  git(repo, args).pipe(
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(result.stdout.trim())
        : Effect.fail(
            new GitError({
              detail: `git ${args[0] ?? ""} failed (${result.code}): ${`${result.stderr}${result.stdout}`.trim().slice(-400)}`,
            }),
          ),
    ),
  )

const fullSha = /^[0-9a-f]{40}$/

/** Resolves a revision expression to one object id. */
export const resolve = (repo: GitRepo, expression: string) =>
  gitOut(repo, ["rev-parse", "--verify", "--end-of-options", expression]).pipe(
    Effect.flatMap((sha) =>
      fullSha.test(sha)
        ? Effect.succeed(sha)
        : Effect.fail(new GitError({ detail: `Unexpected object id for ${expression}` })),
    ),
  )
