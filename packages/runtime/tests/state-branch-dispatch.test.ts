import { describe, expect, test } from "bun:test"
import * as filesystem from "node:fs/promises"
import { mkdir, readdir, readFile, rm, stat } from "node:fs/promises"
import { join } from "node:path"

import { fromGitPath } from "@holyagent/core/domain/paths.ts"
import { decode } from "@toon-format/toon"

import {
  bare,
  createIntent,
  holy,
  linkedTree,
  draftOf,
  planAssignment,
  planned,
  stated,
  stateTree,
  useStateRepos,
} from "./state-branch-fixture.ts"
import { fakeGitHub, put, sh, toon, vcs } from "./vcs-fixtures.ts"

useStateRepos()

describe("the writers of the worktrees of a clone", () => {
  test("writers in different worktrees may own the same path, which plan offers there, and in one worktree they may not", async () => {
    const { dir, assignment: first } = await planned.create()
    const tree = await linkedTree(dir)
    const second = await planAssignment(dir, "Build the parser again", "src/parser.ts")

    // The dispatch prints TOON fields and then the prompt, which is not TOON, so its text is read.
    const started = await holy(dir, ["assignment", "dispatch"], { id: first })
    expect(started.code).toBe(0)
    expect(started.stdout).toContain("state: Running")
    // The other worktree has its own copy of src/parser.ts, so plan offers the path there alone.
    expect(toon(await holy(tree, ["plan"]))).toMatchObject({ assignments: [second] })
    expect(toon(await holy(dir, ["plan"]))).toMatchObject({ action: "none" })
    const beside = await holy(tree, ["assignment", "dispatch"], { id: second })
    expect(beside.code).toBe(0)
    expect(beside.stdout).toContain("state: Running")
    const third = await planAssignment(dir, "Build the parser once more", "src/parser.ts")
    // Each worktree still holds its own path against a third writer.
    for (const where of [dir, tree]) {
      const refused = await holy(where, ["assignment", "dispatch"], { id: third })
      expect(refused.code).not.toBe(0)
      expect(refused.stderr).toContain("OwnershipConflict")
    }
  })

  test("the brief names the work tree and branch the dispatch ran from and gives absolute ownership paths", async () => {
    const { dir, assignment: id } = await planned.create()
    const tree = await linkedTree(dir)

    const started = await holy(tree, ["assignment", "dispatch"], { id })
    expect(started.code).toBe(0)
    const briefPath = /at (.+?\.md) with/.exec(started.stdout)?.[1]
    expect(briefPath).toBeDefined()
    const brief = await readFile(briefPath ?? "", "utf8")
    const root = fromGitPath((await sh(tree, ["git", "rev-parse", "--show-toplevel"])).trim())
    expect(brief).toContain(
      `Work tree: ${root} (branch feature). This is the only place to read, edit and run commands`,
    )
    expect(brief).toContain(`- ${join(root, "src", "parser.ts")}`)
    expect(brief).not.toContain("- src/parser.ts")
    // The dispatch output names the same checkout, so a dispatch run from the wrong one shows.
    // Its line is decoded alone: TOON quotes a Windows path, and the prompt after it is raw text.
    const workTreeLine = started.stdout.split("\n").find((line) => line.startsWith("workTree: "))
    expect(decode(workTreeLine ?? "")).toEqual({ workTree: `${root} (branch feature)` })
    // The primary checkout is another tree: its path is not a place to work.
    expect(brief).not.toContain(dir)
  })

  test("a new draft dispatched over the writer budget is kept Ready under the id the refusal names, with what to wait for; raising the budget starts it", async () => {
    const { dir, assignment: first } = await planned.create()
    const dispatchWith = (input: object, budget: string) =>
      vcs(dir, ["assignment", "dispatch"], fakeGitHub({}).layer, input, {
        HOLYAGENT_WRITER_BUDGET: budget,
      })
    expect((await dispatchWith({ id: first }, "1")).code).toBe(0)

    const held = await dispatchWith(draftOf("Build the lexer", "src/lexer.ts"), "1")
    expect(held.code).toBe(3)
    expect(held.stderr).toContain("OverBudget")
    expect(held.stderr).toContain("HOLYAGENT_WRITER_BUDGET")
    expect(held.stderr).toContain("a Running writer to close")
    const second = /(assignment-[a-z0-9-]+) stays Ready/.exec(held.stderr)?.[1] ?? ""
    expect(second).not.toBe("")
    // The id in the refusal exists, Ready, and a dispatch by that id is held the same way.
    const again = await dispatchWith({ id: second }, "1")
    expect(again.code).toBe(3)
    expect(again.stderr).toContain(`${second} stays Ready`)
    expect((await holy(dir, ["assignment", "show", second])).stdout).toContain("Ready")
    // The shared state holds no number of this machine.
    const state = join(await stateTree(dir), ".holyagent")
    for (const name of await readdir(state, { recursive: true })) {
      const file = join(state, name)
      if (!(await stat(file)).isFile()) continue
      expect(await readFile(file, "utf8")).not.toMatch(/GiB|load average|HOLYAGENT_WRITER_BUDGET/)
    }

    // Any session can dispatch it once the budget allows.
    expect((await dispatchWith({ id: second }, "2")).code).toBe(0)
    expect((await holy(dir, ["assignment", "show", second])).stdout).toContain("Running")
  })

  test("the work tree of a Running writer is kept in the clone's local files, not in the shared record", async () => {
    const { dir, assignment: id } = await planned.create()
    await holy(dir, ["assignment", "dispatch"], { id })
    const state = join(await stateTree(dir), ".holyagent")
    const file = (await readdir(join(state, "intents"), { recursive: true })).find(
      (name) => name.endsWith(".json") && name.includes("assignments") && name.includes(bare(id)),
    )

    // An older plugin refuses a key it does not know, so the record must not carry one.
    const record = JSON.parse(await readFile(join(state, "intents", String(file)), "utf8")) as {
      state: string
      specialist: object
    }
    expect(record.state).toBe("Running")
    expect(record.specialist).not.toHaveProperty("workTree")
    const local = join(state, "local", "work-trees.json")
    const kept = async () =>
      (JSON.parse(await readFile(local, "utf8")) as { workTrees: Record<string, string> }).workTrees
    expect(Object.keys(await kept())).toEqual([id])

    await holy(dir, ["assignment", "record", id, "--agent", "agent-1"])
    expect(Object.keys(await kept())).toEqual([id])
    await holy(dir, ["assignment", "close", id, "--outcome", "failure"])
    expect(await kept()).toEqual({})
  })

  /**
   * An Assignment dispatched and recorded, with a brief and a report file; returns the id and both
   * paths.
   */
  const dispatched = async (dir: string, objective: string, path: string) => {
    const started = await holy(dir, ["assignment", "dispatch"], draftOf(objective, path))
    const id = /^id: (\S+)$/m.exec(started.stdout)?.[1] ?? ""
    await holy(dir, ["assignment", "record", id, "--agent", `agent-${id}`])
    await put(join(dir, ".git", "holyagent"), { [`reports/${id}.md`]: "the report\n" })
    return {
      id,
      brief: join(dir, ".git", "holyagent", "briefs", `${id}.md`),
      report: join(dir, ".git", "holyagent", "reports", `${id}.md`),
    }
  }

  const exist = async (...paths: ReadonlyArray<string>) =>
    Promise.all(
      paths.map((path) =>
        stat(path).then(
          () => true,
          () => false,
        ),
      ),
    )

  test("the brief and report files stay while the Intent is open and go when it is closed", async () => {
    const { dir, intent: first } = await stated.create()
    const mine = await dispatched(dir, "Build the parser", "src/parser.ts")
    await createIntent(dir, "Ship the printer")
    const other = await dispatched(dir, "Build the printer", "src/printer.ts")
    await holy(dir, ["intent", "use", first])
    expect(await exist(mine.brief, mine.report)).toEqual([true, true])

    // Accepting the Assignment leaves its files, so a later brief can cite the report.
    const accepted = await holy(
      dir,
      ["assignment", "close", mine.id, "--outcome", "success", "--accept", "fine", "--report-json"],
      {
        status: "done",
        changed_paths: [],
        checks: [],
        blockers: [],
        notes: [],
        evidence: ["works", "tests"].map((key) => ({ key, support: "checked" })),
      },
    )
    expect(toon(accepted)).toMatchObject({ id: mine.id, accepted: true })
    expect(await exist(mine.brief, mine.report)).toEqual([true, true])

    // Closing the Intent removes the files of its Assignments only.
    const closed = toon(await holy(dir, ["intent", "close", "--reason", "shipped"]))
    expect(closed["unremoved"]).toBeUndefined()
    expect(await exist(mine.brief, mine.report)).toEqual([false, false])
    expect(await exist(other.brief, other.report)).toEqual([true, true])
  })

  test("a file that cannot be removed when the Intent closes is reported, not swallowed", async () => {
    const { dir } = await stated.create()
    const mine = await dispatched(dir, "Build the parser", "src/parser.ts")
    // A folder where the report file should be makes the removal fail.
    await rm(mine.report)
    await mkdir(join(mine.report, "inside"), { recursive: true })

    const closed = await holy(dir, ["intent", "close", "--reason", "shipped", "--cancel", "stop"])

    expect(closed.code).toBe(0)
    // The CLI reports the path git resolves, which on Windows is the long form of the 8.3 temp directory.
    expect(String(toon(closed)["unremoved"])).toContain(await filesystem.realpath(mine.report))
    expect(await exist(mine.brief)).toEqual([false])
    expect(await exist(mine.report)).toEqual([true])
  })
})
