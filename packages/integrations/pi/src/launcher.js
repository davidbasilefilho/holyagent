import { spawn } from "node:child_process"
import { existsSync } from "node:fs"
import { constants, homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * The oldest Node that runs the bundles when no Bun is found: the runtime layer needs
 * `fs.globSync`, `path.matchesGlob`, `zlib.crc32` (22.5) and `module.stripTypeScriptTypes` (22.13).
 * The package's `engines` field says the same.
 */
export const NODE_FLOOR = [22, 13]

/** Whether a Node version (`process.versions.node` by default) is at or above {@link NODE_FLOOR}. */
export const nodeSupported = (version = process.versions.node) => {
  const [major = 0, minor = 0] = version.split(".").map(Number)
  const [wantMajor = 0, wantMinor = 0] = NODE_FLOOR
  return major > wantMajor || (major === wantMajor && minor >= wantMinor)
}

// The signals passed on to the bundle. Windows has none: its console tells every process itself, and
// a signal sent from here would end the bundle before it can clean up.
const SIGNALS = process.platform === "win32" ? [] : ["SIGINT", "SIGTERM", "SIGHUP"]

// Characters that no quoting makes safe for `cmd.exe` (it expands `%`, `^` and `!` inside quotes
// and ends a line at a control character), or that it reads as syntax in an unquoted word.
const CMD_UNSAFE = /["%^!&|<>()]|\p{Cc}/u

/**
 * The `bun.cmd` shim an npm global install of Bun leaves on a Windows `PATH`, which Node's `spawn`
 * does not find by the name `bun`; looked for as the Pi extension does: the first absolute folder
 * of `PATH` that holds one. Undefined elsewhere and when there is none.
 */
export const findBunShim = (
  env = process.env,
  platform = process.platform,
  exists = existsSync,
) => {
  if (platform !== "win32") return undefined
  const folders = (env.PATH ?? env.Path ?? "")
    .split(";")
    .map((folder) => folder.replace(/^"(.*)"$/, "$1"))
    .filter((folder) => /^(?:[a-zA-Z]:[\\/]|[\\/]{2})/.test(folder))
  return folders.map((folder) => join(folder, "bun.cmd")).find((candidate) => exists(candidate))
}

/**
 * Starts the CLI bundle with Bun, with package-owned configuration before Bun can load a project's
 * bunfig or .env: Bun on PATH (a `bun.cmd` shim included on Windows), else in its install folder.
 * With no Bun at all the bundle runs on the Node that runs this launcher, which reads no .env file
 * unless told to, with Node's notice of an experimental API it uses kept off the output; a Node
 * older than {@link NODE_FLOOR} is refused with a message instead of failing inside the bundle. A
 * signal that would end the launcher ends the bundle, which would otherwise run on without it.
 */
export const launch = (surface) => {
  const agent = surface === "agent"
  // A hook's payload comes on stdin; a model's open pipe must not hold any other command.
  const hook = process.argv[2] === "hook"
  const directory = fileURLToPath(new URL("./", import.meta.url))
  const script = join(directory, agent ? "holyagent-cli.js" : "holyagent-public.js")
  const args = [
    "--no-env-file",
    ...(agent ? [] : ["--no-install"]),
    `--config=${join(directory, "empty-bunfig.toml")}`,
    script,
    ...process.argv.slice(2),
  ]
  const nodeArgs = ["--disable-warning=ExperimentalWarning", script, ...process.argv.slice(2)]
  const name = process.platform === "win32" ? "bun.exe" : "bun"
  const fallback = join(process.env.BUN_INSTALL || join(homedir(), ".bun"), "bin", name)
  const shim = findBunShim()
  const shimLaunch =
    shim === undefined || [shim, ...args].some((word) => CMD_UNSAFE.test(word))
      ? undefined
      : {
          program: join(process.env.SystemRoot ?? "C:\\Windows", "System32", "cmd.exe"),
          argv: ["/d", "/s", "/c", "call", shim, ...args],
        }

  // Each way to run the bundle, in order; one that is not there (ENOENT) gives way to the next.
  const attempts = [
    { program: name, argv: args },
    ...(shimLaunch === undefined ? [] : [shimLaunch]),
    { program: fallback, argv: args },
    { program: process.execPath, argv: nodeArgs, node: true },
  ]

  const runtimeFailure = (reason) => {
    const hint =
      reason === undefined
        ? "Install Bun and reopen your terminal."
        : "Install Bun (https://bun.sh) or a newer Node, and reopen your terminal."
    if (agent)
      process.stdout.write(
        `error:\n  tag: RuntimeUnavailable\n  message: ${reason ?? "Could not run the HolyAgent runtime with Bun or Node"}\n  hint: ${hint}\n  code: 4\n`,
      )
    else process.stderr.write(`${reason ?? "Could not run Bun or Node"}. ${hint}\n`)
    process.exitCode = 4
  }

  const start = (index) => {
    const attempt = attempts[index]
    if (attempt === undefined) return runtimeFailure()
    if (attempt.node === true && !nodeSupported())
      return runtimeFailure(
        `Without Bun, HolyAgent needs Node ${NODE_FLOOR.join(".")} or later, and this is Node ${process.versions.node}`,
      )
    // Before the bundle starts: a signal that came between the two would end the launcher alone.
    let stopped
    const stop = (signal) => {
      stopped = signal
      child.kill(signal)
    }
    for (const signal of SIGNALS) process.on(signal, stop)
    const child = spawn(attempt.program, attempt.argv, {
      stdio: agent ? [hook ? "inherit" : "ignore", "pipe", "ignore"] : "inherit",
      windowsHide: agent,
    })
    let failed = false
    let wrote = false
    child.stdout?.once("data", () => {
      wrote = true
    })
    child.stdout?.pipe(process.stdout, { end: false })
    child.once("error", (error) => {
      failed = true
      for (const signal of SIGNALS) process.off(signal, stop)
      if (error.code === "ENOENT" && index + 1 < attempts.length) start(index + 1)
      else runtimeFailure()
    })
    child.once("close", (code) => {
      if (failed) return
      if (stopped !== undefined) process.exitCode = code ?? 128 + constants.signals[stopped]
      else if (code === null || (agent && !wrote)) runtimeFailure()
      else process.exitCode = code
    })
  }

  start(0)
}
