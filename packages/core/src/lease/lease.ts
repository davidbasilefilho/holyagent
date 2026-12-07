import { type FSWatcher, watch } from "node:fs"
import { mkdir, readdir, readFile, stat, unlink, utimes, writeFile } from "node:fs/promises"
import { availableParallelism, freemem, loadavg } from "node:os"
import { join } from "node:path"

import { Data, Effect } from "effect"

import { heavySlots, type MachineReading } from "../domain/budget.ts"
import { hasCode } from "../state/files.ts"

/** The lease folder or a lease file could not be read or written. */
export class LeaseIo extends Data.TaggedError("LeaseIo")<{
  readonly path: string
  readonly cause: unknown
}> {
  /** The description shown to the user. */
  override get message() {
    return `Cannot use the heavy-check lease at ${this.path}: ${String(this.cause)}`
  }
}

/** How often a holder shows it is alive, by touching its lease file. */
export const HEARTBEAT_MS = 5_000

/** A lease file untouched for this long is dead even if its process id is in use again. */
export const STALE_MS = 30_000

/** How long a waiter sleeps when no lease changes; a holder that died cannot announce itself. */
const FALLBACK_MS = 10_000

const FILE = /^heavy-\d+\.lease$/

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new LeaseIo({ path, cause }) })

const alive = (pid: number): boolean => {
  if (pid === process.pid) return true
  try {
    process.kill(pid, 0)
    return true
  } catch (cause) {
    return hasCode(cause, "EPERM")
  }
}

/** A lease file's holder: free (gone), live, or stale (its process died or stopped signalling). */
const holder = (path: string): Effect.Effect<"free" | "live" | "stale", LeaseIo> =>
  io(path, async () => {
    const [text, info] = await Promise.all([readFile(path, "utf8"), stat(path)])
    const pid = Number.parseInt(text, 10)
    if (Date.now() - info.mtimeMs > STALE_MS) return "stale" as const
    // A file just created has no process id yet; the heartbeat time alone speaks for it.
    return Number.isNaN(pid) || alive(pid) ? ("live" as const) : ("stale" as const)
  }).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed("free" as const),
    ),
  )

/**
 * The folder the heavy-check lease lives in: `holyagent-lease-<user>` in the OS temp folder named
 * by the environment (`TMPDIR`, else `TEMP`, `TMP`), else the system's. Nothing outside it is
 * written, so a lease cannot outlive a cleaned temp folder or follow a clone to another machine.
 */
export const leaseDirectory = (
  env: Readonly<Record<string, string | undefined>>,
  temp: string,
): string =>
  join(
    env.TMPDIR || env.TEMP || env.TMP || temp,
    `holyagent-lease-${process.getuid?.() ?? process.env.USERNAME ?? "user"}`,
  )

/** The number of heavy checks holding the lease now (a lease file of a dead holder is not one). */
export const liveLeases = (directory: string) =>
  io(directory, () => readdir(directory)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed([] as ReadonlyArray<string>),
    ),
    Effect.flatMap((names) =>
      Effect.forEach(
        names.filter((name) => FILE.test(name)),
        (name) => holder(join(directory, name)),
      ),
    ),
    Effect.map((states) => states.filter((state) => state === "live").length),
  )

/**
 * Reads this machine now: logical cores, free memory, the one-minute load average and the heavy
 * checks holding the lease in `directory`. The reading is used at once and never stored, so a
 * record, report or config never carries a number that belongs to one machine.
 */
export const readMachine = (directory: string): Effect.Effect<MachineReading> =>
  liveLeases(directory).pipe(
    Effect.orElseSucceed(() => 0),
    Effect.map((heavyChecks) => ({
      cores: availableParallelism(),
      freeMemoryBytes: freemem(),
      loadAverage: loadavg()[0] ?? 0,
      heavyChecks,
    })),
  )

/** A held slot of the lease. */
export interface Lease {
  readonly slot: number
  readonly path: string
}

const created = (path: string) =>
  io(path, () => writeFile(path, `${process.pid}\n`, { flag: "wx" }).then(() => true)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "EEXIST"),
      () => Effect.succeed(false),
    ),
  )

/** Takes the first free slot below `slots`, clearing the file of a dead holder, or undefined. */
const tryAcquire = (directory: string, slots: number) =>
  Effect.gen(function* () {
    for (let slot = 0; slot < slots; slot++) {
      const path = join(directory, `heavy-${slot}.lease`)
      if (yield* created(path)) return { slot, path } satisfies Lease
      if ((yield* holder(path)) === "live") continue
      yield* io(path, () => unlink(path)).pipe(
        Effect.catchIf(
          (error) => hasCode(error.cause, "ENOENT"),
          () => Effect.void,
        ),
      )
      if (yield* created(path)) return { slot, path } satisfies Lease
    }
    return undefined
  })

/** Wakes when the lease folder changes, or after the fallback; events before a wait are kept. */
const openWatch = (directory: string) =>
  Effect.sync(() => {
    let fired = false
    let wake: (() => void) | undefined
    let watcher: FSWatcher | undefined
    try {
      watcher = watch(directory, () => {
        fired = true
        wake?.()
      })
      watcher.on("error", () => {})
    } catch {
      // Without a watcher the fallback timer alone wakes the waiter.
    }
    return {
      wait: Effect.callback<void>((resume) => {
        if (fired) {
          fired = false
          return resume(Effect.void)
        }
        const timer = setTimeout(() => {
          wake = undefined
          resume(Effect.void)
        }, FALLBACK_MS)
        wake = () => {
          clearTimeout(timer)
          wake = undefined
          fired = false
          resume(Effect.void)
        }
        return Effect.sync(() => {
          clearTimeout(timer)
          wake = undefined
        })
      }),
      close: Effect.sync(() => watcher?.close()),
    }
  })

/** What a caller may change about how the lease is taken. */
export interface LeaseOptions {
  /** Runs once, with the reason, when the first attempt finds no free slot. */
  readonly onWait?: (text: string) => Effect.Effect<void>
  /** The number of slots for a reading of the machine; {@link heavySlots} when absent. */
  readonly slots?: (reading: MachineReading) => number
}

/**
 * Waits for a free slot of the heavy-check lease and takes it. The number of slots is derived from
 * the machine at each attempt (see `heavySlots`). A waiter sleeps until the folder changes, with a
 * timer only to notice a holder that died, so it never polls; `onWait` runs once with the reason
 * when the first attempt fails.
 */
export const acquireLease = (directory: string, options: LeaseOptions = {}) =>
  Effect.gen(function* () {
    yield* io(directory, () => mkdir(directory, { recursive: true, mode: 0o700 }))
    const watching = yield* openWatch(directory)
    return yield* Effect.gen(function* () {
      let announced = false
      while (true) {
        const reading = yield* readMachine(directory)
        const slots = (options.slots ?? heavySlots)(reading)
        const lease = yield* tryAcquire(directory, slots)
        if (lease !== undefined) return lease
        if (!announced) {
          announced = true
          yield* (options.onWait ?? (() => Effect.void))(
            `waiting for a heavy-check slot: ${reading.heavyChecks} of ${slots} in use on ${reading.cores} cores`,
          )
        }
        yield* watching.wait
      }
    }).pipe(Effect.ensuring(watching.close))
  })

/** Removes the lease file when this process still holds it (it may have been cleared as stale). */
export const releaseLease = (lease: Lease) =>
  io(lease.path, async () => {
    if (Number.parseInt(await readFile(lease.path, "utf8"), 10) === process.pid)
      await unlink(lease.path)
  }).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.void,
    ),
    Effect.ignore,
  )

/** Shows the holder is alive for as long as it runs; never completes. */
const heartbeat = (lease: Lease) =>
  Effect.forever(
    Effect.sleep(HEARTBEAT_MS).pipe(
      Effect.andThen(io(lease.path, () => utimes(lease.path, new Date(), new Date()))),
      Effect.ignore,
    ),
  )

/**
 * Runs `use` holding a slot of the heavy-check lease: waits for a free slot (see
 * {@link acquireLease}), keeps the lease file fresh while `use` runs and removes it afterwards,
 * whatever the outcome. The lease file lives in `directory` only, and a process that dies without
 * releasing it leaves a file that the next contender clears, since its process id or heartbeat is
 * dead.
 */
export const withLease = <A, E, R>(
  directory: string,
  use: (lease: Lease) => Effect.Effect<A, E, R>,
  options?: LeaseOptions,
) =>
  Effect.acquireUseRelease(
    acquireLease(directory, options),
    (lease) => use(lease).pipe(Effect.raceFirst(heartbeat(lease))),
    releaseLease,
  )
