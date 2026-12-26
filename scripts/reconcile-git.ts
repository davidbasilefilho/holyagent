import { mkdtemp, rm } from "node:fs/promises"
import { devNull } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Data, Effect } from "effect"

/** A Git command failed, or printed something the caller cannot use. */
export class GitError extends Data.TaggedError("GitError")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/**
 * A local clone and the environment every Git command in it runs with. `auth` is the environment of
 * the commands that reach the remote (fetch and push): only they carry the credential, so a program
 * Git starts while it handles a branch's tree locally never sees it.
 */
export interface GitRepo {
  readonly dir: string
  readonly env: Readonly<Record<string, string>>
  readonly auth?: Readonly<Record<string, string>>
}

/** The exit code and output of one Git command. */
export interface GitResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

/** The identity that authors the merge commits. */
export interface GitIdentity {
  readonly name: string
  readonly email: string
}

/**
 * The identity that authors the merge commits: the one GitHub shows for the Actions bot. The push
 * itself is made by the GitHub App through its token, so the author of a merge is not the pusher.
 */
export const botIdentity: GitIdentity = {
  name: "github-actions[bot]",
  email: "41898282+github-actions[bot]@users.noreply.github.com",
}

/**
 * The environment of every command: the identity, no prompt, no user or system configuration and no
 * hooks (a branch under merge is data, never code), and the token as an HTTP header scoped to the
 * GitHub host so it never reaches argv, a URL or the clone's configuration.
 */
export const gitEnv = (
  identity: GitIdentity,
  token?: string,
  host = "github.com",
): Record<string, string> => {
  const config: Array<[string, string]> = [
    ["core.hooksPath", devNull],
    ["commit.gpgsign", "false"],
  ]
  if (token !== undefined)
    config.push([
      `http.https://${host}/.extraheader`,
      `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
    ])
  return {
    GIT_AUTHOR_NAME: identity.name,
    GIT_AUTHOR_EMAIL: identity.email,
    GIT_COMMITTER_NAME: identity.name,
    GIT_COMMITTER_EMAIL: identity.email,
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_GLOBAL: devNull,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_COUNT: String(config.length),
    ...Object.fromEntries(
      config.flatMap(([key, value], index) => [
        [`GIT_CONFIG_KEY_${index}`, key],
        [`GIT_CONFIG_VALUE_${index}`, value],
      ]),
    ),
  }
}

/** The extra header value of `gitEnv`, so a caller can have the log mask it. */
export const authHeaderSecret = (token: string): string =>
  Buffer.from(`x-access-token:${token}`).toString("base64")

/**
 * The inherited variables a Git child never receives. Git authenticates with the scoped header of
 * `gitEnv`, so the raw token would only let a program Git starts while it handles a branch's tree
 * read more than it needs.
 */
const withheld: ReadonlySet<string> = new Set(["RECONCILE_TOKEN"])

const inherited = () =>
  Object.fromEntries(Object.entries(process.env).filter(([name]) => !withheld.has(name)))

/**
 * Runs `git <args>` in the clone, with the process environment minus the withheld variables and
 * then the clone's own. A non-zero exit is a result, not an error.
 */
export const git = (repo: GitRepo, args: ReadonlyArray<string>) => run(repo.dir, repo.env, args)

/** Runs `git <args>` against the remote, with the credential-carrying environment when there is one. */
const remoteGit = (repo: GitRepo, args: ReadonlyArray<string>) =>
  run(repo.dir, repo.auth ?? repo.env, args)

const run = (dir: string, env: Readonly<Record<string, string>>, args: ReadonlyArray<string>) =>
  Effect.tryPromise({
    try: async (): Promise<GitResult> => {
      const result = await $`git -C ${dir} ${args}`
        .env({ ...inherited(), ...env })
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

/** The tree id of a commit. */
export const treeOf = (repo: GitRepo, commit: string) => resolve(repo, `${commit}^{tree}`)

/** Whether `ancestor` is reachable from `descendant`; an unknown object counts as not reachable. */
export const isAncestor = (repo: GitRepo, ancestor: string, descendant: string) =>
  git(repo, ["merge-base", "--is-ancestor", ancestor, descendant]).pipe(
    Effect.map((result) => result.code === 0),
  )

/** The parents of a commit, first parent first. */
export const parentsOf = (repo: GitRepo, commit: string) =>
  gitOut(repo, ["rev-list", "--parents", "-n", "1", commit]).pipe(
    Effect.map((line) => line.split(" ").slice(1)),
  )

/**
 * Fetches `refs/heads/<name>` into `refs/remotes/origin/<name>`. Returns the commit, or undefined
 * when the remote has no such branch.
 */
export const fetchBranch = (repo: GitRepo, name: string) =>
  Effect.gen(function* () {
    const result = yield* remoteGit(repo, [
      "fetch",
      "--no-tags",
      "--quiet",
      "origin",
      `+refs/heads/${name}:refs/remotes/origin/${name}`,
    ])
    if (result.code !== 0) {
      if (/couldn't find remote ref/i.test(result.stderr)) return undefined
      return yield* new GitError({
        detail: `git fetch ${name} failed: ${result.stderr.trim().slice(-400)}`,
      })
    }
    return yield* resolve(repo, `refs/remotes/origin/${name}`)
  })

const removeFolder = (dir: string) =>
  Effect.promise(() => rm(dir, { recursive: true, force: true }))

/**
 * Runs `use` in a work tree of its own, a detached checkout of the clone's `HEAD` in a new folder
 * under `parent`, and removes it afterwards. The folder shares the clone's objects and remote, so a
 * fetch still lands in the clone, but a branch's files are checked out and cleaned there and never
 * in the clone's own work tree, which holds the running script and its modules.
 */
export const withWorktree = <A, E, R>(
  repo: GitRepo,
  parent: string,
  use: (work: GitRepo) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.gen(function* () {
      const dir = yield* Effect.tryPromise({
        try: () => mkdtemp(join(parent, "reconcile-")),
        catch: () => new GitError({ detail: `Cannot create a work folder in ${parent}` }),
      })
      yield* gitOut(repo, ["worktree", "add", "--quiet", "--detach", dir, "HEAD"]).pipe(
        Effect.tapError(() => removeFolder(dir)),
      )
      return dir
    }),
    (dir) => use({ ...repo, dir }),
    (dir) =>
      git(repo, ["worktree", "remove", "--force", dir]).pipe(
        Effect.andThen(removeFolder(dir)),
        Effect.andThen(git(repo, ["worktree", "prune"])),
        Effect.ignore,
      ),
  )

/** Discards any half-finished merge and puts the work tree on the commit, detached and clean. */
export const checkout = (repo: GitRepo, commit: string) =>
  Effect.gen(function* () {
    yield* git(repo, ["merge", "--abort"])
    yield* gitOut(repo, ["checkout", "--quiet", "--detach", "--force", commit])
    yield* gitOut(repo, ["clean", "--quiet", "-fd"])
  })

/** The outcome of a merge attempt on the checked-out commit. */
export type MergeResult =
  | { readonly _tag: "Merged"; readonly commit: string }
  | { readonly _tag: "Conflict"; readonly files: ReadonlyArray<string> }

/**
 * Merges `commit` into the checked-out commit with a merge commit, always. A conflict aborts the
 * merge, leaves the work tree clean and names the unmerged paths. Any other failure is an error.
 */
export const merge = (repo: GitRepo, commit: string, message: string) =>
  Effect.gen(function* () {
    const result = yield* git(repo, ["merge", "--no-ff", "--no-edit", "-m", message, commit])
    if (result.code === 0) return { _tag: "Merged", commit: yield* resolve(repo, "HEAD") } as const
    const unmerged = yield* gitOut(repo, ["diff", "--name-only", "-z", "--diff-filter=U"])
    yield* git(repo, ["merge", "--abort"])
    const files = unmerged.split("\0").filter((file) => file !== "")
    if (result.code === 1 && files.length > 0) return { _tag: "Conflict", files } as const
    return yield* new GitError({
      detail: `git merge failed (${result.code}): ${`${result.stderr}${result.stdout}`.trim().slice(-400)}`,
    })
  })

/**
 * Merges `commit` into the checked-out commit and keeps the checked-out side wherever the two
 * changed the same lines, or one deleted what the other changed. Everything else merges as usual.
 */
export const mergePreferOurs = (repo: GitRepo, commit: string, message: string) =>
  Effect.gen(function* () {
    const result = yield* git(repo, [
      "merge",
      "-X",
      "ours",
      "--no-ff",
      "--no-edit",
      "-m",
      message,
      commit,
    ])
    if (result.code === 0) return yield* resolve(repo, "HEAD")
    // What the option cannot settle: a file that only one side still has, or that both renamed.
    const unmerged = yield* gitOut(repo, ["diff", "--name-only", "-z", "--diff-filter=U"])
    const files = unmerged.split("\0").filter((file) => file !== "")
    if (result.code !== 1 || files.length === 0)
      return yield* new GitError({
        detail: `git merge failed (${result.code}): ${`${result.stderr}${result.stdout}`.trim().slice(-400)}`,
      })
    for (const file of files) {
      const kept = yield* git(repo, ["checkout", "--ours", "--", `:(literal)${file}`])
      yield* gitOut(
        repo,
        kept.code === 0
          ? ["add", "--", `:(literal)${file}`]
          : ["rm", "--quiet", "--force", "--", `:(literal)${file}`],
      )
    }
    yield* gitOut(repo, ["commit", "--quiet", "--no-edit"])
    return yield* resolve(repo, "HEAD")
  })

/** Merges `commit` with the `ours` strategy: a merge commit that keeps the checked-out tree. */
export const mergeOurs = (repo: GitRepo, commit: string, message: string) =>
  gitOut(repo, ["merge", "-s", "ours", "--no-ff", "--no-edit", "-m", message, commit]).pipe(
    Effect.andThen(resolve(repo, "HEAD")),
  )

/** The outcome of a push that was not forced. */
export type PushResult =
  | { readonly _tag: "Pushed" }
  | { readonly _tag: "Raced"; readonly detail: string }
  | { readonly _tag: "Protected"; readonly detail: string }
  | { readonly _tag: "Refused"; readonly detail: string }

/**
 * Pushes `commit` to `refs/heads/<branch>` without force. A branch that moved or appeared since the
 * fetch is `Raced`, so the caller fetches and decides again, whether the push was refused as not a
 * fast-forward or lost the server's own compare-and-swap of the ref (`cannot lock ref ... but
 * expected`, which a branch moving after the push began produces); a protected branch or a refused
 * workflow file is reported as such rather than as a crash.
 */
export const push = (repo: GitRepo, commit: string, branch: string) =>
  Effect.gen(function* () {
    const result = yield* remoteGit(repo, [
      "push",
      "--quiet",
      "origin",
      `${commit}:refs/heads/${branch}`,
    ])
    if (result.code === 0) return { _tag: "Pushed" } as const
    // Classify on the whole output: the reason is not always in its last lines.
    const output = result.stderr.trim()
    // One line, so no output of the remote can start a workflow command in the log.
    const detail = output.slice(-400).replace(/\s+/g, " ")
    if (
      /non-fast-forward|fetch first|stale info|already exists|cannot lock ref|failed to update ref|but expected/i.test(
        output,
      )
    )
      return { _tag: "Raced", detail } as const
    if (/GH006|GH013|protected branch|repository rule violations/i.test(output))
      return { _tag: "Protected", detail } as const
    return { _tag: "Refused", detail } as const
  })
