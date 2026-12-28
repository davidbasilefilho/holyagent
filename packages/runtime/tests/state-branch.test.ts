import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { loadProject } from "@holyagent/core/state/store.ts"
import { Effect } from "effect"

import {
  createIntent,
  holy,
  lines,
  linkedTree,
  planAssignment,
  planned,
  seeded,
  STATE,
  stated,
  stateTree,
  touched,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { fakeGitHub, put, sh, toon, vcs } from "./vcs-fixtures.ts"

useStateRepos()

describe("the state branch", () => {
  test("every command finds the same state from the main checkout and from a linked worktree on another branch", async () => {
    const { dir, intent } = await stated.create()

    const tree = await linkedTree(dir)
    const listed = toon(await holy(tree, ["intent", "list"])) as {
      intents: Array<{ id: string; inUse: boolean }>
    }
    expect(listed.intents).toMatchObject([{ id: intent, inUse: true }])

    const assignment = await planAssignment(tree, "Build it", "src/a.ts")
    expect(toon(await holy(dir, ["assignment", "show", assignment]))).toMatchObject({
      assignments: [expect.objectContaining({ id: assignment })],
    })
    // Neither work tree holds state; the state branch is checked out under the git directory.
    for (const where of [dir, tree]) {
      expect(await sh(where, ["git", "status", "--porcelain"])).toBe("")
      expect(await Bun.file(join(where, ".holyagent")).exists()).toBe(false)
    }
    expect(await sh(dir, ["git", "worktree", "list", "--porcelain"])).toContain(
      `branch refs/heads/${STATE}`,
    )
    const project = await Effect.runPromise(loadProject(join(await stateTree(dir), ".holyagent")))
    expect(project.intents).toHaveLength(1)
    expect(project.assignments).toHaveLength(1)
  })

  test("each worktree of a clone keeps its own Intent in use, and one with no choice resolves the only open Intent", async () => {
    const { dir } = await seeded.create()
    const first = await createIntent(dir, "Ship the parser")
    const tree = await linkedTree(dir)
    const idle = await linkedTree(dir, "idle")
    const inUse = async (where: string) => String(toon(await holy(where, ["intent", "show"])).id)

    // With one Intent open, a worktree that chose nothing resolves it.
    expect(await inUse(tree)).toBe(first)

    const second = await createIntent(tree, "Ship the printer")
    expect(await inUse(tree)).toBe(second)
    // Creating it in the linked worktree did not switch the main checkout.
    expect(await inUse(dir)).toBe(first)

    await holy(dir, ["intent", "use", second])
    await holy(dir, ["intent", "use", first])
    expect(await inUse(dir)).toBe(first)
    expect(await inUse(tree)).toBe(second)

    // Two are open and the third worktree chose none, so it is told to pick.
    const refused = await holy(idle, ["intent", "show"])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("NoActiveIntent")
    const listed = toon(await holy(idle, ["intent", "list"])) as {
      intents: Array<{ id: string; inUse: boolean }>
    }
    expect(listed.intents.every((row) => !row.inUse)).toBe(true)
  })

  test("a session keeps the Intent it chose in a worktree that made no choice", async () => {
    const { dir } = await seeded.create()
    const first = await createIntent(dir, "Ship the parser")
    await createIntent(dir, "Ship the printer")
    const idle = await linkedTree(dir, "idle")
    const as = (session: string, where: string, argv: ReadonlyArray<string>) =>
      vcs(where, argv, fakeGitHub().layer, undefined, { CLAUDE_CODE_SESSION_ID: session })

    toon(await as("session-a", dir, ["intent", "use", first]))

    expect(toon(await as("session-a", idle, ["intent", "show"])).id).toBe(first)
    expect((await as("session-b", idle, ["intent", "show"])).code).toBe(2)
  })

  test("a commit in another worktree goes on the Intent of the worktree its session came from", async () => {
    const { dir } = await seeded.create()
    const first = await createIntent(dir, "Ship the parser")
    const second = await createIntent(dir, "Ship the printer")
    const as = (session: string, where: string, argv: ReadonlyArray<string>) =>
      vcs(where, argv, fakeGitHub().layer, undefined, { CLAUDE_CODE_SESSION_ID: session })
    /** Commits in a worktree as a session, and gives the Intent the commit went on. */
    const commit = async (session: string, where: string) => {
      await put(where, { "a.txt": `${session}\n` })
      const argv = ["vcs", "commit", "-m", "Change a", "--", "a.txt"]
      return toon(await as(session, where, argv))["intent"]
    }

    // Both read the main checkout, where an earlier session chose the second Intent.
    toon(await as("session-a", dir, ["status"]))
    toon(await as("session-b", dir, ["status"]))
    toon(await as("session-b", dir, ["intent", "use", first]))
    await holy(dir, ["intent", "use", second])
    toon(await as("session-b", dir, ["status"]))

    expect(await commit("session-a", await linkedTree(dir, "of-a"))).toBe(second)
    expect(await commit("session-b", await linkedTree(dir, "of-b"))).toBe(first)
    expect(await commit("session-c", await linkedTree(dir, "of-c"))).toBeUndefined()
  })

  test("each transition is a commit that touches only .holyagent, and local changes make none", async () => {
    const { dir, intent, assignment } = await planned.create()
    const before = (await sh(dir, ["git", "rev-parse", STATE])).trim()

    // The Intent in use is a per-clone fact: no versioned record changes, so no commit.
    toon(await holy(dir, ["intent", "use", intent]))
    expect((await sh(dir, ["git", "rev-parse", STATE])).trim()).toBe(before)

    toon(await holy(dir, ["intent", "update", "--material"], { objective: "Ship the new parser" }))
    expect(await holy(dir, ["assignment", "record", assignment, "--failed"])).toMatchObject({
      code: 3,
    })

    const commits = await touched(dir, `main..${STATE}`)
    expect(commits).toHaveLength(3)
    for (const files of commits) for (const file of files) expect(file).toStartWith(".holyagent/")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(await stateTree(dir), ["git", "status", "--porcelain"])).toBe("")
  })

  test("a project that keeps no state is left alone by the commands that only look", async () => {
    const { dir } = await seeded.create()

    const hook = await holy(dir, ["hook", "session-start"], { agent_type: "holyagent" })
    expect(hook.code).toBe(0)
    expect(toon(await holy(dir, ["status"]))).toEqual({ intents: [] })
    await put(dir, { "a.txt": "a2\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))

    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(1)
  })
})
