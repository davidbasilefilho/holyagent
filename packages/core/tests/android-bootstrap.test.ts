import { expect, test } from "bun:test"
import { lstat, mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, win32 } from "node:path"

import { Effect } from "effect"

import { FileSystem, nodeFileSystem } from "../src/ports/filesystem.ts"
import { AndroidCliArtifact, stageWindowsAndroidCli } from "../src/setup/android-bootstrap.ts"
import type { Env } from "../src/setup/environment.ts"

const profile = "C:\\Users\\Fixture"
const shortProfile = "C:\\Users\\FIXTUR~1"
const appData = win32.join(profile, "AppData", "Local")
const sdk = win32.join(appData, "Android", "Sdk")
const cwd = "C:\\checkout"
const versionDir = win32.join(appData, "HolyAgent", "AndroidCLI", "1.1.16919734")
const cached = win32.join(versionDir, "android.exe")
const payload = "synthetic pinned bytes; never an executable"
const digest = Bun.CryptoHasher.hash("sha256", payload, "hex")

async function fixture(
  run: (testMachine: {
    readonly stage: (
      mode: "preview" | "apply",
      env?: Env,
      target?: string,
      workingDirectory?: string,
    ) => ReturnType<typeof result>
    readonly toDisk: (path: string) => string
    readonly seen: ReadonlyArray<{ readonly url: string; readonly init: RequestInit }>
    readonly redirect: (path: string) => void
  }) => Promise<void>,
  reply: (toDisk: (path: string) => string) => Promise<Response> = () =>
    Promise.resolve(
      new Response(payload, { headers: { "Content-Length": String(payload.length) } }),
    ),
) {
  const disk = await mkdtemp(join(tmpdir(), "holyagent-android-portable-"))
  const physical = (path: string) => {
    const canonical = win32.normalize(path)
    return canonical === shortProfile || canonical.startsWith(`${shortProfile}\\`)
      ? `${profile}${canonical.slice(shortProfile.length)}`
      : canonical
  }
  const toDisk = (path: string) => join(disk, physical(path).slice(3).split("\\").join("/"))
  const redirects = new Set<string>()
  try {
    await mkdir(toDisk(appData), { recursive: true })
    await mkdir(toDisk(cwd))
    const seen: Array<{ readonly url: string; readonly init: RequestInit }> = []
    const fs = FileSystem.of({
      ...nodeFileSystem,
      lstat: ((path: string) => lstat(toDisk(path))) as typeof nodeFileSystem.lstat,
      lstatSync: ((path: string) =>
        nodeFileSystem.lstatSync(toDisk(path))) as typeof nodeFileSystem.lstatSync,
      realpath: (async (path: string) => {
        await lstat(toDisk(path))
        return redirects.has(path) ? "D:\\elsewhere" : physical(path)
      }) as typeof nodeFileSystem.realpath,
      realpathSync: ((path: string) => {
        nodeFileSystem.lstatSync(toDisk(path))
        return redirects.has(path) ? "D:\\elsewhere" : physical(path)
      }) as typeof nodeFileSystem.realpathSync,
      mkdir: ((path: string) => mkdir(toDisk(path))) as typeof nodeFileSystem.mkdir,
      link: (source, target) => nodeFileSystem.link(toDisk(String(source)), toDisk(String(target))),
      open: (path, flags, mode) => nodeFileSystem.open(toDisk(String(path)), flags, mode),
      rm: (path, options) => rm(toDisk(String(path)), options),
    })
    const stage = (
      mode: "preview" | "apply",
      env: Env = {},
      target = sdk,
      workingDirectory = cwd,
    ) =>
      result(mode, env, fs, target, workingDirectory, (url, init) => {
        seen.push({ url, init })
        return reply(toDisk)
      })
    await run({
      stage,
      toDisk,
      seen,
      redirect: (path) => {
        redirects.add(path)
      },
    })
  } finally {
    await rm(disk, { recursive: true, force: true })
  }
}

const result = (
  mode: "preview" | "apply",
  env: Env,
  fs: typeof nodeFileSystem,
  target: string,
  workingDirectory: string,
  fetch: Parameters<typeof AndroidCliArtifact.of>[0]["fetch"],
) =>
  Effect.runPromise(
    stageWindowsAndroidCli(
      { USERPROFILE: profile, LOCALAPPDATA: appData, ...env },
      { cwd: workingDirectory, sdk: target, mode },
    ).pipe(
      Effect.provideService(FileSystem, fs),
      Effect.provideService(AndroidCliArtifact, { bytes: payload.length, digest, fetch }),
    ),
  )

test("Android CLI preview is read-only and opted-in staging is bounded, pinned and idempotent", async () => {
  await fixture(async ({ stage, seen, toDisk }) => {
    expect(await stage("preview")).toEqual({ status: "preview", path: cached })
    expect(seen).toHaveLength(0)
    expect(await readdir(toDisk(appData))).toEqual([])
    expect(await stage("apply")).toEqual({ status: "staged", path: cached })
    expect(seen).toHaveLength(1)
    expect(seen[0]).toMatchObject({
      url: "https://dl.google.com/android/cli/1.1.16919734/windows_x86_64/android.exe",
      init: { redirect: "error", credentials: "omit" },
    })
    expect(await Bun.file(toDisk(cached)).text()).toBe(payload)
    expect(await readdir(toDisk(versionDir))).toEqual(["android.exe"])
    expect(await stage("apply")).toEqual({ status: "cached", path: cached })
    expect(seen).toHaveLength(1)
    await expect(lstat(toDisk(sdk))).rejects.toMatchObject({ code: "ENOENT" })
  })
})

test("a local DOS short profile alias resolves within the same physical directory without following a redirect", async () => {
  await fixture(async ({ stage, seen, toDisk, redirect }) => {
    const shortLocal = win32.join(shortProfile, "AppData", "Local")
    const env = { USERPROFILE: shortProfile, LOCALAPPDATA: shortLocal }
    const shortSdk = win32.join(shortLocal, "Android", "Sdk")
    expect(await stage("preview", env, shortSdk)).toEqual({ status: "preview", path: cached })
    expect(await stage("preview", { USERPROFILE: shortProfile })).toEqual({
      status: "preview",
      path: cached,
    })
    expect(seen).toHaveLength(0)

    redirect(win32.join(shortProfile, "AppData"))
    expect(await stage("apply", env, shortSdk)).toMatchObject({
      status: "unavailable",
      reason: expect.stringContaining("unredirected"),
    })
    expect(seen).toHaveLength(0)
    expect(await readdir(toDisk(appData))).toEqual([])
  })
})

test("a checkout within LocalAppData cannot receive the staged executable", async () => {
  await fixture(async ({ stage, seen, toDisk }) => {
    const checkout = win32.join(appData, "HolyAgent")
    await mkdir(toDisk(win32.join(checkout, ".git")), { recursive: true })
    await writeFile(toDisk(win32.join(checkout, ".git", "HEAD")), "ref: refs/heads/dev")
    expect(await stage("apply", {}, sdk, checkout)).toMatchObject({
      status: "unavailable",
      reason: expect.stringContaining("overlaps"),
    })
    expect(seen).toHaveLength(0)
    expect(await readdir(toDisk(checkout))).toEqual([".git"])
  })
})

test("an explicitly chosen SDK and redirected or stale caches are left unchanged", async () => {
  await fixture(async ({ stage, seen, toDisk, redirect }) => {
    expect(await stage("apply", { ANDROID_HOME: sdk })).toMatchObject({ status: "unavailable" })
    expect(await stage("apply", { LOCALAPPDATA: "D:\\elsewhere" })).toMatchObject({
      status: "unavailable",
    })
    await mkdir(toDisk(versionDir), { recursive: true })
    await writeFile(toDisk(cached), "different existing contents")
    expect(await stage("apply")).toMatchObject({
      status: "unavailable",
      reason: expect.stringContaining("was kept"),
    })
    redirect(versionDir)
    expect(await stage("apply")).toMatchObject({
      status: "unavailable",
      reason: expect.stringContaining("unredirected"),
    })
    expect(seen).toHaveLength(0)
    expect(await Bun.file(toDisk(cached)).text()).toBe("different existing contents")
  })
})

test.each([
  ["HTTP failure", () => new Response(null, { status: 503 })],
  [
    "redirect",
    () => new Response(null, { status: 302, headers: { Location: "https://example.invalid" } }),
  ],
  [
    "wrong length header",
    () => new Response(payload, { headers: { "Content-Length": "99999999" } }),
  ],
  ["short transfer", () => new Response("short")],
  ["too many bytes", () => new Response(payload.repeat(2))],
  ["wrong SHA-256", () => new Response("x".repeat(payload.length))],
])("a portable Android download with %s writes nothing", async (_reason, response) => {
  await fixture(
    async ({ stage, seen, toDisk }) => {
      expect(await stage("apply")).toMatchObject({ status: "unavailable" })
      expect(seen).toHaveLength(1)
      expect(await readdir(toDisk(appData))).toEqual([])
    },
    () => Promise.resolve(response()),
  )
})

test("a previously absent SDK appearing during download is not touched", async () => {
  await fixture(
    async ({ stage, toDisk }) => {
      expect(await stage("apply")).toMatchObject({
        status: "unavailable",
        reason: expect.stringContaining("appeared"),
      })
      expect(await readdir(toDisk(appData))).toEqual(["Android"])
      expect(await Bun.file(join(toDisk(sdk), "already-here.txt")).text()).toBe("untouched")
    },
    async (toDisk) => {
      await mkdir(toDisk(sdk), { recursive: true })
      await writeFile(join(toDisk(sdk), "already-here.txt"), "untouched")
      return new Response(payload)
    },
  )
})

test("concurrent prepare runs never overwrite the final file and clean their staging files", async () => {
  await fixture(async ({ stage, toDisk }) => {
    const outcomes = await Promise.all([stage("apply"), stage("apply")])
    expect(outcomes.map(({ status }) => status).sort()).toEqual(["cached", "staged"])
    expect(await readdir(toDisk(versionDir))).toEqual(["android.exe"])
    expect(await Bun.file(toDisk(cached)).text()).toBe(payload)
  })
})
