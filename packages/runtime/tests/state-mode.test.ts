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
  test("a clone with no mode set keeps its state in the work tree, excluded from git", async () => {
    const dir = await repoIn()

    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: false,
    })
    await createIntent(dir)

    expect(await sh(dir, ["git", "branch", "--list", "holyagent/state"])).toBe("")
    expect(await stateFolder(dir)).toContain("intents")
    expect(await excludeFile(dir)).toContain("/.holyagent/")
  })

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

  test("a mode written in a repository file is not read", async () => {
    const dir = await repoIn()
    await put(dir, { ".holyagent/config.json": JSON.stringify({ vcs: { stateMode: "work" } }) })

    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "local" })
  })

  test("a value of the git config that is not a mode fails the commands that use the state", async () => {
    const dir = await repoIn()
    await sh(dir, ["git", "config", "holyagent.stateMode", "bogus"])

    const result = await holy(dir, ["intent", "list"])
    expect(result.code).toBe(4)
    expect(result.stderr).toContain("holyagent.stateMode")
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

  test("a state commit is never made on a branch that happens to be named like the state branch", async () => {
    const dir = await repoIn("work")
    await sh(dir, ["git", "switch", "-q", "-c", "holyagent/state"])

    await createIntent(dir)

    expect(await sh(dir, ["git", "log", "--format=%s"])).toBe("seed\n")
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

  test("the exclude entry is made once, shared by linked worktrees, and removed by another mode", async () => {
    const dir = await repoIn("local")
    toon(await holy(dir, ["state", "mode", "local"]))
    await createIntent(dir)

    expect((await excludeFile(dir)).match(/\/\.holyagent\//g)).toHaveLength(1)
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).not.toContain(".holyagent")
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
  test("a clone with a state branch stays in branch mode", async () => {
    const { dir } = await recordedIn("branch")

    const result = await holy(dir, ["state", "mode", "work"])

    expect(result.code).toBe(3)
    expect(result.stderr).toContain("StateModeRefused")
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "branch" })
  })

  test("records in the work tree cannot be moved onto the state branch", async () => {
    const { dir } = await recordedIn("work")

    const result = await holy(dir, ["state", "mode", "branch"])

    expect(result.code).toBe(3)
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })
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

  test("work and local switch freely and keep the records where they are", async () => {
    const { dir, intent } = await recordedIn("local")

    toon(await holy(dir, ["state", "mode", "work"]))
    expect(toon(await holy(dir, ["intent", "show", intent]))).toMatchObject({ id: intent })
    toon(await holy(dir, ["state", "mode", "local"]))
    expect(toon(await holy(dir, ["intent", "show", intent]))).toMatchObject({ id: intent })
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

  test("vcs commit is not refused when the staged set touches none of the state git tracks", async () => {
    const dir = await trackedNote()
    await put(dir, { ".holyagent/note.md": "y\n", "a.txt": "a3\n" })

    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))

    expect(await filesOf(dir, "HEAD")).toEqual(["a.txt"])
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

  test("the commit refuses a differently cased state folder even when core.ignorecase is off", async () => {
    const dir = await repoIn("local")
    await put(dir, { ".HolyAgent/x": "x\n" })
    await sh(dir, ["git", "config", "core.ignorecase", "false"])

    const refused = await holy(dir, ["vcs", "commit", "-m", "State", "--", ".HolyAgent/x"])

    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("Intent state")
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

  test("a hashed 8.3 name is refused too, unless it is a real entry of the work tree", async () => {
    for (const mode of ["local", "branch", "work"] as const)
      for (const path of ["HOA3F2~1", "hoa3f2~1/x", "a~1/b", "ab~12/c/d"]) {
        const failure = await Effect.runPromise(Effect.flip(commitScope([path], "/", mode)))
        expect(failure.message).toContain("short name")
      }
    const real = new Set(["ab~1"])
    expect(await Effect.runPromise(commitScope(["ab~1/b"], "/", "local", false, real))).toEqual([
      "ab~1/b",
    ])
    // Not of the shape: seven characters before the tilde, no digits after it, or not the first segment.
    expect(
      await Effect.runPromise(commitScope(["abcdefg~1", "ab~x", "a/b~1", "~1"], "/", "local")),
    ).toEqual(["abcdefg~1", "ab~x", "a/b~1", "~1"])
  })

  test("vcs commit refuses an alias-shaped name that is not in the work tree and takes a real one", async () => {
    const dir = await repoIn("local")
    await put(dir, { "ab~1/b.txt": "b\n", "a.txt": "a2\n" })

    const alias = await holy(dir, ["vcs", "commit", "-m", "Alias", "--", "HOA3F2~1/x"])
    expect(alias.code).toBe(2)
    expect(alias.stderr).toContain("short name")

    toon(await holy(dir, ["vcs", "commit", "-m", "Real", "--", "ab~1"]))
    expect(await filesOf(dir, "HEAD")).toEqual(["ab~1/b.txt"])
  })

  test("vcs commit takes a short-shaped folder whose removal is staged, since HEAD still has it", async () => {
    const dir = await repoIn("local")
    await seed(dir, { "ab~1/b.txt": "b\n" })
    await sh(dir, ["git", "rm", "-r", "-q", "ab~1"])

    toon(await holy(dir, ["vcs", "commit", "-m", "Remove", "--", "ab~1"]))

    expect(await filesOf(dir, "HEAD")).toEqual(["ab~1/b.txt"])
    expect((await sh(dir, ["git", "ls-tree", "-r", "--name-only", "HEAD"])).trim()).toBe("a.txt")
  })

  test("in the work mode a staged path in another case is in scope when core.ignorecase is on", async () => {
    const { dir } = await recordedIn("work")
    await sh(dir, ["git", "config", "core.ignorecase", "false"])
    await put(dir, { ".HolyAgent/x": "x\n", "a.txt": "a2\n" })
    await sh(dir, ["git", "add", ".HolyAgent/x"])
    await sh(dir, ["git", "config", "core.ignorecase", "true"])

    toon(await holy(dir, ["vcs", "commit", "-m", "All state", "--", "a.txt", ".holyagent"]))

    expect(await filesOf(dir, "HEAD")).toContain(".HolyAgent/x")
  })

  test("in the work mode the state folder named in another case is the whole folder", async () => {
    expect(await Effect.runPromise(commitScope([".HolyAgent"], "/", "work", true))).toEqual([
      ".holyagent",
    ])
    expect(await Effect.runPromise(commitScope([".HolyAgent/a"], "/", "work", true))).toEqual([
      ".holyagent/a",
    ])
    expect(await Effect.runPromise(commitScope([".HolyAgent"], "/", "work", false))).toEqual([
      ".HolyAgent",
    ])

    const { dir } = await recordedIn("work")
    await sh(dir, ["git", "config", "core.ignorecase", "true"])
    await put(dir, { "a.txt": "a2\n", ".holyagent/config.json": "{}\n" })

    toon(await holy(dir, ["vcs", "commit", "-m", "All state", "--", "a.txt", ".HolyAgent"]))

    expect(await filesOf(dir, "HEAD")).toContain(".holyagent/config.json")
  })
})

describe("changing the mode across work trees and under the lock", () => {
  test("records in another linked work tree stop a move onto the state branch", async () => {
    const { dir } = await recordedIn("work")
    const other = join(await scratch(), "linked")
    await sh(dir, ["git", "worktree", "add", "-q", "-b", "other", other])

    const result = await holy(other, ["state", "mode", "branch"])

    expect(result.code).toBe(3)
    expect(result.stderr).toContain("StateModeRefused")
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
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

  test("a command that waited for the lock makes no state branch once the mode changed", async () => {
    const dir = await repoIn()
    const lock = await holdLock(dir)

    const created = holy(dir, ["intent", "create"], { objective: "Ship the parser" })
    await Bun.sleep(300)
    await sh(dir, ["git", "config", "holyagent.stateMode", "work"])
    await rm(lock)

    expect((await created).code).toBe(0)
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
    expect(await stateFolder(dir)).toContain("intents")
  })
})

describe("the help of vcs commit", () => {
  test("describes the commit by state mode", async () => {
    const help = await holy(await repoIn(), ["vcs", "commit", "--help"])

    expect(help.stdout).toContain("state mode")
    expect(help.stdout).not.toContain("never part of the commit")
  })
})
