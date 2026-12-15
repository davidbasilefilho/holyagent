import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { lstatSync, readdirSync } from "node:fs"
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { writeFileAtomic } from "../src/setup/atomic-file.ts"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-atomic-"))
})
afterEach(() => rm(root, { recursive: true, force: true }))

const modeOf = (path: string) => lstatSync(path).mode & 0o777

/** Runs `use` with the umask cleared, so the mode a write asks for is the mode it gets. */
const withoutUmask = async (use: () => Promise<void>) => {
  const before = process.umask(0)
  try {
    await use()
  } finally {
    process.umask(before)
  }
}

describe("writeFileAtomic", () => {
  test("writes the file whole, makes the folder and leaves no temporary file", async () => {
    const file = join(root, "a", "b", "file.json")
    await Effect.runPromise(writeFileAtomic(file, '{"a":1}'))
    expect(await readFile(file, "utf8")).toBe('{"a":1}')
    expect(readdirSync(join(root, "a", "b"))).toEqual(["file.json"])
    await Effect.runPromise(writeFileAtomic(file, '{"a":2}'))
    expect(await readFile(file, "utf8")).toBe('{"a":2}')
    expect(readdirSync(join(root, "a", "b"))).toEqual(["file.json"])
  })

  test.skipIf(process.platform === "win32")(
    "gives the file and the folders it makes the modes it was asked for, whatever the umask",
    async () => {
      await withoutUmask(async () => {
        const file = join(root, "private", "inner", "file.json")
        await Effect.runPromise(writeFileAtomic(file, "{}", { mode: 0o600, folderMode: 0o700 }))
        expect(modeOf(file)).toBe(0o600)
        expect(modeOf(join(root, "private", "inner"))).toBe(0o700)
        expect(modeOf(join(root, "private"))).toBe(0o700)
        // A folder that exists keeps its mode; the file is replaced with the mode asked for.
        await Effect.runPromise(writeFileAtomic(file, "{}", { mode: 0o640, folderMode: 0o755 }))
        expect(modeOf(file)).toBe(0o640)
        expect(modeOf(join(root, "private", "inner"))).toBe(0o700)
      })
    },
  )

  test.skipIf(process.platform === "win32")(
    "gives the process's own mode when none is asked for, as it always did",
    async () => {
      await withoutUmask(async () => {
        const file = join(root, "plain", "file.txt")
        await Effect.runPromise(writeFileAtomic(file, "x"))
        expect(modeOf(file)).toBe(0o666)
      })
    },
  )

  test("replaces a link at the file's name and never writes through it", async () => {
    const victim = join(root, "victim.txt")
    await writeFile(victim, "mine")
    const file = join(root, "link")
    await symlink(victim, file)
    await Effect.runPromise(writeFileAtomic(file, "new", { mode: 0o600 }))
    expect(await readFile(victim, "utf8")).toBe("mine")
    expect(lstatSync(file).isSymbolicLink()).toBe(false)
    expect(await readFile(file, "utf8")).toBe("new")
  })

  test("fails with the path and leaves nothing behind when the file cannot be put in place", async () => {
    // A directory where the file should be.
    const file = join(root, "dir")
    await mkdir(file)
    const failure = await Effect.runPromise(
      Effect.flip(writeFileAtomic(file, "x", { mode: 0o600 })),
    )
    expect(failure._tag).toBe("AtomicWriteFailed")
    expect(failure.path).toBe(file)
    expect(readdirSync(root)).toEqual(["dir"])
  })

  test.skipIf(process.platform === "win32")(
    "never opens a temporary file that exists, so a link planted at its name is not written through",
    async () => {
      const victim = join(root, "victim.txt")
      await writeFile(victim, "mine")
      // The name of the temporary file is known to whoever can guess the random part; here it is fixed.
      const random = spyOn(crypto, "randomUUID").mockReturnValue(
        "abcdef12-0000-4000-8000-000000000000",
      )
      try {
        const file = join(root, "file.json")
        await symlink(victim, `${file}.${process.pid}.abcdef12`)
        const failure = await Effect.runPromise(Effect.flip(writeFileAtomic(file, "new")))
        expect(failure._tag).toBe("AtomicWriteFailed")
        expect(await readFile(victim, "utf8")).toBe("mine")
      } finally {
        random.mockRestore()
      }
    },
  )
})
