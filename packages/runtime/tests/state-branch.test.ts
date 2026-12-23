import { describe, expect, test } from "bun:test"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { loadProject } from "@holyagent/core/state/store.ts"
import { commitState } from "@holyagent/core/state/tree.ts"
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
import { GIT_ENV, put, sh, toon } from "./vcs-fixtures.ts"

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

  test("a worktree with no choice of its own uses the one shared choice an older version kept", async () => {
    const { dir, intent: first } = await stated.create()
    await createIntent(dir, "Ship the printer")
    const idle = await linkedTree(dir, "idle")
    const legacy = join(await stateTree(dir), ".holyagent", "local", "active-intent.json")
    await writeFile(legacy, JSON.stringify({ intentId: first }))

    const shown = toon(await holy(idle, ["intent", "show"]))

    expect(String(shown.id)).toBe(first)
  })

  test("a new state branch starts at the base branch head", async () => {
    const { dir } = await seeded.create()
    const head = (await sh(dir, ["git", "rev-parse", "main"])).trim()
    await sh(dir, ["git", "switch", "-q", "-c", "work"])
    await createIntent(dir, "Ship the parser")
    expect((await sh(dir, ["git", "rev-parse", `${STATE}~1`])).trim()).toBe(head)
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

  test("two commands that start at once make the state worktree once", async () => {
    const { dir } = await seeded.create()

    const results = await Promise.all(
      ["First", "Second"].map((objective) => holy(dir, ["intent", "create"], { objective })),
    )

    expect(results.map((result) => result.code)).toEqual([0, 0])
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(2)
    const project = await Effect.runPromise(loadProject(join(await stateTree(dir), ".holyagent")))
    expect(project.intents).toHaveLength(2)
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

  test("a remote that cannot be reached leaves the state branch starting from the base", async () => {
    const { dir } = await seeded.create()
    await sh(dir, ["git", "remote", "add", "origin", join(dir, "missing-remote")])

    await createIntent(dir, "Ship the parser")

    expect(await sh(dir, ["git", "merge-base", STATE, "main"])).toBe(
      await sh(dir, ["git", "rev-parse", "main"]),
    )
  })
})

describe("a state commit", () => {
  test("takes the mode and branch it is given and does not read them from git config again", async () => {
    const { dir } = await stated.create()
    const directory = join(await stateTree(dir), ".holyagent")
    const intents = join(directory, "intents")
    const file = join(
      intents,
      String(
        (await readdir(intents, { recursive: true })).find((name) => name.endsWith("intent.json")),
      ),
    )
    await writeFile(file, (await readFile(file, "utf8")).replace("Ship the parser", "Ship it"))
    const commit = (resolved: Parameters<typeof commitState>[4]) =>
      Effect.runPromise(commitState(directory, GIT_ENV, "chore(state): edit", [], resolved))
    const heads = async () => (await sh(dir, ["git", "rev-parse", STATE])).trim()
    const before = await heads()

    // Git config says branch mode on holyagent/state; the given values decide, not the config.
    expect(await commit({ mode: "work" })).toBe(false)
    expect(await commit({ mode: "branch", branch: "another" })).toBe(false)
    expect(await heads()).toBe(before)

    expect(await commit({ mode: "branch", branch: STATE })).toBe(true)
    expect(await heads()).not.toBe(before)
  })
})
