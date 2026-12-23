import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { commitFile, hasCode } from "../src/state/files.ts"

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-commit-"))
})
afterEach(() => rm(root, { recursive: true, force: true }))

describe("commitFile", () => {
  test("reports a failure as StateIo with the path and the system's own error", async () => {
    // A file where the folder should be.
    await writeFile(join(root, "taken"), "")
    const path = join(root, "taken", "record.json")
    const failure = await Effect.runPromise(Effect.flip(commitFile(path, "{}\n")))
    expect(failure._tag).toBe("StateIo")
    expect(failure.path).toBe(path)
    expect(["EEXIST", "ENOTDIR", "ENOENT"].some((code) => hasCode(failure.cause, code))).toBe(true)
  })

  test("leaves nothing behind when the file cannot be put in place", async () => {
    const path = join(root, "record.json")
    await mkdir(path)
    const failure = await Effect.runPromise(Effect.flip(commitFile(path, "{}\n")))
    expect(failure._tag).toBe("StateIo")
    expect(await readdir(root)).toEqual(["record.json"])
  })

  test("writes under a .tmp name, which the readers of the state skip", async () => {
    const random = spyOn(crypto, "randomUUID").mockReturnValue(
      "abcdef12-0000-4000-8000-000000000000",
    )
    try {
      const path = join(root, "record.json")
      const temporary = `${path}.${process.pid}.abcdef12.tmp`
      // A file already there is refused, not written over, which shows the name.
      await writeFile(temporary, "mine")
      const failure = await Effect.runPromise(Effect.flip(commitFile(path, "{}\n")))
      expect(hasCode(failure.cause, "EEXIST")).toBe(true)
    } finally {
      random.mockRestore()
    }
  })

  test("replaces the old content whole", async () => {
    const path = join(root, "a", "record.json")
    await Effect.runPromise(commitFile(path, "a longer first text\n"))
    await Effect.runPromise(commitFile(path, "second\n"))
    expect(await readFile(path, "utf8")).toBe("second\n")
  })
})
