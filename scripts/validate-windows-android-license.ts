import { spawn } from "node:child_process"
import {
  copyFile,
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rm,
} from "node:fs/promises"
import { win32 } from "node:path"

import { cmdExeArguments } from "../packages/core/src/pi/bash/cmd.ts"

class ValidationFailure extends Error {}

function fail(message: string): never {
  throw new ValidationFailure(message)
}

const localPath = (path: string) => /^[a-z]:[\\/]/i.test(path) && !/["<>|?*%!^\p{Cc}]/u.test(path)
const inside = (parent: string, child: string) => {
  const relative = win32.relative(parent, child)
  return relative !== ".." && !relative.startsWith("..\\") && !win32.isAbsolute(relative)
}

const directory = async (path: string | undefined, label: string) => {
  if (path === undefined || !localPath(path)) return fail(`No local ${label} was supplied.`)
  const actual = await realpath(path)
  const entry = await lstat(actual)
  if (!localPath(actual) || !entry.isDirectory()) return fail(`Could not verify ${label}.`)
  return actual
}

const file = async (parent: string, subpath: string) => {
  const expected = win32.join(parent, subpath)
  const [path, entry] = await Promise.all([realpath(expected), lstat(expected)])
  if (!inside(parent, path) || !entry.isFile() || entry.size === 0)
    return fail(`Could not verify ${subpath} in the runner's installed toolchain.`)
  return path
}

const outputLimit = 256 * 1024
const runLicenseReview = (
  cmd: string,
  taskkill: string,
  args: ReadonlyArray<string>,
  cwd: string,
  env: NodeJS.ProcessEnv,
) =>
  new Promise<{ readonly code: number; readonly output: string }>((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] })
    const buffers: Buffer[] = []
    let bytes = 0
    let failed = false
    let timedOut = false
    const data = (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes <= outputLimit) buffers.push(chunk)
    }
    child.stdout.on("data", data)
    child.stderr.on("data", data)
    child.on("error", () => {
      failed = true
    })
    child.stdin.on("error", () => {})
    child.stdin.end()
    const timeout = setTimeout(() => {
      timedOut = true
      if (child.pid === undefined || child.exitCode !== null) return
      const killer = spawn(taskkill, ["/PID", String(child.pid), "/T", "/F"], {
        cwd,
        env,
        windowsHide: true,
        stdio: "ignore",
      })
      killer.on("error", () => {
        child.kill()
      })
      killer.on("close", (code) => {
        if (code !== 0 && child.exitCode === null) child.kill()
      })
    }, 90_000)
    // Wait for process exit and closed stdio before allowing cleanup of its directories.
    child.once("close", (code) => {
      clearTimeout(timeout)
      if (timedOut) reject(new ValidationFailure("SDK Manager license review timed out."))
      else if (failed || code === null)
        reject(new ValidationFailure("SDK Manager did not exit normally."))
      else if (bytes > outputLimit)
        reject(new ValidationFailure("SDK Manager license review output exceeded its bound."))
      else resolve({ code, output: Buffer.concat(buffers).toString("utf8") })
    })
  })

try {
  if (
    process.platform !== "win32" ||
    process.arch !== "x64" ||
    process.env["GITHUB_ACTIONS"] !== "true" ||
    process.env["RUNNER_OS"] !== "Windows" ||
    Bun.argv.length !== 2
  )
    fail("Run this isolated license probe only in the native x64 GitHub Actions Windows job.")

  const [runnerTemp, runnerSdk, java, windows] = await Promise.all([
    directory(process.env["RUNNER_TEMP"], "runner scratch directory"),
    directory(process.env["ANDROID_HOME"] ?? process.env["ANDROID_SDK_ROOT"], "runner Android SDK"),
    directory(process.env["JAVA_HOME"], "runner JAVA_HOME"),
    directory(process.env["SystemRoot"] ?? process.env["WINDIR"], "Windows system directory"),
  ])
  if (inside(runnerSdk, runnerTemp) || inside(java, runnerTemp) || inside(windows, runnerTemp))
    fail("The runner scratch directory is inside an installed toolchain.")

  const tools = await directory(
    win32.join(runnerSdk, "cmdline-tools", "latest"),
    "runner Android SDK Command-line Tools",
  )
  if (!inside(runnerSdk, tools)) fail("Android Command-line Tools resolve outside the runner SDK.")
  const [manager, metadata, cmd, taskkill] = await Promise.all([
    file(tools, "bin\\sdkmanager.bat"),
    file(tools, "source.properties"),
    file(windows, "System32\\cmd.exe"),
    file(windows, "System32\\taskkill.exe"),
    file(java, "bin\\java.exe"),
    file(tools, "lib\\sdkmanager-classpath.jar"),
  ])
  const properties = await readFile(metadata, "utf8")
  const revision = /^Pkg\.Revision\s*=\s*(\d+(?:\.\d+){0,3})\s*$/m.exec(properties)?.[1]
  if (
    revision === undefined ||
    !/^Pkg\.Desc\s*=\s*Android SDK Command-line Tools\s*$/im.test(properties)
  )
    fail("The runner's SDK Manager does not identify a Command-line Tools revision.")

  const scratch = await mkdtemp(win32.join(runnerTemp, "holyagent-sdk-license-"))
  try {
    const sdk = win32.join(scratch, "sdk")
    const home = win32.join(scratch, "profile")
    const preferences = win32.join(home, ".android")
    const temp = win32.join(scratch, "temp")
    const copiedTools = win32.join(scratch, "tool-source", "cmdline-tools", "latest")
    await Promise.all([
      mkdir(sdk),
      mkdir(preferences, { recursive: true }),
      mkdir(temp),
      mkdir(win32.join(copiedTools, "bin"), { recursive: true }),
    ])
    const copiedManager = win32.join(copiedTools, "bin", "sdkmanager.bat")
    // No license material or packages are copied from the runner SDK. Even if the vendor resolves
    // relative to its launcher instead of honoring --sdk_root, it finds only the scratch tool tree.
    await Promise.all([
      copyFile(manager, copiedManager),
      copyFile(metadata, win32.join(copiedTools, "source.properties")),
      cp(win32.join(tools, "lib"), win32.join(copiedTools, "lib"), {
        recursive: true,
        filter: async (path) => {
          const entry = await lstat(path)
          if (!entry.isDirectory() && !entry.isFile())
            fail("SDK Manager libraries contain a redirected or unsupported entry.")
          return true
        },
      }),
    ])
    const launch = cmdExeArguments(copiedManager, [`--sdk_root=${sdk}`, "--licenses"])
    if (!launch.ok) fail("The isolated SDK Manager path cannot be passed to cmd.exe safely.")
    const result = await runLicenseReview(cmd, taskkill, launch.args, scratch, {
      SystemRoot: windows,
      WINDIR: windows,
      ComSpec: cmd,
      Path: win32.join(windows, "System32"),
      HOME: home,
      USERPROFILE: home,
      APPDATA: home,
      LOCALAPPDATA: home,
      ANDROID_HOME: sdk,
      ANDROID_SDK_ROOT: sdk,
      ANDROID_USER_HOME: preferences,
      ANDROID_SDK_HOME: home,
      JAVA_HOME: java,
      JAVA_TOOL_OPTIONS: `-Duser.home="${home}" -Duser.language=en -Duser.country=US`,
      TEMP: temp,
      TMP: temp,
    })
    const entries = await readdir(sdk, { withFileTypes: true })
    const licenses = entries.find((entry) => entry.name.toLowerCase() === "licenses")
    if (
      entries.some((entry) => entry !== licenses) ||
      (licenses !== undefined &&
        (!licenses.isDirectory() || (await readdir(win32.join(sdk, licenses.name))).length > 0)) ||
      (await readdir(win32.join(scratch, "tool-source"))).some((name) => name !== "cmdline-tools")
    )
      fail("Closed stdin unexpectedly left SDK license or package entries in scratch.")
    if (
      !/\b[1-9]\d* of [1-9]\d* SDK package licenses? not accepted\b/i.test(result.output) ||
      !/review licenses that have not been accepted\s*\(y\/n\)\s*\?/i.test(result.output)
    )
      fail(`The vendor license review prompt was not observed (exit ${result.code}).`)
    console.log(
      `SDK Manager revision ${revision} --licenses displayed the unaccepted-license review prompt, exited at EOF (${result.code}), and left no license records or packages in the scratch SDK.`,
    )
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
} catch (error) {
  console.error(
    error instanceof ValidationFailure
      ? error.message
      : "The isolated SDK Manager check could not finish.",
  )
  process.exitCode = 1
}
