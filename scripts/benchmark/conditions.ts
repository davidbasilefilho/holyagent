import { realpathSync } from "node:fs"
import { dirname } from "node:path"

import type { Condition, Loaded } from "./schema.ts"

/**
 * What a condition loads into its session: the plugin folders passed with `--plugin-dir` and
 * nothing else. The maintainer's own settings are never edited: the session is started with flags
 * that leave their user-level plugins, skills, hooks and agents out, and the flags carry the
 * condition's own instructions.
 */
export interface ConditionSetup {
  readonly condition: Condition
  readonly pluginDirs: ReadonlyArray<string>
}

/** The setup of the HolyAgent condition: the plugin built at the named commit, and nothing else. */
export const holyagentSetup = (pluginDir: string): ConditionSetup => ({
  condition: "holyagent",
  pluginDirs: [pluginDir],
})

/** The setup of the baseline condition: Anthropic's frontend-design skill, and no HolyAgent. */
export const baselineSetup = (frontendDesignDir: string): ConditionSetup => ({
  condition: "baseline",
  pluginDirs: [frontendDesignDir],
})

/** How a session is started, apart from its condition. */
export interface SessionOptions {
  readonly model: string
  /** The effort level; undefined leaves `--effort` out. */
  readonly effort: string | undefined
  /** The run's own settings file ({@link sandboxSettings}), kept outside the workspace. */
  readonly settingsFile: string
  /** Ends the session after this many turns (`--max-turns`); undefined sets no limit. */
  readonly maxTurns?: number | undefined
}

/**
 * The arguments of the unattended `claude -p` session of a run. The prompt comes in on stdin.
 *
 * - `--setting-sources project,local` leaves out the `user` source, where the maintainer's own
 *   plugins, skills, hooks, agents and memory file live; the condition's `--plugin-dir` folders and
 *   the run's own settings file are what is loaded.
 * - `--settings` names that file ({@link sandboxSettings}). It sits in the run's folder, outside the
 *   workspace, because Claude Code ignores the allow rules of an untrusted workspace's own
 *   `.claude/settings.json` (so Edit and Write would be denied in `dontAsk`) and, under
 *   `blockReadsOutsideWorkingDirectories`, its `allowRead` entries too. A flag file counts for
 *   both, and the agent cannot edit it, since writes outside the workspace are refused.
 * - `--strict-mcp-config` ignores every MCP server that is not named on this command line.
 * - The login is the maintainer's own: `--bare` is never used, as it would stop reading it.
 * - `dontAsk` is the unattended permission mode that stays inside the sandbox: a call that would
 *   prompt is denied, a sandboxed Bash command is auto-allowed by the run's settings, and nothing
 *   skips the checks. `bypassPermissions` is never used.
 */
export const claudeArguments = (setup: ConditionSetup, options: SessionOptions) => [
  "-p",
  "--output-format",
  "stream-json",
  "--verbose",
  "--model",
  options.model,
  ...(options.effort === undefined ? [] : ["--effort", options.effort]),
  ...(options.maxTurns === undefined ? [] : ["--max-turns", String(options.maxTurns)]),
  "--permission-mode",
  "dontAsk",
  "--setting-sources",
  "project,local",
  "--strict-mcp-config",
  "--no-session-persistence",
  "--settings",
  options.settingsFile,
  ...setup.pluginDirs.flatMap((dir) => ["--plugin-dir", dir]),
]

/** The hosts a sandboxed command may reach: the package registry the install and `bun add` use. */
export const ALLOWED_DOMAINS: ReadonlyArray<string> = ["registry.npmjs.org"]

/**
 * Credential files a sandboxed command may not read. The registry is reachable, so a token read
 * from one of these (an npm token above all) could leave the machine through it; nothing in a run
 * needs them, since the install reads public packages and the session uses the login outside the
 * sandbox.
 */
export const CREDENTIAL_FILES: ReadonlyArray<string> = [
  "~/.npmrc",
  "~/.config/gh",
  "~/.git-credentials",
  "~/.ssh",
  "~/.claude.json",
  "~/.claude/.credentials.json",
]

/**
 * The directories that hold the binaries a session runs (`bun`, `node`), resolved through their
 * symlinks. Under `blockReadsOutsideWorkingDirectories` a sandboxed command cannot read the home
 * folder, where Bun and version managers usually install, so these directories are opened for
 * reading and nothing else of the home folder is. A name that is not on the PATH is left out.
 */
export const toolchainDirectories = (
  names: ReadonlyArray<string> = ["bun", "node"],
  which: (name: string) => string | null = Bun.which,
  realpath: (path: string) => string = realpathSync,
): Array<string> => [
  ...new Set(
    names.flatMap((name) => {
      const found = which(name)
      return found === null ? [] : [dirname(realpath(found))]
    }),
  ),
]

/**
 * The settings of one run, written fresh into the run's folder and passed with `--settings`, so the
 * maintainer's own settings are never touched. They confine the session to its run:
 *
 * - Claude Code's Bash sandbox is on and required (`failIfUnavailable`), with no unsandboxed retry
 *   (`allowUnsandboxedCommands: false`) and no excluded command. Sandboxed commands write only to
 *   the workspace, the temporary folder and `cacheDirectory` (the install cache the round's runs
 *   share), and reach only {@link ALLOWED_DOMAINS}; other hosts are refused in `dontAsk` mode. They
 *   cannot read {@link CREDENTIAL_FILES}, nor the home folder apart from `readableDirs`: the
 *   toolchain ({@link toolchainDirectories}) and the condition's plugin folders, whose scripts a
 *   condition runs (HolyAgent's CLI lives in its plugin), so both conditions keep their own tools.
 * - The file tools (Edit and Write) sit outside the sandbox, so permission rules confine them: they
 *   are allowed in the working directory only, refused outside it, and refused on `.claude`. Reads
 *   outside the working directory are refused as well, and the web tools are denied.
 * - `dontAsk` with `autoAllowBashIfSandboxed` lets the session run unattended with no prompt.
 */
export const sandboxSettings = (cacheDirectory: string, readableDirs: ReadonlyArray<string>) => ({
  sandbox: {
    enabled: true,
    failIfUnavailable: true,
    autoAllowBashIfSandboxed: true,
    allowUnsandboxedCommands: false,
    excludedCommands: [] as Array<string>,
    filesystem: { allowWrite: [cacheDirectory], allowRead: [...readableDirs] },
    credentials: { files: CREDENTIAL_FILES.map((path) => ({ path, mode: "deny" as const })) },
    network: { allowedDomains: [...ALLOWED_DOMAINS] },
  },
  permissions: {
    defaultMode: "dontAsk",
    allow: ["Edit(*)", "Write(*)"],
    deny: ["WebFetch", "WebSearch", "Edit(/.claude/**)"],
    blockReadsOutsideWorkingDirectories: true,
    blockWritesOutsideWorkingDirectories: true,
  },
})

/**
 * The text of a session's settings file: {@link sandboxSettings} for the run's install cache and the
 * folders its commands may read (the toolchain's and the condition's own plugin folders).
 */
export const sessionSettingsText = (
  cacheDirectory: string,
  toolchainDirs: ReadonlyArray<string>,
  setup: ConditionSetup,
) =>
  `${JSON.stringify(sandboxSettings(cacheDirectory, [...toolchainDirs, ...setup.pluginDirs]), undefined, 2)}\n`

/**
 * What a session's environment adds to the maintainer's own: the install cache moves into the run
 * (the sandbox keeps writes out of the home folder), the framework telemetry stays off, and print
 * mode waits for background subagents instead of stopping them ten minutes after the main turn
 * ends, so a session that delegates its visions to background agents still finishes them (the run's
 * timeout bounds the wait).
 */
export const sessionExtras = (cacheDirectory: string): Record<string, string> => ({
  BUN_INSTALL_CACHE_DIR: cacheDirectory,
  NEXT_TELEMETRY_DISABLED: "1",
  CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: "0",
})

/** Variables that would replace the maintainer's login with a key, or change how a session loads. */
const DROPPED = [
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "CLAUDE_CODE_SIMPLE",
  "CLAUDE_CODE_SAFE_MODE",
]

/**
 * The environment of a session: the maintainer's own, so the session finds the login where Claude
 * Code keeps it, without the variables of {@link DROPPED}. The token itself is never read here.
 */
export const sessionEnvironment = (env: Readonly<Record<string, string | undefined>>) =>
  Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && !DROPPED.includes(entry[0]),
    ),
  )

const names = (loaded: Loaded) => [...loaded.skills, ...loaded.plugins, ...loaded.agents]

/**
 * The ways a session's reported start breaks its condition's isolation; empty when it holds. A
 * baseline loads Anthropic's frontend-design skill and nothing of HolyAgent. A HolyAgent run loads
 * the HolyAgent plugin and no frontend-design skill. A session that reported nothing proves
 * nothing, so it counts as a break.
 */
export const isolationViolations = (
  condition: Condition,
  loaded: Loaded | undefined,
): Array<string> => {
  if (loaded === undefined)
    return ["the session reported no start event, so its isolation is unproven"]
  const all = names(loaded)
  const matching = (pattern: RegExp) => all.filter((name) => pattern.test(name))
  const found: Array<string> = []
  if (condition === "baseline") {
    for (const name of matching(/holyagent/i)) found.push(`the baseline loaded ${name}`)
    if (!loaded.skills.concat(loaded.plugins).some((name) => /frontend-design/i.test(name)))
      found.push("the baseline did not load the frontend-design skill")
  } else {
    for (const name of matching(/frontend-design/i)) found.push(`the HolyAgent run loaded ${name}`)
    if (!loaded.plugins.some((name) => /holyagent/i.test(name)))
      found.push("the HolyAgent run did not load the HolyAgent plugin")
  }
  return found
}
