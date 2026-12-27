import { existsSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { which } from "../platform/index.ts"

/**
 * What one heavy command may use. A parallel build or a suite with browsers stays far below this
 * many processes and threads, and a program that starts others without end reaches it in seconds.
 * Without a limit on swap the machine would slow to a stop before the memory limit acted.
 */
const LIMITS = ["TasksMax=4096", "MemoryMax=75%", "MemorySwapMax=0"]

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
  call: { readonly cwd: string; readonly env: Readonly<Record<string, string>> },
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
    ...LIMITS.flatMap((limit) => ["-p", limit]),
    "--",
    ...argv,
  ]
}
