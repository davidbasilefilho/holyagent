import { spawn as spawnChild } from "node:child_process"
import { win32 } from "node:path"

import { Effect } from "effect"

/**
 * The command that ends a Windows process tree: `taskkill.exe` by its absolute path in the system
 * folder, started from that folder. A bare `taskkill` is searched for in the working directory
 * first, where a file of the caller's project or of a remote could stand in for it.
 */
export const taskkillCommand = (
  pid: number,
  env: Readonly<Record<string, string | undefined>> = process.env,
) => {
  const root = env["SystemRoot"] ?? env["SYSTEMROOT"] ?? "C:\\Windows"
  return {
    program: win32.join(root, "System32", "taskkill.exe"),
    args: ["/pid", String(pid), "/T", "/F"],
    cwd: root,
  } as const
}

/** Runs a subprocess without a shell; interrupting it kills the detached process group. */
export const spawn = (
  program: string,
  args: ReadonlyArray<string>,
  options: {
    readonly cwd: string
    readonly env: Readonly<Record<string, string>>
    readonly stdin?: string | undefined
    readonly discard?: boolean
    /** This bounded read-only probe is a single process and needs no external Windows killer. */
    readonly singleProcess?: true
    /**
     * The most bytes kept of each of standard output and standard error. Output beyond it is read
     * and dropped, so a program that prints without end cannot grow this process's memory, and the
     * result says `truncated`.
     */
    readonly maxOutputBytes?: number
  },
) =>
  Effect.callback<{
    readonly code: number
    /** The signal that ended the process, when one did (its `code` is then -1). */
    readonly signal?: NodeJS.Signals
    readonly stdout: Uint8Array
    readonly stderr: string
    readonly truncated?: true
  }>((resume) => {
    const child = spawnChild(program, args, {
      cwd: options.cwd,
      env: options.env,
      detached: process.platform !== "win32",
      stdio: options.discard === true ? ["ignore", "ignore", "ignore"] : ["pipe", "pipe", "pipe"],
      windowsHide: true,
    })
    const limit = options.maxOutputBytes ?? Number.POSITIVE_INFINITY
    let truncated = false
    // The stream is always drained, or a chatty program would block on a full pipe.
    const keep = (chunks: Array<Buffer>) => {
      let kept = 0
      return (chunk: Buffer) => {
        const room = limit - kept
        if (chunk.length > room) truncated = true
        if (room <= 0) return
        const part = chunk.length > room ? chunk.subarray(0, room) : chunk
        kept += part.length
        chunks.push(part)
      }
    }
    const stdout: Array<Buffer> = []
    const stderr: Array<Buffer> = []
    child.stdout?.on("data", keep(stdout))
    child.stderr?.on("data", keep(stderr))
    child.stdin?.on("error", () => {})
    child.once("error", (cause) => resume(Effect.die(cause)))
    child.once(options.discard === true ? "exit" : "close", (code, signal) =>
      resume(
        Effect.succeed({
          code: code ?? -1,
          ...(signal === null ? {} : { signal }),
          stdout: Buffer.concat(stdout),
          stderr: Buffer.concat(stderr).toString("utf8"),
          ...(truncated ? { truncated: true as const } : {}),
        }),
      ),
    )
    child.stdin?.end(options.stdin)
    return Effect.suspend(() => {
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined)
        return Effect.void
      const killed =
        process.platform === "win32"
          ? options.singleProcess === true
            ? Effect.sync(() => {
                child.kill("SIGKILL")
              })
            : Effect.callback<void>((done) => {
                const command = taskkillCommand(child.pid ?? 0)
                const killer = spawnChild(command.program, command.args, {
                  cwd: command.cwd,
                  stdio: "ignore",
                  windowsHide: true,
                })
                killer.once("error", () => {
                  child.kill("SIGKILL")
                  done(Effect.void)
                })
                killer.once("close", () => done(Effect.void))
              })
          : Effect.sync(() => {
              try {
                if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL")
              } catch {
                child.kill("SIGKILL")
              }
            })
      const exited = Effect.callback<void>((done) => {
        const finish = () => done(Effect.void)
        child.once("exit", finish)
        if (child.exitCode !== null || child.signalCode !== null) finish()
        return Effect.sync(() => {
          child.removeListener("exit", finish)
        })
      })
      return killed.pipe(Effect.andThen(exited), Effect.timeoutOption(2_000), Effect.asVoid)
    })
  })
