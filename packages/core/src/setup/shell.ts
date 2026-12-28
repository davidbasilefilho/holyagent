import { constants, realpathSync } from "node:fs"
import { delimiter, dirname, isAbsolute, join, posix, win32 } from "node:path"
import { fileURLToPath } from "node:url"

import { Context, Effect, Layer, Option } from "effect"

import { cmdExeArguments, isBatchFile } from "../pi/bash/cmd.ts"
import { startedScript } from "../platform/bun.ts"
import { nodeFileSystem } from "../ports/filesystem.ts"
import { spawn } from "../state/process.ts"
import { definedEnv, type Env, homeDirectory } from "./environment.ts"

const whichInDirectory = (
  fs: typeof nodeFileSystem,
  command: string,
  directory: string,
): string | null => {
  const names =
    process.platform === "win32" && !/\.[^\\/]+$/.test(command)
      ? [".exe", ".cmd", ".bat", ""].map((suffix) => `${command}${suffix}`)
      : [command]
  for (const name of names) {
    const candidate = join(directory || ".", name)
    try {
      fs.accessSync(candidate, process.platform === "win32" ? constants.F_OK : constants.X_OK)
      if (fs.statSync(candidate).isFile()) return candidate
    } catch {
      /* try the next candidate */
    }
  }
  return null
}

/** Searches an explicit PATH using the given filesystem. */
export const whichWith = (
  fs: typeof nodeFileSystem,
  command: string,
  options: { readonly PATH: string },
): string | null => {
  for (const directory of options.PATH.split(delimiter)) {
    const found = whichInDirectory(fs, command, directory)
    if (found !== null) return found
  }
  return null
}
const which = (command: string, options: { readonly PATH: string }) =>
  whichWith(nodeFileSystem, command, options)

/** The outcome of a finished command; a command that cannot start has exit code 127. */
export interface ShellResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
  /** The signal that ended the command, when one did; its exit code is then -1. */
  readonly signal?: NodeJS.Signals
  /** Present when the run's `maxOutputBytes` cut some output off. */
  readonly truncated?: true
}

/**
 * The name the search path has in an environment. Windows keeps it as `Path` and matches names
 * without regard to case, so `insensitive` finds it however it is spelled (an exact `PATH` wins);
 * elsewhere names are exact. A missing variable is `PATH`.
 */
export const pathKey = (env: Env, insensitive: boolean = process.platform === "win32"): string => {
  if (!insensitive || env.PATH !== undefined) return "PATH"
  return Object.keys(env).find((name) => name.toUpperCase() === "PATH") ?? "PATH"
}

/**
 * The search path with Bun's global bin directory appended: the variable's name, so a Windows
 * `Path` is extended in place instead of gaining a second `PATH`, and its value. The directory is
 * `$BUN_INSTALL/bin`, else `bin` in `.bun` of the home directory, joined with the platform's
 * separator, and the entries are joined with its list delimiter (`;` on Windows).
 */
export const pathWithBunBin = (
  env: Env,
  options: {
    readonly home: string
    readonly bunInstall?: string | undefined
    readonly delimiter?: string
    readonly insensitive?: boolean
  },
): { readonly key: string; readonly value: string; readonly bunBin: string } => {
  const key = pathKey(env, options.insensitive)
  const root = options.bunInstall ? options.bunInstall : join(options.home, ".bun")
  const bunBin = join(root, "bin")
  return { key, value: `${env[key] ?? ""}${options.delimiter ?? delimiter}${bunBin}`, bunBin }
}

/** Prepare a child environment, giving the verified search path precedence over all PATH aliases. */
export const shellRunEnvironment = (
  env: Env,
  child: Env | undefined,
  path: { readonly key: string; readonly value: string },
  searchPath: string | undefined,
) => {
  const merged = { ...env, ...child }
  const omit =
    searchPath !== undefined && process.platform === "win32"
      ? new Set(Object.keys(merged).filter((name) => name.toUpperCase() === "PATH"))
      : undefined
  return { ...definedEnv(merged, omit), [path.key]: searchPath ?? path.value }
}

/**
 * How a lookup trusts PATH for a program that runs with arguments the model controls: only absolute
 * entries count, so a relative or empty entry (`.`, `bin`, `::`) cannot make a repository's own
 * program the answer; nothing inside the working directory is found; and on Windows only an `.exe`
 * is, since a `.cmd` or `.bat` shim would hand those arguments to `cmd.exe`.
 */
export interface StrictLookup {
  /** The working directory of the call. */
  readonly cwd: string
  /** Also exclude enclosing checkouts, on both the lexical and resolved working paths. */
  readonly excludeCheckout?: boolean
  /** Refuse programs found in another checkout too, such as an unrelated git bin on PATH. */
  readonly excludeIndependentCheckouts?: boolean
  /** The platform whose path rules apply; the running one when absent. For tests. */
  readonly platform?: NodeJS.Platform
  /** The lookup in a search path; the Node host lookup when absent. For tests. */
  readonly which?: (command: string, options: { readonly PATH: string }) => string | null
}

/** What a lookup of a command can ask for beyond the search path of the environment. */
export interface WhichOptions {
  /** Also search Bun's global bin directory. */
  readonly includeBunBin?: boolean
  /** Check one literal absolute directory instead of searching PATH. */
  readonly directory?: string
  /** Trust only what {@link StrictLookup} allows. */
  readonly strict?: StrictLookup
}

/** Compare Win32 filesystem aliases without treating a device namespace as an ordinary drive. */
export const comparableToolPath = (api: typeof posix, path: string): string => {
  if (api !== win32) return path
  if (/^\\\\\?\\[a-z]:\\/i.test(path)) return win32.normalize(path.slice(4))
  if (/^\\\\\?\\UNC\\[^\\]+\\[^\\]+(?:\\|$)/i.test(path))
    return win32.normalize(`\\\\${path.slice(8)}`)
  return win32.normalize(path)
}

/** Whether `path` is `parent` or below it, by the path rules of `api`. */
const isInside = (api: typeof posix, parent: string, path: string): boolean => {
  const relative = api.relative(comparableToolPath(api, parent), comparableToolPath(api, path))
  return (
    relative === "" ||
    (relative !== ".." && !relative.startsWith(`..${api.sep}`) && !api.isAbsolute(relative))
  )
}

/** A marker cuts off executable trust, never grants it. Do not follow a .git file or link. */
const checkoutAncestors = (
  api: typeof posix,
  cwd: string,
  fs: Pick<typeof nodeFileSystem, "lstatSync">,
): ReadonlyArray<string> => {
  const roots: Array<string> = []
  for (let dir = cwd; ; dir = api.dirname(dir)) {
    try {
      const path = api.join(dir, ".git")
      const marker = fs.lstatSync(path)
      if (marker.isDirectory()) {
        // An empty .git directory (including a sandbox placeholder) is not a checkout.
        const head = fs.lstatSync(api.join(path, "HEAD"))
        if (head.isFile() || head.isSymbolicLink()) roots.push(dir)
      } else if ((marker.isFile() && marker.size > 0) || marker.isSymbolicLink()) {
        roots.push(dir)
      }
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error
    }
    if (api.dirname(dir) === dir) return roots
  }
}

/** A launcher may enter an independent checkout via PATH or a link even when cwd is outside it. */
export const isOutsideToolCheckouts = (api: typeof posix, paths: ReadonlyArray<string>) => {
  try {
    return paths.every(
      (path) =>
        checkoutAncestors(api, comparableToolPath(api, api.dirname(path)), nodeFileSystem)
          .length === 0,
    )
  } catch {
    return false
  }
}

/** Bound trusted executables away from a workspace, even when lookup starts below it or via a link. */
export const toolPathExclusions = (
  api: typeof posix,
  cwd: string,
  options: { readonly includeCheckout?: boolean; readonly home?: string } = {},
  fs: Pick<typeof nodeFileSystem, "lstatSync" | "realpathSync"> = nodeFileSystem,
): ReadonlyArray<string> | undefined => {
  if (!api.isAbsolute(cwd)) return undefined
  try {
    const lexical = comparableToolPath(api, cwd)
    const physical = comparableToolPath(api, fs.realpathSync(cwd))
    const roots = new Set([lexical, physical])
    // Launching at HOME does not make it a project. A detected checkout at HOME still is one.
    if (options.home !== undefined) {
      const home = comparableToolPath(api, options.home)
      const physicalHome = comparableToolPath(api, fs.realpathSync(options.home))
      for (const root of roots) {
        if (api.relative(home, root) === "" || api.relative(physicalHome, root) === "")
          roots.delete(root)
      }
    }
    if (options.includeCheckout) {
      for (const root of [
        ...checkoutAncestors(api, lexical, fs),
        ...checkoutAncestors(api, physical, fs),
      ]) {
        roots.add(root)
        roots.add(comparableToolPath(api, fs.realpathSync(root)))
      }
    }
    return [...roots]
  } catch {
    return undefined
  }
}

const strictWhich = (
  command: string,
  path: string,
  strict: StrictLookup,
  lookup = which,
): string | null => {
  const windows = (strict.platform ?? process.platform) === "win32"
  const api = windows ? win32 : posix
  if (!api.isAbsolute(strict.cwd)) return null
  // Injected lookups model non-native paths. Real lookups also exclude resolved locations.
  const excluded =
    strict.which === undefined
      ? toolPathExclusions(api, strict.cwd, { includeCheckout: strict.excludeCheckout === true })
      : [strict.cwd]
  if (excluded === undefined) return null
  const excludedPath = (candidate: string) =>
    excluded.some((root) => isInside(api, root, candidate))
  const trusted = path
    .split(windows ? ";" : ":")
    .filter((entry) => api.isAbsolute(entry) && !excludedPath(entry))
  if (trusted.length === 0) return null
  const acceptable = (found: string | null): found is string => {
    if (found === null || !api.isAbsolute(found) || excludedPath(found)) return false
    if (windows && !found.toLowerCase().endsWith(".exe")) return false
    if (strict.which === undefined) {
      try {
        const physical = realpathSync(found)
        if (
          excludedPath(physical) ||
          (strict.excludeIndependentCheckouts && !isOutsideToolCheckouts(api, [found, physical]))
        )
          return false
      } catch {
        return false
      }
    }
    return true
  }
  if (strict.which !== undefined) {
    const found = strict.which(command, { PATH: trusted.join(windows ? ";" : ":") })
    return acceptable(found) ? found : null
  }
  for (const directory of trusted) {
    const found = lookup(command, { PATH: directory })
    if (acceptable(found)) return found
  }
  return null
}

/**
 * Finds a command on the search path of an environment, plus Bun's global bin directory when
 * `includeBunBin` is set, and with `strict` only where {@link StrictLookup} trusts. A lookup only:
 * nothing is spawned.
 */
export const findCommand = (
  env: Env,
  command: string,
  options?: WhichOptions,
  lookup: (command: string, options: { readonly PATH: string }) => string | null = which,
): Option.Option<string> => {
  const bunBin = pathWithBunBin(
    { ...env },
    { home: homeDirectory(env), bunInstall: env.BUN_INSTALL },
  )
  const path = options?.includeBunBin ? bunBin.value : (env[bunBin.key] ?? "")
  return Option.fromNullishOr(
    options?.directory !== undefined
      ? isAbsolute(options.directory)
        ? whichInDirectory(nodeFileSystem, command, options.directory)
        : null
      : options?.strict === undefined
        ? lookup(command, { PATH: path })
        : strictWhich(command, path, options.strict, lookup),
  )
}

/**
 * The empty Bun config the plugin ships beside the CLI script (`scripts/empty-bunfig.toml`), found
 * in the folder of the running bundle. `bun add -g` takes it as `--config`, so no bunfig.toml of a
 * project can change an install.
 */
export const EMPTY_BUNFIG: string = join(
  dirname(startedScript() ?? fileURLToPath(import.meta.url)),
  "empty-bunfig.toml",
)

/**
 * The external commands setup drives (`bun`, `claude`, `ctx7`). Commands see Bun's global bin
 * directory on PATH, because a `bun add -g` in the same run puts new commands there.
 */
export class Shell extends Context.Service<
  Shell,
  {
    /** Finds a command on PATH, plus Bun's global bin directory when `includeBunBin` is set. */
    readonly which: (
      command: string,
      options?: WhichOptions,
    ) => Effect.Effect<Option.Option<string>>
    /**
     * Runs a command to completion without a terminal; stdout and stderr are captured. The command
     * runs in `cwd`. Setup passes the home directory for global work, because the process directory
     * is the user's project, whose .npmrc, bunfig.toml and .env must not steer an install. The one
     * exception is the project-scope `pi install -l`, which runs in the project directory on
     * purpose: Pi reads that project's .npmrc and .pi/settings.json there, so it is run only for a
     * project the user chose and trusts.
     */
    readonly run: (
      command: string,
      args: ReadonlyArray<string>,
      options: {
        readonly cwd: string
        readonly env?: Env
        /** Give this subprocess only the supplied environment, without adding Bun's bin. */
        readonly replaceEnv?: true
        readonly stdin?: "closed"
        /**
         * Text written to the process's standard input, which is closed after it. It reaches the
         * program as data, never as part of a command line, so a prompt of any length or content
         * goes in this way. Absent, standard input is closed at once (`stdin: "closed"`).
         */
        readonly input?: string
        /**
         * The most bytes kept of each of standard output and standard error while the process runs;
         * the rest is dropped and the result says `truncated`. Honored where the command runs
         * through the process-group spawn (a run with `input` or a closed `stdin`).
         */
        readonly maxOutputBytes?: number
        /**
         * Exact dependency PATH for a verified launcher. Do not re-add the original PATH or Bun
         * bin.
         */
        readonly searchPath?: string
      },
    ) => Effect.Effect<ShellResult>
  }
>()("holyagent/Shell") {
  /** The real implementation, backed by the Bun Shell, for the environment of the process. */
  static readonly live = (env: Env) => {
    // A plain copy of the names and values, because Windows hands out `process.env` with
    // case-insensitive names that a spread flattens to the real one (`Path`).
    const bunBin = pathWithBunBin(
      { ...env },
      { home: homeDirectory(env), bunInstall: env.BUN_INSTALL },
    )
    return Layer.succeed(
      Shell,
      Shell.of({
        which: (command, options) => Effect.sync(() => findCommand(env, command, options)),
        run: (command, args, options) => {
          const runEnv =
            options.replaceEnv === true
              ? definedEnv(options.env ?? {})
              : shellRunEnvironment(env, options.env, bunBin, options.searchPath)
          const found =
            process.platform === "win32" ? which(command, { PATH: runEnv[bunBin.key] ?? "" }) : null
          const batch =
            found !== null && isBatchFile(found) ? cmdExeArguments(found, args) : undefined
          if (batch !== undefined && !batch.ok)
            return Effect.succeed({ exitCode: 127, stdout: "", stderr: batch.reason })
          return spawn(
            batch?.ok === true ? "cmd.exe" : command,
            batch?.ok === true ? batch.args : args,
            {
              cwd: options.cwd,
              env: runEnv,
              stdin: options.input,
              ...(options.replaceEnv === true ? { singleProcess: true as const } : {}),
              ...(options.maxOutputBytes === undefined
                ? {}
                : { maxOutputBytes: options.maxOutputBytes }),
            },
          ).pipe(
            Effect.map((result) => ({
              exitCode: result.code,
              stdout: new TextDecoder().decode(result.stdout),
              stderr: result.stderr,
              ...(result.signal === undefined ? {} : { signal: result.signal }),
              ...(result.truncated === true ? { truncated: true as const } : {}),
            })),
            Effect.catchDefect((error) =>
              Effect.succeed({ exitCode: 127, stdout: "", stderr: String(error) }),
            ),
          )
        },
      }),
    )
  }
}
