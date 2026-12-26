import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { CouncilIntegration } from "@holyagent/core/config/integrations.ts"
import type { Config } from "@holyagent/core/config/schema.ts"
import { defaultRoles, launchProblem, type MemberCommand } from "@holyagent/core/council/command.ts"
import { type CouncilTarget, memberLaunch } from "@holyagent/core/council/members.ts"
import type { IntendedLaunch } from "@holyagent/core/domain/route.ts"
import { Clock, Data, Effect, Option } from "effect"

import { Shell, type ShellResult } from "../setup/shell.ts"
import { councilConfig, eligibility, sessionRoot } from "./eligibility.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * A council run that was refused before anything started: the council is off, the member or role is
 * not configured, the member cannot take part now, or the run's input does not fit. Nothing was
 * launched and nothing is recorded.
 */
export class CouncilRefused extends Data.TaggedError("CouncilRefused")<{
  readonly reason: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.reason
  }
}

/** The longest a member's answer is recorded and printed; a longer one is cut with a note. */
export const MAX_RESULT_CHARS = 100_000

/** How much of what a failed run printed to standard error is kept in the record. */
const FAILURE_DETAIL_CHARS = 1_500

/**
 * Checks that the member may run `target` now and resolves its launch: the council is on
 * (`council.enable`, which only the user's own config decides), the integration is a configured
 * member, the role is one of its roles, and it is eligible (enabled, logged in and not the
 * session's root; see {@link eligibility}). The member's model and effort are what its integration
 * has configured for the equivalent row (see `memberLaunch`), and a launch value that is not one
 * plain word is refused. Nothing but the login check runs.
 */
export const admit = (options: {
  readonly env: Env
  readonly cwd: string
  readonly member: CouncilIntegration
  readonly target: CouncilTarget
}): Effect.Effect<
  { readonly config: Config; readonly launch: IntendedLaunch },
  CouncilRefused,
  Shell
> =>
  Effect.gen(function* () {
    const { env, cwd, member, target } = options
    const refuse = (reason: string) => new CouncilRefused({ reason })
    const config = yield* councilConfig(env, cwd)
    if (config === undefined)
      return yield* refuse(
        "the settings cannot be read, so the council cannot be checked; run `holyagent settings list` to see why",
      )
    if (!config.council.enable)
      return yield* refuse(
        "the council is off: the user turns it on in their own config (council.enable), and a project cannot",
      )
    const entry = config.council.members.find(({ integration }) => integration === member)
    if (entry === undefined) {
      const named = config.council.members.map(({ integration }) => integration)
      return yield* refuse(
        `${member} is not a council member: council.members names ${named.length === 0 ? "no integration" : named.join(", ")}`,
      )
    }
    const roles = entry.roles ?? defaultRoles(member)
    if (!roles.includes(target.role))
      return yield* refuse(
        `${member} may take only ${roles.join(", ")} (council.members), not ${target.role}`,
      )
    const found = yield* eligibility(member, { config, env, root: sessionRoot(env) })
    if (!found.eligible) return yield* refuse(`${member} cannot take part: ${found.reason}`)
    const launch = memberLaunch(config, member, target)
    const problem = launchProblem(launch)
    if (problem !== undefined) return yield* refuse(`${member} cannot be launched: ${problem}`)
    return { config, launch }
  })

/** How one member run ended, as the council step records it. */
export interface MemberRun {
  /** `accepted` when the member gave an answer, `failed` when it did not (including a timeout). */
  readonly outcome: "accepted" | "failed"
  /** The member's answer as it printed it, or why the run failed. */
  readonly result: string
  readonly startedAt: string
  readonly finishedAt: string
}

const instant = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))

const tail = (text: string, limit: number) => {
  const trimmed = text.trim()
  return trimmed.length > limit ? `…${trimmed.slice(-limit)}` : trimmed
}

const failure = (program: string, ran: ShellResult): string => {
  const reason =
    ran.exitCode === 127
      ? `${program} could not be started`
      : `${program} exited with code ${ran.exitCode}`
  const detail = tail(ran.stderr, FAILURE_DETAIL_CHARS) || tail(ran.stdout, FAILURE_DETAIL_CHARS)
  return detail === "" ? reason : `${reason}: ${detail}`
}

/**
 * The most bytes kept of each of a member's standard output and standard error while it runs: four
 * bytes for each character of the longest answer that is recorded.
 */
const MAX_OUTPUT_BYTES = MAX_RESULT_CHARS * 4

/**
 * Runs one member command to its end or to `seconds`, whichever comes first, with `input` on its
 * standard input (the prompt travels as data, never on the command line), in `cwd`, and classifies
 * how it ended. An answer on standard output with exit 0 is `accepted`; a nonzero exit, a program
 * that cannot start, an empty answer and a run that does not finish in time are `failed`, a timeout
 * with the member's process group stopped. The program is looked up only on absolute PATH entries
 * outside `root`, the project, so a program committed to the repository (through a relative PATH
 * entry) is never the member. The answer is the text the member printed, with its trailing
 * whitespace trimmed and no other change, cut at {@link MAX_RESULT_CHARS}; it is data: it is
 * neither parsed nor run. Each output stream is capped while it is read, not after.
 */
export const runMember = (options: {
  readonly command: MemberCommand
  readonly input: string
  readonly cwd: string
  readonly root: string
  readonly seconds: number
}): Effect.Effect<MemberRun, never, Shell> =>
  Effect.gen(function* () {
    const { command, input, cwd, root, seconds } = options
    const shell = yield* Shell
    const startedAt = yield* instant
    const found = yield* shell.which(command.program, {
      includeBunBin: true,
      strict: { cwd: root },
    })
    const ran: Option.Option<ShellResult> = Option.isNone(found)
      ? Option.some({
          exitCode: 127,
          stdout: "",
          stderr: `${command.program} was not found on a PATH entry outside the project`,
        })
      : yield* shell
          .run(found.value, command.args, { cwd, input, maxOutputBytes: MAX_OUTPUT_BYTES })
          .pipe(Effect.timeoutOption(`${seconds} seconds`))
    const ended = yield* instant
    const finishedAt = Date.parse(ended) < Date.parse(startedAt) ? startedAt : ended
    const done = (outcome: MemberRun["outcome"], result: string): MemberRun => ({
      outcome,
      result,
      startedAt,
      finishedAt,
    })
    if (Option.isNone(ran))
      return done(
        "failed",
        `${command.program} did not finish within ${seconds} seconds and was stopped`,
      )
    if (ran.value.exitCode !== 0) return done("failed", failure(command.program, ran.value))
    const answer = ran.value.stdout.trimEnd()
    if (answer.trim() === "") return done("failed", `${command.program} printed no answer`)
    return done(
      "accepted",
      answer.length > MAX_RESULT_CHARS || ran.value.truncated === true
        ? `${answer.slice(0, MAX_RESULT_CHARS)}\n[cut: ${ran.value.truncated === true ? "at least " : ""}${Math.max(0, answer.length - MAX_RESULT_CHARS)} more characters]`
        : answer,
    )
  })

/** The signals that end this process while a member runs, with the conventional exit code of each. */
const SIGNALS = [
  ["SIGINT", 130],
  ["SIGTERM", 143],
  ["SIGHUP", 129],
] as const

/**
 * Waits for one of {@link SIGNALS} and gives its exit code. The handlers stay in place until this
 * wait ends, so a second signal during the shutdown does not take the default action.
 */
const signalled = Effect.callback<number>((resume) => {
  const handlers = SIGNALS.map(([signal, code]) => {
    const handler = () => resume(Effect.succeed(code))
    process.on(signal, handler)
    return [signal, handler] as const
  })
  return Effect.sync(() => {
    for (const [signal, handler] of handlers) process.removeListener(signal, handler)
  })
})

/**
 * Runs `use` and, when this process gets SIGINT, SIGTERM or SIGHUP meanwhile (a shell timeout,
 * Ctrl-C or a harness that is closing), interrupts it, which stops the member's process group and
 * removes the temporary checkout, and then exits with the signal's conventional code (130, 143,
 * 129). A member started detached would otherwise outlive the command with no record and no time
 * limit. The same signals end `lease run` the same way.
 */
export const endingOnSignals = <A, E, R>(use: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
  Effect.raceFirst(
    use.pipe(Effect.map((value) => ({ ended: false as const, value }))),
    signalled.pipe(Effect.map((code) => ({ ended: true as const, code }))),
  ).pipe(
    Effect.flatMap((outcome) =>
      outcome.ended
        ? Effect.sync((): never => process.exit(outcome.code))
        : Effect.succeed(outcome.value),
    ),
  )

/** A delegate's own work tree: where it works and the commit it was made from. */
export interface MemberWorkTree {
  readonly path: string
  readonly base: string
}

const detail = (ran: ShellResult) =>
  tail(ran.stderr, FAILURE_DETAIL_CHARS) || `exit ${ran.exitCode}`

/**
 * Makes the git work tree a delegating member works in: a new folder in the system temp area,
 * outside the project, checked out detached at `base` (a revision of the repository at `repo`,
 * resolved to its commit). The folder is left for the root, which reads the member's changes there
 * and removes it with `git worktree remove`.
 */
export const createWorkTree = (options: {
  readonly repo: string
  readonly base: string
  /** Names the folder: the Assignment and the member. */
  readonly label: string
}): Effect.Effect<MemberWorkTree, CouncilRefused, Shell> =>
  Effect.gen(function* () {
    const { repo, base, label } = options
    const shell = yield* Shell
    const git = (args: ReadonlyArray<string>, cwd: string) =>
      shell.run("git", args, { cwd, stdin: "closed" })
    const resolved = yield* git(
      ["rev-parse", "--verify", "--end-of-options", `${base}^{commit}`],
      repo,
    )
    if (resolved.exitCode !== 0)
      return yield* new CouncilRefused({
        reason: `the base ${base} is not a commit of this repository: ${detail(resolved)}`,
      })
    const commit = resolved.stdout.trim()
    const path = yield* Effect.tryPromise({
      try: () => mkdtemp(join(tmpdir(), `holyagent-council-${label}-`)),
      catch: (cause) =>
        new CouncilRefused({
          reason: `a folder for the work tree cannot be made: ${String(cause)}`,
        }),
    })
    const added = yield* git(["worktree", "add", "--detach", path, commit], repo)
    if (added.exitCode !== 0) {
      yield* Effect.tryPromise(() => rm(path, { recursive: true, force: true })).pipe(Effect.ignore)
      return yield* new CouncilRefused({
        reason: `the work tree for the delegate cannot be made: ${detail(added)}`,
      })
    }
    return { path, base: commit }
  })

/**
 * Removes a work tree made by {@link createWorkTree}: `git worktree remove --force`, and when git
 * cannot, the folder itself and a prune of the repository's work tree list.
 */
const removeWorkTree = (
  repo: string,
  workTree: MemberWorkTree,
): Effect.Effect<void, never, Shell> =>
  Effect.gen(function* () {
    const shell = yield* Shell
    const git = (args: ReadonlyArray<string>) =>
      shell.run("git", args, { cwd: repo, stdin: "closed" })
    const removed = yield* git(["worktree", "remove", "--force", workTree.path])
    if (removed.exitCode === 0) return
    yield* Effect.tryPromise(() => rm(workTree.path, { recursive: true, force: true })).pipe(
      Effect.ignore,
    )
    yield* git(["worktree", "prune"])
  })

/**
 * Runs `use` in a clean detached checkout of `base`: only what the commit holds, so an untracked
 * file of the project (a `.env`, a scratch note) is out of the member's reach. With `keep` the work
 * tree stays for the root to read (a delegate's), otherwise it is removed when `use` ends, however
 * it ends.
 */
export const withWorkTree = <A, E, R>(
  options: Parameters<typeof createWorkTree>[0] & { readonly keep: boolean },
  use: (workTree: MemberWorkTree) => Effect.Effect<A, E, R>,
): Effect.Effect<A, E | CouncilRefused, R | Shell> =>
  options.keep
    ? Effect.flatMap(createWorkTree(options), use)
    : Effect.acquireUseRelease(createWorkTree(options), use, (workTree) =>
        removeWorkTree(options.repo, workTree),
      )

/**
 * The paths a delegate changed in its work tree since its base, relative to the work tree and
 * sorted: tracked files that differ (committed or not) and new files that are not ignored.
 */
export const changedPaths = (
  workTree: MemberWorkTree,
): Effect.Effect<ReadonlyArray<string>, never, Shell> =>
  Effect.gen(function* () {
    const shell = yield* Shell
    const names = (args: ReadonlyArray<string>) =>
      shell
        .run("git", args, { cwd: workTree.path, stdin: "closed" })
        .pipe(
          Effect.map((ran) =>
            ran.exitCode === 0 ? ran.stdout.split("\0").filter((name) => name !== "") : [],
          ),
        )
    const [tracked, added] = yield* Effect.all([
      names(["diff", "--name-only", "-z", workTree.base, "--"]),
      names(["ls-files", "--others", "--exclude-standard", "-z"]),
    ])
    return [...new Set([...tracked, ...added])].toSorted()
  })
