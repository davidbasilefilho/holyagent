import { expect, spyOn, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import * as fsPromises from "node:fs/promises"
import { mkdtemp, open, readdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Fiber } from "effect"

import { withStateLock } from "../src/state/lock.ts"
import { cleanupMigrationSources, publishMigrationFiles } from "../src/state/migration-files.ts"
import { sameMigrationIdentity } from "../src/state/migration-identity.ts"

test("migration identity keeps distinct 64-bit IDs and rejects unavailable IDs", () => {
  // Distinct NTFS file IDs can have the same IEEE-754 representation.
  const ino = 2n ** 53n
  expect(Number(ino)).toBe(Number(ino + 1n))
  expect(sameMigrationIdentity({ dev: 1n, ino }, { dev: 1n, ino: ino + 1n })).toBe(false)
  expect(sameMigrationIdentity({ dev: ino, ino: 1n }, { dev: ino + 1n, ino: 1n })).toBe(false)
  expect(sameMigrationIdentity({ dev: 1n, ino: 0n }, { dev: 1n, ino: 0n })).toBe(false)
  expect(sameMigrationIdentity({ dev: 1n, ino }, { dev: 1n, ino })).toBe(true)
})

const fixture = async (run: (root: string) => Promise<void>) => {
  // The host temp path may itself be an alias, such as /var on macOS.
  const root = await mkdtemp(join(await realpath(tmpdir()), "holyagent-authority-test-"))
  try {
    expect(spawnSync("git", ["rev-parse", "--show-toplevel"], { cwd: root }).status).not.toBe(0)
    await run(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}
const digest = (value: string) =>
  createHash("sha1")
    .update(`blob ${Buffer.byteLength(value)}\0`)
    .update(value)
    .digest("hex")
const postimage = {
  path: "record",
  before: null,
  after: digest("new"),
  content: Buffer.from("new").toString("base64"),
  mode: 0o100644,
}
const source = [{ path: "record", digest: digest("old"), tracked: false }]
const gate = () => {
  let entered!: () => void
  let release!: () => void
  return {
    entered: new Promise<void>((resolve) => {
      entered = resolve
    }),
    signal: () => entered(),
    wait: new Promise<void>((resolve) => {
      release = resolve
    }),
    release: () => release(),
  }
}
/**
 * Resolves `done` once the removal of a temporary file has settled. That removal is the last step
 * of the cleanup that runs after an interrupted or failed preparation settles, behind the real
 * `sync` and `close` of the file. A fixed deadline on the folder listing raced those disk
 * operations, which take close to a second on a loaded Windows runner. Removals of other paths,
 * such as the state lock, do not count.
 */
const watchRemoval = () => {
  const removed = gate()
  const original = fsPromises.rm
  const spy = spyOn(fsPromises, "rm").mockImplementation(async (path, options) => {
    try {
      await original(path, options)
    } finally {
      if (String(path).includes(".holyagent-migration-")) removed.signal()
    }
  })
  return { done: removed.entered, restore: () => spy.mockRestore() }
}
const prototype = async (root: string) => {
  const handle = await open(join(root, "probe"), "w")
  const result = Object.getPrototypeOf(handle) as typeof handle
  await handle.close()
  return result
}

test("revocation while temporary data is syncing prevents exclusive publication", async () =>
  fixture(async (root) => {
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "sync")!.value as typeof proto.sync
    const blocked = gate()
    const spy = spyOn(proto, "sync").mockImplementation(async function (this: typeof proto) {
      blocked.signal()
      await blocked.wait
      return original.call(this)
    })
    let allowed = true
    const authorize = Effect.suspend(() =>
      allowed ? Effect.void : Effect.fail(new Error("revoked")),
    )
    const removal = watchRemoval()
    try {
      const result = Effect.runPromise(
        publishMigrationFiles({
          root,
          files: [postimage],
          authorize,
          terminalAuthorize: () => allowed,
        }),
      )
      await blocked.entered
      allowed = false
      blocked.release()
      await expect(result).rejects.toThrow("revoked")
      await removal.done
      expect(await readdir(root)).toEqual(["probe"])
    } finally {
      blocked.release()
      spy.mockRestore()
      removal.restore()
    }
  }))

test("revocation during the final source read preserves the matching file", async () =>
  fixture(async (root) => {
    await writeFile(join(root, "record"), "old")
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "readFile")!
      .value as typeof proto.readFile
    const blocked = gate()
    let reads = 0
    const spy = spyOn(proto, "readFile").mockImplementation(async function (
      this: typeof proto,
      ...args: Parameters<typeof original>
    ) {
      const value = await original.apply(this, args)
      if (++reads === 2) {
        blocked.signal()
        await blocked.wait
      }
      return value
    } as typeof original)
    let allowed = true
    const authorize = Effect.suspend(() =>
      allowed ? Effect.void : Effect.fail(new Error("revoked")),
    )
    try {
      const result = Effect.runPromise(
        cleanupMigrationSources({
          root,
          source,
          authorize,
          terminalAuthorize: () => allowed,
          isTracked: () => Effect.succeed(false),
        }),
      )
      await blocked.entered
      allowed = false
      blocked.release()
      await expect(result).rejects.toThrow("revoked")
      expect(await readFile(join(root, "record"), "utf8")).toBe("old")
    } finally {
      blocked.release()
      spy.mockRestore()
    }
  }))

test("interruption while temporary data is syncing cannot publish on completion", async () =>
  fixture(async (root) => {
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "sync")!.value as typeof proto.sync
    const blocked = gate()
    const spy = spyOn(proto, "sync").mockImplementation(async function (this: typeof proto) {
      blocked.signal()
      await blocked.wait
      return original.call(this)
    })
    const removal = watchRemoval()
    try {
      const fiber = Effect.runFork(
        publishMigrationFiles({ root, files: [postimage], authorize: Effect.void }),
      )
      await blocked.entered
      const interrupted = Effect.runPromise(Fiber.interrupt(fiber))
      blocked.release()
      await interrupted
      await removal.done
      expect(await readdir(root)).toEqual(["probe"])
    } finally {
      blocked.release()
      spy.mockRestore()
      removal.restore()
    }
  }))

test("interruption during the final source read prevents cleanup", async () =>
  fixture(async (root) => {
    await writeFile(join(root, "record"), "old")
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "readFile")!
      .value as typeof proto.readFile
    const blocked = gate()
    let reads = 0
    const spy = spyOn(proto, "readFile").mockImplementation(async function (
      this: typeof proto,
      ...args: Parameters<typeof original>
    ) {
      const value = await original.apply(this, args)
      if (++reads === 2) {
        blocked.signal()
        await blocked.wait
      }
      return value
    } as typeof original)
    try {
      const fiber = Effect.runFork(
        cleanupMigrationSources({
          root,
          source,
          authorize: Effect.void,
          isTracked: () => Effect.succeed(false),
        }),
      )
      await blocked.entered
      const interrupted = Effect.runPromise(Fiber.interrupt(fiber))
      blocked.release()
      await interrupted
      expect(await readFile(join(root, "record"), "utf8")).toBe("old")
    } finally {
      blocked.release()
      spy.mockRestore()
    }
  }))

test("edits made during asynchronous authority checks are retained", async () =>
  fixture(async (root) => {
    const path = join(root, "record")
    await writeFile(path, "old")
    let calls = 0
    const authorize = Effect.promise(async () => {
      if (++calls === 2) await writeFile(path, "user edit")
    })
    const modified = { ...postimage, before: digest("old") }
    await expect(
      Effect.runPromise(
        publishMigrationFiles({
          root,
          files: [modified],
          authorize,
          terminalAuthorize: () => true,
        }),
      ),
    ).rejects.toThrow()
    expect(await readFile(path, "utf8")).toBe("user edit")
    await writeFile(path, "old")
    calls = 0
    const result = await Effect.runPromise(
      cleanupMigrationSources({
        root,
        source,
        authorize,
        terminalAuthorize: () => true,
        isTracked: () => Effect.succeed(false),
      }),
    )
    expect(result.retained.map((item) => item.path)).toEqual(["record"])
    expect(await readFile(path, "utf8")).toBe("user edit")
  }))

test("cancelled preparation releases the caller before blocked sync settles", async () =>
  fixture(async (root) => {
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "sync")!.value as typeof proto.sync
    const blocked = gate()
    const spy = spyOn(proto, "sync").mockImplementation(async function (this: typeof proto) {
      blocked.signal()
      await blocked.wait
      return original.call(this)
    })
    const removal = watchRemoval()
    // The interruption and the second lock are awaited with no clock of their own, since a slow
    // lock release must not fail the test: both finish while sync is still blocked. A caller that
    // waited for sync would never finish them and hang the file, so the failsafe releases sync
    // after a while and the `released` checks fail the test instead.
    let released = false
    const release = () => {
      released = true
      blocked.release()
    }
    const failsafe = setTimeout(release, 10_000)
    try {
      const fiber = Effect.runFork(
        withStateLock(
          join(root, "locks"),
          publishMigrationFiles({ root, files: [postimage], authorize: Effect.void }),
        ),
      )
      await blocked.entered
      await Effect.runPromise(Fiber.interrupt(fiber))
      expect(released).toBe(false)
      expect((await readdir(root)).includes("record")).toBe(false)
      expect(
        await Effect.runPromise(withStateLock(join(root, "locks"), Effect.succeed(true))),
      ).toBe(true)
      expect(released).toBe(false)
      release()
      await removal.done
      expect((await readdir(root)).sort()).toEqual(["locks", "probe"])
    } finally {
      clearTimeout(failsafe)
      blocked.release()
      spy.mockRestore()
      removal.restore()
    }
  }))

test("custom asynchronous authority without a terminal guard fails closed", async () =>
  fixture(async (root) => {
    const authorize = Effect.sync(() => {})
    await expect(
      Effect.runPromise(publishMigrationFiles({ root, files: [postimage], authorize })),
    ).rejects.toThrow()
    expect((await readdir(root)).includes("record")).toBe(false)
    await writeFile(join(root, "record"), "old")
    await expect(
      Effect.runPromise(
        cleanupMigrationSources({
          root,
          source,
          authorize,
          isTracked: () => Effect.succeed(false),
        }),
      ),
    ).rejects.toThrow()
    expect(await readFile(join(root, "record"), "utf8")).toBe("old")
  }))

test("source edit during asynchronous authorization is retained", async () =>
  fixture(async (root) => {
    const path = join(root, "record")
    await writeFile(path, "old")
    let calls = 0
    const authorize = Effect.promise(async () => {
      if (++calls === 2) await writeFile(path, "user edit")
    })
    const result = await Effect.runPromise(
      cleanupMigrationSources({
        root,
        source,
        authorize,
        terminalAuthorize: () => true,
        isTracked: () => Effect.succeed(false),
      }),
    )
    expect(result.retained.map((item) => item.path)).toEqual(["record"])
    expect(await readFile(path, "utf8")).toBe("user edit")
  }))

test("detached cleanup preserves a replacement at its old temporary pathname", async () =>
  fixture(async (root) => {
    const proto = await prototype(root)
    const original = Object.getOwnPropertyDescriptor(proto, "sync")!.value as typeof proto.sync
    const blocked = gate()
    const finished = gate()
    const spy = spyOn(proto, "sync").mockImplementation(async function (this: typeof proto) {
      blocked.signal()
      await blocked.wait
      try {
        return await original.call(this)
      } finally {
        finished.signal()
      }
    })
    try {
      const fiber = Effect.runFork(
        publishMigrationFiles({ root, files: [postimage], authorize: Effect.void }),
      )
      await blocked.entered
      await Effect.runPromise(Fiber.interrupt(fiber))
      const name = (await readdir(root)).find((value) => value.startsWith(".holyagent-migration-"))
      if (name === undefined) throw new Error("temporary was not created")
      const temporary = join(root, name)
      await rename(temporary, join(root, "saved"))
      await writeFile(temporary, "user replacement")
      blocked.release()
      await finished.entered
      await new Promise((resolve) => setTimeout(resolve, 100))
      expect(await readFile(temporary, "utf8")).toBe("user replacement")
      expect(await readFile(join(root, "saved"), "utf8")).toBe("new")
      expect((await readdir(root)).includes("record")).toBe(false)
    } finally {
      blocked.release()
      spy.mockRestore()
    }
  }))
