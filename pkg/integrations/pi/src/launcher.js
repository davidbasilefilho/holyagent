import { execFileSync, spawn } from "node:child_process"
import { existsSync, realpathSync } from "node:fs"
import { constants, homedir } from "node:os"
import { basename, delimiter, isAbsolute, join } from "node:path"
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

// The signals passed on to the bundle.
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"]

/**
 * Where the program in Blood of this very build is below the Claude Code folder, and the file that
 * says it was checked and runs here. The package's build puts them in; the source has none.
 */
const PROGRAM = undefined

/**
 * The program in Blood when it can answer this call: `setup claude` whose output is no colored
 * screen, on a machine where the Claude Code plugin has made that program ready.
 */
const readyProgram = () => {
  const words = process.argv.slice(2)
  const plain =
    !process.stdout.isTTY || words.includes("--no-tui") || words.includes("--non-interactive")
  if (PROGRAM === undefined || words[0] !== "setup" || words[1] !== "claude" || !plain) return
  if (process.env.HOLYAGENT_AOT?.trim().toLowerCase() === "off") return
  const folder = process.env.CLAUDE_CONFIG_DIR || join(process.env.HOME || homedir(), ".claude")
  const [program, approval] = PROGRAM.map((path) =>
    join(folder, path.replace("{system}", `${process.platform}-${process.arch}`)),
  )
  return existsSync(program) && existsSync(approval) ? program : undefined
}

/**
 * The Bun at a path. A shim of mise refuses to run in a folder whose `mise.toml` is not trusted, so
 * mise names the Bun it has outside every project; undefined when there is none.
 */
const bunAt = (path) => {
  if (!existsSync(path)) return
  const program = realpathSync(path)
  if (basename(program) !== "mise") return path
  try {
    return execFileSync(program, ["-C", "/", "which", "bun"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return
  }
}

/** The first Bun on `PATH`, else the one in its install folder. */
const findBun = () => {
  const folders = (process.env.PATH ?? "").split(delimiter).filter(isAbsolute)
  const own = join(process.env.BUN_INSTALL || join(homedir(), ".bun"), "bin")
  for (const folder of [...folders, own]) {
    const bun = bunAt(join(folder, "bun"))
    if (bun !== undefined) return bun
  }
}

/**
 * Starts the CLI bundle with Bun, with package-owned configuration before Bun can load a project's
 * bunfig or .env: Bun on PATH, else in its install folder. With no Bun at all the bundle runs on
 * the Node that runs this launcher, which reads no .env file unless told to, with Node's notice of
 * an experimental API it uses kept off the output; a Node older than {@link NODE_FLOOR} is refused
 * with a message instead of failing inside the bundle. A signal that would end the launcher ends
 * the bundle, which would otherwise run on without it. Where {@link readyProgram} has a program,
 * that one starts first and becomes the bundle on Bun for what it does not know.
 */
export const launch = (surface) => {
  const agent = surface === "agent"
  // A hook's payload comes on stdin; a model's open pipe must not hold any other command.
  const hook = process.argv[2] === "hook"
  // What a leased command prints is its own, and stderr also says why it waits.
  const leased = process.argv[2] === "lease" && process.argv[3] === "run"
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

  const native = agent ? undefined : readyProgram()
  const bun = findBun()

  // Each way to run the bundle, in order; one that is not there (ENOENT) gives way to the next.
  const attempts = [
    ...(native === undefined || bun === undefined
      ? []
      : [
          {
            program: native,
            argv: [
              "public",
              bun,
              ...args.slice(0, args.indexOf(script) + 1),
              "--",
              ...process.argv.slice(2),
            ],
          },
        ]),
    ...(bun === undefined ? [] : [{ program: bun, argv: args }]),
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
    const output = leased ? ["inherit", "inherit"] : ["pipe", "ignore"]
    const child = spawn(attempt.program, attempt.argv, {
      stdio: agent ? [hook ? "inherit" : "ignore", ...output] : "inherit",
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
      else if (code === null || (agent && !leased && !wrote)) runtimeFailure()
      else process.exitCode = code
    })
  }

  start(0)
}
