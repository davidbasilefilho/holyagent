import { Console, Data, Effect } from "effect"

import {
  authHeaderSecret,
  botIdentity,
  checkout,
  fetchBranch,
  git,
  type GitError,
  gitEnv,
  gitOut,
  type GitRepo,
  isAncestor,
  merge,
  mergeOurs,
  parentsOf,
  push,
  resolve,
  treeOf,
} from "./reconcile-git.ts"
import {
  type ApiError,
  type CheckRun,
  type GitHubApi,
  makeGitHub,
  type Pull,
  type RequiredCheck,
} from "./reconcile-github.ts"

/** A reconciliation cannot proceed safely; the run fails so a person looks at it. */
export class ReconcileError extends Data.TaggedError("ReconcileError")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** The arguments are not `main` or `dev`. */
export class Usage extends Data.TaggedError("Usage")<{ readonly args: ReadonlyArray<string> }> {
  /** The description shown to the user. */
  override get message() {
    return `Expected "main" or "dev"; got ${this.args.join(" ") || "nothing"}`
  }
}

/** Every way a reconciliation step can fail. */
export type Failure = ReconcileError | GitError | ApiError

const fail = (detail: string) => Effect.fail(new ReconcileError({ detail }))

/** What a reconciliation needs: the clone, GitHub, and how long to wait for checks. */
export interface Context {
  readonly repository: string
  readonly repo: GitRepo
  readonly api: GitHubApi
  readonly sleep: (milliseconds: number) => Effect.Effect<void>
  readonly pollMs: number
  readonly waitMs: number
  readonly runUrl?: string
}

const fullSha = /^[0-9a-f]{40}$/

/** The check outcomes GitHub counts as passing for a required status check. */
const passing = new Set(["success", "skipped", "neutral"])

/** How many times the reconcile pull request is brought up to date and merged again. */
const mergeRounds = 4

const footer = (ctx: Context) =>
  ctx.runUrl === undefined
    ? "Posted by the reconcile workflow."
    : `Posted by the [reconcile workflow](${ctx.runUrl}).`

const needBranch = (ctx: Context, name: string) =>
  fetchBranch(ctx.repo, name).pipe(
    Effect.flatMap((sha) =>
      sha === undefined ? fail(`The branch ${name} does not exist on origin`) : Effect.succeed(sha),
    ),
  )

// --- main into dev --------------------------------------------------------------------------

/** What `reconcileMainIntoDev` did. */
export type MainOutcome =
  | { readonly _tag: "AlreadyReconciled" }
  | { readonly _tag: "Reconciled"; readonly pull: number; readonly merge: string }

/** The one merged `dev` to `main` pull request whose result is the head of `main`. */
const releasePull = (ctx: Context, main: string) =>
  Effect.gen(function* () {
    const pulls = yield* ctx.api.commitPulls(main)
    const releases = pulls.filter(
      (pull) =>
        pull.merged_at !== null &&
        pull.merge_commit_sha === main &&
        pull.base.ref === "main" &&
        pull.head.ref === "dev" &&
        pull.head.repo !== null &&
        pull.head.repo.id === pull.base.repo?.id &&
        fullSha.test(pull.head.sha),
    )
    const [release] = releases
    if (releases.length !== 1 || release === undefined)
      return yield* fail(
        `main ${main} is not the merge of exactly one pull request from dev; it needs a person, not an automatic reconcile`,
      )
    return release
  })

/**
 * Walks the first-parent chain of the reconcile branch down to dev and refuses any commit that is
 * not a content-free merge: each must be a two-parent merge whose tree is one parent's tree and
 * whose second parent is `main` or a commit of dev. The branch then holds no content of its own.
 * Each step looks neutral next to one parent only, so this alone does not prove that merging the
 * branch leaves `dev` unchanged; `requireNeutral` does.
 */
const verifyHistory = (ctx: Context, head: string, main: string, dev: string) =>
  Effect.gen(function* () {
    if (!(yield* isAncestor(ctx.repo, main, head)))
      return yield* fail(`The reconcile branch ${head} does not contain main ${main}`)
    let commit = head
    for (let depth = 0; depth < 50; depth++) {
      if (yield* isAncestor(ctx.repo, commit, dev)) return
      const parents = yield* parentsOf(ctx.repo, commit)
      const [first, second] = parents
      if (parents.length !== 2 || first === undefined || second === undefined)
        return yield* fail(`The reconcile branch holds ${commit}, which is not a merge commit`)
      const [tree, firstTree, secondTree] = yield* Effect.all([
        treeOf(ctx.repo, commit),
        treeOf(ctx.repo, first),
        treeOf(ctx.repo, second),
      ])
      if (tree !== firstTree && tree !== secondTree)
        return yield* fail(`The reconcile branch holds ${commit}, which changes content`)
      if (second !== main && !(yield* isAncestor(ctx.repo, second, dev)))
        return yield* fail(`The reconcile branch holds ${commit}, which merges unknown history`)
      commit = first
    }
    return yield* fail("The reconcile branch is longer than a reconcile branch can be")
  })

/**
 * Fails unless merging `head` into `dev` is a no-op: Git's own merge of the two must be clean and
 * have exactly `dev`'s tree. This is the invariant the reconcile pull request exists to keep, and
 * it holds for any history, so a branch someone else pushed under the reconcile name cannot revert
 * or add content however its commits are arranged.
 */
const requireNeutral = (ctx: Context, head: string, dev: string) =>
  Effect.gen(function* () {
    const tree = yield* treeOf(ctx.repo, dev)
    const merged = yield* git(ctx.repo, ["merge-tree", "--write-tree", dev, head])
    if (merged.code !== 0 || merged.stdout.split("\n")[0] !== tree)
      return yield* fail(
        `Merging the reconcile branch ${head} into dev ${dev} would change dev's content; not merging it`,
      )
  })

/**
 * Accepts a reconcile branch only when it is content-free merges and merging it leaves `dev` as it
 * is.
 */
const verifyOwnBranch = (ctx: Context, head: string, main: string, dev: string) =>
  verifyHistory(ctx, head, main, dev).pipe(Effect.andThen(requireNeutral(ctx, head, dev)))

/** Merges the current dev into the reconcile branch, which must be clean and content-neutral. */
const updateOwnBranch = (ctx: Context, head: string, branch: string, dev: string) =>
  Effect.gen(function* () {
    yield* checkout(ctx.repo, head)
    const merged = yield* merge(ctx.repo, dev, `Merge branch 'dev' into ${branch}`)
    if (merged._tag === "Conflict")
      return yield* fail(`dev no longer merges cleanly into ${branch}: ${merged.files.join(", ")}`)
    if ((yield* treeOf(ctx.repo, merged.commit)) !== (yield* treeOf(ctx.repo, dev)))
      return yield* fail(`Merging dev into ${branch} changed content`)
    const pushed = yield* push(ctx.repo, merged.commit, branch)
    if (pushed._tag !== "Pushed")
      return yield* fail(`Could not update ${branch}: ${pushed._tag} ${pushed.detail}`)
    return merged.commit
  })

const requiredVerdict = (runs: ReadonlyArray<CheckRun>, required: RequiredCheck) => {
  const matching = runs
    .filter(
      (run) =>
        run.name === required.context &&
        (required.integrationId === undefined || run.app?.id === required.integrationId),
    )
    .sort((a, b) => b.id - a.id)
  const latest = matching[0]
  if (latest === undefined || latest.status !== "completed")
    return { _tag: "Pending", context: required.context } as const
  if (latest.conclusion !== null && passing.has(latest.conclusion))
    return { _tag: "Passed", context: required.context } as const
  return {
    _tag: "Failed",
    context: required.context,
    conclusion: latest.conclusion ?? "unknown",
  } as const
}

/**
 * Polls the check runs of a commit until every required check passed. A check that concluded badly,
 * or that is still missing when the budget ends, fails; the pull request is left open.
 */
export const awaitChecks = (ctx: Context, sha: string, required: ReadonlyArray<RequiredCheck>) =>
  Effect.gen(function* () {
    const attempts = Math.max(1, Math.ceil(ctx.waitMs / ctx.pollMs))
    for (let attempt = 1; ; attempt++) {
      const runs = yield* ctx.api.checkRuns(sha)
      const verdicts = required.map((check) => requiredVerdict(runs, check))
      const failed = verdicts.find((verdict) => verdict._tag === "Failed")
      if (failed !== undefined)
        return yield* fail(
          `The required check ${failed.context} concluded ${failed.conclusion} on ${sha}; the reconcile pull request stays open`,
        )
      const pending = verdicts.filter((verdict) => verdict._tag === "Pending")
      if (pending.length === 0) return
      if (attempt >= attempts)
        return yield* fail(
          `Timed out waiting for ${pending.map((verdict) => verdict.context).join(", ")} on ${sha}; the reconcile pull request stays open`,
        )
      yield* ctx.sleep(ctx.pollMs)
    }
  })

const reconcileBody = (ctx: Context, release: Pull, main: string, tree: string) =>
  [
    `Makes \`main\` an ancestor of \`dev\` again after the squash merge of #${release.number} (\`${main.slice(0, 12)}\`), without changing \`dev\`'s tree.`,
    "",
    `\`main\`'s tree (\`${tree.slice(0, 12)}\`) equals the tree of the released \`dev\` head \`${release.head.sha.slice(0, 12)}\`, so the merge uses \`-s ours\`. Checked: \`git diff\` between \`dev\` and this branch is empty, and \`main\` and the released head are both ancestors of the result.`,
    "",
    "Merges with a merge commit once the required checks pass, pinned to the head checked here.",
    "",
    footer(ctx),
  ].join("\n")

/**
 * After a squash into `main`, makes `main` an ancestor of `dev` without changing `dev`: verifies
 * that `main`'s tree is the tree of the released `dev` head, merges `main` into `dev` with `-s
 * ours` on a reconcile branch, opens the pull request, waits for the required checks and merges it
 * with a merge commit pinned to the checked head. It is idempotent and driven by the current heads,
 * not by the event: a rerun reuses the branch and pull request it finds.
 */
export const reconcileMainIntoDev = (ctx: Context) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const main = yield* needBranch(ctx, "main")
    let dev = yield* needBranch(ctx, "dev")
    if (yield* isAncestor(repo, main, dev)) {
      yield* Console.log(`main ${main} is already an ancestor of dev ${dev}`)
      return { _tag: "AlreadyReconciled" } as const satisfies MainOutcome
    }

    const release = yield* releasePull(ctx, main)
    const released = release.head.sha
    const [mainTree, releasedTree] = yield* Effect.all([
      treeOf(repo, main),
      treeOf(repo, released),
    ]).pipe(
      Effect.mapError(
        () =>
          new ReconcileError({ detail: `The released dev head ${released} is not in the clone` }),
      ),
    )
    if (mainTree !== releasedTree)
      return yield* fail(
        `main's tree ${mainTree} differs from the tree ${releasedTree} of the released dev head ${released}; main holds content dev never had, so an ours merge would drop it. A person must reconcile`,
      )
    if (!(yield* isAncestor(repo, released, dev)))
      return yield* fail(`The released dev head ${released} is not part of dev's history`)

    const rules = yield* ctx.api.rules("dev")
    if (rules.mergeMethods !== undefined && !rules.mergeMethods.includes("merge"))
      return yield* fail(
        "The rules for dev do not allow merge commits; enable the merge method in the dev ruleset (and merge commits on the repository)",
      )
    if (rules.checks.length === 0)
      return yield* fail(
        "The rules for dev require no status checks; refusing to merge unvalidated",
      )

    const branch = `reconcile/main-${main.slice(0, 12)}`
    let head = yield* fetchBranch(repo, branch)
    if (head === undefined) {
      yield* checkout(repo, dev)
      const created = yield* mergeOurs(
        repo,
        main,
        `chore: reconcile main into dev after the release squash (#${release.number})`,
      )
      const unchanged = yield* git(repo, ["diff", "--quiet", dev, created])
      if (unchanged.code !== 0)
        return yield* fail("The -s ours merge changed dev's content; not pushing it")
      const pushed = yield* push(repo, created, branch)
      if (pushed._tag === "Pushed") head = created
      else if (pushed._tag === "Raced") head = yield* needBranch(ctx, branch)
      else return yield* fail(`Could not push ${branch}: ${pushed._tag} ${pushed.detail}`)
    }
    yield* verifyOwnBranch(ctx, head, main, dev)

    const known = yield* ctx.api.pullsFromBranch(branch, "dev")
    const mine = known.filter(
      (pull) => pull.head.ref === branch && pull.head.repo?.id === pull.base.repo?.id,
    )
    if (mine.some((pull) => pull.merged_at !== null))
      return yield* fail(`A pull request from ${branch} was merged but main is not in dev`)
    let pull = mine.find((candidate) => candidate.state === "open")
    if (pull === undefined) {
      if (mine.length > 0)
        return yield* fail(
          `The pull request from ${branch} was closed without merging; reopen it or delete the branch to try again`,
        )
      pull = yield* ctx.api.createPull({
        head: branch,
        base: "dev",
        title: "chore: reconcile main into dev after the release squash",
        body: reconcileBody(ctx, release, main, mainTree),
      })
    }
    const number = pull.number

    for (let round = 1; round <= mergeRounds; round++) {
      head = yield* needBranch(ctx, branch)
      dev = yield* needBranch(ctx, "dev")
      yield* verifyOwnBranch(ctx, head, main, dev)
      const current = yield* ctx.api.pull(number)
      if (current.state !== "open" || current.base.ref !== "dev")
        return yield* fail(`Pull request #${number} is no longer an open pull request into dev`)
      if (current.head.sha !== head) {
        // GitHub has not caught up with a push, or the branch moved: look again.
        yield* ctx.sleep(ctx.pollMs)
        continue
      }
      yield* awaitChecks(ctx, head, rules.checks)
      if ((yield* needBranch(ctx, branch)) !== head) continue

      // The checks can take an hour, in which dev may have moved. GitHub merges into the dev of that
      // instant, so the content check is made again against the latest dev, right before the merge.
      dev = yield* needBranch(ctx, "dev")
      yield* requireNeutral(ctx, head, dev)
      const outcome = yield* ctx.api.merge(number, {
        sha: head,
        method: "merge",
        title: `chore: reconcile main into dev after the release squash (#${release.number})`,
      })
      if (outcome.merged) {
        const after = yield* needBranch(ctx, "dev")
        if (!(yield* isAncestor(repo, main, after)))
          return yield* fail(`Merged #${number} but main is still not an ancestor of dev`)
        yield* Console.log(`Merged #${number}: main is now an ancestor of dev ${after}`)
        return {
          _tag: "Reconciled",
          pull: number,
          merge: outcome.sha,
        } as const satisfies MainOutcome
      }
      if (/not allowed|merge commits are not/i.test(outcome.message))
        return yield* fail(
          `GitHub refuses merge commits: ${outcome.message}. Enable merge commits on the repository`,
        )
      yield* Console.log(
        `Round ${round}: GitHub did not merge #${number} (${outcome.status}): ${outcome.message}`,
      )
      dev = yield* needBranch(ctx, "dev")
      if (!(yield* isAncestor(repo, dev, head))) yield* updateOwnBranch(ctx, head, branch, dev)
      else yield* ctx.sleep(ctx.pollMs)
    }
    return yield* fail(`Could not merge #${number} after ${mergeRounds} rounds`)
  })

// --- dev into open pull requests ------------------------------------------------------------

/** What happened to one open pull request. */
export interface PullOutcome {
  readonly number: number
  readonly branch: string
  readonly result:
    | "up-to-date"
    | "merged"
    | "ours"
    | "conflict"
    | "conflict-known"
    | "skipped"
    | "failed"
  readonly detail: string
}

const safeBranch = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$/

/** The branch that holds HolyAgent's own state; it is never a pull request's branch to update. */
const stateBranch = "holyagent/state"

/**
 * Why a pull request is left alone, or undefined when it is a same-repository pull request into
 * dev.
 */
const ineligible = (pull: Pull): string | undefined => {
  const branch = pull.head.ref
  if (pull.state !== "open" || pull.base.ref !== "dev") return "not an open pull request into dev"
  if (pull.head.repo === null || pull.head.repo.id !== pull.base.repo?.id)
    return "its branch is not in this repository"
  if (
    !safeBranch.test(branch) ||
    branch.includes("..") ||
    branch.includes("//") ||
    /[/.]$|\.lock$/.test(branch)
  )
    return "its branch name is not a plain branch name"
  if (branch === "main" || branch === "dev" || branch === "HEAD")
    return "its branch is a protected release branch"
  if (branch === stateBranch) return "its branch is the HolyAgent state branch"
  if (branch.startsWith("reconcile/")) return "it is a reconcile branch"
  if (/^release\/[^/]+\/integration$/.test(branch)) return "its branch is protected"
  return undefined
}

/**
 * Decides whether a conflicting merge of `dev` into a branch is only the squash's doing. That holds
 * when every commit dev gained since the branch diverged is a content-free merge or the exact
 * squash of a merged pull request whose head the branch already contains: the tree of the squash
 * commit equals Git's own merge of that head onto the squash's parent. Keeping the branch's tree is
 * then right, and a later squash of the branch carries only its own changes.
 */
const squashOnlyConflict = (ctx: Context, tip: string, dev: string, merged: ReadonlyArray<Pull>) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const base = yield* gitOut(repo, ["merge-base", tip, dev])
    const chain = (yield* gitOut(repo, ["rev-list", "--first-parent", "--max-count=200", dev]))
      .split("\n")
      .filter((line) => line !== "")
    const index = chain.indexOf(base)
    if (index <= 0) return "dev's new history is not on its first-parent line"
    for (const commit of chain.slice(0, index)) {
      const parents = yield* parentsOf(repo, commit)
      const [parent] = parents
      if (parent === undefined) return `${commit} has no parent`
      const tree = yield* treeOf(repo, commit)
      if (parents.length === 2) {
        if (tree === (yield* treeOf(repo, parent))) continue
        return `${commit} is a merge that changes content`
      }
      if (parents.length !== 1) return `${commit} is not a squash commit`
      const squashed = merged.find((pull) => pull.merge_commit_sha === commit)
      if (squashed === undefined || !fullSha.test(squashed.head.sha))
        return `${commit} is not the squash of a known pull request`
      if (!(yield* isAncestor(repo, squashed.head.sha, tip)))
        return `the branch does not contain #${squashed.number}, which dev gained in ${commit}`
      const result = yield* git(repo, ["merge-tree", "--write-tree", parent, squashed.head.sha])
      if (result.code !== 0 || result.stdout.split("\n")[0] !== tree)
        return `${commit} is not the exact squash of #${squashed.number}`
    }
    return undefined
  })

const conflictMarker = (files: ReadonlyArray<string>) => {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update([...files].sort().join("\0"))
  return `<!-- reconcile-conflict:${hasher.digest("hex").slice(0, 16)} -->`
}

/**
 * The longest path shown in the comment: with the 30 listed paths it stays far below GitHub's 65536
 * characters.
 */
const maxShownName = 200

const safeName = (name: string) => {
  const chars = Array.from(name, (char) =>
    char === "`" || char < " " || char === "\u007f" ? "?" : char,
  )
  return chars.length > maxShownName
    ? `${chars.slice(0, maxShownName).join("")}...`
    : chars.join("")
}

/** The one comment a conflicting pull request gets; the marker keeps a rerun from posting it again. */
export const conflictComment = (
  ctx: Context,
  dev: string,
  files: ReadonlyArray<string>,
  marker: string,
) => {
  const shown = files.slice(0, 30).map((file) => `- \`${safeName(file)}\``)
  if (files.length > shown.length) shown.push(`- and ${files.length - shown.length} more`)
  return [
    `\`dev\` (\`${dev.slice(0, 12)}\`) moved after this branch last held it, and merging it conflicts in:`,
    "",
    ...shown,
    "",
    "This branch was left untouched. Merge `dev` into it and resolve the conflicts, so the pull request into `dev` stays mergeable.",
    "",
    footer(ctx),
    marker,
  ].join("\n")
}

const updatePull = (ctx: Context, pull: Pull, mergedPulls: ReadonlyArray<Pull>) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const branch = pull.head.ref
    const outcome = (result: PullOutcome["result"], detail: string): PullOutcome => ({
      number: pull.number,
      branch,
      result,
      detail,
    })
    for (let attempt = 1; attempt <= 3; attempt++) {
      const dev = yield* needBranch(ctx, "dev")
      const tip = yield* fetchBranch(repo, branch)
      if (tip === undefined) return outcome("skipped", "its branch no longer exists")
      if (yield* isAncestor(repo, dev, tip))
        return outcome("up-to-date", `already holds dev ${dev}`)

      yield* checkout(repo, tip)
      const attemptMerge = yield* merge(repo, dev, `Merge branch 'dev' into ${branch}`)
      let result: "merged" | "ours"
      let commit: string
      if (attemptMerge._tag === "Merged") {
        result = "merged"
        commit = attemptMerge.commit
      } else {
        const reason = yield* squashOnlyConflict(ctx, tip, dev, mergedPulls)
        if (reason !== undefined) {
          const marker = conflictMarker(attemptMerge.files)
          const comments = yield* ctx.api.comments(pull.number)
          if (comments.some((comment) => comment.body?.includes(marker) === true))
            return outcome(
              "conflict-known",
              `conflicts in ${attemptMerge.files.join(", ")}; already commented (${reason})`,
            )
          yield* ctx.api.comment(pull.number, conflictComment(ctx, dev, attemptMerge.files, marker))
          return outcome(
            "conflict",
            `conflicts in ${attemptMerge.files.join(", ")}; commented (${reason})`,
          )
        }
        yield* checkout(repo, tip)
        commit = yield* mergeOurs(repo, dev, `Merge branch 'dev' into ${branch}`)
        if ((yield* treeOf(repo, commit)) !== (yield* treeOf(repo, tip)))
          return outcome("failed", "the ours merge changed the branch's content; not pushing it")
        result = "ours"
      }

      // The pull request may have changed while the merge was prepared: push only to the same open
      // pull request into dev. The push itself is never forced, so a branch that moved is refused.
      const fresh = yield* ctx.api.pull(pull.number)
      const changed = ineligible(fresh)
      if (changed !== undefined || fresh.head.ref !== branch)
        return outcome("skipped", `changed while it was updated: ${changed ?? "other branch"}`)
      const pushed = yield* push(repo, commit, branch)
      if (pushed._tag === "Pushed") return outcome(result, `pushed ${commit}`)
      if (pushed._tag === "Protected")
        return outcome("skipped", `its branch is protected: ${pushed.detail}`)
      if (pushed._tag === "Refused") return outcome("failed", `push refused: ${pushed.detail}`)
      yield* Console.log(`#${pull.number}: ${branch} moved (attempt ${attempt}); deciding again`)
    }
    return outcome("failed", "its branch kept moving; the next squash into dev tries again")
  })

/**
 * After a squash into `dev`, brings every open same-repository pull request into `dev` up to date:
 * merges `dev` when that is clean, keeps the branch's tree when the conflict is only the squash's
 * own (see `squashOnlyConflict`), and otherwise leaves the branch untouched and comments once. The
 * work is driven by the current open pull requests, so reruns and skipped events converge.
 */
export const reconcileDevIntoPulls = (ctx: Context) =>
  Effect.gen(function* () {
    yield* needBranch(ctx, "dev")
    const pulls = yield* ctx.api.openPulls("dev")
    const mergedPulls = yield* ctx.api.mergedPulls("dev")
    const outcomes: PullOutcome[] = []
    for (const pull of pulls) {
      const reason = ineligible(pull)
      if (reason !== undefined) {
        outcomes.push({
          number: pull.number,
          branch: pull.head.ref,
          result: "skipped",
          detail: reason,
        })
        continue
      }
      outcomes.push(
        yield* updatePull(ctx, pull, mergedPulls).pipe(
          Effect.catch((error: Failure) =>
            Effect.succeed<PullOutcome>({
              number: pull.number,
              branch: pull.head.ref,
              result: "failed",
              detail: error.message,
            }),
          ),
        ),
      )
    }
    for (const entry of outcomes)
      yield* Console.log(
        `#${entry.number} ${entry.branch}: ${entry.result} (${entry.detail.replace(/\s+/g, " ")})`,
      )
    const failed = outcomes.filter((entry) => entry.result === "failed")
    if (failed.length > 0)
      return yield* fail(
        `Could not update ${failed.map((entry) => `#${entry.number}`).join(", ")}; the others were handled`,
      )
    return outcomes
  })

// --- entry point ----------------------------------------------------------------------------

const repositoryName = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
const tokenShape = /^[\x21-\x7e]{20,255}$/

/**
 * Runs the reconciliation for a push to `main` or `dev`. The environment is read and checked first:
 * `RECONCILE_TOKEN` (a token that is not the workflow token, because pushes and pull requests made
 * with that one start no workflows, so the required checks would never run), `GITHUB_REPOSITORY`,
 * and optionally `GITHUB_SERVER_URL` and `GITHUB_RUN_ID` for the link in comments.
 */
export const main = (
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
) =>
  Effect.gen(function* () {
    const [branch, ...rest] = args
    if ((branch !== "main" && branch !== "dev") || rest.length > 0)
      return yield* new Usage({ args })
    if (env["GITHUB_REF"] !== undefined && env["GITHUB_REF"] !== `refs/heads/${branch}`)
      return yield* fail(`The workflow ref ${env["GITHUB_REF"]} is not ${branch}`)
    const token = env["RECONCILE_TOKEN"] ?? ""
    if (!tokenShape.test(token))
      return yield* fail(
        "RECONCILE_TOKEN is not set. Pushes and pull requests made with the workflow token start no workflows, so the required checks would never run; add a token that is not GITHUB_TOKEN (see docs/development.md, Reconciling after a squash)",
      )
    const repository = env["GITHUB_REPOSITORY"] ?? ""
    if (
      !repositoryName.test(repository) ||
      repository.split("/").some((part) => /^\.+$/.test(part))
    )
      return yield* fail("GITHUB_REPOSITORY is not owner/name")
    if (env["GITHUB_SERVER_URL"] !== undefined && env["GITHUB_SERVER_URL"] !== "https://github.com")
      return yield* fail("Only github.com is supported")
    const runId = env["GITHUB_RUN_ID"] ?? ""
    const runUrl = /^[0-9]{1,20}$/.test(runId)
      ? `https://github.com/${repository}/actions/runs/${runId}`
      : undefined
    yield* Console.log(`::add-mask::${token}`)
    yield* Console.log(`::add-mask::${authHeaderSecret(token)}`)

    const repo: GitRepo = {
      dir: process.cwd(),
      env: gitEnv(botIdentity),
      auth: gitEnv(botIdentity, token),
    }
    const origin = yield* gitOut(repo, ["remote", "get-url", "origin"])
    if (
      origin.replace(/\.git$/, "").toLowerCase() !==
      `https://github.com/${repository}`.toLowerCase()
    )
      return yield* fail(`origin is ${origin}, not https://github.com/${repository}`)
    yield* resolve(repo, "HEAD")

    const ctx: Context = {
      repository,
      repo,
      api: makeGitHub({ repository, token }),
      sleep: (milliseconds) => Effect.sleep(milliseconds),
      pollMs: 30_000,
      waitMs: 75 * 60_000,
      ...(runUrl === undefined ? {} : { runUrl }),
    }
    if (branch === "main") yield* reconcileMainIntoDev(ctx)
    else yield* reconcileDevIntoPulls(ctx)
  }).pipe(
    Effect.catch((error: Failure | Usage) =>
      Console.error(`::error::${error._tag}: ${error.message.replace(/\s+/g, " ")}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2), process.env))
