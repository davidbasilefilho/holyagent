import { accessSync, constants, readdirSync, statSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

/** The variables the search reads. */
type Env = Readonly<Record<string, string | undefined>>

/** The value of a variable; an empty one counts as unset. */
const variable = (env: Env, name: string): string | undefined => {
  const value = env[name]
  return value === "" ? undefined : value
}

// A folder a program is looked up in from anywhere. A relative `PATH` entry names a place below the
// working directory, where a project could plant a program, so it is never searched.
const isRooted = (folder: string): boolean => folder.startsWith("/")

/**
 * The folders the shell finds host programs in: the `PATH` of the call, then the places a program
 * of a developer's machine lives that a `PATH` set by a launcher (a desktop app, a service, a
 * minimal shell) may leave out: Bun's install folder, `~/.local/bin`, mise's shims, cargo's `bin`,
 * Homebrew and the system folders. A folder `PATH` already lists keeps its place. Folders that do
 * not exist are harmless: the scan skips them.
 */
export const hostSearchFolders = (env: Env): ReadonlyArray<string> => {
  const home = variable(env, "HOME")
  const under = (base: string | undefined, ...parts: ReadonlyArray<string>) =>
    base === undefined ? [] : [join(base, ...parts)]
  const extra = [
    ...under(variable(env, "BUN_INSTALL"), "bin"),
    ...under(home, ".bun", "bin"),
    ...under(home, ".local", "bin"),
    ...under(
      variable(env, "MISE_DATA_DIR") ??
        (home === undefined ? undefined : join(home, ".local", "share", "mise")),
      "shims",
    ),
    ...under(home, ".cargo", "bin"),
    "/opt/homebrew/bin",
    "/home/linuxbrew/.linuxbrew/bin",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ]
  // The extra folders come from variables (`HOME`, `BUN_INSTALL`, ...) that a call can set, so they
  // pass the same rooted test as `PATH`: a relative value must not name a folder below the project.
  return [...new Set([...pathFolders(env["PATH"]), ...extra.filter(isRooted)])]
}

/**
 * The rooted folders of a `PATH` value, as {@link hostSearchFolders} reads them from the call's
 * `PATH`: relative entries are left out.
 */
export const pathFolders = (value: string | undefined): ReadonlyArray<string> =>
  (value ?? "").split(":").filter(isRooted)

/** `PATH` for a host program: {@link hostSearchFolders} joined with `:`. */
export const hostPathValue = (env: Env): string => hostSearchFolders(env).join(":")

// A name the shell can register: no path separator, space or glob, and not a dotfile.
const COMMAND_NAME = /^[A-Za-z0-9_][A-Za-z0-9._+@-]*$/

const readNames = (folder: string): ReadonlyArray<string> =>
  Effect.runSync(
    Effect.try(() => readdirSync(folder)).pipe(Effect.orElseSucceed((): Array<string> => [])),
  )

/** Whether a path is a file the user may execute. */
export const isRunnable = (path: string): boolean =>
  Effect.runSync(
    Effect.try(() => {
      if (!statSync(path).isFile()) return false
      accessSync(path, constants.X_OK)
      return true
    }).pipe(Effect.orElseSucceed(() => false)),
  )

/**
 * The programs in some folders, by the name a person types: the first folder that has a name wins.
 * A program is a regular file the user may execute.
 */
export const scanHostPrograms = (
  folders: ReadonlyArray<string>,
): Effect.Effect<ReadonlyMap<string, string>> =>
  Effect.sync(() => {
    const found = new Map<string, string>()
    for (const folder of folders)
      for (const name of readNames(folder)) {
        if (!COMMAND_NAME.test(name) || found.has(name)) continue
        const path = join(folder, name)
        if (isRunnable(path)) found.set(name, path)
      }
    return found
  })
