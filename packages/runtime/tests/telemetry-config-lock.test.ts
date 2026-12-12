import { afterEach, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { adoptRemote, clearRemote, setRemote } from "../src/telemetry/repository.ts"

// A recording run adopts the saved remote in a background process, so `telemetry remote` can find
// the repository's config locked for a moment; git refuses at once then, and the command must wait.
let folder = ""
const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", HOME: tmpdir() }

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "holyagent-config-lock-"))
  await $`git init -q ${folder}`.quiet()
})
afterEach(() => rm(folder, { recursive: true, force: true }))

/** Holds `.git/config.lock` as another git process would, and releases it after a short while. */
const holdLock = async () => {
  const lock = join(folder, ".git", "config.lock")
  await writeFile(lock, "")
  setTimeout(() => void rm(lock, { force: true }), 150)
}

const origin = async () =>
  (await $`git -C ${folder} remote get-url origin`.nothrow().quiet()).stdout.toString().trim()

test("setting the remote waits for a config another git process holds", async () => {
  await holdLock()
  await Effect.runPromise(setRemote(folder, env, "https://example.invalid/a.git"))
  expect(await origin()).toBe("https://example.invalid/a.git")
  await holdLock()
  await Effect.runPromise(setRemote(folder, env, "https://example.invalid/b.git"))
  expect(await origin()).toBe("https://example.invalid/b.git")
})

test("adopting and clearing the remote wait for a config another git process holds", async () => {
  await holdLock()
  expect(await Effect.runPromise(adoptRemote(folder, env, "https://example.invalid/a.git"))).toBe(
    true,
  )
  expect(await origin()).toBe("https://example.invalid/a.git")
  await holdLock()
  expect(await Effect.runPromise(clearRemote(folder, env))).toBe(true)
  expect(await origin()).toBe("")
})

test("a repository another run is still creating is made complete before the remote is set", async () => {
  // A background adopt's `git init` has made `.git` and its folders but not yet HEAD or config.
  const half = await mkdtemp(join(tmpdir(), "holyagent-half-init-"))
  try {
    await mkdir(join(half, ".git", "objects"), { recursive: true })
    await mkdir(join(half, ".git", "refs"), { recursive: true })
    await Effect.runPromise(setRemote(half, env, "https://example.invalid/a.git"))
    const url = await $`git -C ${half} remote get-url origin`.nothrow().quiet()
    expect(url.stdout.toString().trim()).toBe("https://example.invalid/a.git")
  } finally {
    await rm(half, { recursive: true, force: true })
  }
})
