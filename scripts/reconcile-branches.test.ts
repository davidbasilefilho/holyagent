import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import {
  awaitChecks,
  conflictComment,
  type Context,
  main,
  reconcileDevIntoPulls,
  reconcileMainIntoDev,
} from "./reconcile-branches.ts"
import { authHeaderSecret, fetchBranch, git, gitEnv } from "./reconcile-git.ts"
import {
  type CheckRun,
  type GitHubApi,
  type MergeOutcome,
  type MergeRequest,
  type NewPull,
  type Pull,
  type RequiredCheck,
} from "./reconcile-github.ts"

const identity = { name: "Fixture", email: "fixture@example.com" }
const env = gitEnv(identity)
const roots: string[] = []
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

const g = async (dir: string, ...args: string[]) =>
  (
    await $`git -C ${dir} ${args}`
      .env({ ...process.env, ...env })
      .quiet()
      .text()
  ).trim()

/** A commit on the checked-out branch of `dir` that writes the files; returns its id. */
const commit = async (dir: string, files: Record<string, string>, message: string) => {
  for (const [name, text] of Object.entries(files)) await Bun.write(join(dir, name), text)
  await g(dir, "add", "-A")
  await g(dir, "commit", "-q", "-m", message)
  return g(dir, "rev-parse", "HEAD")
}

const requiredChecks: RequiredCheck[] = ["check", "windows", "installers", "branch-model"].map(
  (context) => ({ context, integrationId: 15368 }),
)

const run = (id: number, name: string, conclusion: string | null): CheckRun => ({
  id,
  name,
  status: conclusion === null ? "in_progress" : "completed",
  conclusion,
  app: { id: 15368 },
})

const pullOf = (input: {
  number: number
  head: string
  headSha: string
  state?: string
  base?: string
  mergeSha?: string
  repoId?: number
}): Pull => ({
  number: input.number,
  state: input.state ?? "open",
  merged_at: input.mergeSha === undefined ? null : "2026-12-01T00:00:00Z",
  merge_commit_sha: input.mergeSha ?? null,
  html_url: `https://github.com/o/r/pull/${input.number}`,
  head: {
    ref: input.head,
    sha: input.headSha,
    repo: { id: input.repoId ?? 1, full_name: "o/r" },
  },
  base: { ref: input.base ?? "dev", sha: "0".repeat(40), repo: { id: 1, full_name: "o/r" } },
})

interface Sandbox {
  readonly root: string
  readonly remote: string
  readonly seed: string
  readonly runner: string
  readonly github: string
}

/**
 * A bare remote, the maintainer's clone (`seed`, which builds the history), a clone standing for
 * GitHub's own merges and the runner's clone, made last so it sees the whole history.
 */
const sandbox = async (): Promise<Sandbox> => {
  const root = await mkdtemp(join(tmpdir(), "reconcile-"))
  roots.push(root)
  const remote = join(root, "remote.git")
  const seed = join(root, "seed")
  await g(root, "init", "-q", "--bare", "-b", "main", remote)
  await g(root, "init", "-q", "-b", "main", seed)
  await g(seed, "remote", "add", "origin", remote)
  return { root, remote, seed, runner: join(root, "runner"), github: join(root, "github") }
}

const publish = async (box: Sandbox) => {
  await g(box.seed, "push", "-q", "--all", "origin")
  await g(box.root, "clone", "-q", box.remote, box.runner)
  await g(box.root, "clone", "-q", box.remote, box.github)
}

const remoteSha = (box: Sandbox, branch: string) =>
  g(box.remote, "rev-parse", "--verify", `refs/heads/${branch}`)
const remoteTree = (box: Sandbox, branch: string) =>
  g(box.remote, "rev-parse", "--verify", `refs/heads/${branch}^{tree}`)
const remoteHas = async (box: Sandbox, branch: string) =>
  (
    await $`git -C ${box.remote} rev-parse --verify --quiet ${`refs/heads/${branch}`}`
      .env({ ...process.env, ...env })
      .quiet()
      .nothrow()
  ).exitCode === 0
const remoteIsAncestor = async (box: Sandbox, ancestor: string, branch: string) =>
  (
    await $`git -C ${box.remote} merge-base --is-ancestor ${ancestor} ${`refs/heads/${branch}`}`
      .env({ ...process.env, ...env })
      .quiet()
      .nothrow()
  ).exitCode === 0

/** A pull request the stub may change, as GitHub's state does. */
type LivePull = { -readonly [Key in keyof Pull]: Pull[Key] }

interface FakeState {
  pulls: LivePull[]
  merged: Pull[]
  commitPulls: Map<string, Pull[]>
  comments: Map<number, string[]>
  created: NewPull[]
  merges: Array<{ number: number; request: MergeRequest }>
  checked: string[]
  rules: { checks: RequiredCheck[]; mergeMethods?: string[] }
  runs: (sha: string) => CheckRun[]
  /** Called before each merge; may change the world and return a refusal. */
  beforeMerge?: (round: number) => Promise<MergeOutcome | undefined>
  /** Called each time a pull request is read; may change the world. */
  onPull?: (read: number, number: number) => Promise<Partial<Pull> | undefined>
}

/** An in-memory GitHub; its merge does what GitHub does to the bare remote. */
const fakeGitHub = (box: Sandbox) => {
  const state: FakeState = {
    pulls: [],
    merged: [],
    commitPulls: new Map(),
    comments: new Map(),
    created: [],
    merges: [],
    checked: [],
    rules: { checks: requiredChecks, mergeMethods: ["merge", "squash"] },
    runs: () => requiredChecks.map((check, index) => run(index + 1, check.context, "success")),
  }
  let nextNumber = 100
  let reads = 0
  let mergeCalls = 0
  const fresh = async (pull: Pull): Promise<Pull> => {
    const head = (await remoteHas(box, pull.head.ref)) ? await remoteSha(box, pull.head.ref) : ""
    return { ...pull, head: { ...pull.head, sha: head } }
  }
  const api: GitHubApi = {
    commitPulls: (sha) => Effect.succeed(state.commitPulls.get(sha) ?? []),
    openPulls: () => Effect.succeed(state.pulls.filter((pull) => pull.state === "open")),
    mergedPulls: () => Effect.succeed(state.merged),
    pullsFromBranch: (head) => Effect.succeed(state.pulls.filter((pull) => pull.head.ref === head)),
    pull: (number) =>
      Effect.promise(async () => {
        const found = state.pulls.find((pull) => pull.number === number)
        if (found === undefined) throw new Error(`no pull request ${number}`)
        const change = await state.onPull?.(++reads, number)
        if (change !== undefined) Object.assign(found, change)
        return fresh(found)
      }),
    createPull: (input) =>
      Effect.promise(async () => {
        state.created.push(input)
        const created = await fresh(
          pullOf({ number: nextNumber++, head: input.head, headSha: "", base: input.base }),
        )
        state.pulls.push(created)
        return created
      }),
    comments: (number) =>
      Effect.succeed((state.comments.get(number) ?? []).map((body, id) => ({ id, body }))),
    comment: (number, body) =>
      Effect.sync(() => {
        state.comments.set(number, [...(state.comments.get(number) ?? []), body])
      }),
    rules: () => Effect.succeed(state.rules),
    checkRuns: (sha) =>
      Effect.sync(() => {
        state.checked.push(sha)
        return state.runs(sha)
      }),
    merge: (number, request) =>
      Effect.promise(async () => {
        state.merges.push({ number, request })
        const refusal = await state.beforeMerge?.(++mergeCalls)
        if (refusal !== undefined) return refusal
        const pull = state.pulls.find((candidate) => candidate.number === number)
        if (pull === undefined) throw new Error(`no pull request ${number}`)
        if ((await remoteSha(box, pull.head.ref)) !== request.sha)
          return { merged: false, status: 409, message: "Head branch was modified" } as const
        await g(box.github, "fetch", "-q", "origin")
        await g(box.github, "checkout", "-q", "--detach", "origin/dev")
        await g(box.github, "merge", "--no-ff", "-q", "-m", request.title, request.sha)
        await g(box.github, "push", "-q", "origin", "HEAD:refs/heads/dev")
        pull.state = "closed"
        return { merged: true, sha: await g(box.github, "rev-parse", "HEAD") } as const
      }),
  }
  return { api, state }
}

const contextFor = (box: Sandbox, api: GitHubApi, overrides: Partial<Context> = {}): Context => ({
  repository: "o/r",
  repo: { dir: box.runner, env },
  api,
  sleep: () => Effect.void,
  pollMs: 1,
  waitMs: 5,
  runUrl: "https://github.com/o/r/actions/runs/1",
  ...overrides,
})

const succeeds = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)
const failsWith = async <A, E extends { message: string }>(effect: Effect.Effect<A, E>) =>
  (await Effect.runPromise(Effect.flip(effect))).message

/**
 * Main holds one squash of dev (its tree is the tree of the released dev head); dev has moved on
 * since. Returns the squash commit, the released head and dev's head.
 */
const releasedHistory = async (box: Sandbox, mainExtra?: Record<string, string>) => {
  await commit(box.seed, { "a.txt": "1\n" }, "chore: base")
  await g(box.seed, "branch", "dev")
  await g(box.seed, "checkout", "-q", "dev")
  await commit(box.seed, { "a.txt": "2\n" }, "feat: one")
  const released = await commit(box.seed, { "b.txt": "b\n" }, "feat: two")
  await g(box.seed, "checkout", "-q", "main")
  await g(box.seed, "merge", "--squash", "-q", "dev")
  if (mainExtra !== undefined)
    for (const [name, text] of Object.entries(mainExtra))
      await Bun.write(join(box.seed, name), text)
  await g(box.seed, "add", "-A")
  await g(box.seed, "commit", "-q", "-m", "release (#10)")
  const squash = await g(box.seed, "rev-parse", "HEAD")
  await g(box.seed, "checkout", "-q", "dev")
  const dev = await commit(box.seed, { "c.txt": "c\n" }, "feat: three")
  return { squash, released, dev }
}

const releasePull = (squash: string, released: string) =>
  pullOf({ number: 10, head: "dev", headSha: released, base: "main", mergeSha: squash })

describe("main into dev", () => {
  test("merges main into dev with -s ours through a reconcile pull request and leaves dev's tree alone", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const outcome = await succeeds(reconcileMainIntoDev(contextFor(box, api)))

    expect(outcome._tag).toBe("Reconciled")
    const branch = `reconcile/main-${squash.slice(0, 12)}`
    expect(state.created).toHaveLength(1)
    expect(state.created[0]).toMatchObject({ head: branch, base: "dev" })
    expect(branch).not.toMatch(/^release\/[^/]+\/integration$/)
    expect(state.merges).toHaveLength(1)
    expect(state.merges[0]?.request).toMatchObject({
      method: "merge",
      sha: await remoteSha(box, branch),
    })
    // Every required check was consulted on the exact head that was merged.
    expect(state.checked).toContain(state.merges[0]?.request.sha ?? "")
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(true)
    expect(await remoteIsAncestor(box, released, "dev")).toBe(true)
    // dev's content is exactly what it was before: no file changed by the reconcile.
    expect(await remoteTree(box, "dev")).toBe(await g(box.seed, "rev-parse", `${dev}^{tree}`))
    // The branch itself changed nothing relative to the dev it was made from.
    expect(await remoteTree(box, branch)).toBe(await g(box.seed, "rev-parse", `${dev}^{tree}`))
  })

  test("does nothing when main is already an ancestor of dev, and a rerun after success changes nothing", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    await succeeds(reconcileMainIntoDev(contextFor(box, api)))
    const before = await remoteSha(box, "dev")

    const again = await succeeds(reconcileMainIntoDev(contextFor(box, api)))

    expect(again._tag).toBe("AlreadyReconciled")
    expect(state.created).toHaveLength(1)
    expect(state.merges).toHaveLength(1)
    expect(await remoteSha(box, "dev")).toBe(before)
  })

  test("a failed required check leaves the pull request open, and the rerun reuses it", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    state.runs = () => [
      run(1, "check", "success"),
      run(2, "windows", "failure"),
      run(3, "installers", "success"),
      run(4, "branch-model", "success"),
    ]

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("windows concluded failure")
    expect(state.merges).toHaveLength(0)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(false)

    state.runs = () =>
      requiredChecks.map((check, index) => run(index + 1, check.context, "success"))
    const outcome = await succeeds(reconcileMainIntoDev(contextFor(box, api)))
    expect(outcome._tag).toBe("Reconciled")
    expect(state.created).toHaveLength(1)
    expect(state.merges).toHaveLength(1)
  })

  test("refuses, before anything is pushed, when main's tree is not the released head's tree", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box, { "extra.txt": "only on main\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("differs from the tree")
    expect(state.created).toHaveLength(0)
    expect(await remoteHas(box, `reconcile/main-${squash.slice(0, 12)}`)).toBe(false)
  })

  test.each([
    ["no pull request merged into main", () => []],
    [
      "a pull request from another branch",
      (squash: string, released: string) => [
        pullOf({ number: 10, head: "feature", headSha: released, base: "main", mergeSha: squash }),
      ],
    ],
    [
      "a pull request from a fork",
      (squash: string, released: string) => [
        pullOf({
          number: 10,
          head: "dev",
          headSha: released,
          base: "main",
          mergeSha: squash,
          repoId: 2,
        }),
      ],
    ],
  ])("refuses main's head when GitHub shows %s", async (_name, pulls) => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, pulls(squash, released))

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("exactly one pull request from dev")
    expect(state.created).toHaveLength(0)
  })

  test("refuses a released head that is not part of dev, even when its tree matches", async () => {
    const box = await sandbox()
    const { squash } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    // The squash commit itself has the tree of the release but was never on dev.
    state.commitPulls.set(squash, [releasePull(squash, squash)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("not part of dev's history")
    expect(state.created).toHaveLength(0)
  })

  test("refuses before creating anything when the dev rules do not allow merge commits", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    state.rules = { checks: requiredChecks, mergeMethods: ["squash"] }

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("enable the merge method")
    expect(await remoteHas(box, `reconcile/main-${squash.slice(0, 12)}`)).toBe(false)
  })

  test("brings the branch up to date and merges again when dev moves before the merge", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    state.beforeMerge = async (round) => {
      if (round !== 1) return undefined
      await g(box.seed, "checkout", "-q", "dev")
      await commit(box.seed, { "d.txt": "d\n" }, "feat: four")
      await g(box.seed, "push", "-q", "origin", "dev")
      return {
        merged: false,
        status: 405,
        message: "Base branch was modified. Review and try the merge again.",
      }
    }

    const outcome = await succeeds(reconcileMainIntoDev(contextFor(box, api)))

    expect(outcome._tag).toBe("Reconciled")
    expect(state.merges).toHaveLength(2)
    expect(state.merges[1]?.request.sha).not.toBe(state.merges[0]?.request.sha)
    // The second head was checked again, and dev kept the commit that landed meanwhile.
    expect(state.checked).toContain(state.merges[1]?.request.sha ?? "")
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(true)
    expect(await g(box.remote, "show", "dev:d.txt")).toBe("d")
  })

  test("refuses a reconcile branch that holds content of its own", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    const branch = `reconcile/main-${squash.slice(0, 12)}`
    await g(box.seed, "checkout", "-q", "-b", branch, "dev")
    await g(box.seed, "merge", "-s", "ours", "--no-ff", "-q", "-m", "reconcile", squash)
    await commit(box.seed, { "sneaky.txt": "not reviewed\n" }, "feat: sneak")
    await g(box.seed, "checkout", "-q", "dev")
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("not a merge commit")
    expect(state.merges).toHaveLength(0)
  })

  test("refuses a reconcile branch made only of content-free merges that still reverts dev", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    const ancient = await g(box.seed, "rev-parse", `${dev}~3`)
    // M1 merges dev with an ancient dev commit but takes the ancient tree; M2 merges main and keeps
    // M1's tree. Each commit looks content-free next to one parent, yet the result reverts dev.
    const m1 = await g(
      box.seed,
      "commit-tree",
      `${ancient}^{tree}`,
      "-p",
      dev,
      "-p",
      ancient,
      "-m",
      "Merge ancient",
    )
    const m2 = await g(
      box.seed,
      "commit-tree",
      `${m1}^{tree}`,
      "-p",
      m1,
      "-p",
      squash,
      "-m",
      "Merge main",
    )
    await g(box.seed, "branch", `reconcile/main-${squash.slice(0, 12)}`, m2)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("would change dev's content")
    expect(state.created).toHaveLength(0)
    expect(state.merges).toHaveLength(0)
    expect(await remoteSha(box, "dev")).toBe(dev)
  })

  test("refuses to merge when dev changed under a verified branch while the checks ran", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    let rewritten = ""
    state.onPull = async (read) => {
      if (read !== 1) return undefined
      // dev is replaced by a history the verified branch does not hold: the branch passed every
      // check against the old dev, but merging it now would mix both histories' content.
      await g(box.seed, "checkout", "-q", "-B", "dev", `${dev}~3`)
      rewritten = await commit(box.seed, { "e.txt": "e\n" }, "feat: elsewhere")
      await g(box.seed, "push", "-q", "-f", "origin", "dev")
      return undefined
    }

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("would change dev's content")
    expect(rewritten).not.toBe("")
    expect(state.merges).toHaveLength(0)
    expect(await remoteSha(box, "dev")).toBe(rewritten)
  })

  test("a pull request closed without merging is not reopened", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    state.runs = () => []
    await failsWith(reconcileMainIntoDev(contextFor(box, api)))
    for (const pull of state.pulls) pull.state = "closed"

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("closed without merging")
    expect(state.created).toHaveLength(1)
  })
})

describe("waiting for the required checks", () => {
  test("a missing check, or one pinned to another app, times out instead of passing", async () => {
    const box = await sandbox()
    await commit(box.seed, { "a.txt": "1\n" }, "chore: base")
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.runs = () => [
      run(1, "check", "success"),
      { ...run(2, "windows", "success"), app: { id: 1 } },
      run(3, "installers", "success"),
    ]

    const message = await failsWith(
      awaitChecks(contextFor(box, api), "a".repeat(40), requiredChecks),
    )

    expect(message).toContain("Timed out waiting for windows, branch-model")
  })

  test("takes the latest run of a name, and counts skipped as passing", async () => {
    const box = await sandbox()
    await commit(box.seed, { "a.txt": "1\n" }, "chore: base")
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.runs = () => [
      run(1, "check", "failure"),
      run(5, "check", "success"),
      run(2, "windows", "success"),
      run(3, "installers", "success"),
      run(4, "branch-model", "skipped"),
    ]

    await succeeds(awaitChecks(contextFor(box, api), "a".repeat(40), requiredChecks))
  })
})

/** Dev holds a squash that edits a.txt; returns the squash and the branches' common base. */
const devHistory = async (box: Sandbox) => {
  await commit(box.seed, { "a.txt": "1\n2\n3\n", "b.txt": "b\n" }, "chore: base")
  await g(box.seed, "branch", "dev")
  return g(box.seed, "rev-parse", "HEAD")
}

const squashOnDev = async (box: Sandbox, from: string, files: Record<string, string>) => {
  await g(box.seed, "checkout", "-q", "-b", "squashed", from)
  const head = await commit(box.seed, files, "feat: squashed work")
  await g(box.seed, "checkout", "-q", "dev")
  await g(box.seed, "merge", "--squash", "-q", "squashed")
  await g(box.seed, "commit", "-q", "-m", "feat: squashed work (#7)")
  const squash = await g(box.seed, "rev-parse", "HEAD")
  return { head, squash }
}

const prBranch = async (
  box: Sandbox,
  name: string,
  from: string,
  files: Record<string, string>,
) => {
  await g(box.seed, "checkout", "-q", "-b", name, from)
  const tip = await commit(box.seed, files, `feat: ${name}`)
  await g(box.seed, "checkout", "-q", "dev")
  return tip
}

describe("dev into open pull requests", () => {
  test("merges dev into a branch that merges cleanly, and a rerun changes nothing", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", base, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(["merged"])
    const updated = await remoteSha(box, "feature-b")
    expect(await g(box.remote, "rev-parse", `${updated}^1`)).toBe(tip)
    expect(await g(box.remote, "rev-parse", `${updated}^2`)).toBe(squash)
    expect(await g(box.remote, "show", "feature-b:a.txt")).toBe("1\n2 dev\n3")
    expect(await g(box.remote, "show", "feature-b:b.txt")).toBe("b changed")

    const again = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))
    expect(again.map((entry) => entry.result)).toEqual(["up-to-date"])
    expect(await remoteSha(box, "feature-b")).toBe(updated)
  })

  test("leaves forks, other bases, reconcile branches and protected branches alone", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [
      pullOf({ number: 1, head: "fork-branch", headSha: base, repoId: 2 }),
      pullOf({ number: 2, head: "feature", headSha: base, base: "main" }),
      pullOf({ number: 3, head: "reconcile/main-abc", headSha: base }),
      pullOf({ number: 4, head: "release/0.3.4/integration", headSha: base }),
      pullOf({ number: 5, head: "--upload-pack=x", headSha: base }),
      pullOf({ number: 6, head: "dev", headSha: base }),
      pullOf({ number: 7, head: "HEAD", headSha: base }),
    ]
    const before = await remoteSha(box, "dev")

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(Array(7).fill("skipped"))
    expect(await remoteSha(box, "dev")).toBe(before)
    expect(await g(box.remote, "for-each-ref", "--format=%(refname)")).not.toContain("fork-branch")
  })

  test("never updates the HolyAgent state branch, even from an open pull request", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "holyagent/state", base, { "state.json": "{}\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "holyagent/state", headSha: tip })]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(["skipped"])
    expect(outcomes[0]?.detail).toContain("state branch")
    expect(await remoteSha(box, "holyagent/state")).toBe(tip)
  })

  test("caps the conflict comment well below GitHub's comment size limit", async () => {
    const box = await sandbox()
    const { api } = fakeGitHub(box)
    const names = Array.from({ length: 500 }, (_, index) => `${"d/".repeat(1000)}file-${index}.ts`)

    const body = conflictComment(contextFor(box, api), "a".repeat(40), names, "<!-- marker -->")

    expect(body.length).toBeLessThan(10_000)
    expect(body).toContain("and 470 more")
    expect(body.endsWith("<!-- marker -->")).toBe(true)
  })

  test("a conflict the squash did not cause leaves the branch untouched and comments once", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-a", base, { "a.txt": "1\n2 branch\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-a", headSha: tip })]
    state.merged = [
      pullOf({
        number: 7,
        head: "squashed",
        headSha: head,
        state: "closed",
        mergeSha: squash,
      }),
    ]

    const first = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))
    const second = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(first[0]?.result).toBe("conflict")
    expect(second[0]?.result).toBe("conflict-known")
    expect(await remoteSha(box, "feature-a")).toBe(tip)
    const comments = state.comments.get(3) ?? []
    expect(comments).toHaveLength(1)
    expect(comments[0]).toContain("`a.txt`")
    expect(comments[0]).toContain("<!-- reconcile-conflict:")
    expect(comments[0]).toContain("reconcile workflow")
  })

  test("keeps the branch's own tree with an ours merge when the conflict is only the squash of a head the branch holds", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 x\n3\n" })
    // The branch is stacked on the squashed pull request's branch and edits the same line again.
    const tip = await prBranch(box, "stacked", head, { "a.txt": "1\n2 x plus\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "stacked", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(["ours"])
    const updated = await remoteSha(box, "stacked")
    expect(await g(box.remote, "rev-parse", `${updated}^{tree}`)).toBe(
      await g(box.remote, "rev-parse", `${tip}^{tree}`),
    )
    expect(await g(box.remote, "rev-parse", `${updated}^2`)).toBe(squash)
    expect(await g(box.remote, "show", "stacked:a.txt")).toBe("1\n2 x plus\n3")
    expect(state.comments.size).toBe(0)
  })

  test("does not keep the branch's tree when the squash commit holds more than the pull request's head", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head } = await squashOnDev(box, base, { "a.txt": "1\n2 x\n3\n" })
    // The squash commit also carries a change the pull request never had.
    await commit(box.seed, { "extra.txt": "slipped in\n" }, "fixup")
    await g(box.seed, "reset", "--soft", "HEAD~2")
    await g(box.seed, "commit", "-q", "-m", "feat: squashed work (#7)")
    const squash = await g(box.seed, "rev-parse", "HEAD")
    const tip = await prBranch(box, "stacked", head, { "a.txt": "1\n2 x plus\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "stacked", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes[0]?.result).toBe("conflict")
    expect(outcomes[0]?.detail).toContain("not the exact squash")
    expect(await remoteSha(box, "stacked")).toBe(tip)
  })

  test("does not keep the branch's tree when dev gained anything besides squashes the branch holds", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 x\n3\n" })
    await commit(box.seed, { "b.txt": "unrelated dev change\n" }, "feat: other (#8)")
    const tip = await prBranch(box, "stacked", head, { "a.txt": "1\n2 x plus\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "stacked", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes[0]?.result).toBe("conflict")
    expect(await remoteSha(box, "stacked")).toBe(tip)
  })

  test("decides again when the branch moves between the fetch and the push", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", base, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.onPull = async (read) => {
      if (read === 1) {
        await g(box.seed, "checkout", "-q", "feature-b")
        await commit(box.seed, { "late.txt": "pushed meanwhile\n" }, "feat: late")
        await g(box.seed, "push", "-q", "origin", "feature-b")
        await g(box.seed, "checkout", "-q", "dev")
      }
      return undefined
    }

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(["merged"])
    // The author's late commit is kept: nothing was forced.
    expect(await g(box.remote, "show", "feature-b:late.txt")).toBe("pushed meanwhile")
    expect(await g(box.remote, "show", "feature-b:a.txt")).toBe("1\n2 dev\n3")
  })

  test("pushes nothing when the pull request closed while the merge was prepared", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", base, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.onPull = async () => ({ state: "closed" })

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes[0]?.result).toBe("skipped")
    expect(await remoteSha(box, "feature-b")).toBe(tip)
  })

  test("reports a protected branch as skipped and fails the run only for real failures", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", base, { "b.txt": "b changed\n" })
    await g(box.seed, "checkout", "-q", "--orphan", "unrelated")
    await commit(box.seed, { "z.txt": "z\n" }, "feat: unrelated")
    await g(box.seed, "checkout", "-q", "dev")
    await publish(box)
    const hook = join(box.remote, "hooks", "pre-receive")
    await writeFile(
      hook,
      "#!/bin/sh\necho 'remote: error: GH006: Protected branch update failed' >&2\nexit 1\n",
    )
    await chmod(hook, 0o755)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    // The fixture environment turns hooks off for the clones; the remote's hook must run.
    const hooked = {
      ...env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "commit.gpgsign",
      GIT_CONFIG_VALUE_0: "false",
    }
    const ctx = contextFor(box, api, { repo: { dir: box.runner, env: hooked } })

    const outcomes = await succeeds(reconcileDevIntoPulls(ctx))
    expect(outcomes.map((entry) => entry.result)).toEqual(["skipped"])
    expect(await remoteSha(box, "feature-b")).toBe(tip)

    state.pulls = [pullOf({ number: 4, head: "unrelated", headSha: "0".repeat(40) })]
    const message = await failsWith(reconcileDevIntoPulls(contextFor(box, api)))
    expect(message).toContain("#4")
  })
})

describe("the entry point", () => {
  const run = async (args: string[], environment: Record<string, string | undefined>) => {
    const errors: string[] = []
    const original = console.error
    console.error = (...parts: unknown[]) => {
      errors.push(parts.join(" "))
    }
    try {
      await Effect.runPromise(main(args, environment))
      return { errors, exitCode: process.exitCode }
    } finally {
      console.error = original
      process.exitCode = 0
    }
  }

  test("fails loudly without a token other than the workflow token, and names the reason", async () => {
    const result = await run(["main"], { GITHUB_REPOSITORY: "o/r" })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("RECONCILE_TOKEN is not set")
  })

  test.each([[[]], [["feature"]], [["main", "dev"]]])("rejects the arguments %j", async (args) => {
    const result = await run(args, { RECONCILE_TOKEN: "x".repeat(40), GITHUB_REPOSITORY: "o/r" })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("Expected")
  })

  test.each(["o", "o/r/x", "o/r;rm", "../r"])("rejects the repository %j", async (repository) => {
    const result = await run(["dev"], {
      RECONCILE_TOKEN: "x".repeat(40),
      GITHUB_REPOSITORY: repository,
    })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("GITHUB_REPOSITORY")
  })

  test("rejects a workflow ref that is not the branch it was told to reconcile", async () => {
    const result = await run(["dev"], {
      RECONCILE_TOKEN: "x".repeat(40),
      GITHUB_REPOSITORY: "o/r",
      GITHUB_REF: "refs/heads/main",
    })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("is not dev")
  })

  test("rejects a server other than github.com", async () => {
    const result = await run(["dev"], {
      RECONCILE_TOKEN: "x".repeat(40),
      GITHUB_REPOSITORY: "o/r",
      GITHUB_SERVER_URL: "https://evil.example",
    })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("Only github.com")
  })
})

describe("the Git environment", () => {
  test("a Git child never sees RECONCILE_TOKEN, which the scoped header carries instead", async () => {
    const box = await sandbox()
    const leak = {
      ...env,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "alias.leak",
      GIT_CONFIG_VALUE_0: '!printf %s "${RECONCILE_TOKEN-unset}"',
    }
    const before = process.env["RECONCILE_TOKEN"]
    process.env["RECONCILE_TOKEN"] = "ghp_not-a-real-token-0123456789"
    try {
      const result = await succeeds(git({ dir: box.seed, env: leak }, ["leak"]))
      expect(result.stdout).toBe("unset")
    } finally {
      if (before === undefined) delete process.env["RECONCILE_TOKEN"]
      else process.env["RECONCILE_TOKEN"] = before
    }
  })

  test("a local Git command never sees the credential header, which only fetch and push receive", async () => {
    const box = await sandbox()
    const token = "tok-123456789012345678901234567890"
    const repo = { dir: box.seed, env: gitEnv(identity), auth: gitEnv(identity, token) }
    const result = await succeeds(git(repo, ["-c", "alias.leak=!env", "leak"]))
    expect(result.stdout).not.toContain("extraheader")
    expect(result.stdout).not.toContain("AUTHORIZATION")
    expect(result.stdout).not.toContain(authHeaderSecret(token))
  })

  test("fetch reaches the remote with the credential-carrying environment", async () => {
    const box = await sandbox()
    await g(box.seed, "commit", "-q", "--allow-empty", "-m", "seed")
    await publish(box)
    const base = gitEnv(identity)
    const count = Number(base["GIT_CONFIG_COUNT"])
    // Only an environment that fetch really uses redirects the remote to a path that does not exist.
    const auth = {
      ...base,
      GIT_CONFIG_COUNT: String(count + 1),
      [`GIT_CONFIG_KEY_${count}`]: "url./nonexistent/holyagent-remote.insteadOf",
      [`GIT_CONFIG_VALUE_${count}`]: box.remote,
    }
    expect(await succeeds(fetchBranch({ dir: box.runner, env: base }, "main"))).toMatch(
      /^[0-9a-f]{40}$/,
    )
    expect(await failsWith(fetchBranch({ dir: box.runner, env: base, auth }, "main"))).toContain(
      "git fetch main failed",
    )
  })

  test("carries the token only as a header scoped to github.com and turns user config and hooks off", () => {
    const withToken = gitEnv(identity, "tok-123456789012345678901234567890")
    const entries = Object.entries(withToken)
    const key = entries.find(([, value]) => value === "http.https://github.com/.extraheader")
    expect(key).toBeDefined()
    const index = key?.[0].replace("GIT_CONFIG_KEY_", "") ?? ""
    expect(withToken[`GIT_CONFIG_VALUE_${index}`]).toBe(
      `AUTHORIZATION: basic ${Buffer.from("x-access-token:tok-123456789012345678901234567890").toString("base64")}`,
    )
    expect(Object.values(withToken).join("\n")).not.toContain("tok-1234567890123456789012345678")
    expect(withToken["GIT_TERMINAL_PROMPT"]).toBe("0")
    expect(entries.some(([, value]) => value === "core.hooksPath")).toBe(true)
    expect(Object.keys(gitEnv(identity)).some((name) => name === "GIT_CONFIG_KEY_2")).toBe(false)
  })
})
