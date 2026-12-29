import { spawn as spawnChild } from "node:child_process"

import { Effect } from "effect"

/**
 * Kills a child and every process it started: the group the child leads when it was started
 * `detached`. A child that leads none is killed alone, and a group that is already gone is not an
 * error.
 */
export const killGroup = (child: {
  readonly pid?: number | undefined
  readonly kill: (signal?: NodeJS.Signals | number) => unknown
}): Effect.Effect<void> => {
  const pid = child.pid ?? 0
  // A pid of 0 or 1 is no child's: a negative one reaches every process the user may signal.
  const real = Number.isInteger(pid) && pid > 1
  const alone = Effect.try(() => child.kill("SIGKILL")).pipe(Effect.ignore)
  return real
    ? Effect.try(() => void process.kill(-pid, "SIGKILL")).pipe(Effect.catch(() => alone))
    : Effect.void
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
    /**
     * The most bytes kept of each of standard output and standard error. Output beyond it is read
     * and dropped, so a program that prints without end cannot grow this process's memory, and the
     * result says `truncated`.
     */
    readonly maxOutputBytes?: number
    /** Runs with the id of the process as soon as it has started. */
    readonly onStart?: (pid: number) => void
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
      detached: true,
      stdio: options.discard === true ? ["ignore", "ignore", "ignore"] : ["pipe", "pipe", "pipe"],
    })
    if (child.pid !== undefined) options.onStart?.(child.pid)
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
      const killed = killGroup(child)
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
