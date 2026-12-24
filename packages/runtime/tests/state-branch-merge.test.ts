import { afterAll, describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import {
  cloneOf,
  createIntent,
  holy,
  lines,
  planAssignment,
  published,
  seeded,
  seedInto,
  STATE,
  stated,
  stateTree,
  touched,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { preparedRepos, put, sh, toon } from "./vcs-fixtures.ts"

useStateRepos()

/** A repository with a seed commit, a state with one Intent and one Assignment, and a stack of work. */
const diverged = preparedRepos(async (dir) => {
  await seedInto(dir, { "a.txt": "a\n", "b.txt": "b\n" })
  await createIntent(dir, "Ship the parser")
  await planAssignment(dir, "Build the parser", "src/parser.ts")
  await sh(dir, ["git", "switch", "-q", "-c", "feature"])
  await put(dir, { "a.txt": "a2\n" })
  toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
  await sh(dir, ["git", "switch", "-q", "-c", "stack"])
  await put(dir, { "b.txt": "b2\n" })
  toon(await holy(dir, ["vcs", "commit", "-m", "Change b", "--", "b.txt"]))
  return {}
})
afterAll(diverged.dispose)

describe("merging the state", () => {
  test("the state branch changes only .holyagent, and work branches never do", async () => {
    const { dir } = await diverged.create()

    for (const files of await touched(dir, `main..${STATE}`))
      for (const file of files) expect(file).toStartWith(".holyagent/")
    expect(lines(await sh(dir, ["git", "diff", "--name-only", "main", "stack"]))).toEqual([
      "a.txt",
      "b.txt",
    ])
  })

  test("merging the state branch into a work branch, and a stack on it, has no conflict", async () => {
    const { dir } = await diverged.create()

    await sh(dir, ["git", "merge", "--no-edit", STATE]) // on `stack`; sh throws on a conflict
    await sh(dir, ["git", "switch", "-q", "feature"])
    await sh(dir, ["git", "merge", "--no-edit", STATE])

    expect(await sh(dir, ["git", "ls-files", "-u"])).toBe("")
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("a2\n")
    expect(lines(await sh(dir, ["git", "ls-files", ".holyagent"])).length).toBeGreaterThan(0)
    // The merged copy is read-only history in the work tree: the commands still use the state worktree.
    expect(toon(await holy(dir, ["status"]))).toMatchObject({ intents: [expect.anything()] })
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
  })

  test("merging a work branch and its stack into the state branch has no conflict", async () => {
    const { dir } = await diverged.create()
    const tree = await stateTree(dir)

    await sh(tree, ["git", "merge", "--no-edit", "stack"])

    expect(await sh(tree, ["git", "ls-files", "-u"])).toBe("")
    expect(await readFile(join(tree, "b.txt"), "utf8")).toBe("b2\n")
    // The merged state still loads, and a command that records more keeps working on top of it.
    expect(toon(await holy(dir, ["status"]))).toMatchObject({ intents: [expect.anything()] })
    await planAssignment(dir, "Build more", "src/more.ts")
    expect(await sh(tree, ["git", "status", "--porcelain"])).toBe("")
  })

  test("two lines of state that add different records merge cleanly", async () => {
    const { remote, intent, first } = await published()
    await sh(first, ["git", "remote", "add", "origin", remote])
    const second = await cloneOf(remote)

    // Each line adds its own records: an Assignment and a commit record in one, others in the other.
    const mine = await planAssignment(first, "Build the printer", "src/printer.ts")
    await put(first, { "a.txt": "a2\n" })
    toon(await holy(first, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    const theirs = await planAssignment(second, "Build the lexer", "src/lexer.ts")
    await put(second, { "b.txt": "b2\n" })
    toon(await holy(second, ["vcs", "commit", "-m", "Change b", "--", "b.txt"]))
    await sh(first, ["git", "push", "-q", "origin", STATE])

    await sh(second, ["git", "fetch", "-q", "origin"])
    const tree = await stateTree(second)
    await sh(tree, ["git", "merge", "--no-edit", `origin/${STATE}`])

    expect(await sh(tree, ["git", "ls-files", "-u"])).toBe("")
    const listed = toon(await holy(second, ["assignment", "list", "--all"])) as {
      assignments: Array<{ id: string }>
    }
    expect(listed.assignments.map((row) => row.id).toSorted()).toEqual([mine, theirs].toSorted())
    const shown = toon(await holy(second, ["intent", "show", intent])) as { branches: unknown }
    expect(shown.branches).toEqual(["main"])
    const records = lines(await sh(tree, ["git", "ls-files", ".holyagent/intents"]))
    expect(records.filter((path) => path.includes("/branches/"))).toHaveLength(2)
  })
})

describe("recording branches and pull requests on the Intent", () => {
  /** Gives a repository a GitHub origin and a branch of work. */
  const onFeature = async (dir: string) => {
    await sh(dir, ["git", "remote", "add", "origin", "https://github.com/octo/project.git"])
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
  }

  test("vcs commit records its branch and commit, and vcs pr the pull request, in versioned state", async () => {
    const { dir, intent } = await stated.create()
    await onFeature(dir)
    await put(dir, { "a.txt": "a2\n" })

    const done = toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(done).toMatchObject({ branch: "feature", files: 1, intent })
    await put(dir, { "a.txt": "a3\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a again", "--", "a.txt"]))
    const made = toon(await holy(dir, ["vcs", "pr", "--base", "main", "--title", "Add parser"]))
    expect(made).toMatchObject({ number: 7, created: true, intent })
    toon(await holy(dir, ["vcs", "pr", "--update", "7", "--title", "Better title"]))

    const shown = toon(await holy(dir, ["intent", "show"]))
    expect(shown["branches"]).toEqual(["feature"])
    expect(shown["pulls"]).toMatchObject([
      {
        number: 7,
        url: "https://github.com/octo/project/pull/7",
        branch: "feature",
        base: "main",
      },
    ])
    // One file per commit and per call, so lines of state that record different steps never meet.
    const tree = await stateTree(dir)
    const records = lines(await sh(tree, ["git", "ls-files", ".holyagent/intents"]))
    expect(records.filter((path) => path.includes("/branches/"))).toHaveLength(2)
    expect(records.filter((path) => path.includes("/pulls/"))).toHaveLength(2)
    const sha = (await sh(dir, ["git", "rev-parse", "HEAD"])).trim()
    const newest =
      records
        .filter((path) => path.includes("/branches/"))
        .toSorted()
        .at(-1) ?? ""
    expect(JSON.parse(await readFile(join(tree, newest), "utf8"))).toMatchObject({
      intentId: intent,
      branch: "feature",
      commit: sha,
    })
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
  })

  test("with no Intent in use nothing is recorded and the commit still happens", async () => {
    const { dir } = await seeded.create()
    await onFeature(dir)
    await put(dir, { "a.txt": "a2\n" })

    const done = toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))

    expect(done).toEqual({
      branch: "feature",
      commit: expect.any(String),
      files: 1,
      unrecorded: expect.stringContaining("no Intent is in use"),
    })
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")
  })
})
