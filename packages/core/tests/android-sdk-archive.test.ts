import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, win32 } from "node:path"

import { Effect, Layer, Option } from "effect"

import { FileSystem, nodeFileSystem } from "../src/ports/filesystem.ts"
import {
  AndroidSdkArchivePin,
  importWindowsAndroidSdkArchive,
  WINDOWS_ANDROID_SDK_ARCHIVE,
} from "../src/setup/android-sdk-archive.ts"
import type { Env } from "../src/setup/environment.ts"
import { Shell } from "../src/setup/shell.ts"
import { WindowsSystemDirectory } from "../src/setup/windows-system.ts"
import {
  protectSyntheticAndroidSdkProfile,
  syntheticAndroidSdkZip as zip,
  syntheticAndroidSdkZipEntries as stock,
} from "./android-sdk-zip-fixture.ts"

const profile = "C:\\Users\\Fixture"
const local = win32.join(profile, "AppData", "Local")
const sdk = win32.join(local, "Android", "Sdk")
const cwd = "D:\\fixture-project"
const archive = win32.join(profile, "Downloads", WINDOWS_ANDROID_SDK_ARCHIVE)
const missing = () => Object.assign(new Error("fixture does not exist"), { code: "ENOENT" })

const fixture = (
  options: {
    readonly stdout?: string
    readonly exitCode?: number
    readonly redirectedLocal?: string
    readonly redirectedShell?: string
    readonly missingSystemAnchor?: boolean
    readonly aliases?: Readonly<Record<string, string>>
    readonly junction?: string
  } = {},
) => {
  const calls: Array<Parameters<(typeof Shell.Service)["run"]>> = []
  const shell = Layer.succeed(
    Shell,
    Shell.of({
      which: () => Effect.succeed(Option.none()),
      run: (...args) =>
        Effect.sync(() => {
          calls.push(args)
          return {
            stdout: options.stdout ?? "preview\r\n",
            stderr: "",
            exitCode: options.exitCode ?? 0,
          }
        }),
    }),
  )
  const fs = Layer.succeed(
    FileSystem,
    FileSystem.of({
      ...nodeFileSystem,
      lstatSync: ((path: string) => {
        if (path.endsWith(".git")) throw missing()
        if (path.endsWith(".exe")) return { isFile: () => true, isSymbolicLink: () => false }
        return { isDirectory: () => true, isSymbolicLink: () => path === options.junction }
      }) as unknown as typeof nodeFileSystem.lstatSync,
      realpathSync: ((path: string) =>
        options.aliases?.[path] ??
        (path === local
          ? (options.redirectedLocal ?? path)
          : path.endsWith(".exe")
            ? (options.redirectedShell ?? path)
            : path)) as typeof nodeFileSystem.realpathSync,
    }),
  )
  const run = (
    changes: Partial<Parameters<typeof importWindowsAndroidSdkArchive>[1]> = {},
    extraEnv: Env = {},
  ) =>
    Effect.runPromise(
      importWindowsAndroidSdkArchive(
        {
          USERPROFILE: profile,
          LOCALAPPDATA: local,
          SystemRoot: "D:\\Windows",
          PATH: "D:\\untrusted",
          FIXTURE_CREDENTIAL: "synthetic",
          ...extraEnv,
        },
        { cwd, sdk, archive, mode: "preview", platform: "win32", ...changes },
      ).pipe(
        Effect.provide(shell),
        Effect.provide(fs),
        Effect.provideService(
          WindowsSystemDirectory,
          options.missingSystemAnchor ? "unverified" : "C:\\Windows\\System32",
        ),
      ),
    )
  return { calls, run }
}

test("passes the exact Google pin and paths as data to isolated native PowerShell", async () => {
  const example = fixture()
  expect(await example.run()).toEqual({
    status: "preview",
    path: win32.join(sdk, "cmdline-tools", "latest"),
  })
  expect(example.calls).toHaveLength(1)
  const [binary, args, proc] = example.calls[0]!
  expect(binary).toBe("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
  expect(args.slice(0, -1)).toEqual(["-NoLogo", "-NoProfile", "-NonInteractive", "-EncodedCommand"])
  expect(args.at(-1)!.length).toBeLessThan(30000)
  expect(proc).toMatchObject({
    cwd: "C:\\Windows\\System32",
    replaceEnv: true,
    stdin: "closed",
    env: {
      HA_PROFILE: profile,
      HA_LOCAL: local,
      HA_ARCHIVE: archive,
      HA_MODE: "preview",
      HA_BYTES: "155655386",
      HA_SHA: "90ae805d20434428bffcb699c290860f19bb5f66a67e6b330067e3de801fb04a",
      PATH: "C:\\Windows\\System32",
    },
  })
  expect(proc.env).not.toHaveProperty("FIXTURE_CREDENTIAL")
  expect(args.some((arg) => arg.includes(archive))).toBe(false)
})

test("rejects unsafe destinations, pseudo-local archive paths and remote hosts before a child runs", async () => {
  const example = fixture()
  for (const options of [
    { sdk: "C:\\shared\\Android\\Sdk" },
    { archive: "\\\\nas\\downloads\\tools.zip" },
    { archive: "C:\\temp\\..\\private.zip" },
    { archive: "C:\\tools\\a.zip:remote.zip" },
    { archive: "C:\\tools\\abc.exe" },
    { platform: "linux" },
  ])
    expect((await example.run(options)).status).toBe("unavailable")
  expect((await example.run({}, { SSH_TTY: "fixture" })).status).toBe("unavailable")
  const unsupported = fixture({ missingSystemAnchor: true })
  expect((await unsupported.run()).status).toBe("unavailable")
  expect(unsupported.calls).toEqual([])
  expect(example.calls).toEqual([])
  for (const options of [
    { redirectedLocal: "C:\\somewhere" },
    { redirectedLocal: win32.join(profile, "AppData", "Redirected") },
    { redirectedShell: "C:\\someone\\other.exe" },
    { junction: win32.join(profile, "AppData") },
  ]) {
    const redirected = fixture(options)
    expect((await redirected.run()).status).toBe("unavailable")
    expect(redirected.calls).toEqual([])
  }
})

test("uses canonical profile and LocalAppData for verified DOS short-name aliases", async () => {
  const short = "C:\\Users\\RUNNER~1"
  const shares = win32.join(short, "AppData", "Local")
  const selected = win32.join(shares, "Android", "Sdk")
  const aliases = Object.fromEntries(
    ["", "AppData", "AppData\\Local"].map((path) => [
      win32.join(short, path),
      win32.join(profile, path),
    ]),
  )
  for (const USERPROFILE of [short, profile]) {
    const example = fixture({ aliases })
    expect(await example.run({ sdk: selected }, { USERPROFILE, LOCALAPPDATA: shares })).toEqual({
      status: "preview",
      path: win32.join(selected, "cmdline-tools", "latest"),
    })
    expect(example.calls[0]?.[2].env).toMatchObject({ HA_PROFILE: profile, HA_LOCAL: local })
  }
  const rejected = fixture({ aliases, junction: short })
  expect(
    await rejected.run({ sdk: selected }, { USERPROFILE: short, LOCALAPPDATA: shares }),
  ).toEqual({
    status: "unavailable",
    reason: "the default SDK path is redirected or not a plain local directory",
  })
  expect(rejected.calls).toEqual([])
})

test.each([
  ["target-redirected", "redirected or not a plain local directory"],
  ["target-containment", "outside the verified Windows user profile"],
  ["target-acl", "owner or access permissions could not be verified"],
  ["target-acl-read", "could not read the SDK directory access permissions"],
  ["target-acl-owner-read", "could not read the SDK directory owner"],
  ["target-acl-owner", "does not have a trusted owner"],
  ["target-acl-descriptor", "could not decode the SDK directory security descriptor"],
  ["target-acl-null-dacl", "has no discretionary access control list"],
  ["target-acl-ace-read", "could not read an SDK directory access rule"],
  ["target-acl-unsupported-ace", "has an unsupported access rule"],
  ["target-acl-untrusted-write", "grants write access to an untrusted identity"],
  ["target-pin", "could not be locked against replacement"],
  ["target-create", "private directory for the default SDK could not be created"],
])("gives a safe specific diagnostic for native %s", async (stdout, about) => {
  expect(await fixture({ stdout }).run()).toMatchObject({
    status: "unavailable",
    reason: expect.stringContaining(about),
  })
})

test("fails closed on a malformed native response and never echoes raw stderr", async () => {
  expect((await fixture({ stdout: "imported" }).run()).status).toBe("unavailable")
  expect((await fixture({ stdout: "imported", exitCode: 1 }).run({ mode: "apply" })).status).toBe(
    "unavailable",
  )
  expect(await fixture({ stdout: "target-exists" }).run({ mode: "apply" })).toEqual({
    status: "unavailable",
    reason: "the existing cmdline-tools/latest was kept unchanged",
  })
  expect(await fixture({ stdout: "imported" }).run({ mode: "apply" })).toEqual({
    status: "imported",
    path: win32.join(sdk, "cmdline-tools", "latest"),
  })
})

test.skipIf(process.platform !== "win32")(
  "native ZIP preview is read-only and apply extracts only verified content without clobbering",
  async () => {
    const home = await mkdtemp(join(tmpdir(), "holyagent-native-sdk-"))
    try {
      const appData = join(home, "AppData", "Local")
      const sdk = join(appData, "Android", "Sdk")
      const cwd = join(home, "workspace")
      const source = join(home, "tools.zip")
      const target = join(sdk, "cmdline-tools", "latest")
      const env = { USERPROFILE: home, LOCALAPPDATA: appData, SystemRoot: process.env.SystemRoot }
      await mkdir(appData, { recursive: true })
      await protectSyntheticAndroidSdkProfile(home, appData)
      await mkdir(cwd)
      const run = (mode: "preview" | "apply", pin: Uint8Array) =>
        Effect.runPromise(
          importWindowsAndroidSdkArchive(env, { cwd, sdk, archive: source, mode }).pipe(
            Effect.provide(Shell.live(env)),
            Effect.provideService(AndroidSdkArchivePin, {
              bytes: pin.length,
              sha256: Bun.CryptoHasher.hash("sha256", pin, "hex"),
            }),
          ),
        )
      const sample = zip(stock)
      await writeFile(source, sample)
      expect(await run("preview", sample)).toEqual({ status: "preview", path: target })
      expect(await Bun.file(join(target, "source.properties")).exists()).toBe(false)
      expect(
        await run("apply", zip([...stock, ["cmdline-tools/bin/anything", "other"]])),
      ).toMatchObject({
        status: "unavailable",
        reason: expect.stringContaining("pinned Windows download"),
      })
      for (const extra of [
        ["cmdline-tools/../../stowaway", "no"],
        ["cmdline-tools/bin/link", "escape", 0xa1ff0000],
        ["cmdline-tools/bin/SDKMANAGER.bat", "no"],
      ] as const) {
        const unsafe = zip([...stock, extra])
        await writeFile(source, unsafe)
        expect(await run("apply", unsafe)).toMatchObject({
          status: "unavailable",
          reason: expect.stringContaining("layout"),
        })
        expect(await Bun.file(join(target, "source.properties")).exists()).toBe(false)
      }
      await writeFile(source, sample)
      const outside = join(home, "untouched")
      await mkdir(outside)
      const unexpected = join(appData, "Android")
      await symlink(outside, unexpected, "junction")
      expect(await run("apply", sample)).toMatchObject({
        status: "unavailable",
        reason: expect.stringContaining("redirected"),
      })
      expect(
        await Bun.file(
          join(outside, "Sdk", "cmdline-tools", "latest", "source.properties"),
        ).exists(),
      ).toBe(false)
      await rm(unexpected)
      expect(await run("apply", sample)).toEqual({ status: "imported", path: target })
      expect(await Bun.file(join(target, "bin", "sdkmanager.bat")).text()).toBe(stock[2][1])
      await writeFile(join(target, "source.properties"), "existing content")
      expect(await run("apply", sample)).toMatchObject({
        status: "unavailable",
        reason: expect.stringContaining("kept unchanged"),
      })
      expect(await Bun.file(join(target, "source.properties")).text()).toBe("existing content")
    } finally {
      await rm(home, { recursive: true, force: true })
    }
  },
  75000,
)
