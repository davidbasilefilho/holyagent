import { describe, expect, spyOn, test } from "bun:test"
import { writeFileSync } from "node:fs"
import * as filesystem from "node:fs/promises"
import { readdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { deadlineIn, withFileLock } from "@holyagent/core/state/lock.ts"
import { loadProject } from "@holyagent/core/state/store.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { holy, initRepo, lines, stateTree, useStateRepos } from "./state-branch-fixture.ts"
import { scratch, seed, sh } from "./vcs-fixtures.ts"

useStateRepos()

describe("a lock file whose folder refuses a new one while it is there", () => {
  /** Makes `open` of `file` for exclusive creation fail with EPERM while `blocked()` holds. */
  const refusing = (file: string, blocked: () => boolean) => {
    const original = filesystem.open
    return spyOn(filesystem, "open").mockImplementation(
      async (...args: Parameters<typeof filesystem.open>) => {
        if (args[0] === file && args[1] === "wx" && blocked())
          throw Object.assign(new Error(`EPERM: operation not permitted, open '${file}'`), {
            code: "EPERM",
          })
        return original(...args)
      },
    )
  }

  test("a contender waits for it and takes the lock, as it does for a lock file that exists", async () => {
    const file = join(await scratch(), "worktree.lock")
    await writeFile(
      file,
      JSON.stringify({ pid: process.pid, token: "held", acquiredAt: Date.now() }),
    )
    let pending = true
    const spy = refusing(file, () => pending)
    setTimeout(() => {
      pending = false
      void rm(file, { force: true })
    }, 150)
    try {
      const ran = await Effect.runPromise(withFileLock(file, Effect.succeed("ran"), "long"))

      expect(ran).toBe("ran")
    } finally {
      spy.mockRestore()
    }
  })

  test("a refusal with no file in the way is an I/O failure at once, not a wait", async () => {
    const file = join(await scratch(), "worktree.lock")
    const spy = refusing(file, () => true)
    const started = Date.now()
    try {
      const failure = await Effect.runPromise(
        Effect.flip(withFileLock(file, Effect.succeed("ran"), "long")),
      )

      expect(failure._tag).toBe("StateIo")
    } finally {
      spy.mockRestore()
    }
    expect(Date.now() - started).toBeLessThan(2000)
  })
})

describe("breaking a stale lock", () => {
  /** The pid of a process that has ended. */
  const deadPid = async () =>
    Number(await $`${process.execPath} -e "console.log(String(process.pid))"`.quiet().text())

  test("a lock claimed after the stale check stays, on a file system without hard links", async () => {
    const file = join(await scratch(), "worktree.lock")
    const dead = await deadPid()
    const gone = JSON.stringify({ pid: dead, token: "gone", acquiredAt: Date.now() - 60_000 })
    const live = JSON.stringify({ pid: process.pid, token: "live", acquiredAt: Date.now() })
    await writeFile(file, gone)
    // The contender has read the dead owner. Just before it first changes the lock file, another
    // process replaces the lock, as it could between the contender's read and its removal.
    let replaced = false
    const replacing = <A extends Array<unknown>, R>(original: (...args: A) => R) =>
      ((...args: A) => {
        if (!replaced && args[0] === file) {
          replaced = true
          writeFileSync(file, live)
        }
        return original(...args)
      }) as (...args: A) => R
    const [rename, remove] = [filesystem.rename, filesystem.rm]
    const renameSpy = spyOn(filesystem, "rename").mockImplementation(replacing(rename))
    const removeSpy = spyOn(filesystem, "rm").mockImplementation(replacing(remove))
    const linkSpy = spyOn(filesystem, "link").mockImplementation(() =>
      Promise.reject(
        Object.assign(new Error("ENOTSUP: operation not supported"), { code: "ENOTSUP" }),
      ),
    )
    try {
      const failure = await Effect.runPromise(
        Effect.flip(
          deadlineIn(400).pipe(
            Effect.flatMap((deadline) => withFileLock(file, Effect.succeed("ran"), deadline)),
          ),
        ),
      )

      expect(failure._tag).toBe("StateLocked")
      expect(await readFile(file, "utf8")).toBe(live)
      expect((await readdir(join(file, ".."))).filter((name) => name.includes("stale"))).toEqual([])
    } finally {
      renameSpy.mockRestore()
      removeSpy.mockRestore()
      linkSpy.mockRestore()
    }
  })

  test("a lock created while a moved lock is put back is not overwritten", async () => {
    const file = join(await scratch(), "worktree.lock")
    const dead = await deadPid()
    const owner = (token: string, pid: number) =>
      JSON.stringify({ pid, token, acquiredAt: Date.now() })
    const [gone, live, newer] = [
      owner("gone", dead),
      owner("live", process.pid),
      owner("newer", process.pid),
    ]
    await writeFile(file, gone)
    // The contender has read the dead owner. Just before it moves the lock file, another process
    // replaces the lock; then, just before the contender puts the moved lock back, a third process
    // creates a lock there, as it could in the gap after the contender found the place empty.
    let replaced = false
    const [rename, link] = [filesystem.rename, filesystem.link]
    const renameSpy = spyOn(filesystem, "rename").mockImplementation(
      (...args: Parameters<typeof rename>) => {
        if (!replaced && args[0] === file) {
          replaced = true
          writeFileSync(file, live)
        }
        if (args[1] === file) writeFileSync(file, newer)
        return rename(...args)
      },
    )
    const linkSpy = spyOn(filesystem, "link").mockImplementation(
      (...args: Parameters<typeof link>) => {
        if (args[1] === file) writeFileSync(file, newer)
        return link(...args)
      },
    )
    try {
      const failure = await Effect.runPromise(
        Effect.flip(
          deadlineIn(400).pipe(
            Effect.flatMap((deadline) => withFileLock(file, Effect.succeed("ran"), deadline)),
          ),
        ),
      )

      expect(failure._tag).toBe("StateLocked")
      expect(await readFile(file, "utf8")).toBe(newer)
      expect((await readdir(join(file, ".."))).filter((name) => name.includes("stale"))).toEqual([])
    } finally {
      renameSpy.mockRestore()
      linkSpy.mockRestore()
    }
  })

  test("a lock claimed right after the last one was given back stays", async () => {
    const file = join(await scratch(), "worktree.lock")
    // The contender finds a lock in the way, which is given back before it reads the owner. Once it
    // has looked at the empty place, another process makes its lock there and has yet to write it.
    const [open, stat] = [filesystem.open, filesystem.stat]
    let given = false
    const openSpy = spyOn(filesystem, "open").mockImplementation(
      async (...args: Parameters<typeof open>) => {
        if (args[0] === file && args[1] === "wx" && !given) {
          given = true
          throw Object.assign(new Error("EEXIST: file already exists"), { code: "EEXIST" })
        }
        return open(...args)
      },
    )
    const statSpy = spyOn(filesystem, "stat").mockImplementation((async (
      ...args: Parameters<typeof stat>
    ) => {
      try {
        return await stat(...args)
      } catch (cause) {
        if (args[0] === file) writeFileSync(file, "")
        throw cause
      }
    }) as typeof stat)
    try {
      const failure = await Effect.runPromise(
        Effect.flip(
          deadlineIn(400).pipe(
            Effect.flatMap((deadline) => withFileLock(file, Effect.succeed("ran"), deadline)),
          ),
        ),
      )

      expect(failure._tag).toBe("StateLocked")
      expect(await readFile(file, "utf8")).toBe("")
    } finally {
      openSpy.mockRestore()
      statSpy.mockRestore()
    }
  })

  test("a lock of a dead process is broken and taken", async () => {
    const file = join(await scratch(), "worktree.lock")
    const dead = await deadPid()
    await writeFile(file, JSON.stringify({ pid: dead, token: "gone", acquiredAt: Date.now() }))

    const ran = await Effect.runPromise(withFileLock(file, Effect.succeed("ran")))

    expect(ran).toBe("ran")
  })
})

describe("starting the state in a large tree", () => {
  test("six commands that start at once all succeed while the state worktree is still being checked out", async () => {
    const dir = await initRepo()
    const files: Record<string, string> = {}
    for (let index = 0; index < 3000; index++) files[`src/dir${index % 30}/f${index}.txt`] = "x\n"
    await seed(dir, files)

    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        holy(dir, ["intent", "create"], { objective: `Objective ${index}` }),
      ),
    )

    expect(results.map((result) => result.stderr)).toEqual(Array.from({ length: 6 }, () => ""))
    expect(results.map((result) => result.code)).toEqual(Array.from({ length: 6 }, () => 0))
    expect(lines(await sh(dir, ["git", "worktree", "list"]))).toHaveLength(2)
    const project = await Effect.runPromise(loadProject(join(await stateTree(dir), ".holyagent")))
    expect(project.intents).toHaveLength(6)
  }, 120_000)
})
