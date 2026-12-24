import { describe, expect, test } from "bun:test"
import { lstat, mkdir, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import {
  createIntent,
  excludeFile,
  filesOf,
  holy,
  repoIn,
  useModeRepos,
} from "./state-mode-fixture.ts"
import { fakeGitHub, put, scratch, sh, toon, vcs } from "./vcs-fixtures.ts"

useModeRepos()

describe("the exclude file", () => {
  test("a line the user wrote stays through every mode change, and none is added twice", async () => {
    const dir = await repoIn()
    await mkdir(join(dir, ".git", "info"), { recursive: true })
    await writeFile(join(dir, ".git", "info", "exclude"), "# mine\n/.holyagent/\n")

    for (const mode of ["local", "work", "local", "work"])
      toon(await holy(dir, ["state", "mode", mode]))

    expect(await excludeFile(dir)).toBe("# mine\n/.holyagent/\n")
  })

  test("only the line holyagent added is removed, the rest of the file is kept, and no temporary file stays", async () => {
    const dir = await repoIn()
    await mkdir(join(dir, ".git", "info"), { recursive: true })
    await writeFile(join(dir, ".git", "info", "exclude"), "*.log\n")

    toon(await holy(dir, ["state", "mode", "local"]))
    expect(await excludeFile(dir)).toContain("*.log\n")
    expect(await excludeFile(dir)).toContain("/.holyagent/")
    toon(await holy(dir, ["state", "mode", "work"]))

    expect(await excludeFile(dir)).toBe("*.log\n")
    expect(await readdir(join(dir, ".git", "info"))).toEqual(["exclude"])
  })

  test("entering local writes the exclude entry first: a failure leaves the mode unchanged", async () => {
    const dir = await repoIn("work")
    await rm(join(dir, ".git", "info", "exclude"), { force: true, recursive: true })
    await mkdir(join(dir, ".git", "info", "exclude"), { recursive: true })

    const result = await holy(dir, ["state", "mode", "local"])

    expect(result.code).not.toBe(0)
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })
  })
})

describe("the exclude file edge cases", () => {
  const MARK = "# added by holyagent (state mode local)"
  const writeExclude = async (dir: string, text: string) => {
    await mkdir(join(dir, ".git", "info"), { recursive: true })
    await writeFile(join(dir, ".git", "info", "exclude"), text)
  }
  const holdExcludeLock = async (dir: string) => {
    const lock = join(dir, ".git", "holyagent", "exclude.lock")
    await mkdir(join(dir, ".git", "holyagent"), { recursive: true })
    await writeFile(lock, JSON.stringify({ pid: process.pid, token: "held", acquiredAt: 0 }))
    return lock
  }

  test("an unmarked line is never removed: not one found in local, and not one added after entering it", async () => {
    const dir = await repoIn()
    await writeExclude(dir, "*.log\n/.holyagent/\n")
    await sh(dir, ["git", "config", "holyagent.stateMode", "local"])
    await createIntent(dir)

    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("*.log\n/.holyagent/\n")

    await writeExclude(dir, "")
    toon(await holy(dir, ["state", "mode", "local"]))
    await writeExclude(dir, "*.log\n/.holyagent/\n")
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("*.log\n/.holyagent/\n")
  })

  test("a leading space makes another pattern: the entry is added and only it is removed", async () => {
    const dir = await repoIn()
    await writeExclude(dir, " /.holyagent/\n")

    toon(await holy(dir, ["state", "mode", "local"]))

    expect(await excludeFile(dir)).toBe(` /.holyagent/\n${MARK}\n/.holyagent/\n`)
    await put(dir, { ".holyagent/x": "x\n" })
    expect(await sh(dir, ["git", "status", "--porcelain", "--", ".holyagent"])).toBe("")
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe(" /.holyagent/\n")
  })

  test("a line with trailing whitespace or a carriage return still counts as the entry", async () => {
    const dir = await repoIn()
    await writeExclude(dir, "/.holyagent/ \r\n")

    toon(await holy(dir, ["state", "mode", "local"]))
    toon(await holy(dir, ["state", "mode", "work"]))

    expect(await excludeFile(dir)).toBe("/.holyagent/ \r\n")
  })

  test("a trailing tab is part of the pattern, so the entry is added and only it is removed", async () => {
    const dir = await repoIn()
    await writeExclude(dir, "/.holyagent/\t\n/.holyagent/\r \n")

    toon(await holy(dir, ["state", "mode", "local"]))

    expect(await excludeFile(dir)).toBe(`/.holyagent/\t\n/.holyagent/\r \n${MARK}\n/.holyagent/\n`)
    await put(dir, { ".holyagent/x": "x\n" })
    expect(await sh(dir, ["git", "status", "--porcelain", "--", ".holyagent"])).toBe("")
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("/.holyagent/\t\n/.holyagent/\r \n")
  })

  // The exclude file read fine, but the temporary file next to it has a name too long to create,
  // so the removal of the entry fails after the mode was written.
  const withUnwritableExclude = async (dir: string, text: string) => {
    const folder = await scratch()
    const exclude = join(dir, ".git", "info", "exclude")
    await rm(exclude, { force: true })
    await writeFile(join(folder, "e".repeat(250)), text)
    await symlink(join(folder, "e".repeat(250)), exclude)
  }

  test("a failure after the mode was written leaves the clone in the mode it was in", async () => {
    const dir = await repoIn("local")
    await withUnwritableExclude(dir, `${MARK}\n/.holyagent/\n`)

    const result = await holy(dir, ["state", "mode", "work"])

    expect(result.code).not.toBe(0)
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: true,
    })
  })

  test("a failed leave of a clone with no mode configured leaves it unconfigured", async () => {
    const dir = await repoIn()
    await withUnwritableExclude(dir, `*.log\n${MARK}\n`)

    const result = await holy(dir, ["state", "mode", "work"])

    expect(result.code).not.toBe(0)
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: false,
    })
  })

  test("a failed restore of the mode is reported with the failure that needed it", async () => {
    const dir = await repoIn("local")
    await withUnwritableExclude(dir, `${MARK}\n/.holyagent/\n`)
    const lock = await holdExcludeLock(dir)

    const leaving = holy(dir, ["state", "mode", "work"])
    // The mode is written first; the removal of the entry then waits for the exclude lock.
    const deadline = Date.now() + 10_000
    while ((await sh(dir, ["git", "config", "--local", "holyagent.stateMode"])).trim() !== "work") {
      if (Date.now() > deadline)
        throw new Error("the mode was not written to work within 10 seconds of leaving local")
      await Bun.sleep(25)
    }
    await writeFile(join(dir, ".git", "config.lock"), "")
    await rm(lock)
    const result = await leaving

    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("could not be put back to local")
    expect(result.stderr).toContain("holyagent.stateMode")
    await rm(join(dir, ".git", "config.lock"))
  })

  test("the exclude edit waits as long as the worktree lock for a command that holds the lock", async () => {
    const dir = await repoIn()
    const lock = await holdExcludeLock(dir)

    let finished = false
    const change = holy(dir, ["state", "mode", "local"]).then((result) => {
      finished = true
      return result
    })
    await Bun.sleep(2500)
    expect(finished).toBe(false)
    await rm(lock)

    expect(toon(await change)).toMatchObject({ mode: "local" })
    expect(await excludeFile(dir)).toContain("/.holyagent/")
  })

  test("a line the user had before local stays when the clone leaves it, and a line from branch stays", async () => {
    const dir = await repoIn()
    await writeExclude(dir, "/.holyagent/\n")

    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("/.holyagent/\n")
    toon(await holy(dir, ["state", "mode", "local"]))
    toon(await holy(dir, ["state", "mode", "local"]))
    toon(await holy(dir, ["state", "mode", "branch"]))

    expect(await excludeFile(dir)).toBe("/.holyagent/\n")
  })

  test("a marker comment whose line was deleted gets the line back instead of a second pair", async () => {
    const dir = await repoIn()
    await writeExclude(dir, `*.log\n${MARK}\n*.tmp\n`)

    toon(await holy(dir, ["state", "mode", "local"]))

    expect(await excludeFile(dir)).toBe(`*.log\n${MARK}\n/.holyagent/\n*.tmp\n`)
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("*.log\n*.tmp\n")
  })

  test("a stray marker comment goes when the clone leaves local", async () => {
    const dir = await repoIn()
    toon(await holy(dir, ["state", "mode", "local"]))
    await writeExclude(dir, `*.log\n${MARK}\n`)

    toon(await holy(dir, ["state", "mode", "work"]))

    expect(await excludeFile(dir)).toBe("*.log\n")
  })

  test("a command that waited for the lock does not bring the entry back after the mode left local", async () => {
    const dir = await repoIn("local")
    await writeExclude(dir, "")
    const lock = await holdExcludeLock(dir)

    const created = holy(dir, ["intent", "create"], { objective: "Ship the parser" })
    await Bun.sleep(300)
    await sh(dir, ["git", "config", "holyagent.stateMode", "work"])
    await rm(lock)

    expect((await created).code).toBe(0)
    expect(await excludeFile(dir)).toBe("")
  })

  test("a failed mode write takes the entry it was preceded by out again", async () => {
    const dir = await repoIn("work")
    await writeExclude(dir, "*.log\n")
    await writeFile(join(dir, ".git", "config.lock"), "")

    const result = await holy(dir, ["state", "mode", "local"])

    expect(result.code).not.toBe(0)
    expect(await excludeFile(dir)).toBe("*.log\n")
    await rm(join(dir, ".git", "config.lock"))
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })
  })

  test("a symbolic link at the exclude file is kept and the file it names is edited", async () => {
    const dir = await repoIn()
    const target = join(await scratch(), "shared-exclude")
    await writeFile(target, "*.log\n")
    await mkdir(join(dir, ".git", "info"), { recursive: true })
    await rm(join(dir, ".git", "info", "exclude"), { force: true })
    await symlink(target, join(dir, ".git", "info", "exclude"))

    toon(await holy(dir, ["state", "mode", "local"]))

    expect((await lstat(join(dir, ".git", "info", "exclude"))).isSymbolicLink()).toBe(true)
    expect(await readFile(target, "utf8")).toContain("/.holyagent/")
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await readFile(target, "utf8")).toBe("*.log\n")
  })
})

describe("a clone whose git config cannot be written", () => {
  // `.git/config.lock` makes every `git config --local` write exit 255, as a sandbox that makes
  // `.git/config` read-only does (a read-only file does not stop the root user the tests may run as).
  const blockConfig = async (dir: string, file = join(dir, ".git", "config")) =>
    writeFile(`${file}.lock`, "")

  const assignmentInput = {
    roleTask: "Worker.implementation",
    objective: "Build the parser",
    criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
    ownershipPaths: ["src/parser.ts"],
  }

  test("choosing local keeps the state local, says it was not persisted and why, and the state commands work", async () => {
    const dir = await repoIn()
    await blockConfig(dir)

    const chosen = toon(await holy(dir, ["state", "mode", "local"]))

    expect(chosen).toMatchObject({ mode: "local", configured: false, previous: "local" })
    expect(String(chosen["notPersisted"])).toContain("the choice was not persisted")
    expect(String(chosen["notPersisted"])).toContain("this clone's git config")
    expect(String(chosen["notPersisted"])).toContain("exited 255")
    expect(String(chosen["notPersisted"]).includes("\n")).toBe(false)
    expect(chosen["written"]).toBeUndefined()
    expect(await excludeFile(dir)).toContain("/.holyagent/")

    const intent = await createIntent(dir)
    const assignment = toon(await holy(dir, ["assignment", "create"], assignmentInput))
    expect(assignment).toMatchObject({ state: "Ready" })
    expect(toon(await holy(dir, ["intent", "show", intent]))).toMatchObject({ id: intent })
    await put(dir, { "a.txt": "a2\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    expect(await filesOf(dir, "HEAD")).toEqual(["a.txt"])
    expect(await sh(dir, ["git", "status", "--porcelain"])).toBe("")
  })

  test("the state commands and the hooks never write the git config in local mode", async () => {
    const dir = await repoIn()
    await blockConfig(dir)

    await createIntent(dir)
    await put(dir, { "a.txt": "a2\n" })
    toon(await holy(dir, ["vcs", "commit", "-m", "Change a", "--", "a.txt"]))
    const hook = await holy(dir, ["hook", "session-start"], { source: "startup" })

    expect(hook.code).toBe(0)
    expect(await readFile(join(dir, ".git", "config"), "utf8")).not.toContain("holyagent")
  })

  test("choosing work or branch fails with a tagged error that names the config, and changes nothing", async () => {
    const dir = await repoIn()
    await blockConfig(dir)

    for (const mode of ["work", "branch"]) {
      const result = await holy(dir, ["state", "mode", mode])
      expect(result.code).toBe(3)
      expect(result.stderr).toContain("StateConfigReadOnly")
      expect(result.stderr).toContain("this clone's git config is read-only")
      expect(result.stderr).toContain("holyagent.stateMode")
    }
    const branch = await holy(dir, ["state", "branch", "team/state", "--scope", "clone"])
    expect(branch.code).toBe(3)
    expect(branch.stderr).toContain("StateConfigReadOnly")
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "local" })
    expect(await sh(dir, ["git", "branch", "--list", "holyagent/*"])).toBe("")
  })

  test("a clone that is in work mode cannot be moved to local, and keeps its mode", async () => {
    const dir = await repoIn("work")
    await blockConfig(dir)

    const result = await holy(dir, ["state", "mode", "local"])

    expect(result.code).toBe(3)
    expect(result.stderr).toContain("StateConfigReadOnly")
    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({ mode: "work" })
    expect(await excludeFile(dir)).not.toContain(".holyagent")
  })

  test("the user-wide write behaves the same when the global git config cannot be written", async () => {
    const dir = await repoIn()
    await sh(dir, ["git", "remote", "add", "origin", "https://github.com/Octo/Project.git"])
    const file = join(dir, "global-gitconfig")
    await writeFile(file, "")
    await blockConfig(dir, file)
    const env = { GIT_CONFIG_GLOBAL: file }
    const run = (argv: ReadonlyArray<string>) => vcs(dir, argv, fakeGitHub().layer, undefined, env)

    const local = toon(await run(["state", "mode", "local"]))
    expect(local).toMatchObject({ mode: "local", configured: false })
    expect(String(local["notPersisted"])).toContain("your global git config")

    const work = await run(["state", "mode", "work"])
    expect(work.code).toBe(3)
    expect(work.stderr).toContain("your global git config is read-only")
  })
})
