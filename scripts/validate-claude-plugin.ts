import { readdirSync, readlinkSync } from "node:fs"
import { join } from "node:path"

import { $ } from "bun"

import { pluginFindings } from "./plugin-report.ts"

// The dedicated Linux validation step launches this smoke inside an isolated network namespace.
const hostNamespace = process.env["HOLYAGENT_HOST_NETNS"]
if (
  process.platform !== "linux" ||
  hostNamespace === undefined ||
  !/^net:\[\d+\]$/.test(hostNamespace) ||
  readlinkSync("/proc/self/ns/net") === hostNamespace
) {
  console.error("The plugin validator requires its dedicated offline Linux CI step.")
  process.exit(1)
}

const root = join(import.meta.dir, "..")
const claude = join(root, "node_modules", ".bin", "claude")
// Every built plugin is a sibling folder below dist, and the marketplace sits at the repository root.
const dist = join(root, "packages", "integrations", "claude", "dist")
const plugins = readdirSync(dist, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => join(dist, entry.name))
for (const directory of [...plugins, root]) {
  const result = await $`${claude} plugin validate --json ${directory}`.quiet().nothrow()
  const findings = pluginFindings(result.stdout.toString())
  if (result.exitCode !== 0 || findings.length > 0) {
    console.error(
      `Validation failed for ${directory}:\n${findings.join("\n")}\n${result.stderr.toString()}`,
    )
    process.exit(1)
  }
  console.log(`Validation passed for ${directory}`)
}
