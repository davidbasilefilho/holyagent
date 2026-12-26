import { tmpdir } from "node:os"
import { isAbsolute, join } from "node:path"

import { $ } from "bun"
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
  mergePreferOurs,
  parentsOf,
  push,
  resolve,
  treeOf,
  withWorktree,
} from "./reconcile-git.ts"
import { type ApiError, type GitHubApi, makeGitHub, type Pull } from "./reconcile-github.ts"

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

/** What a reconciliation needs: the clone, GitHub and the link back to the run. */
export interface Context {
  readonly repository: string
  readonly repo: GitRepo
  readonly api: GitHubApi
  readonly runUrl?: string
  /**
   * Runs once per push attempt, after the reconcile commit exists and before the last look at `dev`
   * and the push, which is where a real race with another push to `dev` lands. A run leaves it
   * unset; tests use it to move `dev` at that moment.
   */
  readonly beforePush?: Effect.Effect<void>
  /**
   * Rebuilds the generated files of a merged tree in the folder and type-checks it, after `next`
   * was merged into `dev`. A failure keeps the merge from being pushed.
   */
  readonly regenerate?: (dir: string) => Effect.Effect<void, ReconcileError>
}

const fullSha = /^[0-9a-f]{40}$/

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
  | { readonly _tag: "Reconciled"; readonly merge: string }

/** How many times the merge is built again on a `dev` that moved before the push. */
const pushAttempts = 3

/** The branches a release can come from: `next`, and `dev` for the releases made before `next`. */
const releaseBranches = ["next", "dev"] as const
type ReleaseBranch = (typeof releaseBranches)[number]

/** The one merged pull request from `next` or `dev` to `main` whose result is the head of `main`. */
const releasePull = (ctx: Context, main: string) =>
  Effect.gen(function* () {
    const pulls = yield* ctx.api.commitPulls(main)
    const releases = pulls.filter(
      (pull) =>
        pull.merged_at !== null &&
        pull.merge_commit_sha === main &&
        pull.base.ref === "main" &&
        releaseBranches.some((branch) => branch === pull.head.ref) &&
        pull.head.repo !== null &&
        pull.head.repo.id === pull.base.repo?.id &&
        fullSha.test(pull.head.sha),
    )
    const [release] = releases
    if (releases.length !== 1 || release === undefined)
      return yield* fail(
        `main ${main} is not the merge of exactly one pull request from next or dev; it needs a person, not an automatic reconcile`,
      )
    const from: ReleaseBranch = release.head.ref === "next" ? "next" : "dev"
    return { ...release, from }
  })

/**
 * Fails unless merging `head` into the branch's head `dev` is a no-op: Git's own merge of the two
 * must be clean and have exactly `dev`'s tree. This is the invariant the reconcile exists to keep,
 * and it holds for any history, so the pushed commit cannot revert or add content however it was
 * made.
 */
const requireNeutral = (ctx: Context, head: string, dev: string, into: ReleaseBranch) =>
  Effect.gen(function* () {
    const tree = yield* treeOf(ctx.repo, dev)
    const merged = yield* git(ctx.repo, ["merge-tree", "--write-tree", dev, head])
    if (merged.code !== 0 || merged.stdout.split("\n")[0] !== tree)
      return yield* fail(
        `Merging the reconcile commit ${head} into ${into} ${dev} would change ${into}'s content; not pushing it`,
      )
  })

/**
 * After a squash into `main`, makes `main` an ancestor of the branch it was released from without
 * changing that branch, and opens no pull request. The text below says `dev`; a release from `next`
 * does the same on `next`, and `dev` gets it with the rest of `next` (`reconcileNextIntoDev`). It
 * verifies that `main`'s tree is the tree of the released `dev` head, merges `main` into the
 * current `dev` with `-s ours`, checks that Git's merge of that commit and the latest `dev` has
 * exactly `dev`'s tree, and pushes it to `dev` as a plain fast-forward, never forced. If `dev`
 * moved first, the push is refused and the merge is built again on the new `dev`. It is idempotent
 * and driven by the current heads, not by the event: a run that finds `main` already in `dev` does
 * nothing.
 */
export const reconcileMainIntoDev = (ctx: Context) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const main = yield* needBranch(ctx, "main")
    for (const branch of releaseBranches) {
      const head = yield* fetchBranch(repo, branch)
      if (head !== undefined && (yield* isAncestor(repo, main, head))) {
        yield* Console.log(`main ${main} is already an ancestor of ${branch} ${head}`)
        return { _tag: "AlreadyReconciled" } as const satisfies MainOutcome
      }
    }

    const release = yield* releasePull(ctx, main)
    const into = release.from
    let dev = yield* needBranch(ctx, into)
    const released = release.head.sha
    const [mainTree, releasedTree] = yield* Effect.all([
      treeOf(repo, main),
      treeOf(repo, released),
    ]).pipe(
      Effect.mapError(
        () =>
          new ReconcileError({
            detail: `The released ${into} head ${released} is not in the clone`,
          }),
      ),
    )
    if (mainTree !== releasedTree)
      return yield* fail(
        `main's tree ${mainTree} differs from the tree ${releasedTree} of the released ${into} head ${released}; main holds content ${into} never had, so an ours merge would drop it. A person must reconcile`,
      )

    for (let attempt = 1; attempt <= pushAttempts; attempt++) {
      if (!(yield* isAncestor(repo, released, dev)))
        return yield* fail(`The released ${into} head ${released} is not part of ${into}'s history`)

      yield* checkout(repo, dev)
      const created = yield* mergeOurs(
        repo,
        main,
        `:broom: chore: reconcile main into ${into} after the release squash (#${release.number})`,
      )
      if ((yield* treeOf(repo, created)) !== (yield* treeOf(repo, dev)))
        return yield* fail(`The -s ours merge changed ${into}'s content; not pushing it`)
      if (ctx.beforePush !== undefined) yield* ctx.beforePush

      // The check that matters is against the dev of this instant, not the one the commit was made
      // from; the push below is refused if dev moved after it.
      const latest = yield* needBranch(ctx, into)
      yield* requireNeutral(ctx, created, latest, into)
      const pushed = yield* push(repo, created, into)
      if (pushed._tag === "Pushed") {
        const after = yield* needBranch(ctx, into)
        if (!(yield* isAncestor(repo, main, after)))
          return yield* fail(`Pushed ${created} but main is still not an ancestor of ${into}`)
        yield* Console.log(`Pushed ${created}: main is now an ancestor of ${into} ${after}`)
        return { _tag: "Reconciled", merge: created } as const satisfies MainOutcome
      }
      if (pushed._tag === "Protected")
        return yield* fail(
          `GitHub refused the push to ${into}: ${pushed.detail}. The GitHub App must be an always bypass actor on the ${into} ruleset (docs/maintain/development.md, Reconciling after a squash)`,
        )
      if (pushed._tag === "Refused")
        return yield* fail(`Could not push to ${into}: ${pushed.detail}`)

      yield* Console.log(`Attempt ${attempt}: ${into} moved before the push; deciding again`)
      dev = yield* needBranch(ctx, into)
      if (yield* isAncestor(repo, main, dev)) {
        yield* Console.log(`main ${main} is now an ancestor of ${into} ${dev}`)
        return { _tag: "AlreadyReconciled" } as const satisfies MainOutcome
      }
    }
    return yield* fail(`${into} kept moving; main is not in ${into} after ${pushAttempts} attempts`)
  })

// --- next into dev --------------------------------------------------------------------------

/** What `reconcileNextIntoDev` did. `kept` names the pull requests that lost lines to `dev`. */
export type NextOutcome =
  | { readonly _tag: "NoNext" }
  | { readonly _tag: "AlreadyReconciled" }
  | {
      readonly _tag: "Reconciled"
      readonly merge: string
      readonly kept: ReadonlyArray<KeptConflict>
    }

/** The files where a pull request into `next` and `dev` had changed the same lines. */
export interface KeptConflict {
  readonly number: number
  readonly files: ReadonlyArray<string>
}

// The build writes these again after the merge, so a conflict in one says nothing to a reader.
const generated = /(^|\/)dist(-standalone)?\//

/**
 * Brings one first-parent commit of `next` into the checked-out `dev`. The squash of a promotion
 * (`dev` into `next`) and a merge that changed nothing hold only what `dev` already has, so `dev`
 * keeps its files. The squash of any other merged pull request brings its change, except where both
 * changed the same lines: there `dev` stays, so the version in development is not overwritten.
 * Anything else fails, because a commit that no merged pull request made was reviewed and tested by
 * nothing.
 */
const bringCommit = (ctx: Context, dev: string, commit: string) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const [parent, ...others] = yield* parentsOf(repo, commit)
    if (parent === undefined || others.length > 1)
      return yield* fail(`next holds ${commit}, which is no squash and no merge of main`)
    const tree = yield* treeOf(repo, commit)
    if (others.length === 1) {
      if (tree !== (yield* treeOf(repo, parent)))
        return yield* fail(`next holds ${commit}, a merge that changes files`)
      yield* mergeOurs(repo, commit, ":broom: chore: reconcile next into dev")
      return undefined
    }
    const pull = (yield* ctx.api.commitPulls(commit)).find(
      (entry) =>
        entry.merged_at !== null &&
        entry.merge_commit_sha === commit &&
        entry.base.ref === "next" &&
        entry.head.repo !== null &&
        entry.head.repo.id === entry.base.repo?.id &&
        fullSha.test(entry.head.sha),
    )
    if (pull === undefined)
      return yield* fail(
        `next holds ${commit}, which is not the squash of a pull request into next; it needs a person`,
      )
    const message = `:broom: chore: reconcile next into dev (#${pull.number})`
    if (pull.head.ref === "dev") {
      if (!(yield* isAncestor(repo, pull.head.sha, dev)))
        return yield* fail(`The promoted dev head ${pull.head.sha} is not part of dev's history`)
      if (tree !== (yield* treeOf(repo, pull.head.sha)))
        return yield* fail(
          `next's ${commit} differs from the promoted dev head ${pull.head.sha}; it needs a person`,
        )
      yield* mergeOurs(repo, commit, message)
      return undefined
    }
    const merged = yield* merge(repo, commit, message)
    if (merged._tag === "Merged") return { number: pull.number, files: [] }
    yield* mergePreferOurs(repo, commit, message)
    return {
      number: pull.number,
      files: merged.files.filter((file) => !generated.test(file)),
    }
  })

const versionLine = /^( {2}"version": )"([^"]+)"/m

/** Puts `dev`'s own version back when a merge brought `next`'s, and rebuilds the generated files. */
const finishMerge = (ctx: Context, dev: string) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    const own = versionLine.exec((yield* git(repo, ["show", `${dev}:package.json`])).stdout)?.[2]
    const file = Bun.file(join(repo.dir, "package.json"))
    yield* Effect.tryPromise({
      try: async () => {
        if (own === undefined || !(await file.exists())) return
        const text = await file.text()
        await Bun.write(file, text.replace(versionLine, `$1"${own}"`))
      },
      catch: () => new ReconcileError({ detail: "Could not keep dev's version in package.json" }),
    })
    if (ctx.regenerate !== undefined) yield* ctx.regenerate(repo.dir)
    yield* gitOut(repo, ["add", "--all"])
    yield* gitOut(repo, ["commit", "--quiet", "--amend", "--no-edit", "--allow-empty"])
  })

const keptMarker = "<!-- reconcile-next-kept -->"

const keptComment = (ctx: Context, merge: string, files: ReadonlyArray<string>) =>
  [
    `This is now in \`dev\` too (\`${merge.slice(0, 12)}\`). \`dev\` had changed the same lines, and its version was kept in:`,
    "",
    ...listFiles(files),
    "",
    "Check that what this fixes is fixed there too. Where it is not, or the version from `next` is the better one, bring it with a pull request into `dev`.",
    "",
    footer(ctx),
    keptMarker,
  ].join("\n")

/**
 * Brings everything `next` has gained into `dev`, one pull request at a time and with no question:
 * `next` closes the current version and `dev` develops the one after it, so `dev` must hold every
 * fix. Where both changed the same lines `dev` stays, and the pull request gets a comment naming
 * the files, so whoever merged it can bring the change there where it is still needed. `dev` keeps
 * its own version number, the generated files are rebuilt, and a result that does not build or
 * type-check is not pushed. The push is a plain fast-forward.
 */
export const reconcileNextIntoDev = (ctx: Context) =>
  Effect.gen(function* () {
    const repo = ctx.repo
    for (let attempt = 1; attempt <= pushAttempts; attempt++) {
      const next = yield* fetchBranch(repo, "next")
      if (next === undefined) return { _tag: "NoNext" } as const satisfies NextOutcome
      const dev = yield* needBranch(ctx, "dev")
      if (yield* isAncestor(repo, next, dev)) {
        yield* Console.log(`next ${next} is already an ancestor of dev ${dev}`)
        return { _tag: "AlreadyReconciled" } as const satisfies NextOutcome
      }
      const commits = (yield* gitOut(repo, [
        "rev-list",
        "--first-parent",
        "--reverse",
        `${dev}..${next}`,
      ])).split("\n")
      yield* checkout(repo, dev)
      const brought: KeptConflict[] = []
      for (const commit of commits) {
        const change = yield* bringCommit(ctx, dev, commit)
        if (change !== undefined) brought.push(change)
      }
      const kept = brought.filter((change) => change.files.length > 0)
      if (brought.length > 0)
        yield* finishMerge(ctx, dev).pipe(
          Effect.mapError(
            (error) =>
              new ReconcileError({
                detail: `${error.message}${kept.length === 0 ? "" : ` (dev's version was kept in ${kept.flatMap((change) => change.files).join(", ")})`}`,
              }),
          ),
        )
      const created = yield* resolve(repo, "HEAD")
      if (brought.length === 0 && (yield* treeOf(repo, created)) !== (yield* treeOf(repo, dev)))
        return yield* fail("Bringing next's history into dev changed dev's files; not pushing it")
      if (ctx.beforePush !== undefined) yield* ctx.beforePush

      const pushed = yield* push(repo, created, "dev")
      if (pushed._tag === "Pushed") {
        yield* Console.log(`Pushed ${created}: next ${next} is now an ancestor of dev`)
        for (const change of kept)
          yield* ctx.api.comment(change.number, keptComment(ctx, created, change.files))
        return { _tag: "Reconciled", merge: created, kept } as const satisfies NextOutcome
      }
      if (pushed._tag !== "Raced")
        return yield* fail(`Could not push next's changes to dev: ${pushed.detail}`)
      yield* Console.log(`Attempt ${attempt}: dev moved before the push; deciding again`)
    }
    return yield* fail(`dev kept moving; next is not in dev after ${pushAttempts} attempts`)
  })

// --- dev into open pull requests ------------------------------------------------------------

/** What happened to one open pull request. */
export interface PullOutcome {
  readonly number: number
  readonly branch: string
  readonly result:
    | "up-to-date"
    | "mergeable"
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
  if (branch === "main" || branch === "next" || branch === "dev" || branch === "HEAD")
    return "its branch is a protected release branch"
  if (branch === stateBranch) return "its branch is the HolyAgent state branch"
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

/**
 * Whether `tip` holds the commits of a pull request that `dev` has since gained as a squash. Until
 * `dev` is merged into such a branch, its pull request lists the squashed changes as its own.
 */
const holdsSquashedWork = (ctx: Context, tip: string, dev: string, merged: ReadonlyArray<Pull>) =>
  Effect.gen(function* () {
    const gained = new Set(
      (yield* gitOut(ctx.repo, ["rev-list", "--first-parent", `${tip}..${dev}`])).split("\n"),
    )
    for (const pull of merged)
      if (
        pull.merge_commit_sha !== null &&
        gained.has(pull.merge_commit_sha) &&
        fullSha.test(pull.head.sha) &&
        (yield* isAncestor(ctx.repo, pull.head.sha, tip))
      )
        return true
    return false
  })

/**
 * The hidden marker of the conflict comment: it covers the conflicting files and the branch tip, so
 * a rerun on the same branch does not post again, while a branch the author pushed to and that
 * conflicts again gets a new comment.
 */
const conflictMarker = (tip: string, files: ReadonlyArray<string>) => {
  const hasher = new Bun.CryptoHasher("sha256")
  hasher.update([tip, ...[...files].sort()].join("\0"))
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

/** The first 30 files as a Markdown list, and how many more there are. */
const listFiles = (files: ReadonlyArray<string>) => {
  const shown = files.slice(0, 30).map((file) => `- \`${safeName(file)}\``)
  if (files.length > shown.length) shown.push(`- and ${files.length - shown.length} more`)
  return shown
}

/** The one comment a conflicting pull request gets; the marker keeps a rerun from posting it again. */
export const conflictComment = (
  ctx: Context,
  dev: string,
  files: ReadonlyArray<string>,
  marker: string,
) => {
  return [
    `\`dev\` (\`${dev.slice(0, 12)}\`) moved after this branch last held it, and merging it conflicts in:`,
    "",
    ...listFiles(files),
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
        // GitHub tests and merges the pull request as its merge with dev, so a push here would only
        // start its validation again.
        if (!(yield* holdsSquashedWork(ctx, tip, dev, mergedPulls)))
          return outcome("mergeable", "merges cleanly as it is")
        result = "merged"
        commit = attemptMerge.commit
      } else {
        const reason = yield* squashOnlyConflict(ctx, tip, dev, mergedPulls)
        if (reason !== undefined) {
          const marker = conflictMarker(tip, attemptMerge.files)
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
 * After a squash into `dev`, keeps every open same-repository pull request into `dev` mergeable.
 * One that merges cleanly is left alone, unless its branch holds the squashed commits: then `dev`
 * is merged into it. When the conflict is only the squash's own (see `squashOnlyConflict`) the
 * branch keeps its tree, and any other conflict leaves the branch untouched and comments once. The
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

// --- a push to dev --------------------------------------------------------------------------

/**
 * After a push to `dev` or `next`: first makes `main` an ancestor of the branch it was released
 * from when it is not (the same `reconcileMainIntoDev`, with every guard), then brings `next` into
 * `dev`, then brings the open pull requests up to date. A run on `main` uses `main`'s own copy of
 * this script, so a defect fixed on `dev` never reaches its rerun; healing here lets the next push
 * to `dev` restore ancestry with the fixed script. Every step runs even when an earlier one fails,
 * and the run fails if any did.
 */
export const reconcileDev = (ctx: Context) =>
  Effect.gen(function* () {
    const settle = <A>(step: Effect.Effect<A, Failure>) =>
      step.pipe(
        Effect.as(undefined),
        Effect.catch((error: Failure) => Effect.succeed(error.message)),
      )
    const mainFailure = yield* settle(reconcileMainIntoDev(ctx))
    const nextFailure = yield* settle(reconcileNextIntoDev(ctx))
    const pullsFailure = yield* settle(reconcileDevIntoPulls(ctx))
    const failures = [
      ...(mainFailure === undefined ? [] : [`main is not reconciled: ${mainFailure}`]),
      ...(nextFailure === undefined ? [] : [`next is not an ancestor of dev: ${nextFailure}`]),
      ...(pullsFailure === undefined ? [] : [pullsFailure]),
    ]
    if (failures.length > 0) return yield* fail(failures.join("; "))
  })

// --- where the merges run -------------------------------------------------------------------

/**
 * Runs the reconciliation of `branch` in a work tree of its own under `tempRoot`, not in the clone
 * the process runs from. A same-repository pull request branch is checked out and cleaned during
 * the run, and its files can include a modified copy of this script or of `node_modules`; in the
 * clone's own work tree they would replace the code the process runs and, later, loads while it
 * holds the token. The work tree is removed afterwards.
 */
export const reconcileIn = (branch: "main" | "dev", ctx: Context, tempRoot: string) =>
  withWorktree(ctx.repo, tempRoot, (repo) =>
    branch === "main"
      ? Effect.asVoid(reconcileMainIntoDev({ ...ctx, repo }))
      : reconcileDev({ ...ctx, repo }),
  )

/**
 * Installs, builds and type-checks the merged tree. The commands get neither the App token nor the
 * Git credential, and mise trusts the folder only for them.
 */
const regenerate = (dir: string): Effect.Effect<void, ReconcileError> =>
  Effect.gen(function* () {
    const { RECONCILE_TOKEN: _token, ...env } = process.env
    for (const command of [
      ["bun", "install", "--frozen-lockfile", "--ignore-scripts"],
      ["mise", "run", "build"],
      ["mise", "run", "check"],
    ]) {
      const result = yield* Effect.tryPromise({
        try: () =>
          $`${command}`
            .cwd(dir)
            .env({ ...env, MISE_TRUSTED_CONFIG_PATHS: dir })
            .quiet()
            .nothrow(),
        catch: () => new ReconcileError({ detail: `Cannot run ${command.join(" ")}` }),
      })
      if (result.exitCode !== 0)
        return yield* fail(
          `next merges into dev, but "${command.join(" ")}" fails on the result, so it was not pushed. Merge next into a branch of dev, fix it and open a pull request into dev: ${`${result.stdout.toString()}${result.stderr.toString()}`.trim().slice(-600)}`,
        )
    }
  })

// --- entry point ----------------------------------------------------------------------------

const repositoryName = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/
/**
 * What a usable token looks like: 20 to 4096 visible ASCII characters, so it cannot break the
 * header it travels in. GitHub documents tokens as opaque and their length changes (installation
 * tokens grew from 40 characters to about 520, `ghs_<app id>_<JWT>`, in 2026), so no length or
 * format beyond that is assumed.
 */
const tokenShape = /^[\x21-\x7e]{20,4096}$/

/**
 * Runs the reconciliation for a push to `main` or `dev`. The environment is read and checked first:
 * `RECONCILE_TOKEN` (the GitHub App installation token the workflow mints; the workflow token would
 * not do, because a push made with it starts no workflows and cannot bypass the `dev` ruleset),
 * `GITHUB_REPOSITORY`, and optionally `GITHUB_SERVER_URL` and `GITHUB_RUN_ID` for the link in
 * comments and `RUNNER_TEMP` for the folder of the work tree the merges run in (`reconcileIn`).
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
    if (token === "")
      return yield* fail(
        "RECONCILE_TOKEN is not set. It is the GitHub App installation token the workflow mints; the workflow token cannot push to dev or start the required checks (see docs/maintain/development.md, Reconciling after a squash)",
      )
    if (!tokenShape.test(token))
      return yield* fail(
        `RECONCILE_TOKEN is malformed: expected 20 to 4096 visible ASCII characters with no spaces or line breaks, got ${token.length} characters`,
      )
    const repository = env["GITHUB_REPOSITORY"] ?? ""
    if (
      !repositoryName.test(repository) ||
      repository.split("/").some((part) => /^\.+$/.test(part))
    )
      return yield* fail("GITHUB_REPOSITORY is not owner/name")
    if (env["GITHUB_SERVER_URL"] !== undefined && env["GITHUB_SERVER_URL"] !== "https://github.com")
      return yield* fail("Only github.com is supported")
    // GitHub sets RUNNER_TEMP to a folder of the job; a person running the script by hand gets the
    // system's temporary folder.
    const tempRoot = env["RUNNER_TEMP"] ?? tmpdir()
    if (!isAbsolute(tempRoot)) return yield* fail("RUNNER_TEMP is not an absolute path")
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
      regenerate,
      ...(runUrl === undefined ? {} : { runUrl }),
    }
    yield* reconcileIn(branch, ctx, tempRoot)
  }).pipe(
    Effect.catch((error: Failure | Usage) =>
      Console.error(`::error::${error._tag}: ${error.message.replace(/\s+/g, " ")}`).pipe(
        Effect.andThen(
          Effect.sync(() => {
            process.exitCode = error._tag === "Usage" ? 2 : 1
          }),
        ),
      ),
    ),
  )

if (import.meta.main) await Effect.runPromise(main(Bun.argv.slice(2), process.env))
