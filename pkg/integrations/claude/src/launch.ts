// Starts a script of the plugin (LAUNCHED in aot.ts): from its ahead-of-time build when one is ready
// for this Bun, else from its JavaScript, `<name>.bundle.js` beside this file. It runs before every
// hook and command, so it loads no Effect, reads no file and never waits for a download.
// docs/maintain/aot-builds.md has the design.
import { existsSync } from "node:fs"
import { basename, dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

import { pluginData } from "../../../runtime/src/telemetry/plugin-data.ts"
import { approval, fitsBun } from "./aot-bun.ts"
import { AOT_VARIABLE, programFile } from "./aot.ts"

// The build puts the name of the plugin's own build here (see `aotScripts` in generate.ts).
declare const AOT_ID: string

const here = fileURLToPath(import.meta.url)
const name = basename(here, ".js")
const args = process.argv.slice(2)

const start = () => {
  // On Node there is no build to run. `setup` loads the setup screen from disk, which a compiled
  // program cannot, and the scheduled `telemetry` job runs only files it has checked the owner of.
  if (typeof Bun === "undefined" || args[0] === "setup" || args[0] === "telemetry") return
  if (process.env[AOT_VARIABLE]?.trim().toLowerCase() === "off") return
  // Bun reads its flags from here too, and a compiled program exits on some of them (`--preload`).
  // `--smol` alone works, and some shells of agents export it.
  if (!["", "--smol"].includes(process.env["BUN_OPTIONS"] ?? "")) return
  const data = pluginData(process.env, Bun.main)
  if (data === undefined) return
  const folder = join(data, "aot")
  // Once per session, in a process of its own that nothing waits for. With a build that is ready it
  // checks the content, which costs too much to do at a start.
  if (args[0] === "hook" && args[1] === "session-start")
    Bun.spawn({
      cmd: [process.execPath, ...process.execArgv, join(dirname(here), "aot-fetch.js"), folder],
      stdio: ["ignore", "ignore", "ignore"],
      detached: true,
    }).unref()
  if (!fitsBun(AOT_ID)) return
  const program = programFile(folder, AOT_ID)
  const approved = approval(program)
  if (approved === undefined || !existsSync(approved)) return
  const flags = process.execArgv
  const command = [
    "--aot-program-file",
    program,
    name,
    Bun.main,
    String(flags.length),
    ...flags,
    ...args,
  ]
  process.execve?.(process.execPath, [process.argv0, ...command], process.env)
}

try {
  start()
} catch {
  // Whatever stops the build from starting, the JavaScript answers.
}
// For `readyProgram` in the bundle, which cannot hold a name that is made from its own text.
Object.assign(globalThis, { AOT_ID })
await import(new URL(`./${name}.bundle.js`, import.meta.url).href)
