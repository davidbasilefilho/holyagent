// The one entry of the ahead-of-time build: every script of the plugin that has a launcher
// (`launch.ts`), in one file. The launcher passes the script's name, the path that was started, the
// flags of that Bun and the arguments, so what runs here sees the process its JavaScript would.
import { startedAs } from "@holyagent/core/platform/bun.ts"

import { PROBE } from "./aot.ts"

const [name = "", script = "", count = "0", ...rest] = process.argv.slice(2)
const flags = Number(count)
startedAs(script)
process.argv.splice(1, process.argv.length - 1, script, ...rest.slice(flags))
process.execArgv = rest.slice(0, flags)

// Imported only when named: an entry runs as it loads.
const ENTRIES: Readonly<Record<string, () => Promise<unknown>>> = {
  hook: () => import("../../../runtime/src/cli/hook-main.ts"),
  holyagent: () => import("../../../runtime/src/cli/main.ts"),
  "holyagent-cli": () => import("../../../runtime/src/cli/agent-main.ts"),
  "root-rules": () => import("../../../runtime/src/cli/root-rules-main.ts"),
  "workflow-hook": () => import("../../../runtime/src/cli/workflow-main.ts"),
}

if (name === PROBE) process.stdout.write(PROBE)
else await ENTRIES[name]?.()
