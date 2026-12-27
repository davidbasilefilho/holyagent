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
import { put, scratch, sh, toon } from "./vcs-fixtures.ts"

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

  test.each([
    ["a leading space", " /.holyagent/\n"],
    ["a trailing tab", "/.holyagent/\t\n/.holyagent/\r \n"],
  ])("%s makes another pattern: the entry is added and only it is removed", async (_name, text) => {
    const dir = await repoIn()
    await writeExclude(dir, text)

    toon(await holy(dir, ["state", "mode", "local"]))

    expect(await excludeFile(dir)).toBe(`${text}${MARK}\n/.holyagent/\n`)
    await put(dir, { ".holyagent/x": "x\n" })
    expect(await sh(dir, ["git", "status", "--porcelain", "--", ".holyagent"])).toBe("")
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe(text)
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

  test("a marker comment whose line was deleted gets the line back instead of a second pair", async () => {
    const dir = await repoIn()
    await writeExclude(dir, `*.log\n${MARK}\n*.tmp\n`)

    toon(await holy(dir, ["state", "mode", "local"]))

    expect(await excludeFile(dir)).toBe(`*.log\n${MARK}\n/.holyagent/\n*.tmp\n`)
    toon(await holy(dir, ["state", "mode", "work"]))
    expect(await excludeFile(dir)).toBe("*.log\n*.tmp\n")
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
})
