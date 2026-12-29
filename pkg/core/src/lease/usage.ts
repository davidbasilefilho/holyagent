import { readdirSync, readFileSync } from "node:fs"

import { Effect } from "effect"

import { spawnProcessSync } from "../platform/index.ts"

/** A process, who started it and the processor time it and its ended children took, in seconds. */
interface Spent {
  readonly pid: number
  readonly parent: number
  readonly seconds: number
}

/** Reads `/proc/<pid>/stat`, whose second field is a name with any character in it. */
const linuxSpent = (pid: string): ReadonlyArray<Spent> => {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, "utf8")
    const words = stat.slice(stat.lastIndexOf(")") + 1).split(" ")
    // utime, stime, cutime and cstime, in the hundredths of a second Linux shows programs.
    const ticks = words.slice(12, 16).reduce((sum, word) => sum + Number(word), 0)
    return [{ pid: Number(pid), parent: Number(words[2]), seconds: ticks / 100 }]
  } catch {
    // It ended since the folder was read.
    return []
  }
}

/** Reads a line of `ps -A -o pid=,ppid=,time=`, whose time is minutes and seconds. */
const macSpent = (line: string): ReadonlyArray<Spent> => {
  const [pid, parent, time] = line.trim().split(/\s+/)
  return time === undefined
    ? []
    : [
        {
          pid: Number(pid),
          parent: Number(parent),
          seconds: time.split(":").reduce((sum, part) => sum * 60 + Number(part), 0),
        },
      ]
}

const allSpent = (): ReadonlyArray<Spent> => {
  try {
    if (process.platform !== "darwin")
      return readdirSync("/proc")
        .filter((name) => /^\d+$/.test(name))
        .flatMap(linuxSpent)
    const { stdout } = spawnProcessSync(["/bin/ps", "-A", "-o", "pid=,ppid=,time="])
    return stdout.toString().split("\n").flatMap(macSpent)
  } catch {
    return []
  }
}

/** The time of all that `holder` started, without its own; undefined when it has nothing running. */
const spentUnder = (holder: number, all: ReadonlyArray<Spent>): number | undefined => {
  const family = new Set([holder])
  let seconds = 0
  // A set gives what is added to it during the walk too.
  for (const parent of family)
    for (const one of all)
      if (one.parent === parent && !family.has(one.pid)) {
        family.add(one.pid)
        seconds += one.seconds
      }
  return family.size === 1 ? undefined : seconds
}

/** How long the jobs are watched, which the caller waits for. */
const WATCH_MS = 1000

/**
 * The cores that what each of `holders` started keeps busy, watched for a second; undefined where
 * the system does not say.
 */
export const busyUnder = (
  holders: ReadonlyArray<number>,
): Effect.Effect<ReadonlyArray<number | undefined>> =>
  Effect.gen(function* () {
    if (holders.length === 0) return []
    const started = performance.now()
    const before = allSpent()
    yield* Effect.sleep(WATCH_MS)
    const after = allSpent()
    const seconds = (performance.now() - started) / 1000
    return holders.map((holder) => {
      const first = spentUnder(holder, before)
      const last = spentUnder(holder, after)
      // A child that ended takes its time with it on macOS.
      return first === undefined || last === undefined
        ? undefined
        : Math.max(0, last - first) / seconds
    })
  })
