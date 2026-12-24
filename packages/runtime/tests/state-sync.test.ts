import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { chmod, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { fromGitPath } from "@holyagent/core/domain/paths.ts"
import { syncState } from "@holyagent/core/state/sync.ts"
import { Effect, Fiber } from "effect"
import { TestClock } from "effect/testing"

import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cleanup, fakeGitHub, GIT_ENV, put, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup, PROCESS_TIMEOUT_MS + 5_000)

const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }
const STATE = "holyagent/state"

/** Runs a holyagent command line in a directory against a GitHub that answers nothing. */
const holy = (dir: string, argv: ReadonlyArray<string>, stdin?: unknown) =>
  vcs(dir, argv, fakeGitHub().layer, stdin)

const sync = (dir: string) => holy(dir, ["state", "sync"])

/** An empty bare repository to stand in for the remote. */
const bareRemote = async () => {
  const remote = await scratch("holyagent-origin-")
  await sh(remote, ["git", "init", "--bare", "-q", "-b", "main", "."])
  return remote
}

/** A clone of the remote that keeps its state on the state branch. */
const clone = async (remote: string, mode = "branch") => {
  const dir = await scratch("holyagent-clone-")
  await sh(dir, ["git", "clone", "-q", remote, "."])
  await sh(dir, ["git", "config", "holyagent.stateMode", mode])
  await sh(dir, ["git", "config", "user.name", OWNER.name])
  await sh(dir, ["git", "config", "user.email", OWNER.email])
  return dir
}

/** The first clone of a remote, with a commit on main pushed, so that the state branch has a base. */
const firstClone = async (remote: string) => {
  const dir = await clone(remote)
  await seed(dir, { "a.txt": "a\n" })
  await sh(dir, ["git", "push", "-q", "origin", "main"])
  return dir
}

const createIntent = async (dir: string, objective: string) =>
  String(toon(await holy(dir, ["intent", "create"], { objective })).id)

const planAssignment = async (dir: string, objective: string, path: string) =>
  String(
    toon(
      await holy(dir, ["assignment", "create"], {
        roleTask: "Worker.implementation",
        objective,
        criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
        evidence: ["tests"],
        ownershipPaths: [path],
      }),
    ).id,
  )

const listedIntents = async (dir: string) =>
  (
    toon(await holy(dir, ["intent", "list"])) as {
      intents: Array<{ id: string; objective: string }>
    }
  ).intents

/** Where the state branch is checked out, from any worktree of the clone. */
const stateTree = async (dir: string) => {
  const blocks = (await sh(dir, ["git", "worktree", "list", "--porcelain"])).split("\n\n")
  const block = blocks.find((text) => text.includes(`\nbranch refs/heads/${STATE}`))
  const path = block?.split("\n")[0]?.replace("worktree ", "")
  if (path === undefined) throw new Error(`no worktree has ${STATE} checked out`)
  return fromGitPath(path)
}

const head = async (dir: string, ref = STATE) => (await sh(dir, ["git", "rev-parse", ref])).trim()

/** What a failed command printed, whichever stream the surface used. */
const said = (result: { stdout: string; stderr: string }) => `${result.stderr}${result.stdout}`

describe("state sync in branch mode", () => {
  // Git finds its translations only where they are installed, so this git speaks Portuguese itself
  // unless it is told to speak English.
  test.skipIf(process.platform === "win32")(
    "makes the state branch on the remote when git speaks another language",
    async () => {
      const remote = await bareRemote()
      const dir = await firstClone(remote)
      await createIntent(dir, "Ship the parser")
      const bin = await scratch("holyagent-git-pt-")
      const git = (await sh(dir, ["which", "git"])).trim()
      await writeFile(
        join(bin, "git"),
        `#!/bin/sh
if [ "$LC_ALL" = C ]; then exec "${git}" "$@"; fi
"${git}" "$@" 2>"${bin}/said"
code=$?
sed "s/couldn't find remote ref/não foi possível encontrar a ref remota/" "${bin}/said" >&2
exit $code
`,
      )
      await chmod(join(bin, "git"), 0o755)

      const synced = await vcs(dir, ["state", "sync"], fakeGitHub().layer, undefined, {
        PATH: `${bin}:${process.env["PATH"] ?? ""}`,
        LC_ALL: "pt_BR.UTF-8",
        LANGUAGE: "pt_BR",
      })

      expect(synced.code).toBe(0)
      expect(await head(remote)).toBe(await head(dir))
    },
  )

  test("pushes the state branch to a remote that has none, then finds nothing left to move", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)
    await createIntent(dir, "Ship the parser")
    expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")

    const first = toon(await sync(dir))

    expect(first).toMatchObject({
      mode: "branch",
      branch: STATE,
      remote: "origin",
      pulled: 0,
      head: (await head(dir)).slice(0, 7),
    })
    expect(Number(first["pushed"])).toBeGreaterThan(0)
    expect(await head(remote)).toBe(await head(dir))

    const again = toon(await sync(dir))
    expect(again).toMatchObject({
      pulled: 0,
      pushed: 0,
      note: "already in sync with the remote",
    })
    expect(await head(remote)).toBe(await head(dir))
  })

  test("pushes only what the remote lacks", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)
    await createIntent(dir, "Ship the parser")
    toon(await sync(dir))
    await planAssignment(dir, "Build the printer", "src/printer.ts")

    const result = toon(await sync(dir))

    expect(result).toMatchObject({ pulled: 0, pushed: 1 })
    expect(await head(remote)).toBe(await head(dir))
  })

  test("a clone that has the remote's state branch only as a tracking ref is already in sync", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    const intent = await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)

    const result = toon(await sync(second))

    expect(result).toMatchObject({
      mode: "branch",
      pulled: 0,
      pushed: 0,
      head: (await head(first)).slice(0, 7),
    })
    expect((await listedIntents(second)).map((row) => row.id)).toEqual([intent])
  })

  test("a clone that never fetched the state branch takes it from the remote", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    const intent = await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)
    await sh(second, ["git", "update-ref", "-d", `refs/remotes/origin/${STATE}`])
    expect(await sh(second, ["git", "branch", "--list", STATE])).toBe("")

    const result = toon(await sync(second))

    expect(result).toMatchObject({
      mode: "branch",
      how: "checkout",
      pushed: 0,
      head: (await head(first)).slice(0, 7),
    })
    expect(Number(result["pulled"])).toBeGreaterThan(0)
    expect((await listedIntents(second)).map((row) => row.id)).toEqual([intent])
  })

  test("brings in the commits another clone pushed, by fast-forward", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)
    toon(await sync(second))
    const added = await createIntent(first, "Ship the printer")
    toon(await sync(first))

    const result = toon(await sync(second))

    expect(result).toMatchObject({
      pulled: 1,
      pushed: 0,
      how: "fast-forward",
      head: (await head(first)).slice(0, 7),
    })
    expect((await listedIntents(second)).map((row) => row.id)).toContain(added)
    expect(await head(remote)).toBe(await head(first))
  })

  test("merges commits on both sides that touch different records, then pushes the merge", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)
    toon(await sync(second))
    const mine = await planAssignment(first, "Build the printer", "src/printer.ts")
    toon(await sync(first))
    const theirs = await planAssignment(second, "Build the lexer", "src/lexer.ts")
    const before = await head(remote)

    const result = toon(await sync(second))

    // Their one commit is pushed with the merge commit that joins it to the remote's.
    expect(result).toMatchObject({ pulled: 1, pushed: 2, how: "merge" })
    expect(await head(remote)).toBe(await head(second))
    // The remote's earlier head is kept in the history: nothing was overwritten.
    await sh(remote, ["git", "merge-base", "--is-ancestor", before, STATE])
    const listed = toon(await holy(second, ["assignment", "list", "--all"])) as {
      assignments: Array<{ id: string }>
    }
    expect(listed.assignments.map((row) => row.id).toSorted()).toEqual([mine, theirs].toSorted())
    expect(await sh(await stateTree(second), ["git", "status", "--porcelain"])).toBe("")
  })

  test("refuses diverged histories that conflict, aborts the merge and changes nothing", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    const intent = await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)
    toon(await sync(second))
    toon(await holy(first, ["intent", "update", intent], { objective: "Ship the parser fast" }))
    toon(await sync(first))
    toon(await holy(second, ["intent", "update", intent], { objective: "Ship the parser well" }))
    const remoteHead = await head(remote)
    const localHead = await head(second)

    const result = await sync(second)

    expect(result.code).toBe(3)
    expect(said(result)).toContain("StateSyncRefused")
    expect(said(result)).toContain("diverged")
    expect(said(result)).toContain("intent.json")
    expect(said(result)).toContain("nothing was pushed or forced")
    expect(await head(remote)).toBe(remoteHead)
    expect(await head(second)).toBe(localHead)
    const tree = await stateTree(second)
    expect(await sh(tree, ["git", "status", "--porcelain"])).toBe("")
    expect(
      await sh(tree, ["git", "rev-parse", "-q", "--verify", "MERGE_HEAD"]).catch(() => "none"),
    ).toBe("none")
  })

  test("refuses histories that share no commit, aborts the merge and changes nothing", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    // A repository made apart from the first clone, with a main of its own, shares no commit with
    // it: the state branches each starts from their main have no common root.
    const second = await scratch("holyagent-apart-")
    await sh(second, ["git", "init", "-q", "-b", "main", "."])
    await sh(second, ["git", "config", "holyagent.stateMode", "branch"])
    await sh(second, ["git", "config", "user.name", OWNER.name])
    await sh(second, ["git", "config", "user.email", OWNER.email])
    await sh(second, ["git", "remote", "add", "origin", remote])
    await seed(second, { "b.txt": "b\n" })
    await createIntent(second, "Ship the printer")
    await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const remoteHead = await head(remote)
    const localHead = await head(second)

    const result = await sync(second)

    expect(result.code).toBe(3)
    expect(said(result)).toContain("StateSyncRefused")
    expect(said(result)).toContain("share no history")
    expect(said(result)).toContain("Nothing was changed")
    expect(await head(remote)).toBe(remoteHead)
    expect(await head(second)).toBe(localHead)
    const tree = await stateTree(second)
    expect(await sh(tree, ["git", "status", "--porcelain"])).toBe("")
    expect(
      await sh(tree, ["git", "rev-parse", "-q", "--verify", "MERGE_HEAD"]).catch(() => "none"),
    ).toBe("none")
  })

  test("gives up on a fetch that does not finish within the time allowed and changes nothing", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)
    await createIntent(dir, "Ship the parser")
    toon(await sync(dir))
    await planAssignment(dir, "Build the printer", "src/printer.ts")
    const before = await head(dir)
    // An ssh stand-in that never answers: it says it started, then waits far longer than the test.
    const scripts = await scratch("holyagent-ssh-")
    const started = join(scripts, "started")
    const ssh = join(scripts, "hanging-ssh")
    await writeFile(ssh, `#!/bin/sh\ntouch "${started}"\nsleep 120\n`)
    await chmod(ssh, 0o755)
    await sh(dir, ["git", "remote", "set-url", "origin", `ssh://localhost${remote}`])
    await sh(dir, ["git", "config", "core.sshCommand", ssh])

    const failure = await Effect.runPromise(
      Effect.gen(function* () {
        const syncing = yield* Effect.forkChild(syncState(dir, { HOME: dir, ...GIT_ENV }))
        // The fetch is under way once the stand-in ran; the clock then passes the fetch's time limit.
        yield* Effect.promise(async () => {
          for (let waited = 0; waited < 20_000 && !(await Bun.file(started).exists()); waited += 25)
            await Bun.sleep(25)
        })
        expect(yield* Effect.promise(() => Bun.file(started).exists())).toBe(true)
        yield* TestClock.adjust("31 seconds")
        return yield* Effect.flip(Fiber.join(syncing))
      }).pipe(Effect.provide(TestClock.layer())),
    )

    expect(failure._tag).toBe("StateIo")
    expect(failure).toMatchObject({ cause: "git fetch did not finish within 30 seconds" })
    expect(await head(dir)).toBe(before)
    expect(await sh(await stateTree(dir), ["git", "status", "--porcelain"])).toBe("")
  })

  test("refuses a push the remote rejects, keeps the local commits and exits non-zero", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)
    await createIntent(dir, "Ship the parser")
    toon(await sync(dir))
    await planAssignment(dir, "Build the printer", "src/printer.ts")
    const hook = join(remote, "hooks", "pre-receive")
    await writeFile(hook, "#!/bin/sh\necho 'the state branch is closed' >&2\nexit 1\n")
    await chmod(hook, 0o755)
    const remoteHead = await head(remote)
    const localHead = await head(dir)

    const result = await sync(dir)

    expect(result.code).toBe(3)
    expect(said(result)).toContain("StateSyncRefused")
    expect(said(result)).toContain("rejected the push")
    expect(said(result)).toContain("the state branch is closed")
    expect(said(result)).toContain("Nothing was forced")
    expect(await head(remote)).toBe(remoteHead)
    expect(await head(dir)).toBe(localHead)

    // Once the remote accepts pushes again, the same command carries the commits.
    await chmod(hook, 0o644)
    await writeFile(hook, "#!/bin/sh\nexit 0\n")
    await chmod(hook, 0o755)
    expect(toon(await sync(dir))).toMatchObject({ pushed: 1 })
    expect(await head(remote)).toBe(localHead)
  })

  test("never overwrites a remote branch that moved: it is merged, not replaced", async () => {
    const remote = await bareRemote()
    const first = await firstClone(remote)
    await createIntent(first, "Ship the parser")
    toon(await sync(first))
    const second = await clone(remote)
    toon(await sync(second))
    await createIntent(first, "Ship the printer")
    toon(await sync(first))
    await createIntent(second, "Ship the lexer")
    const theirs = await head(remote)

    toon(await sync(second))

    // The remote's head is an ancestor of the branch after the sync, so no history was dropped.
    await sh(remote, ["git", "merge-base", "--is-ancestor", theirs, STATE])
    expect(await listedIntents(second)).toHaveLength(3)
  })

  test("refuses a clone that has no origin", async () => {
    const dir = await scratch("holyagent-clone-")
    await sh(dir, ["git", "init", "-q", "-b", "main", "."])
    await sh(dir, ["git", "config", "holyagent.stateMode", "branch"])
    await sh(dir, ["git", "config", "user.name", OWNER.name])
    await sh(dir, ["git", "config", "user.email", OWNER.email])
    await seed(dir, { "a.txt": "a\n" })
    await createIntent(dir, "Ship the parser")

    const result = await sync(dir)

    expect(result.code).toBe(3)
    expect(said(result)).toContain("no remote named origin")
  })

  test("refuses a state worktree with uncommitted changes outside the state records", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)
    await createIntent(dir, "Ship the parser")
    await put(await stateTree(dir), { "a.txt": "changed\n" })
    const before = await head(dir)

    const result = await sync(dir)

    expect(result.code).toBe(3)
    expect(said(result)).toContain("uncommitted changes")
    expect(said(result)).toContain("a.txt")
    expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")
    expect(await head(dir)).toBe(before)
  })

  test("says there is nothing to carry before the state branch exists anywhere", async () => {
    const remote = await bareRemote()
    const dir = await firstClone(remote)

    const result = toon(await sync(dir))

    expect(result).toMatchObject({ mode: "branch", branch: STATE, pulled: 0 })
    expect(String(result["note"])).toContain("does not exist")
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")
  })
})

describe("state sync in work and local mode", () => {
  for (const mode of ["work", "local"] as const)
    test(`${mode} mode has nothing to carry and touches no remote`, async () => {
      const remote = await bareRemote()
      const dir = await clone(remote, mode)
      await seed(dir, { "a.txt": "a\n" })
      await sh(dir, ["git", "push", "-q", "origin", "main"])
      await createIntent(dir, "Ship the parser")

      const result = toon(await sync(dir))

      expect(result).toMatchObject({ mode, pulled: 0, pushed: 0 })
      expect(String(result["note"])).toContain("nothing to carry")
      expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")
      expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
    })

  test("a clone with no state mode set keeps the state local and carries nothing", async () => {
    const dir = await scratch("holyagent-clone-")
    await sh(dir, ["git", "init", "-q", "-b", "main", "."])

    const result = toon(await sync(dir))

    expect(result).toMatchObject({ mode: "local", pulled: 0 })
    expect(String(result["note"])).toContain("nothing to carry")
  })
})
