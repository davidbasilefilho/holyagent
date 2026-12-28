import { existsSync, readFileSync } from "node:fs"
import { freemem, totalmem } from "node:os"
import { join } from "node:path"

import { which } from "../platform/index.ts"

/** The memory of the machine as a command starts, in bytes. */
export interface Memory {
  readonly total: number
  readonly free: number
}

const GIB = 1024 ** 3

/** The most memory a heavy command may have, however much is free. */
const MOST = 0.75

/** What stays free for the person's own programs, and the least a command gets when little is. */
const KEPT_BYTES = 2 * GIB

/**
 * What one heavy command may use. A parallel build or a suite with browsers stays far below this
 * many processes and threads, and a program that starts others without end reaches it in seconds.
 *
 * Its memory is what is free as it starts, less {@link KEPT_BYTES}. Past that the command's own
 * pages go to swap, up to a quarter of the machine's memory, and then it is killed: a command that
 * may take all and never swap pushes the pages of the programs in use out instead, and the machine
 * stops answering. A measurement keeps the plain ceiling, since swapping would change its figures.
 */
export const limitsOf = ({ total, free }: Memory, measure: boolean): ReadonlyArray<string> => {
  const most = Math.floor(total * MOST)
  const [memory, swap] = measure
    ? [most, 0]
    : [Math.min(most, Math.max(KEPT_BYTES, free - KEPT_BYTES)), Math.floor(total / 4)]
  return ["TasksMax=4096", `MemoryMax=${memory}`, `MemorySwapMax=${swap}`]
}

/**
 * Whether the user's systemd started this process, directly or not. `--slice-inherit` refuses any
 * other, such as one of an SSH login or of a system service.
 */
const underUserSystemd = (): boolean =>
  existsSync("/proc/self/cgroup") &&
  /\/user@\d+\.service\//.test(readFileSync("/proc/self/cgroup", "utf8"))

/**
 * The command line that runs `argv` under a ceiling of its own on processes and memory, so that a
 * heavy command that runs away stops alone and leaves the machine and the session usable. It is
 * `argv` itself where the system has no such ceiling (macOS, Windows, a process that the user's
 * systemd did not start) and for a program that does not exist, whose error stays its own.
 *
 * `systemd-run --scope` becomes the command, so its process id, signals and exit code are the
 * command's, and the limits that already hold for the caller go on holding.
 */
export const withCeiling = (
  argv: ReadonlyArray<string>,
  call: {
    readonly cwd: string
    readonly env: Readonly<Record<string, string>>
    readonly measure: boolean
  },
): ReadonlyArray<string> => {
  const [program = ""] = argv
  const { PATH = "", XDG_RUNTIME_DIR = "" } = call.env
  if (process.platform !== "linux" || XDG_RUNTIME_DIR === "") return argv
  if (!existsSync(join(XDG_RUNTIME_DIR, "systemd", "private")) || !underUserSystemd()) return argv
  const systemd = which("systemd-run", { PATH })
  if (systemd === null || which(program, { PATH, cwd: call.cwd }) === null) return argv
  return [
    systemd,
    "--user",
    "--scope",
    "--quiet",
    "--collect",
    "--slice-inherit",
    ...limitsOf({ total: totalmem(), free: freemem() }, call.measure).flatMap((limit) => [
      "-p",
      limit,
    ]),
    "--",
    ...argv,
  ]
}
