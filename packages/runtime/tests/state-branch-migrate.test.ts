import { describe, expect, test } from "bun:test"
import { cp, mkdir, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import {
  createIntent,
  holy,
  initRepo,
  lines,
  linkedTree,
  seeded,
  STATE,
  stated,
  stateTree,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { put, scratch, seed, sh, toon } from "./vcs-fixtures.ts"

useStateRepos()

describe("migrating the legacy state", () => {
  test("every file migrate copied into an Intent folder is committed, a stray file beside them is not", async () => {
    const dir = await initRepo()
    const folder = ".holyclaude/intents/take-over-legacy-state-intent-0mvp7hcqf-t7pm"
    await seed(dir, {
      "a.txt": "a\n",
      ".gitignore": "/.holyagent/\n",
      [`${folder}/intent.json`]: JSON.stringify({
        id: "intent-0mvp7hcqf-t7pm",
        objective: "Take over legacy state",
        requirements: "Convert it.",
        revision: 1,
      }),
      [`${folder}/resume-notes.md`]: "# Resume\n",
      [`${folder}/plan.toon`]: "plan: current\n",
      [`${folder}/plan.old-001.toon`]: "plan: old\n",
      [`${folder}/notes/design.md`]: "design\n",
      [`${folder}/notes/deep/more.md`]: "more\n",
      [`${folder}/notes/scratch.tmp`]: "temporary\n",
    })

    const done = toon(await holy(dir, ["migrate"])) as { migrated: boolean }
    expect(done.migrated).toBe(true)
    // A file that is neither a record, the settings nor a file migrate copied stays out of the commit.
    const state = join(await stateTree(dir), ".holyagent")
    const migrated = (await readdir(join(state, "intents")))[0] ?? ""
    await writeFile(join(state, "intents", migrated, "stray.md"), "stray\n")
    await createIntent(dir, "Ship the lexer")

    const tracked = lines(await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE]))
    const prefix = `.holyagent/intents/${migrated}/`
    const inside = tracked
      .filter((path) => path.startsWith(prefix))
      .map((path) => path.slice(prefix.length))
    expect(inside.toSorted()).toEqual([
      "intent.json",
      "notes/deep/more.md",
      "notes/design.md",
      "plan.old-001.toon",
      "plan.toon",
      "resume-notes.md",
    ])
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
  })
})

describe("moving the state found in a work tree", () => {
  /** Runs the CLI in a folder that is not a repository, so its state stays where it was written. */
  const legacyState = async (objective: string) => {
    const plain = await scratch("holyagent-plain-")
    const result = await holy(plain, ["intent", "create"], { objective })
    return { plain, id: String(toon(result).id) }
  }

  test("uncommitted state is moved into the state worktree once, and the work tree is left clean", async () => {
    const { dir } = await seeded.create()
    const { plain, id } = await legacyState("Ship the parser")
    await cp(join(plain, ".holyagent"), join(dir, ".holyagent"), { recursive: true })

    const listed = toon(await holy(dir, ["intent", "list"])) as {
      intents: Array<{ id: string; inUse: boolean }>
    }

    expect(listed.intents).toMatchObject([{ id, inUse: true }])
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    expect(await Bun.file(join(dir, ".holyagent")).exists()).toBe(false)
    const migrated = lines(
      await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE, ".holyagent"]),
    )
    expect(migrated).toHaveLength(1)
    expect(migrated[0]).toEndWith("/intent.json")
    expect(lines(await sh(dir, ["git", "log", "--format=%s", STATE]))).toEqual([
      "chore(state): migrate the state found in a work tree",
      "seed",
    ])

    // The marker is per work tree: state written there later is not picked up again.
    const late = await legacyState("Ship the printer")
    await cp(join(late.plain, ".holyagent"), join(dir, ".holyagent"), { recursive: true })
    const again = toon(await holy(dir, ["intent", "list"])) as { intents: Array<{ id: string }> }
    expect(again.intents.map((row) => row.id)).toEqual([id])
  })

  test("a new state worktree takes in the uncommitted state of every work tree of the clone", async () => {
    const { dir } = await seeded.create()
    const { plain, id } = await legacyState("Ship the parser")
    await cp(join(plain, ".holyagent"), join(dir, ".holyagent"), { recursive: true })
    const tree = await linkedTree(dir)

    // The first command of the clone runs in the linked worktree; the state sits in the main one.
    const listed = toon(await holy(tree, ["intent", "list"])) as { intents: Array<{ id: string }> }

    expect(listed.intents.map((row) => row.id)).toEqual([id])
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(tree, ["git", "status", "--porcelain"])).toBe("")
  })

  test("an uncommitted edit of a committed record wins over the state branch's copy", async () => {
    const dir = await initRepo()
    const { plain, id } = await legacyState("Ship the parser")
    await put(dir, { "a.txt": "a\n" })
    await cp(join(plain, ".holyagent"), join(dir, ".holyagent"), { recursive: true })
    await writeFile(join(dir, ".holyagent", "local", ".gitignore"), "*\n")
    await sh(dir, ["git", "add", "-A"])
    await sh(dir, ["git", "commit", "-q", "-m", "seed"])
    const record = lines(await sh(dir, ["git", "ls-files", ".holyagent/intents"]))[0] ?? ""
    const stored = JSON.parse(await readFile(join(dir, record), "utf8")) as Record<string, unknown>
    await writeFile(
      join(dir, record),
      `${JSON.stringify({ ...stored, objective: "Ship the parser v2" }, null, 2)}\n`,
    )

    const shown = toon(await holy(dir, ["intent", "show", id]))

    expect(shown["objective"]).toBe("Ship the parser v2")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toContain(` M ${record}`)
    expect(JSON.parse(await readFile(join(dir, record), "utf8"))).toMatchObject({
      objective: "Ship the parser v2",
    })
    expect(JSON.parse(await sh(dir, ["git", "show", `${STATE}:${record}`]))).toMatchObject({
      objective: "Ship the parser v2",
    })
    expect(JSON.parse(await sh(dir, ["git", "show", `HEAD:${record}`]))).toMatchObject({
      objective: "Ship the parser",
    })
    expect((await stat(join(await stateTree(dir), record))).isFile()).toBe(true)
  })
})

describe("a state worktree that is not what it should be", () => {
  /** A clone with a state worktree, and a linked worktree on `feature` to run commands from. */
  const withLinked = async () => {
    const { dir } = await stated.create()
    const tree = await linkedTree(dir)
    return { dir, tree, state: await stateTree(dir) }
  }

  test("migration does not write through a symlink in the state worktree", async () => {
    const { tree, state } = await withLinked()
    const outside = await scratch("holyagent-outside-")
    const victim = join(outside, "victim.txt")
    await symlink(victim, join(state, ".holyagent", "note.txt"))
    await put(tree, { ".holyagent/note.txt": "attacker\n" })

    const result = await holy(tree, ["intent", "list"])

    expect(result.code).toBe(4)
    expect(await Bun.file(victim).exists()).toBe(false)
  })

  test("migration does not write through a linked directory in the state worktree", async () => {
    const { tree, state } = await withLinked()
    const outside = await scratch("holyagent-outside-")
    await mkdir(join(outside, "shared"))
    await symlink(
      join(outside, "shared"),
      join(state, ".holyagent", "linked"),
      process.platform === "win32" ? "junction" : "dir",
    )
    await put(tree, { ".holyagent/linked/p.txt": "attacker\n" })

    const result = await holy(tree, ["intent", "list"])

    expect(result.code).toBe(4)
    expect(await Bun.file(join(outside, "shared", "p.txt")).exists()).toBe(false)
  })

  test("migration leaves a symlink in a work tree out of the state", async () => {
    const { tree, state } = await withLinked()
    const outside = await scratch("holyagent-outside-")
    await writeFile(join(outside, "secret.txt"), "secret\n")
    await mkdir(join(tree, ".holyagent"), { recursive: true })
    await symlink(join(outside, "secret.txt"), join(tree, ".holyagent", "leak.md"))
    await put(tree, { ".holyagent/real.md": "real\n" })

    const result = await holy(tree, ["intent", "list"])

    expect(result.code).toBe(0)
    expect(await Bun.file(join(state, ".holyagent", "leak.md")).exists()).toBe(false)
    expect(await sh(state, ["git", "log", "--all", "-p"])).not.toContain("secret")
    expect(await readFile(join(state, ".holyagent", "real.md"), "utf8")).toBe("real\n")
  })

  test("migration refuses a state worktree whose .holyagent folder is a symlink", async () => {
    const { tree, state } = await withLinked()
    const outside = await scratch("holyagent-outside-")
    await rm(join(state, ".holyagent"), { recursive: true })
    await symlink(
      outside,
      join(state, ".holyagent"),
      process.platform === "win32" ? "junction" : "dir",
    )
    await put(tree, { ".holyagent/real.md": "attacker\n" })

    const result = await holy(tree, ["intent", "list"])

    expect(result.code).toBe(4)
    expect(result.stderr).toContain(join(state, ".holyagent"))
    expect(await readdir(outside)).toEqual([])
  })

  test("migration leaves a work tree whose .holyagent folder is a symlink out of the state", async () => {
    const { tree, state } = await withLinked()
    const outside = await scratch("holyagent-outside-")
    await writeFile(join(outside, "secret.md"), "secret\n")
    await symlink(
      outside,
      join(tree, ".holyagent"),
      process.platform === "win32" ? "junction" : "dir",
    )

    const result = await holy(tree, ["intent", "list"])

    expect(result.code).toBe(0)
    expect(await Bun.file(join(state, ".holyagent", "secret.md")).exists()).toBe(false)
    expect(await sh(state, ["git", "log", "--all", "-p"])).not.toContain("secret")
    expect(await readFile(join(outside, "secret.md"), "utf8")).toBe("secret\n")
  })

  test("a state worktree switched to another branch is reported and its folder is kept", async () => {
    const { dir, state } = await withLinked()
    await put(state, { ".holyagent/local/keep.txt": "per-clone\n" })
    await sh(state, ["git", "switch", "-q", "--detach"])

    const result = await holy(dir, ["intent", "list"])

    expect(result.code).toBe(4)
    expect(result.stderr).toContain(state)
    expect(await readFile(join(state, ".holyagent", "local", "keep.txt"), "utf8")).toBe(
      "per-clone\n",
    )
    expect(await sh(state, ["git", "rev-parse", "HEAD"])).toBe(
      await sh(dir, ["git", "rev-parse", STATE]),
    )
  })
})
