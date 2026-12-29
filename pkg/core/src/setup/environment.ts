import { homedir } from "node:os"
import { join } from "node:path"

/** An environment as a process holds it. */
export type Env = Readonly<Record<string, string | undefined>>

/** The first value that is set and not empty; an empty variable counts as unset. */
export const firstNonEmpty = (...values: ReadonlyArray<string | undefined>) =>
  values.find((value) => value !== undefined && value !== "")

/** Find an environment value by exact name. */
export const nativeEnvValue = (env: Env, key: string) => env[key]

/**
 * The environment without its unset entries, the form a child process takes. Names in `omit` are
 * dropped too.
 */
export const definedEnv = (
  env: Env,
  omit: ReadonlySet<string> = new Set(),
): Record<string, string> =>
  Object.fromEntries(
    Object.entries(env).filter(
      (entry): entry is [string, string] => entry[1] !== undefined && !omit.has(entry[0]),
    ),
  )

/** The current user's home directory: `HOME`, else the operating system's answer. */
export const homeDirectory = (env: Env, fallback: () => string = homedir): string =>
  firstNonEmpty(env.HOME) ?? fallback()

/** The current user's home directory from `HOME` or the operating system. */
export const nativeUserHome = (env: Env, fallback: () => string = homedir): string =>
  firstNonEmpty(env.HOME) ?? fallback()

/**
 * Whether the machine has a graphical session: `DISPLAY` or `WAYLAND_DISPLAY` set on Linux and the
 * other Unix systems; macOS has one unless it is reached some other way (a cloud session or CI,
 * which `detectForm` checks first).
 */
export const hasDisplay = (env: Env, platform: string = process.platform): boolean =>
  platform === "darwin" ||
  [env["DISPLAY"], env["WAYLAND_DISPLAY"]].some((value) => value !== undefined && value !== "")

/**
 * The folder of the user's Claude Code settings: `CLAUDE_CONFIG_DIR` when set, else `.claude` in
 * the home directory.
 */
export const claudeConfigDirectory = (env: Env, home: () => string = homedir): string =>
  firstNonEmpty(nativeEnvValue(env, "CLAUDE_CONFIG_DIR")) ??
  join(nativeUserHome(env, home), ".claude")

/** The Codex home: `CODEX_HOME` when set, else `.codex` in the home directory. */
export const codexHome = (env: Env): string =>
  firstNonEmpty(nativeEnvValue(env, "CODEX_HOME")) ?? join(nativeUserHome(env), ".codex")

/**
 * Where the current user's Claude Code and Context7 files live. The Claude Code folder is
 * `CLAUDE_CONFIG_DIR` when set, else `.claude` in the home directory
 * (https://code.claude.com/docs/en/env-vars).
 */
export const userFiles = (env: Env) => {
  const home = homeDirectory(env)
  const claudeDir = claudeConfigDirectory(env)
  return {
    claudeDir,
    /** The user settings, which Claude Code applies to every project. */
    settings: join(claudeDir, "settings.json"),
    ctx7Credentials: join(home, ".config", "context7", "credentials.json"),
  }
}
