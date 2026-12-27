import type * as BunFfi from "bun:ffi"
import { spawn, spawnSync } from "node:child_process"
import { once } from "node:events"
import { existsSync, realpathSync, statSync } from "node:fs"
import { constants } from "node:os"
import { basename, dirname, resolve, win32 } from "node:path"
import { Readable } from "node:stream"
import { fileURLToPath } from "node:url"

import { cmdExeArguments, isBatchFile } from "../pi/bash/cmd.ts"
import { nodeFileSystem } from "../ports/filesystem.ts"
import { whichWith } from "../setup/shell.ts"
import { bunRuntime, startedScript } from "./bun.ts"

/** What a child's standard stream is connected to. */
export type StdioMode = "inherit" | "ignore" | "pipe"

/** How {@link spawnProcess} starts a program: always an argument vector, never a shell line. */
export interface SpawnOptions {
  /** The program and its arguments. */
  readonly cmd: ReadonlyArray<string>
  /** The working directory; the process's own when absent. */
  readonly cwd?: string | undefined
  /** The whole environment of the child; the process's own when absent. */
  readonly env?: Readonly<Record<string, string | undefined>> | undefined
  /** Standard input: a mode, or bytes written to it before it is closed. `ignore` when absent. */
  readonly stdin?: StdioMode | Uint8Array
  /** Standard output; `pipe` when absent, as `Bun.spawn` does. */
  readonly stdout?: StdioMode
  /** Standard error; `inherit` when absent, as `Bun.spawn` does. */
  readonly stderr?: StdioMode
  /** Whether the child leads a process group of its own (a session on POSIX). */
  readonly detached?: boolean
  /** Whether Windows shows no console window for the child. */
  readonly windowsHide?: boolean
}

/** A started child, the part of `Bun.Subprocess` the runtime uses, on either runtime. */
export interface Subprocess {
  /** The child's process id. */
  readonly pid: number
  /**
   * Settles with the exit code once the child exits: 128 plus the signal's number for a child a
   * signal ended, as Bun reports it.
   */
  readonly exited: Promise<number>
  /** The exit code once the child exited by itself; null while it runs or when a signal ended it. */
  readonly exitCode: number | null
  /** The signal that ended the child; null while it runs or when it exited by itself. */
  readonly signalCode: NodeJS.Signals | null
  /** The child's standard output when it is piped, else an empty stream. */
  readonly stdout: ReadableStream<Uint8Array>
  /** The child's standard error when it is piped, else an empty stream. */
  readonly stderr: ReadableStream<Uint8Array>
  /** Sends a signal to the child, SIGTERM by default. */
  readonly kill: (signal?: NodeJS.Signals | number) => void
  /** Lets this process exit while the child runs. */
  readonly unref: () => void
}

const empty = (): ReadableStream<Uint8Array> =>
  new ReadableStream<Uint8Array>({ start: (controller) => controller.close() })

const streamOf = (stream: unknown): ReadableStream<Uint8Array> =>
  stream instanceof ReadableStream ? (stream as ReadableStream<Uint8Array>) : empty()

const signalCode = (signal: NodeJS.Signals | null): number =>
  signal === null ? -1 : 128 + (constants.signals[signal] ?? 0)

/**
 * What Node starts for a program and its arguments. On Windows a `.cmd` or `.bat` file (the shims
 * npm installs, such as `bun.cmd`) cannot be started directly, so it runs through `cmd.exe` the way
 * the Pi extension and the setup code start theirs (see {@link cmdExeArguments}); the system folder
 * comes from the environment's `SystemRoot`, never from a search that could find a planted
 * `cmd.exe`. Throws when `cmd.exe` would read part of an argument as syntax. Elsewhere, and for any
 * other program, the program and arguments are as given.
 */
export const nodeLaunch = (
  platform: NodeJS.Platform,
  program: string,
  args: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>,
): { readonly program: string; readonly args: ReadonlyArray<string> } => {
  if (platform !== "win32" || !isBatchFile(program)) return { program, args }
  const launch = cmdExeArguments(program, args)
  if (!launch.ok) throw new Error(`cannot start ${program}: ${launch.reason}`)
  const root = Object.entries(env).find(([name]) => name.toUpperCase() === "SYSTEMROOT")?.[1]
  if (root === undefined || !/^[a-z]:[/\\]/i.test(root))
    throw new Error(
      `cannot start ${program}: SystemRoot is not a drive path, so cmd.exe is not found`,
    )
  return { program: win32.join(root, "System32", "cmd.exe"), args: launch.args }
}

/**
 * The error for a program Node could not start. Node gives the cause only in a later `error` event,
 * so the errno is worked out from the same facts the system used: a working folder that is not
 * there, a path with nothing at it, or something there that cannot be run (`EACCES`). A bare name
 * that no search found is `ENOENT`, as in Bun's own error.
 */
const startFailure = (program: string, cwd: string | undefined): NodeJS.ErrnoException => {
  const code = ((): string => {
    if (cwd !== undefined && !existsSync(cwd)) return "ENOENT"
    if (!/[\\/]/.test(program)) return "ENOENT"
    try {
      statSync(resolve(cwd ?? ".", program))
      return "EACCES"
    } catch (error) {
      return (error as NodeJS.ErrnoException).code ?? "ENOENT"
    }
  })()
  return Object.assign(new Error(`cannot start ${program}: ${code}`), { code })
}

/**
 * Starts a program without a shell: `Bun.spawn` on Bun, `child_process.spawn` on Node (a Windows
 * `.cmd` or `.bat` file through `cmd.exe`, see {@link nodeLaunch}). A program that cannot start
 * throws here, on both runtimes, as `Bun.spawn` does, with the errno as the error's `code`
 * (`ENOENT` for a program or working folder that is not there, `EACCES` for one that cannot run).
 */
export const spawnProcess = (options: SpawnOptions): Subprocess => {
  const [program = "", ...args] = options.cmd
  const stdin = options.stdin ?? "ignore"
  const stdout = options.stdout ?? "pipe"
  const stderr = options.stderr ?? "inherit"
  const env =
    options.env === undefined
      ? undefined
      : Object.fromEntries(
          Object.entries(options.env).filter(
            (entry): entry is [string, string] => entry[1] !== undefined,
          ),
        )
  const bun = bunRuntime()
  if (bun !== undefined) {
    const child = bun.spawn({
      cmd: [program, ...args],
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      ...(env === undefined ? {} : { env }),
      stdin,
      stdout,
      stderr,
      ...(options.detached === undefined ? {} : { detached: options.detached }),
      ...(options.windowsHide === undefined ? {} : { windowsHide: options.windowsHide }),
    })
    return {
      pid: child.pid,
      exited: child.exited,
      get exitCode() {
        return child.exitCode
      },
      get signalCode() {
        return typeof child.signalCode === "string" ? child.signalCode : null
      },
      stdout: streamOf(child.stdout),
      stderr: streamOf(child.stderr),
      kill: (signal) => child.kill(signal),
      unref: () => child.unref(),
    }
  }
  const launch = nodeLaunch(process.platform, program, args, env ?? process.env)
  const child = spawn(launch.program, [...launch.args], {
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    ...(env === undefined ? {} : { env }),
    stdio: [stdin instanceof Uint8Array ? "pipe" : stdin, stdout, stderr],
    detached: options.detached === true,
    windowsHide: options.windowsHide === true,
  })
  // Node reports a program that cannot start as a later `error` event and leaves the pid unset.
  child.on("error", () => {})
  if (child.pid === undefined) throw startFailure(program, options.cwd)
  child.stdin?.on("error", () => {})
  if (stdin instanceof Uint8Array) child.stdin?.end(stdin)
  const exited = once(child, "exit").then(
    ([code, signal]: Array<unknown>) =>
      typeof code === "number" ? code : signalCode(signal as NodeJS.Signals | null),
    () => 127,
  )
  return {
    pid: child.pid,
    exited,
    get exitCode() {
      return child.exitCode
    },
    get signalCode() {
      return child.signalCode
    },
    stdout: child.stdout === null ? empty() : streamOf(Readable.toWeb(child.stdout)),
    stderr: child.stderr === null ? empty() : streamOf(Readable.toWeb(child.stderr)),
    kill: (signal) => {
      child.kill(signal)
    },
    unref: () => child.unref(),
  }
}

/** What {@link spawnProcessSync} gives back. */
export interface SyncResult {
  /** The exit code; -1 when a signal ended the child. */
  readonly exitCode: number
  /** Everything the child wrote to its standard output. */
  readonly stdout: Buffer
}

/**
 * Runs a program to its end without a shell, its input closed and its errors discarded, and gives
 * its output: `Bun.spawnSync` on Bun, `child_process.spawnSync` on Node. A program that cannot
 * start throws.
 */
export const spawnProcessSync = (
  cmd: ReadonlyArray<string>,
  options: { readonly env?: Readonly<Record<string, string>>; readonly cwd?: string } = {},
): SyncResult => {
  const [program = "", ...args] = cmd
  const bun = bunRuntime()
  if (bun !== undefined) {
    const done = bun.spawnSync([program, ...args], {
      stdin: "ignore",
      stderr: "ignore",
      ...(options.env === undefined ? {} : { env: { ...options.env } }),
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    })
    return { exitCode: done.exitCode ?? -1, stdout: done.stdout }
  }
  const launch = nodeLaunch(process.platform, program, args, options.env ?? process.env)
  const done = spawnSync(launch.program, [...launch.args], {
    stdio: ["ignore", "pipe", "ignore"],
    ...(options.env === undefined ? {} : { env: { ...options.env } }),
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
  })
  if (done.error !== undefined) throw done.error
  return { exitCode: done.status ?? -1, stdout: done.stdout }
}

/** What a finished {@link runCommand} printed and how it ended. */
export interface CommandResult {
  readonly exitCode: number
  readonly stdout: string
  readonly stderr: string
}

/**
 * Runs a program with arguments to its end, capturing both outputs and never throwing on a non-zero
 * exit: the Bun Shell (`$`, quiet and nothrow) on Bun, {@link spawnProcess} on Node. The
 * environment replaces the process's own. On both runtimes a program that is not there or cannot
 * run resolves with exit code 1 and `bun: command not found: <program>` on stderr, as the Bun Shell
 * reports it, and a working folder that is not there rejects.
 */
export const runCommand = (
  command: string,
  args: ReadonlyArray<string>,
  options: { readonly cwd: string; readonly env: Readonly<Record<string, string>> },
): Promise<CommandResult> => {
  const bun = bunRuntime()
  if (bun !== undefined)
    return bun.$`${command} ${args}`
      .cwd(options.cwd)
      .env({ ...options.env })
      .quiet()
      .nothrow()
      .then((result) => ({
        exitCode: result.exitCode,
        stdout: result.stdout.toString(),
        stderr: result.stderr.toString(),
      }))
  return Promise.resolve()
    .then(() =>
      spawnProcess({
        cmd: [command, ...args],
        cwd: options.cwd,
        env: options.env,
        stdout: "pipe",
        stderr: "pipe",
      }),
    )
    .then(
      (child) =>
        Promise.all([
          child.exited,
          new Response(child.stdout).text(),
          new Response(child.stderr).text(),
        ]).then(([exitCode, stdout, stderr]) => ({ exitCode, stdout, stderr })),
      (error: unknown): Promise<CommandResult> => {
        const code = (error as NodeJS.ErrnoException).code
        return (code === "ENOENT" || code === "EACCES") && existsSync(options.cwd)
          ? Promise.resolve({
              exitCode: 1,
              stdout: "",
              stderr: `bun: command not found: ${command}\n`,
            })
          : Promise.reject(error)
      },
    )
}

/**
 * Finds a program on a search path: `Bun.which` on Bun; on Node the same walk of the path's folders
 * the setup shell does, with a relative folder taken from `cwd`. A command with a path separator
 * (`/bin/sh`, `bin/sh`) is no name to search for: it is the file itself, a relative one taken from
 * `cwd`, found only when it is there and can run. Null when none is found.
 */
export const which = (
  command: string,
  options: { readonly PATH: string; readonly cwd?: string },
): string | null => {
  const bun = bunRuntime()
  if (bun !== undefined) return bun.which(command, options)
  if ((process.platform === "win32" ? /[\\/]/ : /\//).test(command)) {
    const file = resolve(options.cwd ?? process.cwd(), command)
    return whichWith(nodeFileSystem, basename(file), { PATH: dirname(file) })
  }
  const separator = process.platform === "win32" ? ";" : ":"
  const PATH =
    options.cwd === undefined
      ? options.PATH
      : options.PATH.split(separator)
          .map((folder) => (folder === "" ? folder : resolve(options.cwd ?? "", folder)))
          .join(separator)
  return whichWith(nodeFileSystem, command, { PATH })
}

/**
 * The absolute path of the script the process started with: `Bun.main` on Bun, the script argument
 * of Node, and in an ahead-of-time build the script it stands in for.
 */
export const mainScript = (): string =>
  startedScript() ?? bunRuntime()?.main ?? resolve(process.argv[1] ?? "")

/**
 * Whether the module whose `import.meta` this is the script the process started with:
 * `import.meta.main` on Bun; on Node, where `import.meta.main` is new, the module's file against
 * the script argument, both with links resolved.
 */
export const isEntry = (meta: ImportMeta): boolean => {
  if (bunRuntime() !== undefined) return meta.main
  const script = process.argv[1]
  if (script === undefined) return false
  const real = (path: string) => {
    try {
      return realpathSync(path)
    } catch {
      return resolve(path)
    }
  }
  return real(script) === real(fileURLToPath(meta.url))
}

/**
 * The operating-system scheduler Bun has (`Bun.cron`): registers a job that runs a script on a cron
 * pattern under a title, and removes it again.
 */
export interface CronScheduler {
  (script: string, pattern: string, title: string): Promise<void>
  /** Removes the job of the title. */
  remove(title: string): Promise<void>
}

/** `Bun.cron` when the runtime has it; undefined on Node and on a Bun without it. */
export const cronScheduler = (): CronScheduler | undefined => {
  const bun = bunRuntime()
  if (bun === undefined || typeof bun.cron !== "function") return undefined
  return Object.assign(
    (script: string, pattern: string, title: string) => bun.cron(script, pattern, title),
    { remove: (title: string) => bun.cron.remove(title) },
  )
}

/** Bun's foreign function interface; rejects on Node, which has none. */
export const importBunFfi = (): Promise<typeof BunFfi> =>
  bunRuntime() === undefined ? Promise.reject(new Error("bun:ffi needs Bun")) : import("bun:ffi")
