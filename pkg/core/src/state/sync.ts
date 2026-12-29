import { readFile, stat, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Data, Effect } from "effect"

import { type Fact, factWords, neutralFile } from "../domain/personal-fact.ts"
import { StateIo } from "./errors.ts"
import { hasCode, io } from "./files.ts"
import { idleReminder } from "./idle-reminder.ts"
import { STATE_DIRECTORY } from "./layout.ts"
import { withStateLock } from "./lock.ts"
import type { StateMode } from "./mode.ts"
import { personHere } from "./person.ts"
import { firedWithin, markFired, readTouched } from "./reminders.ts"
import {
  BOOKKEEPING,
  commitState,
  committing,
  type Environment,
  fetchEnvironment,
  fetchRemoteBranch,
  git,
  type Ran,
  type Resolved,
  resolveState,
  type StateTree,
} from "./tree.ts"
import { unrecordedReminder } from "./unrecorded.ts"

/** The state branch cannot be carried to or from its remote as it is; nothing was forced or lost. */
export class StateSyncRefused extends Data.TaggedError("StateSyncRefused")<{
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `The state branch was not synced: ${this.reason}`
  }
}

/** What a state sync moved, and where the state branch stands after it. */
export interface StateSyncResult {
  /** The state mode of the clone; only `branch` has a branch to carry. */
  readonly mode: StateMode
  /** The state branch, in `branch` mode. */
  readonly branch?: string
  /** The remote the branch was carried to and from, in `branch` mode. */
  readonly remote?: string
  /** The commits taken from the remote. */
  readonly pulled: number
  /** The commits sent to the remote. */
  readonly pushed: number
  /** How the remote commits came in: a fast-forward, a merge, or the first checkout of the branch. */
  readonly how?: "fast-forward" | "merge" | "checkout"
  /** The short id of the state branch head after the sync. */
  readonly head?: string
  /** One line saying what moved, or why nothing did. */
  readonly note: string
}

/** The remote the state branch travels to and from, as the fetch that makes the state worktree does. */
const REMOTE = "origin"

/** How long the fetch and the checkout of a remote branch may take, in milliseconds. */
const PULL_TIMEOUT_MS = 30_000

/** How long the push may take, in milliseconds. */
const PUSH_TIMEOUT_MS = 60_000

/** The last lines git wrote, with the credentials of a remote address left out. */
const said = (ran: Ran) =>
  `${ran.stderr}\n${ran.stdout}`
    .replace(/\/\/[^/@\s]+@/g, "//")
    .trim()
    .split("\n")
    .slice(-6)
    .join("\n")

const refuse = (reason: string) => new StateSyncRefused({ reason })

/** Runs git for its output and fails with StateIo when it exits with an error. */
const gitOut = (worktree: string, env: Environment, args: ReadonlyArray<string>) =>
  git(worktree, env, args).pipe(
    Effect.flatMap((ran) =>
      ran.code === 0
        ? Effect.succeed(ran.stdout.trim())
        : Effect.fail(
            new StateIo({
              path: worktree,
              cause: `git ${args.join(" ")} exited ${ran.code}: ${said(ran)}`,
            }),
          ),
    ),
  )

/**
 * Runs a git command that talks to the remote: it never prompts, keeps the ssh command and
 * credential helpers the user configured, skips the repository's hooks and is stopped after
 * `timeout` milliseconds, which is a StateIo error.
 */
const overNetwork = (
  worktree: string,
  env: Environment,
  args: ReadonlyArray<string>,
  timeout: number,
) =>
  git(worktree, env, ["config", "--get", "core.sshCommand"]).pipe(
    Effect.flatMap((configured) =>
      git(
        worktree,
        fetchEnvironment(
          env,
          configured.code === 0 && configured.stdout.trim() !== ""
            ? configured.stdout.trim()
            : undefined,
        ),
        ["-c", "core.askPass=", ...BOOKKEEPING, ...args],
      ).pipe(Effect.timeoutOption(timeout)),
    ),
    Effect.flatMap((done) =>
      done._tag === "Some"
        ? Effect.succeed(done.value)
        : Effect.fail(
            new StateIo({
              path: worktree,
              cause: `git ${args[0] ?? ""} did not finish within ${timeout / 1_000} seconds`,
            }),
          ),
    ),
  )

/** The state worktree of a resolved tree when it exists and has the state branch checked out. */
const stateWorktree = (tree: StateTree, env: Environment, branch: string) =>
  Effect.gen(function* () {
    const worktree = dirname(tree.directory)
    const present = yield* io(worktree, () => stat(worktree)).pipe(
      Effect.map((info) => info.isDirectory()),
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed(false),
      ),
    )
    if (!present) return undefined
    const head = yield* git(worktree, env, ["symbolic-ref", "--short", "-q", "HEAD"])
    return head.code === 0 && head.stdout.trim() === branch ? worktree : undefined
  })

/** How many commits of `HEAD` the remote lacks and how many of the remote's `HEAD` lacks. */
const divergence = (worktree: string, env: Environment, tracking: string) =>
  gitOut(worktree, env, ["rev-list", "--left-right", "--count", `HEAD...${tracking}`]).pipe(
    Effect.map((counts) => {
      const [ahead = "0", behind = "0"] = counts.split(/\s+/)
      return { ahead: Number(ahead), behind: Number(behind) }
    }),
  )

/** How long a session that was told about records only this machine has is not told again. */
const UNSENT_GAP_MS = 30 * 60_000

/**
 * The reminder for a session that stops while records of this clone are on no branch of the remote,
 * or undefined when there is nothing to say: a mode without a state branch, a clone with no remote,
 * a session that used no record, or one told less than {@link UNSENT_GAP_MS} ago. A record left on
 * one machine is lost with it, and no other session can read it. Asks the remote nothing.
 */
const unsentReminder = (tree: StateTree, env: Environment, sessionId: string) =>
  Effect.gen(function* () {
    if (tree.resolved?.mode !== "branch") return undefined
    const { branch } = tree.resolved
    const told = `${sessionId}-unsent`
    if (yield* firedWithin(tree.directory, told, UNSENT_GAP_MS)) return undefined
    const touched = yield* readTouched(tree.directory, sessionId)
    if (touched.intents.length === 0 && touched.assignments.length === 0) return undefined
    const worktree = yield* stateWorktree(tree, env, branch)
    if (worktree === undefined) return undefined
    const origin = yield* git(worktree, env, ["config", "--get", `remote.${REMOTE}.url`])
    if (origin.code !== 0) return undefined
    const unsent = yield* gitOut(worktree, env, [
      "log",
      "--format=%h",
      "-1",
      "HEAD",
      "--not",
      `--remotes=${REMOTE}`,
      "--",
      STATE_DIRECTORY,
    ])
    if (unsent === "") return undefined
    yield* markFired(tree.directory, told).pipe(Effect.ignore)
    return "Local state commits are not pushed. Run `holyagent-cli state sync`."
  })

/**
 * What a session that stops with nothing running is told, or undefined when there is nothing to
 * say: its Running Assignments (see {@link idleReminder}, which `gapMs` is for), the messages its
 * records do not have yet (see {@link unrecordedReminder}, which reads `transcript`) and the records
 * that are on this machine only (see {@link unsentReminder}). A failure never keeps a session from
 * stopping.
 */
export const stopReminder = (
  tree: StateTree,
  env: Environment,
  sessionId: string,
  gapMs: number,
  transcript?: string,
) =>
  Effect.all([
    idleReminder(tree, env, sessionId, gapMs),
    unrecordedReminder(tree.directory, sessionId, transcript).pipe(
      Effect.orElseSucceed(() => undefined),
    ),
    unsentReminder(tree, env, sessionId).pipe(Effect.orElseSucceed(() => undefined)),
  ]).pipe(
    Effect.map((texts) => texts.filter((text) => text !== undefined).join("\n\n") || undefined),
  )

/** What a sync of a mode without a state branch says. */
const nothingToCarry = (mode: "work" | "local", note: string): StateSyncResult => ({
  mode,
  pulled: 0,
  pushed: 0,
  note,
})

/** The one line that says what moved. */
const summary = (pulled: number, pushed: number, how: string | undefined) => {
  const commits = (count: number) => `${count} commit${count === 1 ? "" : "s"}`
  const taken = pulled > 0 ? `pulled ${commits(pulled)}${how === undefined ? "" : ` (${how})`}` : ""
  const sent = pushed > 0 ? `pushed ${commits(pushed)}` : ""
  return taken === "" && sent === ""
    ? "already in sync with the remote"
    : [taken, sent].filter((part) => part !== "").join(", ")
}

/**
 * Takes the facts about the person out of the commits that the remote lacks, which are those of
 * `HEAD` without `known`, and gives which there were. A command refuses such a fact, but another
 * version or a hand may have written one, and each commit would publish it: so those with one
 * become a single commit on `base`, or on what the oldest of them stands on.
 */
const makeImpersonal = (
  worktree: string,
  directory: string,
  env: Environment,
  resolved: Resolved & { readonly branch: string },
  known: ReadonlyArray<string>,
  base: string | undefined,
) =>
  Effect.gen(function* () {
    const none: ReadonlyArray<Fact> = []
    const person = yield* personHere(directory, env, resolved)
    if (person === undefined) return none
    const within = ["HEAD", ...known, "--", STATE_DIRECTORY]
    const patch = ["log", "-p", "-U0", "--no-color", "--no-ext-diff", "--format=", ...within]
    const added = (yield* gitOut(worktree, env, patch))
      .split("\n")
      .filter((line) => line.startsWith("+") && !line.startsWith("+++ "))
    const { facts } = neutralFile(person, added.join("\n"))
    if (facts.length === 0) return none
    const names = yield* gitOut(worktree, env, ["log", "--name-only", "--format=", ...within])
    const changed: string[] = []
    for (const name of new Set(names.split("\n").filter((each) => each !== ""))) {
      const path = join(worktree, name)
      const text = yield* io(path, () => readFile(path, "utf8")).pipe(
        Effect.catch((error) =>
          hasCode(error.cause, "ENOENT") ? Effect.succeed("") : Effect.fail(error),
        ),
      )
      const said = neutralFile(person, text)
      if (said.facts.length === 0) continue
      yield* io(path, () => writeFile(path, said.text))
      changed.push(name)
    }
    if (changed.length > 0) yield* gitOut(worktree, env, ["add", "-f", "--", ...changed])
    const lacking = yield* gitOut(worktree, env, ["rev-list", "--topo-order", "HEAD", ...known])
    const before = yield* git(worktree, env, [
      "rev-parse",
      "--verify",
      "-q",
      base ?? `${lacking.split("\n").at(-1)}^`,
    ])
    const commit = yield* gitOut(worktree, yield* committing(worktree, env), [
      "commit-tree",
      yield* gitOut(worktree, env, ["write-tree"]),
      "-m",
      "chore(state): record changes without personal facts",
      ...(before.code === 0 ? ["-p", before.stdout.trim()] : []),
    ])
    yield* gitOut(worktree, env, ["update-ref", `refs/heads/${resolved.branch}`, commit])
    return facts
  })

/**
 * Carries the state branch to and from its remote: fetches it, brings the remote's commits in (a
 * fast-forward, else a merge) and pushes what the remote lacks. The state worktree is the only
 * place that is touched, under the state lock, and nothing is ever forced: a rejected push, a merge
 * that conflicts, unrelated histories, a missing remote or a worktree with uncommitted records is a
 * StateSyncRefused that names the cause, and a merge that fails is aborted so the branch stays as
 * it was. In `work` and `local` mode no branch carries the state, so nothing moves and the result
 * says so. A clone that has no state branch locally gets it from the remote when the remote has
 * one. Network failures are StateIo.
 */
export const syncState = (cwd: string, env: Environment) =>
  Effect.gen(function* () {
    const found = yield* resolveState(cwd, env, "ifPresent")
    const resolved = found.resolved
    if (resolved === undefined)
      return nothingToCarry(
        "local",
        "nothing to carry: outside a git repository the state stays in its folder",
      )
    if (resolved.mode !== "branch")
      return nothingToCarry(
        resolved.mode,
        resolved.mode === "work"
          ? "nothing to carry: in work mode the state is committed with the work, so push the work branch"
          : "nothing to carry: in local mode the state is kept out of git and stays on this machine",
      )
    const branch = resolved.branch
    const tracking = `refs/remotes/${REMOTE}/${branch}`
    let tree: StateTree = found
    let worktree = yield* stateWorktree(tree, env, branch)
    let checkedOut = false
    if (
      worktree === undefined &&
      (yield* fetchRemoteBranch(found.root, env, branch, PULL_TIMEOUT_MS))
    ) {
      // A fresh clone: the remote has the state branch, so the worktree is made from it.
      tree = yield* resolveState(cwd, env, "create")
      worktree = yield* stateWorktree(tree, env, branch)
      checkedOut = worktree !== undefined
    }
    if (worktree === undefined)
      return {
        mode: "branch",
        branch,
        remote: REMOTE,
        pulled: 0,
        pushed: 0,
        note: `nothing to carry: the state branch ${branch} does not exist here or on ${REMOTE} yet; the first Intent creates it`,
      } satisfies StateSyncResult
    const where = worktree
    return yield* withStateLock(
      tree.directory,
      Effect.gen(function* () {
        const origin = yield* git(where, env, ["config", "--get", `remote.${REMOTE}.url`])
        if (origin.code !== 0 || origin.stdout.trim() === "")
          return yield* refuse(
            `this clone has no remote named ${REMOTE}, so there is nowhere to carry ${branch}`,
          )
        yield* commitState(
          tree.directory,
          env,
          "chore(state): record pending changes before sync",
          [],
          resolved,
        )
        const dirty = yield* gitOut(where, env, ["status", "--porcelain", "--untracked-files=no"])
        if (dirty !== "")
          return yield* refuse(
            `${where} has uncommitted changes outside the state records:\n${dirty}\nCommit or discard them there, then run state sync again`,
          )
        const fetched = yield* overNetwork(
          where,
          env,
          ["fetch", "-q", "--no-tags", REMOTE, `+refs/heads/${branch}:${tracking}`],
          PULL_TIMEOUT_MS,
        )
        const remoteHas = fetched.code === 0
        if (!remoteHas) {
          if (!/couldn't find remote ref/i.test(fetched.stderr))
            return yield* new StateIo({
              path: where,
              cause: `git fetch ${REMOTE} exited ${fetched.code}: ${said(fetched)}`,
            })
          // The remote has no such branch (or no longer has it): its stale copy here is dropped.
          yield* git(where, env, ["update-ref", "-d", tracking])
        }
        let pulled = 0
        let how: StateSyncResult["how"]
        if (checkedOut) {
          pulled = Number(yield* gitOut(where, env, ["rev-list", "--count", "HEAD"]))
          how = "checkout"
        } else if (remoteHas) {
          const { ahead, behind } = yield* divergence(where, env, tracking)
          if (behind > 0 && ahead === 0) {
            yield* gitOut(where, env, [...BOOKKEEPING, "merge", "--ff-only", "-q", tracking])
            pulled = behind
            how = "fast-forward"
          } else if (behind > 0) {
            const identity = yield* committing(where, env)
            const merged = yield* git(where, identity, [
              ...BOOKKEEPING,
              "merge",
              "--no-edit",
              "-q",
              "-m",
              `chore(state): merge ${REMOTE}/${branch}`,
              tracking,
            ])
            if (merged.code !== 0) {
              const conflicted = (yield* gitOut(where, env, [
                "diff",
                "--name-only",
                "--diff-filter=U",
              ]))
                .split("\n")
                .filter((file) => file !== "")
              yield* git(where, env, ["merge", "--abort"])
              if (/unrelated histories/i.test(merged.stderr))
                return yield* refuse(
                  `${branch} here and on ${REMOTE} share no history, so they are not merged. Nothing was changed; compare them by hand in ${where}`,
                )
              if (conflicted.length > 0)
                return yield* refuse(
                  `${branch} here and on ${REMOTE} diverged and the merge conflicts in ${conflicted.join(", ")}. The merge was aborted and nothing was pushed or forced; merge ${REMOTE}/${branch} by hand in ${where}, then run state sync again`,
                )
              return yield* new StateIo({
                path: where,
                cause: `git merge ${tracking} exited ${merged.code}: ${said(merged)}`,
              })
            }
            pulled = behind
            how = "merge"
          }
        }
        const known = ["--not", remoteHas ? tracking : `--remotes=${REMOTE}`]
        const lacking = gitOut(where, env, ["rev-list", "--count", "HEAD", ...known]).pipe(
          Effect.map(Number),
        )
        let pushed = yield* lacking
        const facts =
          pushed === 0
            ? []
            : yield* makeImpersonal(
                where,
                tree.directory,
                env,
                { ...resolved, branch },
                known,
                remoteHas ? tracking : undefined,
              )
        if (facts.length > 0) pushed = yield* lacking
        if (pushed > 0) {
          const pushedRef = yield* overNetwork(
            where,
            env,
            ["push", "-q", REMOTE, `refs/heads/${branch}:refs/heads/${branch}`],
            PUSH_TIMEOUT_MS,
          )
          if (pushedRef.code !== 0) {
            if (
              /rejected|failed to push some refs|protected branch|denied|declined/i.test(
                pushedRef.stderr,
              )
            )
              return yield* refuse(
                `${REMOTE} rejected the push of ${branch}: ${said(pushedRef)}\nNothing was forced and the remote is unchanged; fix what it names or run state sync again if it moved`,
              )
            return yield* new StateIo({
              path: where,
              cause: `git push ${REMOTE} exited ${pushedRef.code}: ${said(pushedRef)}`,
            })
          }
        }
        const head = yield* gitOut(where, env, ["rev-parse", "--short", "HEAD"])
        return {
          mode: "branch",
          branch,
          remote: REMOTE,
          pulled,
          pushed,
          ...(how === undefined ? {} : { how }),
          head,
          note: `${summary(pulled, pushed, how)}${facts.length === 0 ? "" : `; the records named ${factWords(facts)}, and a neutral word is there now`}`,
        } satisfies StateSyncResult
      }),
    )
  })
