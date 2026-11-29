/** Minimal fake workspace files that match the expected Command-line Tools layout. */
export const syntheticAndroidSdkZipEntries = [
  ["cmdline-tools/source.properties", "Pkg.Revision=20.0\n"],
  ["cmdline-tools/bin/avdmanager.bat", "synthetic AVD helper, never run"],
  ["cmdline-tools/bin/sdkmanager.bat", "synthetic SDK helper, never run"],
  ["cmdline-tools/lib/sdkmanager-classpath.jar", "synthetic package data"],
] as const

/** Creates an in-memory stored ZIP for tests, without real SDK files or external dependencies. */
export const syntheticAndroidSdkZip = (
  entries: ReadonlyArray<
    readonly [name: string, text: string, attr?: number]
  > = syntheticAndroidSdkZipEntries,
) => {
  const locals: Buffer[] = []
  const central: Buffer[] = []
  let offset = 0
  let centralSize = 0
  for (const [name, text, attr] of entries) {
    const path = Buffer.from(name)
    const data = Buffer.from(text)
    const crc = Bun.hash.crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(path.length, 26)
    locals.push(local, path, data)
    const index = Buffer.alloc(46)
    index.writeUInt32LE(0x02014b50)
    index.writeUInt16LE(0x314, 4)
    index.writeUInt16LE(20, 6)
    index.writeUInt32LE(crc, 16)
    index.writeUInt32LE(data.length, 20)
    index.writeUInt32LE(data.length, 24)
    index.writeUInt16LE(path.length, 28)
    index.writeUInt32LE(attr ?? 0, 38)
    index.writeUInt32LE(offset, 42)
    central.push(index, path)
    offset += local.length + path.length + data.length
    centralSize += index.length + path.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralSize, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...central, end])
}
import { lstat, realpath } from "node:fs/promises"
import { tmpdir } from "node:os"
import { win32 } from "node:path"

import { Effect, Option } from "effect"

import { comparableToolPath, Shell } from "../src/setup/shell.ts"
import { windowsSystem32 } from "../src/setup/windows-system.ts"

const protectScript = String.raw`
$ErrorActionPreference = 'Stop'
try {
  $paths = @($env:HA_FIXTURE_PROFILE, $env:HA_FIXTURE_APPDATA, $env:HA_FIXTURE_LOCAL)
  foreach ($p in $paths) {
    $attrs = [int][IO.File]::GetAttributes($p)
    if (($attrs -band [int][IO.FileAttributes]::Directory) -eq 0 -or
        ($attrs -band [int][IO.FileAttributes]::ReparsePoint) -ne 0) { throw 'not a plain fixture directory' }
  }
  $sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
  foreach ($p in $paths) {
    $acl = [Security.AccessControl.DirectorySecurity]::new()
    $acl.SetOwner($sid)
    $acl.SetAccessRuleProtection($true, $false)
    foreach ($allowed in @($sid.Value, 'S-1-5-18', 'S-1-5-32-544')) {
      $rule = [Security.AccessControl.FileSystemAccessRule]::new(
        [Security.Principal.SecurityIdentifier]::new($allowed),
        [Security.AccessControl.FileSystemRights]::FullControl,
        ([Security.AccessControl.InheritanceFlags]::ContainerInherit -bor
         [Security.AccessControl.InheritanceFlags]::ObjectInherit),
        [Security.AccessControl.PropagationFlags]::None,
        [Security.AccessControl.AccessControlType]::Allow)
      $acl.AddAccessRule($rule)
    }
    [IO.Directory]::SetAccessControl($p, $acl)
  }
  [Console]::WriteLine('ok')
} catch {
  [Console]::WriteLine('fixture-acl-failed')
  exit 1
}
`

const comparable = (path: string) => comparableToolPath(win32, path).toLowerCase()
const same = (a: string, b: string) => comparable(a) === comparable(b)
const nativePath = (path: string) => /^[a-z]:\\[^:]+$/i.test(path) && !/["<>|?*\p{Cc}]/u.test(path)

/**
 * Give only the synthetic Windows test profile, AppData, and Local the exact private DACL the SDK
 * importer requires. Never accept the machine's profile or any other directory.
 */
export const protectSyntheticAndroidSdkProfile = async (profile: string, local: string) => {
  if (process.platform !== "win32" || !same(local, win32.join(profile, "AppData", "Local")))
    throw new Error("not a synthetic Windows Android SDK profile")
  const temp = comparableToolPath(win32, await realpath(tmpdir()))
  const parent = win32.dirname(profile)
  const root = /^holyagent-native-sdk-[a-z\d]+$/i.test(win32.basename(profile))
    ? profile
    : win32.basename(profile) === "home" &&
        /^holyagent-setup-tui-cli-[a-z\d]+$/i.test(win32.basename(parent))
      ? parent
      : undefined
  if (root === undefined) throw new Error("not a recognized Android SDK test scratch directory")
  const rootStat = await lstat(root)
  const physicalRoot = comparableToolPath(win32, await realpath(root))
  if (
    rootStat.isSymbolicLink() ||
    !rootStat.isDirectory() ||
    !same(physicalRoot, win32.join(temp, win32.basename(root))) ||
    !nativePath(physicalRoot)
  )
    throw new Error("not a private Android SDK test scratch directory")
  const plain = async (path: string, physical: string) => {
    const stat = await lstat(path)
    if (stat.isSymbolicLink() || !stat.isDirectory() || !same(await realpath(path), physical))
      throw new Error("the Android SDK test profile contains a redirected directory")
    return physical
  }
  const home = await plain(
    profile,
    root === profile ? physicalRoot : win32.join(physicalRoot, "home"),
  )
  const appData = await plain(win32.join(profile, "AppData"), win32.join(home, "AppData"))
  const localData = await plain(local, win32.join(appData, "Local"))
  const result = await Effect.runPromise(
    Effect.gen(function* () {
      const system32 = yield* windowsSystem32()
      if (system32 === undefined) return Option.none()
      const psHome = win32.join(system32, "WindowsPowerShell", "v1.0")
      const binary = win32.join(psHome, "powershell.exe")
      yield* Effect.promise(() => plainPowerShell(binary))
      const shell = yield* Shell
      return yield* shell
        .run(
          binary,
          [
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-EncodedCommand",
            Buffer.from(protectScript, "utf16le").toString("base64"),
          ],
          {
            cwd: system32,
            stdin: "closed",
            replaceEnv: true,
            env: {
              SystemRoot: win32.dirname(system32),
              WINDIR: win32.dirname(system32),
              PATH: system32,
              PSModulePath: win32.join(psHome, "Modules"),
              HA_FIXTURE_PROFILE: home,
              HA_FIXTURE_APPDATA: appData,
              HA_FIXTURE_LOCAL: localData,
            },
          },
        )
        .pipe(Effect.timeoutOption("20 seconds"))
    }).pipe(Effect.provide(Shell.live({}))),
  )
  if (Option.isNone(result) || result.value.exitCode !== 0 || result.value.stdout.trim() !== "ok")
    throw new Error("could not set the private ACL on the Android SDK test profile")
}

const plainPowerShell = async (path: string) => {
  const stat = await lstat(path)
  if (stat.isSymbolicLink() || !stat.isFile() || !same(await realpath(path), path))
    throw new Error("the native PowerShell test helper could not be verified")
}
