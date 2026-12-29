import { existsSync, readFileSync } from "node:fs"
import { freemem, totalmem } from "node:os"
import { join } from "node:path"

import { heavyMemory } from "../domain/budget.ts"
import { spawnProcessSync, which } from "../platform/index.ts"

/** The memory of the machine as a command starts, in bytes. */
export interface Memory {
  readonly total: number
  readonly free: number
}

const GIB = 1024 ** 3

/** What stays free for the person's own programs, and the least a command gets when little is. */
const KEPT_BYTES = 2 * GIB

/** The swap heavy work may use: a quarter of the machine's memory. */
const swapOf = (total: number): number => Math.floor(total / 4)

/**
 * What one heavy command may use. A parallel build or a suite with browsers stays far below this
 * many processes and threads, and a program that starts others without end reaches it in seconds.
 *
 * Its memory is what is free as it starts, less {@link KEPT_BYTES}, and at most what all of them
 * may use together ({@link SLICE}). Past that the command's own pages go to swap, up to a quarter
 * of the machine's memory, and then it is killed: a command that may take all and never swap pushes
 * the pages of the programs in use out instead, and the machine stops answering. A measurement
 * keeps the plain ceiling, since swapping would change its figures.
 */
export const limitsOf = ({ total, free }: Memory, measure: boolean): ReadonlyArray<string> => {
  const most = heavyMemory(total)
  const [memory, swap] = measure
    ? [most, 0]
    : [Math.min(most, Math.max(KEPT_BYTES, free - KEPT_BYTES)), swapOf(total)]
  return ["TasksMax=4096", `MemoryMax=${memory}`, `MemorySwapMax=${swap}`]
}

/** The group of a process in the system's tree of groups, or undefined where there is none. */
const groupOf = (pid: number | "self"): string | undefined => {
  try {
    return /^0::(.*)$/m.exec(readFileSync(`/proc/${pid}/cgroup`, "utf8"))?.[1]
  } catch {
    return undefined
  }
}

/**
 * The unit of the user's systemd this process runs in, or undefined when that did not start it,
 * directly or not, such as for a process of an SSH login or of a system service.
 */
const ownUnit = (): string | undefined =>
  /\/user@\d+\.service\/(?:.*\/)?([^/]+\.(?:scope|service))(?:\/|$)/.exec(
    groupOf("self") ?? "",
  )?.[1]

/**
 * The group all heavy commands of the user share. Its ceiling holds for them together, and counts
 * the files they read: several at once, or one that reads the whole disk, would otherwise push the
 * pages of the programs in use out of memory, each while well below a ceiling of its own.
 */
const SLICE = "app-holyagent.slice"

/** Sets the ceiling of {@link SLICE}, which is forgotten when the machine restarts. */
const setSliceCeiling = (systemctl: string, env: Readonly<Record<string, string>>): boolean => {
  const total = totalmem()
  const limits = [`MemoryMax=${heavyMemory(total)}`, `MemorySwapMax=${swapOf(total)}`]
  const args = ["--user", "set-property", "--runtime", SLICE, ...limits]
  return spawnProcessSync([systemctl, ...args], { env }).exitCode === 0
}

/**
 * Keeps `systemd-run` from putting variables into the words of a command, which are its own to
 * read: `$$` would become `$`. Only version 254 and later has the option, and an earlier one leaves
 * the words of a scope alone.
 */
const literalWords = (systemd: string, argv: ReadonlyArray<string>): ReadonlyArray<string> => {
  if (!argv.some((word) => word.includes("$"))) return []
  const said = new TextDecoder().decode(spawnProcessSync([systemd, "--version"]).stdout)
  return Number(/^systemd (\d+)/.exec(said)?.[1]) >= 254 ? ["--expand-environment=no"] : []
}

/**
 * The command line that runs `argv` under a ceiling of its own on processes and memory, and one it
 * shares with every other heavy command, so that heavy work that runs away stops alone and leaves
 * the machine and the session usable. It is `argv` itself where the system has no such ceiling
 * (macOS, Windows, a process that the user's systemd did not start) and for a program that does not
 * exist, whose error stays its own.
 *
 * `systemd-run --scope` becomes the command, so its process id, signals and exit code are the
 * command's. It leaves the group of its caller and is bound to it, so it still ends with the
 * session.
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
  const caller = ownUnit()
  if (!existsSync(join(XDG_RUNTIME_DIR, "systemd", "private")) || caller === undefined) return argv
  const systemd = which("systemd-run", { PATH })
  const systemctl = which("systemctl", { PATH })
  if (systemd === null || systemctl === null || which(program, { PATH, cwd: call.cwd }) === null)
    return argv
  if (!setSliceCeiling(systemctl, call.env)) return argv
  return [
    systemd,
    "--user",
    "--scope",
    "--quiet",
    "--collect",
    `--slice=${SLICE}`,
    "-p",
    `BindsTo=${caller}`,
    ...limitsOf({ total: totalmem(), free: freemem() }, call.measure).flatMap((limit) => [
      "-p",
      limit,
    ]),
    ...literalWords(systemd, argv),
    "--",
    ...argv,
  ]
}

/** The memory a group's programs hold, in bytes, without the files the system keeps for them. */
const heldBy = (group: string): number => {
  const folder = join("/sys/fs/cgroup", group)
  const stat = readFileSync(join(folder, "memory.stat"), "utf8")
  const held = [...stat.matchAll(/^(?:anon|shmem) (\d+)$/gm)].map(([, bytes]) => Number(bytes))
  const swapped = Number(readFileSync(join(folder, "memory.swap.current"), "utf8"))
  return held.reduce((sum, bytes) => sum + bytes, swapped)
}

/** How often a running command's memory is read. */
const SAMPLE_MS = 1000

/**
 * Follows the memory of a command that {@link withCeiling} started as `pid`. The result ends that
 * and gives the most it held, in bytes; undefined where it has no group of its own to read.
 */
export const watchMemory = (pid: number): (() => number | undefined) => {
  let most: number | undefined
  const timer = setInterval(() => {
    const group = groupOf(pid)
    if (group?.includes(`/${SLICE}/`) !== true) return
    try {
      most = Math.max(most ?? 0, heldBy(group))
    } catch {
      // It ended between the two reads.
    }
  }, SAMPLE_MS)
  return () => {
    clearInterval(timer)
    return most
  }
}
