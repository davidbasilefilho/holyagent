import { afterEach, describe, expect, test } from "bun:test"
import { chmod, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import {
  conflictComment,
  type Context,
  main,
  reconcileDev,
  reconcileDevIntoPulls,
  ReconcileError,
  reconcileIn,
  reconcileMainIntoDev,
  reconcileNextIntoDev,
} from "./reconcile-branches.ts"
import { authHeaderSecret, fetchBranch, git, gitEnv } from "./reconcile-git.ts"
import { type GitHubApi, type Pull } from "./reconcile-github.ts"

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
}

/**
 * A bare remote, the maintainer's clone (`seed`, which builds the history) and the runner's clone,
 * made last so it sees the whole history.
 */
const sandbox = async (): Promise<Sandbox> => {
  const root = await mkdtemp(join(tmpdir(), "reconcile-"))
  roots.push(root)
  const remote = join(root, "remote.git")
  const seed = join(root, "seed")
  await g(root, "init", "-q", "--bare", "-b", "main", remote)
  await g(root, "init", "-q", "-b", "main", seed)
  await g(seed, "remote", "add", "origin", remote)
  return { root, remote, seed, runner: join(root, "runner") }
}

const publish = async (box: Sandbox) => {
  await g(box.seed, "push", "-q", "--all", "origin")
  await g(box.root, "clone", "-q", box.remote, box.runner)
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
  /** Called each time a pull request is read; may change the world. */
  onPull?: (read: number, number: number) => Promise<Partial<Pull> | undefined>
}

/**
 * An in-memory GitHub. It has no way to open or merge a pull request: the reconcile has no such
 * operation to call.
 */
const fakeGitHub = (box: Sandbox) => {
  const state: FakeState = {
    pulls: [],
    merged: [],
    commitPulls: new Map(),
    comments: new Map(),
  }
  let reads = 0
  const fresh = async (pull: Pull): Promise<Pull> => {
    const head = (await remoteHas(box, pull.head.ref)) ? await remoteSha(box, pull.head.ref) : ""
    return { ...pull, head: { ...pull.head, sha: head } }
  }
  const api: GitHubApi = {
    commitPulls: (sha) => Effect.succeed(state.commitPulls.get(sha) ?? []),
    openPulls: () => Effect.succeed(state.pulls.filter((pull) => pull.state === "open")),
    mergedPulls: () => Effect.succeed(state.merged),
    pull: (number) =>
      Effect.promise(async () => {
        const found = state.pulls.find((pull) => pull.number === number)
        if (found === undefined) throw new Error(`no pull request ${number}`)
        const change = await state.onPull?.(++reads, number)
        if (change !== undefined) Object.assign(found, change)
        return fresh(found)
      }),
    comments: (number) =>
      Effect.succeed((state.comments.get(number) ?? []).map((body, id) => ({ id, body }))),
    comment: (number, body) =>
      Effect.sync(() => {
        state.comments.set(number, [...(state.comments.get(number) ?? []), body])
      }),
  }
  return { api, state }
}

const contextFor = (box: Sandbox, api: GitHubApi, overrides: Partial<Context> = {}): Context => ({
  repository: "o/r",
  repo: { dir: box.runner, env },
  api,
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

/** The environment of a clone whose remote runs its own hooks: the fixture's turns hooks off. */
const hooked = {
  ...env,
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "commit.gpgsign",
  GIT_CONFIG_VALUE_0: "false",
}

describe("main into dev", () => {
  test("pushes one content-free merge of main onto dev as a fast-forward, and opens no pull request", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const outcome = await succeeds(reconcileMainIntoDev(contextFor(box, api)))

    const after = await remoteSha(box, "dev")
    expect(outcome).toEqual({ _tag: "Reconciled", merge: after })
    // One commit with exactly two parents: the dev it was made from, then main. Nothing was forced.
    expect((await g(box.remote, "rev-list", "--parents", "-n", "1", after)).split(" ")).toEqual([
      after,
      dev,
      squash,
    ])
    expect(await g(box.remote, "log", "-1", "--format=%s", after)).toBe(
      ":broom: chore: reconcile main into dev after the release squash (#10)",
    )
    expect(await remoteIsAncestor(box, dev, "dev")).toBe(true)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(true)
    expect(await remoteIsAncestor(box, released, "dev")).toBe(true)
    // dev's content is exactly what it was before: no file changed by the reconcile.
    expect(await remoteTree(box, "dev")).toBe(await g(box.seed, "rev-parse", `${dev}^{tree}`))
    // No reconcile branch, so no pull request: only the two protected branches exist.
    expect(await g(box.remote, "for-each-ref", "--format=%(refname)")).toBe(
      "refs/heads/dev\nrefs/heads/main",
    )
    expect(await remoteSha(box, "main")).toBe(squash)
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
    expect(await remoteSha(box, "dev")).toBe(before)
  })

  test("refuses, before anything is pushed, when main's tree is not the released head's tree", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box, { "extra.txt": "only on main\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("differs from the tree")
    expect(await remoteSha(box, "dev")).toBe(dev)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(false)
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
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, pulls(squash, released))

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("exactly one pull request from next or dev")
    expect(await remoteSha(box, "dev")).toBe(dev)
  })

  test("refuses a released head that is not part of dev, even when its tree matches", async () => {
    const box = await sandbox()
    const { squash, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    // The squash commit itself has the tree of the release but was never on dev.
    state.commitPulls.set(squash, [releasePull(squash, squash)])

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api)))

    expect(message).toContain("not part of dev's history")
    expect(await remoteSha(box, "dev")).toBe(dev)
  })

  test("refuses to push when Git's merge of the reconcile commit and dev would change dev's tree", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    let rewritten = ""
    // dev is replaced by a history the commit does not hold, after the commit was made: it is
    // content-free against the dev it was made from, but merging it into this dev would mix both
    // histories' content.
    const beforePush = Effect.promise(async () => {
      await g(box.seed, "checkout", "-q", "-B", "dev", `${dev}~3`)
      rewritten = await commit(box.seed, { "e.txt": "e\n" }, "feat: elsewhere")
      await g(box.seed, "push", "-q", "-f", "origin", "dev")
    })

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api, { beforePush })))

    expect(message).toContain("would change dev's content")
    expect(rewritten).not.toBe("")
    expect(await remoteSha(box, "dev")).toBe(rewritten)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(false)
  })

  test("builds the merge again on a dev that moved before the push, and keeps the commit that landed", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    let moved = ""
    let calls = 0
    const beforePush = Effect.promise(async () => {
      if (++calls !== 1) return
      await g(box.seed, "checkout", "-q", "dev")
      moved = await commit(box.seed, { "d.txt": "d\n" }, "feat: four")
      await g(box.seed, "push", "-q", "origin", "dev")
    })

    const outcome = await succeeds(reconcileMainIntoDev(contextFor(box, api, { beforePush })))

    expect(outcome._tag).toBe("Reconciled")
    expect(calls).toBe(2)
    // The commit that landed meanwhile is in dev's history and its file is still there.
    expect(await remoteIsAncestor(box, moved, "dev")).toBe(true)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(true)
    expect(await g(box.remote, "show", "dev:d.txt")).toBe("d")
    expect(await remoteTree(box, "dev")).toBe(await g(box.seed, "rev-parse", `${moved}^{tree}`))
  })

  test("builds the merge again when dev moves after the push began and the server's own compare-and-swap of the ref is lost", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    // A commit on top of dev that only a spare branch holds, so the remote has it when its hook
    // moves dev there, after the ref advertisement the push was built from. The hook leaves the
    // quarantine Git puts a push in, which forbids ref updates, as a second push to dev would.
    await g(box.seed, "checkout", "-q", "-b", "spare", "dev")
    const moved = await commit(box.seed, { "d.txt": "d\n" }, "feat: four")
    await g(box.seed, "checkout", "-q", "dev")
    await publish(box)
    const hook = join(box.remote, "hooks", "pre-receive")
    const marker = join(box.root, "hook-ran")
    await writeFile(
      hook,
      `#!/bin/sh\n[ -e "${marker}" ] && exit 0\n: > "${marker}"\nenv -u GIT_QUARANTINE_PATH git update-ref refs/heads/dev ${moved}\n`,
    )
    await chmod(hook, 0o755)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const outcome = await succeeds(
      reconcileMainIntoDev(contextFor(box, api, { repo: { dir: box.runner, env: hooked } })),
    )

    // The first push lost the race on the server ("cannot lock ref ... but expected") and was not
    // taken for a refusal: the merge was built again on the dev that landed meanwhile.
    expect(await Bun.file(marker).exists()).toBe(true)
    expect(outcome._tag).toBe("Reconciled")
    const after = await remoteSha(box, "dev")
    expect((await g(box.remote, "rev-list", "--parents", "-n", "1", after)).split(" ")).toEqual([
      after,
      moved,
      squash,
    ])
    expect(await remoteTree(box, "dev")).toBe(await g(box.seed, "rev-parse", `${moved}^{tree}`))
  })

  test("gives up, without forcing anything, when dev keeps moving", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    let last = ""
    let calls = 0
    const beforePush = Effect.promise(async () => {
      await g(box.seed, "checkout", "-q", "dev")
      last = await commit(box.seed, { [`m${++calls}.txt`]: "m\n" }, `feat: moving ${calls}`)
      await g(box.seed, "push", "-q", "origin", "dev")
    })

    const message = await failsWith(reconcileMainIntoDev(contextFor(box, api, { beforePush })))

    expect(message).toContain("dev kept moving")
    expect(calls).toBe(3)
    expect(await remoteSha(box, "dev")).toBe(last)
    expect(await remoteIsAncestor(box, squash, "dev")).toBe(false)
  })

  test("names the missing bypass when the dev ruleset refuses the push", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const hook = join(box.remote, "hooks", "pre-receive")
    await writeFile(
      hook,
      "#!/bin/sh\necho 'remote: error: GH013: Repository rule violations found for refs/heads/dev.' >&2\nexit 1\n",
    )
    await chmod(hook, 0o755)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    const message = await failsWith(
      reconcileMainIntoDev(contextFor(box, api, { repo: { dir: box.runner, env: hooked } })),
    )

    expect(message).toContain("always bypass actor")
    expect(message).toContain("GH013")
    expect(await remoteSha(box, "dev")).toBe(dev)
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
  test("leaves a branch that merges cleanly alone, so its validation does not start again", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", base, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(["mergeable"])
    expect(await remoteSha(box, "feature-b")).toBe(tip)
    expect(state.comments.size).toBe(0)
  })

  test("merges dev into a branch that holds commits dev gained as a squash, and a rerun changes nothing", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", head, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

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

  test("leaves forks, other bases and protected branches alone", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [
      pullOf({ number: 1, head: "fork-branch", headSha: base, repoId: 2 }),
      pullOf({ number: 2, head: "feature", headSha: base, base: "main" }),
      pullOf({ number: 4, head: "release/0.3.4/integration", headSha: base }),
      pullOf({ number: 5, head: "--upload-pack=x", headSha: base }),
      pullOf({ number: 6, head: "dev", headSha: base }),
      pullOf({ number: 7, head: "HEAD", headSha: base }),
    ]
    const before = await remoteSha(box, "dev")

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes.map((entry) => entry.result)).toEqual(Array(6).fill("skipped"))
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
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", head, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]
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

  test("decides again when the server's compare-and-swap of the branch is lost after the push began", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", head, { "b.txt": "b changed\n" })
    // The author's next commit exists on the remote only on a spare branch until the hook moves
    // feature-b there, after the advertisement of the push.
    await g(box.seed, "checkout", "-q", "-b", "spare", "feature-b")
    const late = await commit(box.seed, { "late.txt": "pushed meanwhile\n" }, "feat: late")
    await g(box.seed, "checkout", "-q", "dev")
    await publish(box)
    const hook = join(box.remote, "hooks", "pre-receive")
    const marker = join(box.root, "hook-ran")
    await writeFile(
      hook,
      `#!/bin/sh\n[ -e "${marker}" ] && exit 0\n: > "${marker}"\nenv -u GIT_QUARANTINE_PATH git update-ref refs/heads/feature-b ${late}\n`,
    )
    await chmod(hook, 0o755)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const outcomes = await succeeds(
      reconcileDevIntoPulls(contextFor(box, api, { repo: { dir: box.runner, env: hooked } })),
    )

    expect(await Bun.file(marker).exists()).toBe(true)
    expect(outcomes.map((entry) => entry.result)).toEqual(["merged"])
    // The author's commit is kept: the merge was rebuilt on it, and nothing was forced.
    expect(await g(box.remote, "show", "feature-b:late.txt")).toBe("pushed meanwhile")
    expect(await g(box.remote, "show", "feature-b:a.txt")).toBe("1\n2 dev\n3")
  })

  test("comments again when the author pushes to a branch that conflicts again, and not on a rerun of the same branch", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-a", base, { "a.txt": "1\n2 branch\n3\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-a", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]

    const first = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))
    await g(box.seed, "checkout", "-q", "feature-a")
    await commit(box.seed, { "a.txt": "1\n2 branch again\n3\n" }, "feat: still conflicting")
    await g(box.seed, "push", "-q", "origin", "feature-a")
    await g(box.seed, "checkout", "-q", "dev")
    const second = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))
    const third = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    // The same files conflict each time, so only the branch tip tells the comments apart.
    expect([first[0]?.result, second[0]?.result, third[0]?.result]).toEqual([
      "conflict",
      "conflict",
      "conflict-known",
    ])
    expect(state.comments.get(3)).toHaveLength(2)
  })

  test("pushes nothing when the pull request closed while the merge was prepared", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", head, { "b.txt": "b changed\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]
    state.onPull = async () => ({ state: "closed" })

    const outcomes = await succeeds(reconcileDevIntoPulls(contextFor(box, api)))

    expect(outcomes[0]?.result).toBe("skipped")
    expect(await remoteSha(box, "feature-b")).toBe(tip)
  })

  test("reports a protected branch as skipped and fails the run only for real failures", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    const tip = await prBranch(box, "feature-b", head, { "b.txt": "b changed\n" })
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
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]
    const ctx = contextFor(box, api, { repo: { dir: box.runner, env: hooked } })

    const outcomes = await succeeds(reconcileDevIntoPulls(ctx))
    expect(outcomes.map((entry) => entry.result)).toEqual(["skipped"])
    expect(await remoteSha(box, "feature-b")).toBe(tip)

    state.pulls = [pullOf({ number: 4, head: "unrelated", headSha: "0".repeat(40) })]
    const message = await failsWith(reconcileDevIntoPulls(contextFor(box, api)))
    expect(message).toContain("#4")
  })
})

describe("next into dev", () => {
  /** Dev and next split at the same commit; next then takes squashes and dev goes on by itself. */
  const split = async (
    next: Array<{ files: Record<string, string>; number: number }>,
    dev: Record<string, string>,
  ) => {
    const box = await sandbox()
    await commit(
      box.seed,
      { "package.json": '{\n  "version": "0.5.1"\n}\n', "a.txt": "1\n", "dist/a.js": "1\n" },
      "chore: base",
    )
    await g(box.seed, "branch", "dev")
    await g(box.seed, "checkout", "-q", "-b", "next")
    const squashes: Array<{ sha: string; number: number }> = []
    for (const { files, number } of next)
      squashes.push({ sha: await commit(box.seed, files, `fix: ${number}`), number })
    await g(box.seed, "checkout", "-q", "dev")
    await commit(box.seed, dev, "feat: next version")
    await publish(box)
    const { api, state } = fakeGitHub(box)
    for (const { sha, number } of squashes)
      state.commitPulls.set(sha, [
        pullOf({ number, head: `fix-${number}`, headSha: sha, base: "next", mergeSha: sha }),
      ])
    return { box, api, state }
  }
  const show = (box: Sandbox, file: string) => g(box.remote, "show", `dev:${file}`)

  test("does nothing in a repository without next, and once next is in dev", async () => {
    const { box, api } = await split([{ files: { "b.txt": "b\n" }, number: 5 }], { "c.txt": "c\n" })
    expect((await succeeds(reconcileNextIntoDev(contextFor(box, api))))._tag).toBe("Reconciled")
    const after = await remoteSha(box, "dev")
    expect((await succeeds(reconcileNextIntoDev(contextFor(box, api))))._tag).toBe(
      "AlreadyReconciled",
    )
    expect(await remoteSha(box, "dev")).toBe(after)
    await g(box.remote, "update-ref", "-d", "refs/heads/next")
    expect((await succeeds(reconcileNextIntoDev(contextFor(box, api))))._tag).toBe("NoNext")
  })

  test("brings each change, keeps dev's lines and version number where both changed, and says what was kept", async () => {
    const { box, api, state } = await split(
      [
        { files: { "b.txt": "b\n" }, number: 5 },
        {
          files: {
            "a.txt": "next\n",
            "dist/a.js": "next\n",
            "package.json": '{\n  "version": "0.5.1-1"\n}\n',
          },
          number: 6,
        },
      ],
      {
        "a.txt": "dev\n",
        "dist/a.js": "dev\n",
        "c.txt": "c\n",
        "package.json": '{\n  "version": "0.5.2"\n}\n',
      },
    )
    const before = await remoteSha(box, "dev")
    const outcome = await succeeds(
      reconcileNextIntoDev(
        contextFor(box, api, {
          regenerate: (dir) => Effect.promise(() => writeFile(join(dir, "dist/a.js"), "rebuilt\n")),
        }),
      ),
    )
    expect(outcome).toMatchObject({ kept: [{ number: 6, files: ["a.txt", "package.json"] }] })
    expect(await show(box, "a.txt")).toBe("dev")
    expect(await show(box, "b.txt")).toBe("b")
    expect(await show(box, "c.txt")).toBe("c")
    expect(await show(box, "dist/a.js")).toBe("rebuilt")
    expect(JSON.parse(await show(box, "package.json"))).toEqual({ version: "0.5.2" })
    expect(await remoteIsAncestor(box, before, "dev")).toBe(true)
    expect(await remoteIsAncestor(box, await remoteSha(box, "next"), "dev")).toBe(true)
    expect(state.comments.get(5)).toBeUndefined()
    expect(state.comments.get(6)?.[0]).toContain("- `a.txt`")
  })

  test("settles a file that one side deleted and the other changed as dev has it", async () => {
    const { box, api } = await split(
      [
        { files: { "a.txt": "fixed\n" }, number: 5 },
        { files: { "a.txt": "fixed again\n" }, number: 6 },
      ],
      { "c.txt": "c\n" },
    )
    await g(box.seed, "checkout", "-q", "dev")
    await g(box.seed, "rm", "-q", "a.txt")
    await g(box.seed, "commit", "-q", "-m", "refactor: drop a")
    await g(box.seed, "push", "-q", "origin", "dev")
    await succeeds(reconcileNextIntoDev(contextFor(box, api)))
    expect(await g(box.remote, "ls-tree", "--name-only", "dev", "a.txt")).toBe("")
  })

  test("pushes nothing when the result does not build, or when no pull request made the commit", async () => {
    const { box, api, state } = await split([{ files: { "b.txt": "b\n" }, number: 5 }], {
      "c.txt": "c\n",
    })
    const before = await remoteSha(box, "dev")
    const broken = contextFor(box, api, {
      regenerate: () => Effect.fail(new ReconcileError({ detail: "mise run check fails" })),
    })
    expect(await failsWith(reconcileNextIntoDev(broken))).toContain("mise run check fails")
    state.commitPulls.clear()
    expect(await failsWith(reconcileNextIntoDev(contextFor(box, api)))).toContain(
      "not the squash of a pull request into next",
    )
    expect(await remoteSha(box, "dev")).toBe(before)
  })

  test("a whole cycle keeps the three branches in step: dev into next, next into main, main back down", async () => {
    const { box, api, state } = await split([], { "a.txt": "2\n" })
    const squash = async (from: string, into: string, number: number) => {
      const head = await remoteSha(box, from)
      await g(box.seed, "fetch", "-q", "origin")
      await g(box.seed, "checkout", "-q", "--detach", `origin/${into}`)
      await g(box.seed, "merge", "--squash", "-q", `origin/${from}`)
      await g(box.seed, "commit", "-q", "-m", `squash (#${number})`)
      const sha = await g(box.seed, "rev-parse", "HEAD")
      await g(box.seed, "push", "-q", "origin", `HEAD:refs/heads/${into}`)
      state.commitPulls.set(sha, [
        pullOf({ number, head: from, headSha: head, base: into, mergeSha: sha }),
      ])
    }
    await squash("dev", "next", 20)
    // dev moves on before the promotion comes back to it, on the lines the promotion holds.
    await g(box.seed, "checkout", "-q", "dev")
    await commit(box.seed, { "a.txt": "3\n" }, "feat: later")
    await g(box.seed, "push", "-q", "origin", "dev")
    await squash("next", "main", 21)
    await succeeds(reconcileDev(contextFor(box, api)))
    const main = await remoteSha(box, "main")
    expect(await remoteIsAncestor(box, main, "next")).toBe(true)
    expect(await remoteTree(box, "next")).toBe(await remoteTree(box, "main"))
    expect(await remoteIsAncestor(box, await remoteSha(box, "next"), "dev")).toBe(true)
    expect(await show(box, "a.txt")).toBe("3")
  })
})

describe("a push to dev", () => {
  test("makes main an ancestor of dev when a run on main could not, then refreshes the pull requests", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    const work = await squashOnDev(box, dev, { "e.txt": "e\n" })
    const tip = await prBranch(box, "feature-b", work.head, { "d.txt": "d\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({
        number: 7,
        head: "squashed",
        headSha: work.head,
        state: "closed",
        mergeSha: work.squash,
      }),
    ]

    await succeeds(reconcileDev(contextFor(box, api)))

    const after = await remoteSha(box, "dev")
    expect((await g(box.remote, "rev-list", "--parents", "-n", "1", after)).split(" ")).toEqual([
      after,
      work.squash,
      squash,
    ])
    expect(await remoteTree(box, "dev")).toBe(
      await g(box.seed, "rev-parse", `${work.squash}^{tree}`),
    )
    // The pull request was brought up to date with the dev that now holds main.
    expect(await remoteIsAncestor(box, after, "feature-b")).toBe(true)
    expect(await g(box.remote, "show", "feature-b:d.txt")).toBe("d")
  })

  test("still refreshes the pull requests when main cannot be reconciled, and fails naming why", async () => {
    const box = await sandbox()
    const { dev } = await releasedHistory(box)
    const work = await squashOnDev(box, dev, { "e.txt": "e\n" })
    const tip = await prBranch(box, "feature-b", work.head, { "d.txt": "d\n" })
    await publish(box)
    const { api, state } = fakeGitHub(box)
    // No merged pull request from dev is known for main, so the main guard refuses.
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({
        number: 7,
        head: "squashed",
        headSha: work.head,
        state: "closed",
        mergeSha: work.squash,
      }),
    ]
    const devBefore = await remoteSha(box, "dev")

    const message = await failsWith(reconcileDev(contextFor(box, api)))

    expect(message).toContain("main is not reconciled")
    expect(message).toContain("exactly one pull request from next or dev")
    expect(await remoteSha(box, "dev")).toBe(devBefore)
    expect(await remoteIsAncestor(box, devBefore, "feature-b")).toBe(true)
  })
})

describe("where the merges run", () => {
  /** A folder that stands for RUNNER_TEMP, removed with the sandboxes. */
  const tempFolder = async () => {
    const folder = await mkdtemp(join(tmpdir(), "reconcile-temp-"))
    roots.push(folder)
    return folder
  }

  /** What the clone the process runs from holds: its commit and its work tree's changes. */
  const workspaceOf = async (box: Sandbox) => ({
    head: await g(box.runner, "rev-parse", "HEAD"),
    status: await g(box.runner, "status", "--porcelain"),
  })

  test("a pull request branch is checked out in a work tree of its own, never in the workspace that holds the running script", async () => {
    const box = await sandbox()
    const base = await devHistory(box)
    const { head, squash } = await squashOnDev(box, base, { "a.txt": "1\n2 dev\n3\n" })
    // The branch carries its own copies of the script and of a module the workspace runs from.
    const tip = await prBranch(box, "feature-b", head, {
      "b.txt": "b changed\n",
      "scripts/reconcile-branches.ts": "poisoned script\n",
      "node_modules/pkg/index.js": "poisoned module\n",
    })
    await publish(box)
    await Bun.write(join(box.runner, "sentinel.txt"), "the workspace's own file\n")
    const before = await workspaceOf(box)
    const temp = await tempFolder()
    const { api, state } = fakeGitHub(box)
    state.pulls = [pullOf({ number: 3, head: "feature-b", headSha: tip })]
    state.merged = [
      pullOf({ number: 7, head: "squashed", headSha: head, state: "closed", mergeSha: squash }),
    ]
    // The work tree exists while the reconcile runs: the pull request is read again just before the
    // push, after the merge was prepared.
    let seenDuring: string[] = []
    state.onPull = async () => {
      seenDuring = await readdir(temp)
      return undefined
    }

    await succeeds(reconcileIn("dev", contextFor(box, api), temp))

    // The merge happened and was pushed from the work tree.
    expect(await remoteSha(box, "feature-b")).not.toBe(tip)
    expect(await g(box.remote, "show", "feature-b:scripts/reconcile-branches.ts")).toBe(
      "poisoned script",
    )
    // The workspace is exactly what it was: same commit, same tracked files, the untracked file
    // kept, and none of the branch's files in it.
    expect(await workspaceOf(box)).toEqual(before)
    expect(before.status).toBe("?? sentinel.txt")
    expect(await Bun.file(join(box.runner, "sentinel.txt")).text()).toBe(
      "the workspace's own file\n",
    )
    expect(await Bun.file(join(box.runner, "scripts/reconcile-branches.ts")).exists()).toBe(false)
    expect(await Bun.file(join(box.runner, "node_modules/pkg/index.js")).exists()).toBe(false)
    expect(await Bun.file(join(box.runner, "b.txt")).text()).not.toBe("b changed\n")
    // The work tree is gone and the clone lists only itself.
    expect(seenDuring).toHaveLength(1)
    expect(await readdir(temp)).toEqual([])
    expect((await g(box.runner, "worktree", "list", "--porcelain")).split("\n\n")).toHaveLength(1)
  })

  test("the main merge is built in a work tree too, and the workspace keeps its commit and files", async () => {
    const box = await sandbox()
    const { squash, released } = await releasedHistory(box)
    await publish(box)
    await Bun.write(join(box.runner, "sentinel.txt"), "the workspace's own file\n")
    const before = await workspaceOf(box)
    const temp = await tempFolder()
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])

    await succeeds(reconcileIn("main", contextFor(box, api), temp))

    expect(await remoteIsAncestor(box, squash, "dev")).toBe(true)
    expect(await workspaceOf(box)).toEqual(before)
    expect(await Bun.file(join(box.runner, "sentinel.txt")).exists()).toBe(true)
    expect(await readdir(temp)).toEqual([])
  })

  test("removes the work tree when the reconcile fails", async () => {
    const box = await sandbox()
    await releasedHistory(box)
    await publish(box)
    const temp = await tempFolder()
    const { api } = fakeGitHub(box)

    // No merged pull request from dev is known for main, so the run fails after the work tree exists.
    const message = await failsWith(reconcileIn("main", contextFor(box, api), temp))

    expect(message).toContain("exactly one pull request from next or dev")
    expect(await readdir(temp)).toEqual([])
    expect((await g(box.runner, "worktree", "list", "--porcelain")).split("\n\n")).toHaveLength(1)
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

  test.each([undefined, ""])("fails when the App installation token is %j", async (token) => {
    const result = await run(["main"], { RECONCILE_TOKEN: token, GITHUB_REPOSITORY: "o/r" })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("RECONCILE_TOKEN is not set")
  })

  /** An installation token as GitHub has minted them since 2026: `ghs_<app id>_<JWT>`. */
  const base64url = (length: number) =>
    Array.from({ length }, (_, index) =>
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".charAt((index * 7) % 64),
    ).join("")
  const statelessToken = `ghs_1234567_${base64url(36)}.${base64url(380)}.${base64url(86)}`

  test("accepts a stateless installation token of about 520 characters", async () => {
    expect(statelessToken.length).toBeGreaterThan(500)
    // The token passes its check, so the run stops at the next one, the repository name.
    const result = await run(["dev"], { RECONCILE_TOKEN: statelessToken, GITHUB_REPOSITORY: "o" })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).not.toContain("RECONCILE_TOKEN")
    expect(result.errors.join("\n")).toContain("GITHUB_REPOSITORY")
  })

  test.each([
    ["of 20 characters", "x".repeat(20)],
    ["of 4096 characters", "x".repeat(4096)],
  ])("accepts a token %s", async (_, token) => {
    const result = await run(["dev"], { RECONCILE_TOKEN: token, GITHUB_REPOSITORY: "o" })
    expect(result.errors.join("\n")).not.toContain("RECONCILE_TOKEN")
    expect(result.errors.join("\n")).toContain("GITHUB_REPOSITORY")
  })

  test.each([
    ["too short", "ghs_short"],
    ["of 19 characters", "y".repeat(19)],
    ["with a line break", `${statelessToken.slice(0, 40)}\n${statelessToken.slice(40)}`],
    ["with a space", `ghs_${"x".repeat(30)} ${"y".repeat(30)}`],
    ["longer than 4096 characters", "x".repeat(4097)],
  ])("reports a token %s as malformed, without printing it", async (_, token) => {
    const result = await run(["main"], { RECONCILE_TOKEN: token, GITHUB_REPOSITORY: "o/r" })
    expect(result.exitCode).toBe(1)
    const errors = result.errors.join("\n")
    expect(errors).toContain("RECONCILE_TOKEN is malformed")
    expect(errors).toContain(`got ${token.length} characters`)
    expect(errors).not.toContain(token.slice(0, 20))
  })

  test.each([[[]], [["feature"]], [["main", "dev"]]])("rejects the arguments %j", async (args) => {
    const result = await run(args, { RECONCILE_TOKEN: "x".repeat(40), GITHUB_REPOSITORY: "o/r" })
    expect(result.exitCode).toBe(2)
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

  test("rejects a RUNNER_TEMP that is not an absolute path, before any Git command", async () => {
    const result = await run(["dev"], {
      RECONCILE_TOKEN: "x".repeat(40),
      GITHUB_REPOSITORY: "o/r",
      RUNNER_TEMP: "relative/folder",
    })
    expect(result.exitCode).toBe(1)
    expect(result.errors.join("\n")).toContain("RUNNER_TEMP is not an absolute path")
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

  test("push reaches the remote with the credential-carrying environment", async () => {
    const box = await sandbox()
    const { squash, released, dev } = await releasedHistory(box)
    await publish(box)
    const { api, state } = fakeGitHub(box)
    state.commitPulls.set(squash, [releasePull(squash, released)])
    const base = gitEnv(identity)
    const count = Number(base["GIT_CONFIG_COUNT"])
    // Only an environment that push really uses sends this remote's pushes to a path that does not
    // exist; the fetches that precede the push still work.
    const auth = {
      ...base,
      GIT_CONFIG_COUNT: String(count + 1),
      [`GIT_CONFIG_KEY_${count}`]: "url./nonexistent/holyagent-remote.pushInsteadOf",
      [`GIT_CONFIG_VALUE_${count}`]: box.remote,
    }

    const message = await failsWith(
      reconcileMainIntoDev(contextFor(box, api, { repo: { dir: box.runner, env: base, auth } })),
    )

    expect(message).toContain("Could not push to dev")
    expect(await remoteSha(box, "dev")).toBe(dev)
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
