import { describe, expect, test } from "bun:test"
import { mkdir, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { commitScope } from "@holyagent/core/vcs/commit.ts"
import { Effect } from "effect"

import {
  createIntent,
  excludeFile,
  filesOf,
  holy,
  OWNER,
  recordedIn,
  repoIn,
  stateFolder,
  useModeRepos,
} from "./state-mode-fixture.ts"
import { initRepo, put, scratch, seed, sh, toon } from "./vcs-fixtures.ts"

useModeRepos()

describe("the state mode command", () => {
  test("setting a mode stores it in git config and reads back, and an unknown mode is a usage error", async () => {
    const dir = await repoIn()

    const set = toon(await holy(dir, ["state", "mode", "work"]))
    expect(set).toMatchObject({ mode: "work", previous: "local", configured: true })
    expect(String(set["directory"])).toEndWith(join(".holyagent"))
    expect((await sh(dir, ["git", "config", "--local", "holyagent.stateMode"])).trim()).toBe("work")
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })

    const unknown = await holy(dir, ["state", "mode", "everywhere"])
    expect(unknown.code).toBe(2)
    expect(unknown.stderr).toContain("holyagent-cli state mode [branch|work|local]")
    const outside = await holy(await scratch(), ["state", "mode"])
    expect(outside.code).toBe(4)
    expect(outside.stderr).toContain("not a git repository")
  })
})

describe("the work mode", () => {
  test("state is kept in the work tree, no state branch is made and no transition is committed", async () => {
    const { dir, intent } = await recordedIn("work")

    expect(await stateFolder(dir)).toContain("intents")
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
    expect(await sh(dir, ["git", "worktree", "list"])).not.toContain("holyagent/")
    expect(await sh(dir, ["git", "log", "--format=%s"])).toBe("seed\n")
    expect(toon(await holy(dir, ["intent", "show", intent]))).toMatchObject({ id: intent })
  })

  test("vcs commit stages the changed state files with the work, and never the per-clone ones", async () => {
    const { dir, intent } = await recordedIn("work")
    await put(dir, { "a.txt": "a2\n" })

    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))

    const files = await filesOf(dir, "HEAD")
    expect(files).toContain("a.txt")
    expect(
      files.some((file) => file.includes(`${intent.replace(/^intent-/, "")}/intent.json`)),
    ).toBe(true)
    expect(files.some((file) => file.startsWith(".holyagent/local/"))).toBe(false)
    // Recording the commit on the Intent changes state again; that change waits for the next commit.
    expect(await sh(dir, ["git", "status", "--porcelain"])).toContain(".holyagent")
  })

  test("a work commit with no state change holds only the named paths, and the state folder may be named", async () => {
    const dir = await repoIn("work")
    await put(dir, { "a.txt": "a2\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(await filesOf(dir, "HEAD")).toEqual(["a.txt"])

    await createIntent(dir)
    await put(dir, { "a.txt": "a3\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a again", "--", "a.txt", ".holyagent"]))
    expect((await filesOf(dir, "HEAD")).some((file) => file.startsWith(".holyagent/"))).toBe(true)
  })
})

describe("the local mode", () => {
  test("state is kept in the work tree and out of git through .git/info/exclude, not .gitignore", async () => {
    const { dir } = await recordedIn("local")

    expect(await excludeFile(dir)).toContain("/.holyagent/")
    expect(await Bun.file(join(dir, ".gitignore")).exists()).toBe(false)
    expect(await stateFolder(dir)).toContain("intents")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
    expect(await sh(dir, ["git", "log", "--format=%s"])).toBe("seed\n")
  })

  test("a work commit holds only the named paths, and a path under .holyagent is refused", async () => {
    const { dir } = await recordedIn("local")
    await put(dir, { "a.txt": "a2\n" })

    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(await filesOf(dir, "HEAD")).toEqual(["a.txt"])

    const refused = await holy(dir, ["vcs", "commit", "-m", "State", "--", ".holyagent"])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("state mode local")
    expect(await sh(dir, ["git", "log", "--format=%s"])).toBe("Change a\nseed\n")
  })
})

describe("the branch mode refuses state paths", () => {
  test("a path under .holyagent is refused and says the state branch holds it", async () => {
    const dir = await repoIn("branch")
    await put(dir, { ".holyagent/intents/note.md": "note\n" })

    const result = await holy(dir, ["vcs", "commit", "-m", "Note", "--", ".holyagent"])

    expect(result.code).toBe(2)
    expect(result.stderr).toContain("state branch")
  })
})

describe("changing the mode of a clone that has records", () => {
  const records = async (dir: string, intent: string) =>
    toon(await holy(dir, ["intent", "show", intent]))

  test("the records go with the mode, from the state branch and back, and the branch loses nothing", async () => {
    const { dir, intent } = await recordedIn("branch")
    const head = await sh(dir, ["git", "rev-parse", "holyagent/state"])

    expect(toon(await holy(dir, ["state", "mode", "local"]))).toMatchObject({ mode: "local" })
    expect(await records(dir, intent)).toMatchObject({ id: intent })
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(dir, ["git", "rev-parse", "holyagent/state"])).toBe(head)
    toon(await holy(dir, ["intent", "update", intent], { status: "written while local" }))

    expect(toon(await holy(dir, ["state", "mode", "branch"]))).toMatchObject({ mode: "branch" })
    expect(await records(dir, intent)).toMatchObject({ id: intent, status: "written while local" })
    expect(await stateFolder(dir)).not.toContain("intents")
  })

  test("a repository that tracks .holyagent can use the work mode but not the local one", async () => {
    const dir = await initRepo(OWNER)
    await seed(dir, {
      "a.txt": "a\n",
      ".holyagent/config.json": "{}\n",
      ".holyagent/note.md": "x\n",
    })

    const local = await holy(dir, ["state", "mode", "local"])
    expect(local.code).toBe(3)
    expect(local.stderr).toContain("the repository tracks state")
    expect(local.stderr).toContain("removed from git")
    expect(local.stderr).toContain("repository its owner controls")
    expect(local.stderr).toContain("ask the owner")
    expect(local.stderr).not.toContain("use the work mode")
    expect(await excludeFile(dir)).not.toContain(".holyagent")

    expect(toon(await holy(dir, ["state", "mode", "work"]))).toMatchObject({ mode: "work" })
  })
})

describe("a repository that tracks only the project's config.json", () => {
  const configOnly = async (mode?: string) => {
    const dir = await initRepo(OWNER)
    await seed(dir, { "a.txt": "a\n", ".holyagent/config.json": "{}\n" })
    if (mode !== undefined) toon(await holy(dir, ["state", "mode", mode]))
    return dir
  }

  test("is not tracked state, so the local mode is allowed and hides the records", async () => {
    const dir = await configOnly("local")
    await createIntent(dir)

    expect(await excludeFile(dir)).toContain("/.holyagent/")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
    await put(dir, { "a.txt": "a2\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(await filesOf(dir, "HEAD")).toEqual(["a.txt"])
  })

  test("work mode stages the records but not a config change nobody named", async () => {
    const dir = await configOnly("work")
    const intent = await createIntent(dir)
    await put(dir, { "a.txt": "a2\n", ".holyagent/config.json": '{"vcs":{"allowWords":["x"]}}\n' })

    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))

    const files = await filesOf(dir, "HEAD")
    expect(
      files.some((file) => file.includes(`${intent.replace(/^intent-/, "")}/intent.json`)),
    ).toBe(true)
    expect(files).not.toContain(".holyagent/config.json")
    expect(await sh(dir, ["git", "status", "--porcelain"])).toContain(".holyagent/config.json")
  })

  test("work mode never stages an untracked config.json either, but stages it when named", async () => {
    const { dir } = await recordedIn("work")
    await put(dir, { "a.txt": "a2\n", ".holyagent/config.json": "{}\n" })

    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(await filesOf(dir, "HEAD")).not.toContain(".holyagent/config.json")

    await put(dir, { "a.txt": "a3\n" })
    toon(
      await holy(dir, [
        "vcs",
        "commit",
        "-m",
        "Change a again",
        "--",
        "a.txt",
        ".holyagent/config.json",
      ]),
    )
    expect(await filesOf(dir, "HEAD")).toContain(".holyagent/config.json")
  })
})

describe("local mode and files that git tracks under .holyagent", () => {
  const trackedNote = async () => {
    const dir = await repoIn("local")
    await put(dir, { ".holyagent/note.md": "x\n", "a.txt": "a2\n" })
    await sh(dir, ["git", "add", "-f", ".holyagent/note.md"])
    await sh(dir, ["git", "commit", "-q", "-m", "track"])
    return dir
  }

  test("vcs commit is refused while the staged set holds state git tracks", async () => {
    const dir = await trackedNote()
    await put(dir, { ".holyagent/note.md": "y\n", "a.txt": "a3\n" })
    await sh(dir, ["git", "add", "-f", ".holyagent/note.md"])

    const result = await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"])

    expect(result.code).toBe(2)
    expect(result.stderr).toContain("files under .holyagent/ are staged")
    expect(result.stderr).not.toContain("git tracks")
    expect(result.stderr).toContain("The repository tracks state")
    expect(result.stderr).toContain("docs/guide/usage.md")
    expect(result.stderr).not.toContain("switch to the work mode")
    expect(await sh(dir, ["git", "log", "--format=%s"])).toBe("track\nseed\n")
  })

  test("outside the work mode a path under .holyagent is refused in any letter case, whatever core.ignorecase says", async () => {
    for (const mode of ["local", "branch"] as const)
      for (const ignoreCase of [true, false])
        for (const path of [".HolyAgent/x", ".HOLYAGENT"]) {
          const failure = await Effect.runPromise(
            Effect.flip(commitScope([path], "/", mode, ignoreCase)),
          )
          expect(failure.message).toContain("Intent state")
        }
  })

  test("the short name of the state folder is refused in every mode, in any case", async () => {
    for (const mode of ["local", "branch", "work"] as const)
      for (const path of ["HOLYAG~1", "holyag~1/x", "HolyAg~12/a/b"]) {
        const failure = await Effect.runPromise(Effect.flip(commitScope([path], "/", mode, true)))
        expect(failure.message).toContain("short name")
      }
    expect(await Effect.runPromise(commitScope(["src/HOLYAG~1"], "/", "local"))).toEqual([
      "src/HOLYAG~1",
    ])
  })
})

describe("changing the mode across work trees and under the lock", () => {
  test("the records of every work tree move onto the state branch", async () => {
    const { dir, intent } = await recordedIn("work")
    const other = join(await scratch(), "linked")
    await sh(dir, ["git", "worktree", "add", "-q", "-b", "other", other])
    const second = await createIntent(other)

    expect(toon(await holy(other, ["state", "mode", "branch"]))).toMatchObject({ mode: "branch" })

    for (const id of [intent, second])
      expect(toon(await holy(dir, ["intent", "show", id]))).toMatchObject({ id })
  })

  const holdLock = async (dir: string) => {
    const lock = join(dir, ".git", "holyagent", "worktree.lock")
    await mkdir(join(dir, ".git", "holyagent"), { recursive: true })
    await writeFile(lock, JSON.stringify({ pid: process.pid, token: "held", acquiredAt: 0 }))
    return lock
  }

  test("a mode change waits for the command that holds the worktree lock", async () => {
    const dir = await repoIn()
    const lock = await holdLock(dir)

    let finished = false
    const change = holy(dir, ["state", "mode", "work"]).then((result) => {
      finished = true
      return result
    })
    await Bun.sleep(300)
    expect(finished).toBe(false)
    await rm(lock)

    expect(toon(await change)).toMatchObject({ mode: "work" })
  })
})
