import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"

/** The harnesses whose runs are recorded; the host variable of the CLI names one. */
export type Harness = "claude" | "pi"

/** The environment a folder is resolved from. */
type Env = Readonly<Record<string, string | undefined>>

const set = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === "" ? undefined : trimmed
}

/**
 * The harness a run belongs to: `pi` when the CLI host variable says so, else `claude`, which is
 * also the CLI's own default. Reads the variable by name so this file loads nothing else.
 */
export const harnessOf = (env: Env): Harness => (set(env.HOLYAGENT_HOST) === "pi" ? "pi" : "claude")

/**
 * The plugin's persistent data folder in Claude Code. A hook has `CLAUDE_PLUGIN_DATA`; the Bash of
 * the main thread has none, so an installed script finds its own: the plugin cache folder
 * `<claude>/plugins/cache/<marketplace>/<plugin>/<version>/scripts/<file>` keeps its data in
 * `<claude>/plugins/data/<plugin>-<marketplace>`, where the host puts `CLAUDE_PLUGIN_DATA`. A
 * script anywhere else (a checkout, a test) falls back to `<claude>/plugins/data/holyagent`. None
 * of these is the versioned install folder, which a plugin update replaces.
 */
const claudeData = (env: Env, script: string): string => {
  const given = set(env.CLAUDE_PLUGIN_DATA)
  if (given !== undefined && isAbsolute(given)) return given
  const cached =
    /^(?<claude>.*)[\\/]plugins[\\/]cache[\\/](?<marketplace>[^\\/]+)[\\/](?<plugin>[^\\/]+)[\\/][^\\/]+[\\/]scripts[\\/][^\\/]+$/.exec(
      script,
    )?.groups
  if (cached?.claude !== undefined)
    return join(
      cached.claude,
      "plugins",
      "data",
      `${cached.plugin}-${cached.marketplace}`.replaceAll(/[^A-Za-z0-9_-]/g, "-"),
    )
  const claude = set(env.CLAUDE_CONFIG_DIR) ?? join(set(env.HOME) ?? homedir(), ".claude")
  return join(claude, "plugins", "data", "holyagent")
}

/**
 * The folder of the telemetry repository for a harness: `telemetry` inside the plugin's persistent
 * data folder (see {@link claudeData}), and for Pi `holyagent/telemetry` in its agent folder
 * (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`). `script` is the running bundle.
 */
export const telemetryFolder = (harness: Harness, env: Env, script: string): string => {
  if (harness === "claude") return join(claudeData(env, script), "telemetry")
  const agent = set(env.PI_CODING_AGENT_DIR)
  return join(
    agent === undefined ? join(set(env.HOME) ?? homedir(), ".pi", "agent") : resolve(agent),
    "holyagent",
    "telemetry",
  )
}
