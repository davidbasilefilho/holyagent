import { spawn } from "node:child_process"
import { homedir } from "node:os"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

/**
 * Starts the CLI bundle with Bun, with package-owned configuration before Bun can load a project's
 * bunfig or .env: Bun on PATH, else in its install folder. With no Bun at all the bundle runs on
 * the Node that runs this launcher, which reads no .env file unless told to, with Node's notice of
 * an experimental API it uses kept off the output.
 */
export const launch = (surface) => {
  const agent = surface === "agent"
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

  const runtimeFailure = () => {
    if (agent)
      process.stdout.write(
        "error:\n  tag: RuntimeUnavailable\n  message: Could not run the HolyAgent runtime with Bun or Node\n  hint: Install Bun and reopen your terminal.\n  code: 4\n",
      )
    else process.stderr.write("Could not run Bun or Node. Install Bun and reopen your terminal.\n")
    process.exitCode = 4
  }

  const start = (program, argv = args) => {
    const child = spawn(program, argv, {
      stdio: agent ? ["ignore", "pipe", "ignore"] : "inherit",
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
      if (error.code === "ENOENT" && program === name) start(fallback)
      else if (error.code === "ENOENT" && program === fallback) start(process.execPath, nodeArgs)
      else runtimeFailure()
    })
    child.once("close", (code) => {
      if (failed) return
      if (code === null || (agent && !wrote)) runtimeFailure()
      else process.exitCode = code
    })
  }

  start(name)
}
