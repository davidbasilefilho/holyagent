import { $ } from "bun"
import { Effect } from "effect"

import { AblationFile } from "./errors.ts"

/**
 * Runs a read-only Git command in `repository` and returns its stdout lines, newest first as Git
 * prints them.
 */
export const gitLines = (repository: string, command: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async () => {
      const result = await $`git -C ${repository} ${command}`.quiet().nothrow()
      if (result.exitCode !== 0) throw new Error(result.stderr.toString().trim())
      return result.text().split("\n").filter(Boolean)
    },
    catch: (cause) => new AblationFile({ path: `git ${command.join(" ")}`, cause }),
  })

/** The text of a file as a commit has it. */
export const gitShow = (repository: string, commit: string, path: string) =>
  Effect.tryPromise({
    try: async () => $`git -C ${repository} show ${`${commit}:${path}`}`.quiet().text(),
    catch: (cause) => new AblationFile({ path: `${commit}:${path}`, cause }),
  })

/**
 * Whether `ancestor` is an ancestor of `commit`, or the same commit (`git merge-base
 * --is-ancestor`).
 */
export const isAncestor = (repository: string, ancestor: string, commit: string) =>
  Effect.promise(
    async () =>
      (
        await $`git -C ${repository} merge-base --is-ancestor ${ancestor} ${commit}`
          .quiet()
          .nothrow()
      ).exitCode === 0,
  )

/** The commit that first added `path` (a file or a folder), or `undefined` when no commit has. */
export const firstCommitAdding = (repository: string, path: string) =>
  gitLines(repository, ["log", "--diff-filter=A", "--format=%H", "--", path]).pipe(
    Effect.map((commits) => commits.at(-1)),
  )
