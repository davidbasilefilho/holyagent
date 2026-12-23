import { describe, expect, test } from "bun:test"
import { readdir, readFile, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { loadProject } from "@holyagent/core/state/store.ts"
import { Effect } from "effect"

import {
  bare,
  createIntent,
  holy,
  initRepo,
  lines,
  planAssignment,
  planned,
  seeded,
  STATE,
  stateTree,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { fakeGitHub, put, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

useStateRepos()

describe("a base branch that ignores the state folder", () => {
  test("state transitions are still committed on the state branch without the stray files its own ignore rule covers, and the work branch's ignore rules stay", async () => {
    const dir = await initRepo()
    await seed(dir, { "a.txt": "a\n", ".gitignore": "/.holyagent/\n" })
    const first = await createIntent(dir, "Ship the parser")
    const state = join(await stateTree(dir), ".holyagent")
    const folder = (await readdir(join(state, "intents")))[0] ?? ""
    await writeFile(join(state, ".gitignore"), "scratch.txt\nintents/*/notes.json\n")
    await writeFile(join(state, "scratch.txt"), "stray\n")
    await writeFile(join(state, "intents", folder, "notes.json"), "{}\n")
    await writeFile(join(state, "intents", folder, "draft.tmp"), "stray\n")

    const second = await createIntent(dir, "Ship the lexer")

    const tracked = lines(await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE]))
    expect(tracked.some((path) => path.includes(`${bare(first)}/intent.json`))).toBe(true)
    expect(tracked.some((path) => path.includes(`${bare(second)}/intent.json`))).toBe(true)
    expect(tracked.some((path) => path.startsWith(".holyagent/local/"))).toBe(false)
    expect(await sh(dir, ["git", "show", "main:.gitignore"])).toBe("/.holyagent/\n")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    for (const stray of ["scratch.txt", "notes.json", "draft.tmp", ".holyagent/.gitignore"])
      expect({ stray, committed: tracked.some((path) => path.endsWith(stray)) }).toEqual({
        stray,
        committed: false,
      })
  })
})

describe("the first commit on a state branch that tracks nothing yet", () => {
  test("git is never asked to update a pathspec that matches no tracked file", async () => {
    const { dir } = await seeded.create()
    // A git that, like newer releases, rejects `add -u` for a pathspec that matches nothing tracked.
    const bin = await scratch("holyagent-git-")
    const real = Bun.which("git") ?? "git"
    await writeFile(
      join(bin, "git"),
      [
        "#!/bin/sh",
        `if [ "$1" = add ] && [ "$2" = -u ]; then`,
        "  shift 3",
        `  if [ -z "$("${real}" ls-files -- "$@")" ]; then`,
        `    echo "error: pathspec '$1' did not match any file(s) known to git" >&2`,
        "    exit 128",
        "  fi",
        '  set -- add -u -- "$@"',
        "fi",
        `exec "${real}" "$@"`,
        "",
      ].join("\n"),
      { mode: 0o755 },
    )

    const created = toon(
      await vcs(
        dir,
        ["intent", "create"],
        fakeGitHub().layer,
        { objective: "Ship the parser" },
        {
          PATH: `${bin}:${process.env["PATH"] ?? ""}`,
        },
      ),
    ) as { id: string }

    const tracked = lines(await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE]))
    expect(tracked.some((path) => path.endsWith(`${bare(created.id)}/intent.json`))).toBe(true)
  })
})

describe("staging the state files of a long history", () => {
  // The git that counts arguments is a shell script, which Windows does not run as `git`.
  test.skipIf(process.platform === "win32")(
    "the command line of a state commit does not grow with the number of records",
    async () => {
      const { dir } = await planned.create()
      for (const name of ["b", "c", "d", "e", "f"])
        await planAssignment(dir, `Build ${name}`, `src/${name}.ts`)
      // A git that records how many arguments each `add` got, then runs the real one.
      const bin = await scratch("holyagent-git-")
      const log = join(bin, "add-arguments")
      const real = Bun.which("git") ?? "git"
      await writeFile(
        join(bin, "git"),
        [
          "#!/bin/sh",
          `for argument in "$@"; do`,
          `  if [ "$argument" = add ]; then echo "$#" >> "${log}"; break; fi`,
          "done",
          `exec "${real}" "$@"`,
          "",
        ].join("\n"),
        { mode: 0o755 },
      )

      const created = toon(
        await vcs(
          dir,
          ["assignment", "create"],
          fakeGitHub().layer,
          {
            roleTask: "Worker.implementation",
            objective: "Build g",
            criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
            evidence: ["tests"],
            ownershipPaths: ["src/g.ts"],
          },
          { PATH: `${bin}:${process.env["PATH"] ?? ""}` },
        ),
      ) as { id: string }

      // The state holds eight records and the settings. None of their names is on the command line,
      // so the number of arguments does not depend on how many there are.
      const counts = lines(await readFile(log, "utf8")).map(Number)
      expect(counts.length).toBeGreaterThan(0)
      expect(Math.max(...counts)).toBeLessThanOrEqual(10)
      // The new record was still staged and committed.
      const tracked = lines(await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE]))
      expect(tracked.filter((path) => path.includes("/assignments/"))).toHaveLength(7)
      expect(tracked.some((path) => path.includes(bare(created.id)))).toBe(true)
      expect(await sh(await stateTree(dir), ["git", "status", "--porcelain"])).toBe("")
    },
  )
})

describe("the config file of the project", () => {
  test("an untracked config.json stays in the work tree and is never moved into the state", async () => {
    const { dir } = await seeded.create()
    const config = '{"vcs":{"allowWords":["Claude Code"],"stateBranch":"team/state"}}\n'
    await put(dir, { ".holyagent/config.json": config })

    await createIntent(dir, "First")
    // The settings are the work tree's: the word the file allows passes the message check.
    await put(dir, { "a.txt": "a2\n" })
    const done = await holy(dir, [
      "vcs",
      "commit",
      "-m",
      "document Claude Code usage",
      "--",
      "a.txt",
    ])
    expect(done.code).toBe(0)

    expect(await readFile(join(dir, ".holyagent", "config.json"), "utf8")).toBe(config)
    expect(await sh(dir, ["git", "branch", "--list", "team/*"])).toBe("")
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(2)
    expect(await sh(dir, ["git", "ls-tree", "-r", "--name-only", STATE])).not.toContain(
      "config.json",
    )
  })

  test("an edit of a tracked config.json in the work tree takes effect at once", async () => {
    const dir = await initRepo()
    await seed(dir, { "a.txt": "a\n", ".holyagent/config.json": '{"vcs":{}}\n' })
    await createIntent(dir, "Ship the parser")
    await put(dir, { "a.txt": "a2\n" })
    const refused = await holy(dir, [
      "vcs",
      "commit",
      "-m",
      "document Claude Code usage",
      "--",
      "a.txt",
    ])
    expect(refused.code).toBe(3)

    await put(dir, { ".holyagent/config.json": '{"vcs":{"allowWords":["Claude Code"]}}\n' })
    const done = await holy(dir, [
      "vcs",
      "commit",
      "-m",
      "document Claude Code usage",
      "--",
      "a.txt",
    ])

    expect(done.code).toBe(0)
  })

  test("a state branch named by the repository's own files is ignored", async () => {
    const dir = await initRepo()
    await seed(dir, {
      "a.txt": "a\n",
      ".holyagent/config.json": '{"vcs":{"stateBranch":"main"}}\n',
    })
    const before = (await sh(dir, ["git", "rev-parse", "main"])).trim()

    await createIntent(dir, "Ship the parser")

    expect((await sh(dir, ["git", "rev-parse", "main"])).trim()).toBe(before)
    expect(lines(await sh(dir, ["git", "branch", "--list", STATE]))).toHaveLength(1)
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
  })

  test("the state branch name is configurable in git config, and two names that look alike get their own state worktrees", async () => {
    const { dir } = await seeded.create()
    await sh(dir, ["git", "config", "holyagent.stateBranch", "holyagent-state"])
    const first = await createIntent(dir, "First")
    const tree = await stateTree(dir, "holyagent-state")
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")

    await sh(dir, ["git", "config", "holyagent.stateBranch", STATE])
    const second = await createIntent(dir, "Second")

    expect(await stateTree(dir, STATE)).not.toBe(tree)
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(3)
    const kept = await Effect.runPromise(loadProject(join(tree, ".holyagent")))
    expect(kept.intents.map((intent) => intent.id)).toEqual([first])
    const other = await Effect.runPromise(loadProject(join(await stateTree(dir), ".holyagent")))
    expect(other.intents.map((intent) => intent.id)).toEqual([second])
  })
})

describe("the base of a new state branch", () => {
  test("a repository with no commit keeps its state in the work tree until the base has one, then merges cleanly", async () => {
    const dir = await initRepo()
    const first = await createIntent(dir, "Ship the parser")
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")

    await put(dir, { "a.txt": "a\n" })
    await sh(dir, ["git", "add", "a.txt"])
    await sh(dir, ["git", "commit", "-q", "-m", "first"])
    const listed = toon(await holy(dir, ["intent", "list"])) as { intents: Array<{ id: string }> }

    expect(listed.intents.map((row) => row.id)).toEqual([first])
    await sh(dir, ["git", "merge", "--no-edit", STATE]) // an unrelated history would fail here
    expect(await sh(dir, ["git", "merge-base", "main", STATE])).toBe(
      await sh(dir, ["git", "rev-parse", "main"]),
    )
    const tree = await stateTree(dir)
    await sh(tree, ["git", "merge", "--no-edit", "main"])
    expect(await sh(tree, ["git", "status", "--porcelain"])).toBe("")
  })

  test("a repository without main starts the state at its default branch, never at the current commit", async () => {
    const dir = await initRepo()
    await sh(dir, ["git", "branch", "-m", "main", "develop"])
    await sh(dir, ["git", "config", "init.defaultBranch", "develop"])
    const base = await seed(dir, { "a.txt": "a\n" })
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])
    await put(dir, { "a.txt": "a2\n" })
    await sh(dir, ["git", "commit", "-q", "-am", "feature work"])

    await createIntent(dir, "Ship the parser")

    expect((await sh(dir, ["git", "merge-base", "develop", STATE])).trim()).toBe(base)
    expect(await sh(dir, ["git", "log", "--format=%s", `develop..${STATE}`])).not.toContain(
      "feature work",
    )
    await sh(dir, ["git", "switch", "-q", "develop"])
    await sh(dir, ["git", "merge", "--no-edit", STATE])
    expect(await readFile(join(dir, "a.txt"), "utf8")).toBe("a\n")
  })

  test("a repository whose base cannot be told makes no state branch and keeps the state in the work tree", async () => {
    const dir = await initRepo()
    await sh(dir, ["git", "branch", "-m", "main", "trunk"])
    await seed(dir, { "a.txt": "a\n" })
    await sh(dir, ["git", "switch", "-q", "-c", "feature"])

    await createIntent(dir, "Ship the parser")

    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(1)
  })
})
