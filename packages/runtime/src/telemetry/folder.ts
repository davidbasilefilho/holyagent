import { existsSync, lstatSync, readdirSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, isAbsolute, join, resolve } from "node:path"

import { RECORDED_INTEGRATIONS } from "@holyagent/core/config/integrations.ts"
import { Effect } from "effect"

/** The harnesses whose runs are recorded; the host variable of the CLI names one. */
export type Harness = (typeof RECORDED_INTEGRATIONS)[number]

/** Every harness, each with a telemetry repository of its own. */
export const HARNESSES: ReadonlyArray<Harness> = RECORDED_INTEGRATIONS

/** The folder of the repository that holds the run records, below the telemetry folder. */
export const EVENTS_FOLDER = "events"

/** The name of Claude Code's default data folder, which no installed plugin's hooks record to. */
export const DEFAULT_CLAUDE_DATA = "holyagent"

/**
 * The name of the folder that makes a directory keep its own telemetry: a directory that holds a
 * folder of this name (not a link) has the runs whose working directory is inside it recorded
 * there, in the same layout as the account's repository (`events/<machine id>/<UTC day>.jsonl`),
 * and nowhere else (see {@link localTelemetryFolder}).
 */
export const LOCAL_TELEMETRY_FOLDER = ".holyagent-telemetry"

/** The environment a folder is resolved from. */
type Env = Readonly<Record<string, string | undefined>>

const set = (value: string | undefined): string | undefined => {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === "" ? undefined : trimmed
}

/**
 * The harness a run belongs to: `pi` or `codex` when the CLI host variable says so, else `claude`,
 * which is also the CLI's own default. Reads the variable by name so this file loads nothing else.
 */
export const harnessOf = (env: Env): Harness => {
  const host = set(env.HOLYAGENT_HOST)
  return host === "pi" || host === "codex" ? host : "claude"
}

const isFolder = (path: string): boolean =>
  Effect.runSync(
    Effect.try(() => lstatSync(path)).pipe(
      Effect.map((stat) => stat.isDirectory() && !stat.isSymbolicLink()),
      Effect.orElseSucceed(() => false),
    ),
  )

/**
 * The directory-scoped telemetry folder of a run, or undefined when no directory opted in. A
 * directory opts in by holding a {@link LOCAL_TELEMETRY_FOLDER}; the nearest one at or above the
 * working directory `cwd` wins, and so does the one above `CLAUDE_PROJECT_DIR` when `cwd` has none
 * (a hook runs where the agent has gone, and the project folder is where it started). It is the
 * folder that stands for the telemetry folder of {@link telemetryFolder}: the account's folders are
 * never looked for, written or synced. The walk is a few `lstat` calls per run and reads no file.
 */
export const localTelemetryFolder = (cwd: string, env: Env): string | undefined => {
  const project = set(env.CLAUDE_PROJECT_DIR)
  for (const start of [cwd, ...(project !== undefined && isAbsolute(project) ? [project] : [])]) {
    for (let directory = resolve(start); ; directory = dirname(directory)) {
      const folder = join(directory, LOCAL_TELEMETRY_FOLDER)
      if (isFolder(folder)) return folder
      if (dirname(directory) === directory) break
    }
  }
  return undefined
}

/**
 * The telemetry folder the hooks of an installed plugin already use, found from the plugin data
 * folders of Claude Code (`<claude>/plugins/data`), for a run that has neither `CLAUDE_PLUGIN_DATA`
 * nor a place in the plugin cache. The host names the data folder `<plugin>-<marketplace>`, so the
 * name is only known to start with `holyagent-`. A candidate counts when its `telemetry` folder
 * holds a repository or a push outcome (the folder that syncs, which ranks first) or a machine id;
 * of equal rank the first by name wins. Undefined when none holds any, so the caller falls back to
 * the default folder. Never writes.
 */
const hooksData = (claude: string): string | undefined => {
  const plugins = join(claude, "plugins", "data")
  const rank = (folder: string): number =>
    existsSync(join(folder, ".git")) || existsSync(join(folder, "push.json"))
      ? 2
      : existsSync(join(folder, "machine.json"))
        ? 1
        : 0
  const found = Effect.runSync(
    Effect.try(() => readdirSync(plugins)).pipe(
      Effect.orElseSucceed((): string[] => []),
      Effect.map(
        (names) =>
          names
            .filter((name) => name.startsWith("holyagent-"))
            .toSorted()
            .map((name) => join(plugins, name))
            .map((data) => ({ data, rank: rank(join(data, "telemetry")) }))
            .filter((candidate) => candidate.rank > 0)
            .toSorted((a, b) => b.rank - a.rank)[0],
      ),
    ),
  )
  return found?.data
}

/**
 * The plugin's persistent data folder in Claude Code. A hook has `CLAUDE_PLUGIN_DATA`; the Bash of
 * the main thread has none, so an installed script finds its own: the plugin cache folder
 * `<claude>/plugins/cache/<marketplace>/<plugin>/<version>/scripts/<file>` keeps its data in
 * `<claude>/plugins/data/<plugin>-<marketplace>`, where the host puts `CLAUDE_PLUGIN_DATA`. A
 * script anywhere else (a checkout, the public CLI) uses the folder of the installed plugin's hooks
 * when one holds telemetry (see {@link hooksData}), so that a CLI run and a hook run of one machine
 * land in the one repository that syncs, else falls back to `<claude>/plugins/data/holyagent`. None
 * of these is the versioned install folder, which a plugin update replaces.
 */
const claudeData = (env: Env, script: string, search = true): string => {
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
  return (
    (search ? hooksData(claude) : undefined) ?? join(claude, "plugins", "data", DEFAULT_CLAUDE_DATA)
  )
}

/**
 * The folder of the telemetry repository for a harness: `telemetry` inside the plugin's persistent
 * data folder (see {@link claudeData}), and for Pi and Codex `holyagent/telemetry` in the harness's
 * own folder: Pi's agent folder (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`) and the Codex home
 * (`CODEX_HOME`, else `~/.codex`). `script` is the running bundle.
 */
export const telemetryFolder = (harness: Harness, env: Env, script: string): string => {
  if (harness === "claude") return join(claudeData(env, script), "telemetry")
  return otherFolder(harness, env)
}

/**
 * The folder Claude Code's telemetry has without looking for the hooks' one (see
 * {@link hooksData}): `CLAUDE_PLUGIN_DATA`, else the default `plugins/data/holyagent`. A caller
 * that must not touch the hooks' repository, or that has no running script to place (the remote a
 * setup run keeps for the hooks to adopt, the first folder Pi and Codex look in for the machine
 * id), uses it.
 */
export const claudeDefaultFolder = (env: Env): string =>
  join(claudeData(env, "", false), "telemetry")

const otherFolder = (harness: "pi" | "codex", env: Env): string => {
  const home = set(env.HOME) ?? homedir()
  const given = set(harness === "codex" ? env.CODEX_HOME : env.PI_CODING_AGENT_DIR)
  const folder =
    given !== undefined
      ? resolve(given)
      : harness === "codex"
        ? join(home, ".codex")
        : join(home, ".pi", "agent")
  return join(folder, "holyagent", "telemetry")
}
