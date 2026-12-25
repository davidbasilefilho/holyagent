import { type FSWatcher, readdirSync, readFileSync, unlinkSync, watch } from "node:fs"
import {
  link,
  mkdir,
  readdir,
  readFile,
  rename,
  stat,
  unlink,
  utimes,
  writeFile,
} from "node:fs/promises"
import { availableParallelism, cpus, freemem, getPriority, loadavg, setPriority } from "node:os"
import { basename, dirname, join } from "node:path"

import { Data, Effect, Option, Schema } from "effect"

import { heavySlots, type MachineReading } from "../domain/budget.ts"
import { hasCode } from "../state/files.ts"
import { spawn } from "../state/process.ts"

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

/** A contender in line for a slot: one file per wait, named by the process that waits. */
const WAITING = /^waiting-\d+-\d+\.wait$/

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

/** How long a cleanup lock may stand; a takeover takes milliseconds, so an older one is abandoned. */
const CLEANUP_STALE_MS = 10_000

/**
 * A lease file's holder: free (gone), live, or stale. A dead process id is stale whatever the age
 * of the file; a live one is stale only when its file was not touched for `staleAfter`, since the
 * id may belong to an unrelated process by now.
 */
const holder = (
  path: string,
  staleAfter = STALE_MS,
): Effect.Effect<"free" | "live" | "stale", LeaseIo> =>
  io(path, async () => {
    const [text, info] = await Promise.all([readFile(path, "utf8"), stat(path)])
    const pid = Number.parseInt(text, 10)
    // A file just created has no process id yet; the heartbeat time alone speaks for it.
    if (!Number.isNaN(pid) && !alive(pid)) return "stale" as const
    return Date.now() - info.mtimeMs > staleAfter ? ("stale" as const) : ("live" as const)
  }).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed("free" as const),
    ),
  )

/**
 * Whether `path` is a heavy-check lease file that a live holder has now: a file named like one,
 * whose process is alive and whose heartbeat is fresh. A path that is missing, that names another
 * kind of file, or whose holder has died or stopped beating is not, so a process that kept the path
 * (in its environment, say) after the lease was released cannot pass for a holder of one.
 */
export const isLiveLease = (path: string): Effect.Effect<boolean> =>
  FILE.test(basename(path))
    ? holder(path).pipe(
        Effect.map((state) => state === "live"),
        Effect.orElseSucceed(() => false),
      )
    : Effect.succeed(false)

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

/** The names of the files in `directory` that `pattern` matches and that a live process holds. */
const liveFiles = (directory: string, pattern: RegExp) =>
  io(directory, () => readdir(directory)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed([] as ReadonlyArray<string>),
    ),
    Effect.flatMap((names) =>
      Effect.filter(
        names.filter((name) => pattern.test(name)),
        (name) => holder(join(directory, name)).pipe(Effect.map((state) => state === "live")),
      ),
    ),
  )

/** The number of heavy checks holding the lease now (a lease file of a dead holder is not one). */
export const liveLeases = (directory: string) =>
  liveFiles(directory, FILE).pipe(Effect.map((names) => names.length))

/** A heavy check as its lease or waiting file describes it to every other session of the machine. */
export const HeavyJob = Schema.Struct({
  command: Schema.String,
  folder: Schema.String,
  /** When it took its slot or began to wait, in epoch milliseconds. */
  since: Schema.Finite,
  /** Whether it goes before the others in line, because the user is waiting for it. */
  first: Schema.Boolean,
})
/** A decoded description of a heavy check. */
export type HeavyJob = typeof HeavyJob.Type

const decodeJob = Schema.decodeUnknownOption(Schema.fromJsonString(HeavyJob), {
  onExcessProperty: "error",
})

/**
 * The live files that `pattern` matches with the job each one describes, which is absent in a file
 * written by a version that described none or described it in another way.
 */
const liveJobs = (directory: string, pattern: RegExp) =>
  liveFiles(directory, pattern).pipe(
    Effect.flatMap((names) =>
      Effect.forEach(names, (name) =>
        io(join(directory, name), () => readFile(join(directory, name), "utf8")).pipe(
          Effect.orElseSucceed(() => ""),
          Effect.map((text) => ({
            name,
            job: Option.getOrUndefined(decodeJob(text.slice(text.indexOf("\n") + 1))),
          })),
        ),
      ),
    ),
  )

/** Whether `a` is served before `b`: what the user waits for first, then who came first. */
const goesBefore = (
  a: { readonly name: string; readonly job: HeavyJob },
  b: { readonly name: string; readonly job: HeavyJob },
): boolean =>
  a.job.first === b.job.first
    ? a.job.since === b.job.since
      ? a.name < b.name
      : a.job.since < b.job.since
    : a.job.first

/** The heavy checks of every session of this user on the machine, for a caller to weigh its own. */
export interface HeavyWork {
  /** The checks that hold a slot; undefined for one whose file does not describe it. */
  readonly running: ReadonlyArray<HeavyJob | undefined>
  /** The checks in line, in the order in which they are served. */
  readonly waiting: ReadonlyArray<HeavyJob>
}

const queue = (directory: string) =>
  liveJobs(directory, WAITING).pipe(
    Effect.map((rows) =>
      rows
        .flatMap(({ name, job }) => (job === undefined ? [] : [{ name, job }]))
        .toSorted((a, b) => (goesBefore(a, b) ? -1 : 1)),
    ),
  )

/** Reads which heavy checks run and wait under the lease in `directory` now. */
export const heavyWork = (directory: string): Effect.Effect<HeavyWork, LeaseIo> =>
  Effect.all({
    running: liveJobs(directory, FILE).pipe(Effect.map((rows) => rows.map(({ job }) => job))),
    waiting: queue(directory).pipe(Effect.map((rows) => rows.map(({ job }) => job))),
  })

/** A graphics card and how much of it is in use. */
export interface GraphicsCard {
  readonly name: string
  readonly memoryUsedMiB: number
  readonly memoryTotalMiB: number
  readonly busyPercent: number
}

/** Reads the output of {@link graphicsCards}' query; a line that is not a full reading is left out. */
export const parseGraphicsCards = (output: string): ReadonlyArray<GraphicsCard> =>
  output.split("\n").flatMap((line) => {
    const [busyPercent, memoryTotalMiB, memoryUsedMiB, ...name] = line
      .split(",")
      .map((part) => part.trim())
      .toReversed()
    const card = {
      name: name.toReversed().join(", "),
      memoryUsedMiB: Number(memoryUsedMiB || Number.NaN),
      memoryTotalMiB: Number(memoryTotalMiB || Number.NaN),
      busyPercent: Number(busyPercent || Number.NaN),
    }
    return card.name !== "" &&
      [card.memoryUsedMiB, card.memoryTotalMiB, card.busyPercent].every(Number.isFinite)
      ? [card]
      : []
  })

/**
 * The machine's graphics cards, from `nvidia-smi`; undefined where that program is missing, fails
 * or does not answer within 5 seconds, which says nothing about whether a card is there.
 */
export const graphicsCards = (
  env: Readonly<Record<string, string>>,
): Effect.Effect<ReadonlyArray<GraphicsCard> | undefined> =>
  spawn(
    "nvidia-smi",
    ["--query-gpu=name,memory.used,memory.total,utilization.gpu", "--format=csv,noheader,nounits"],
    { cwd: "/", env },
  ).pipe(
    Effect.map(({ code, stdout }) =>
      code === 0 ? parseGraphicsCards(new TextDecoder().decode(stdout)) : undefined,
    ),
    Effect.timeoutOption("5 seconds"),
    Effect.map(Option.getOrUndefined),
    Effect.catchDefect(() => Effect.succeed(undefined)),
  )

/** CPU time summed over every core, in milliseconds since boot: what was idle, and all of it. */
export interface CpuTimes {
  readonly idle: number
  readonly total: number
}

/**
 * The operating system's CPU times now, or undefined where it gives none. Time spent waiting for
 * input and output is left out of both figures on Linux, so a machine that mostly waits on a disk
 * reads busier than it is, the safe side for admission.
 */
export const systemCpuTimes = (): CpuTimes | undefined => {
  try {
    let idle = 0
    let total = 0
    for (const { times } of cpus()) {
      idle += times.idle
      total += times.user + times.nice + times.sys + times.idle + times.irq
    }
    return total > 0 ? { idle, total } : undefined
  } catch {
    return undefined
  }
}

/**
 * The cores kept busy between two samples of {@link CpuTimes}, of `cores` the machine offers, or
 * undefined when either sample is missing or no time passed between them.
 */
export const busyCoresBetween = (
  before: CpuTimes | undefined,
  after: CpuTimes | undefined,
  cores: number,
): number | undefined => {
  if (before === undefined || after === undefined) return undefined
  const total = after.total - before.total
  if (!(total > 0)) return undefined
  const idle = Math.min(total, Math.max(0, after.idle - before.idle))
  return cores * (1 - idle / total)
}

/** How long a reading samples the CPU: long enough for many scheduler ticks, short for a command. */
export const CPU_SAMPLE_MS = 250

/** What a caller may change about how the machine is read. */
export interface ReadOptions {
  /**
   * How long to sample the CPU, in milliseconds; 0 skips the sample. {@link CPU_SAMPLE_MS} when
   * absent.
   */
  readonly sampleMs?: number
  /** Where CPU times come from; the operating system's when absent. */
  readonly cpuTimes?: () => CpuTimes | undefined
}

/**
 * Reads this machine now: logical cores, free memory, the one-minute load average, the heavy checks
 * holding the lease in `directory` and the cores kept busy during a short sample of the CPU
 * (`busyCores`: the load average lags by a minute and counts threads waiting on a disk, so it
 * refuses work on a machine that is already quiet again). The sample is absent where the system
 * gives no CPU times or `sampleMs` is 0, and a reader then falls back to the load average. The
 * reading is used at once and never stored, so a record, report or config never carries a number
 * that belongs to one machine.
 */
export const readMachine = (
  directory: string,
  options: ReadOptions = {},
): Effect.Effect<MachineReading> =>
  Effect.gen(function* () {
    const sampleMs = options.sampleMs ?? CPU_SAMPLE_MS
    const source = options.cpuTimes ?? systemCpuTimes
    const cores = availableParallelism()
    const before = sampleMs > 0 ? source() : undefined
    const heavyChecks = yield* liveLeases(directory).pipe(Effect.orElseSucceed(() => 0))
    if (before !== undefined) yield* Effect.sleep(sampleMs)
    const busyCores = busyCoresBetween(before, before === undefined ? undefined : source(), cores)
    return {
      cores,
      freeMemoryBytes: freemem(),
      loadAverage: loadavg()[0] ?? 0,
      heavyChecks,
      ...(busyCores === undefined ? {} : { busyCores }),
      takenAt: Date.now(),
    } satisfies MachineReading
  })

/** A held slot of the lease. */
export interface Lease {
  readonly slot: number
  readonly path: string
}

let drafts = 0

/**
 * The private file a lease file is written to before it is linked into place, unique to this call:
 * contenders of one process create the same lease file at once.
 */
const draftOf = (path: string) =>
  join(dirname(path), `.${basename(path)}.${process.pid}.${(drafts += 1)}.draft`)

const DRAFT = /^\.(?:heavy-\d+\.lease(?:\.cleanup)?|waiting-\d+-\d+\.wait)\.(\d+)\.\d+\.draft$/

/**
 * Creates `path` holding this process's id, and the job it describes below it, only when it is
 * missing. The id is written to a private draft first and the draft is hard-linked to `path`, which
 * fails on an existing file, so the file never exists without its id: a signal that comes between
 * creating an empty file and writing the id would leave a lease that {@link releaseOwnLeasesSync}
 * cannot tell is its own.
 */
const created = (path: string, job?: HeavyJob) => {
  const draft = draftOf(path)
  return io(path, () =>
    writeFile(draft, `${process.pid}\n${job === undefined ? "" : JSON.stringify(job)}`).then(() =>
      link(draft, path).then(
        () => unlink(draft).then(() => true),
        (error: unknown) => unlink(draft).then(() => Promise.reject(error)),
      ),
    ),
  ).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "EEXIST"),
      () => Effect.succeed(false),
    ),
  )
}

const unlinked = (path: string) =>
  io(path, () => unlink(path)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.void,
    ),
  )

/**
 * Takes the cleanup lock of a slot, or returns false while another contender holds it. A lock that
 * outlived its holder (the process died mid-takeover) is moved aside under a name of its own and
 * judged again there: an abandoned one is dropped, and a live contender's, which another contender
 * may have put in its place, is put back.
 */
const lockCleanup = (lock: string): Effect.Effect<boolean, LeaseIo> =>
  Effect.gen(function* () {
    if (yield* created(lock)) return true
    if ((yield* holder(lock, CLEANUP_STALE_MS)) !== "stale") return false
    const aside = `${lock}.${process.pid}.${crypto.randomUUID()}`
    const moved = yield* io(lock, () => rename(lock, aside)).pipe(
      Effect.as(true),
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed(false),
      ),
    )
    if (moved && (yield* holder(aside, CLEANUP_STALE_MS)) !== "stale")
      yield* io(lock, () => link(aside, lock)).pipe(
        Effect.catchIf(
          (error) => hasCode(error.cause, "EEXIST"),
          () => Effect.void,
        ),
      )
    if (moved) yield* unlinked(aside)
    return yield* created(lock)
  })

/**
 * Takes over a slot whose file is not live. Contenders that found the same stale file queue on the
 * slot's cleanup lock, and only the one holding it judges the file again, removes it and creates
 * its own, so a file created by the winner is never removed as if it were the stale one. Plain
 * creation (`created`) needs no lock, since it only ever succeeds on a missing file.
 */
const takeOver = (path: string, job?: HeavyJob) => {
  const lock = `${path}.cleanup`
  return Effect.acquireUseRelease(
    lockCleanup(lock),
    (locked) =>
      locked
        ? holder(path).pipe(
            Effect.flatMap((state) =>
              state === "live"
                ? Effect.succeed(false)
                : (state === "stale" ? unlinked(path) : Effect.void).pipe(
                    Effect.andThen(created(path, job)),
                  ),
            ),
          )
        : Effect.succeed(false),
    (locked) => (locked ? Effect.ignore(unlinked(lock)) : Effect.void),
  )
}

/** Takes the first free slot below `slots`, clearing the file of a dead holder, or undefined. */
const tryAcquire = (directory: string, slots: number, job?: HeavyJob) =>
  Effect.gen(function* () {
    for (let slot = 0; slot < slots; slot++) {
      const path = join(directory, `heavy-${slot}.lease`)
      if (yield* created(path, job)) return { slot, path } satisfies Lease
      if ((yield* holder(path)) === "live") continue
      if (yield* takeOver(path, job)) return { slot, path } satisfies Lease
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
  /** What the check is, for the other sessions of the machine to see. */
  readonly job?: Pick<HeavyJob, "command" | "folder">
  /** Goes before the others in line, for work the user is using or waiting for. */
  readonly first?: boolean
}

const MINUTE_MS = 60_000

/** How long ago `since` was, in whole minutes. */
export const minutesSince = (since: number): number =>
  Math.max(0, Math.floor((Date.now() - since) / MINUTE_MS))

let waits = 0

/**
 * Waits for a free slot of the heavy-check lease and takes it. The number of slots is derived from
 * the machine at each attempt (see `heavySlots`). A waiter sleeps until the folder changes, with a
 * timer only to notice a holder that died, so it never polls; `onWait` runs once with the reason
 * when the first attempt fails.
 *
 * Contenders are served in the order they came, those with `first` before the others: one that has
 * to wait leaves a file in the folder that says so, and a contender with a live one before it does
 * not try for a slot.
 */
export const acquireLease = (directory: string, options: LeaseOptions = {}) =>
  Effect.gen(function* () {
    yield* io(directory, () => mkdir(directory, { recursive: true, mode: 0o700 }))
    const watching = yield* openWatch(directory)
    const described = (since: number): HeavyJob => ({
      command: options.job?.command ?? "",
      folder: options.job?.folder ?? "",
      since,
      first: options.first === true,
    })
    const place = {
      name: `waiting-${process.pid}-${(waits += 1)}.wait`,
      job: described(Date.now()),
    }
    const placeFile = join(directory, place.name)
    const attempts = Effect.gen(function* () {
      let announced = false
      while (true) {
        // The slot count asks for cores and memory only, so no CPU sample delays the attempt.
        const reading = yield* readMachine(directory, { sampleMs: 0 })
        const slots = (options.slots ?? heavySlots)(reading)
        const ahead = (yield* queue(directory)).filter((row) => goesBefore(row, place)).length
        const lease =
          ahead > 0
            ? undefined
            : yield* tryAcquire(
                directory,
                slots,
                options.job === undefined ? undefined : described(Date.now()),
              )
        if (lease !== undefined) return lease
        if (!announced) {
          announced = true
          yield* created(placeFile, place.job)
          // Counted again after the failed attempt: a contender that took a slot in between would
          // otherwise leave the message with the count from before it.
          const running = yield* heavyWork(directory).pipe(
            Effect.map((work) => work.running),
            Effect.orElseSucceed(() => []),
          )
          const holders = running.flatMap((job) =>
            job === undefined
              ? []
              : [`${job.command} (${basename(job.folder)}, ${minutesSince(job.since)} min)`],
          )
          yield* (options.onWait ?? (() => Effect.void))(
            [
              `waiting for a heavy-check slot: ${running.length} of ${slots} in use on ${reading.cores} cores`,
              ...(holders.length === 0 ? [] : [`running: ${holders.join(", ")}`]),
              ...(ahead === 0 ? [] : [`${ahead} ahead in line`]),
            ].join("; "),
          )
        }
        yield* watching.wait
      }
    })
    return yield* attempts.pipe(
      Effect.raceFirst(heartbeat(placeFile)),
      Effect.ensuring(Effect.ignore(unlinked(placeFile))),
      Effect.ensuring(watching.close),
    )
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

/**
 * Removes every lease and waiting file in `directory` that names this process, for a signal handler
 * that must finish before the process exits. It needs no record of the lease, so it also covers one
 * taken a moment ago whose acquisition has not returned yet. A file that names another process, or
 * that is gone, is left alone, and no failure escapes.
 */
export const releaseOwnLeasesSync = (directory: string): void => {
  let names: ReadonlyArray<string> = []
  try {
    names = readdirSync(directory)
  } catch {
    // No lease folder, so no lease to release.
  }
  for (const name of names.filter((name) => FILE.test(name) || WAITING.test(name))) {
    const path = join(directory, name)
    try {
      if (Number.parseInt(readFileSync(path, "utf8"), 10) === process.pid) unlinkSync(path)
    } catch {
      // Gone already, or not ours to remove: the next contender clears a dead file.
    }
  }
  // A draft left by a signal that came while a lease file was being created.
  for (const name of names.filter((name) => DRAFT.exec(name)?.[1] === String(process.pid))) {
    try {
      unlinkSync(join(directory, name))
    } catch {
      // Gone already.
    }
  }
}

/**
 * Sends `signal` to the process group that `pid` leads (a process started as a group leader), so
 * the programs it started receive it too; falls back to the process alone where no group answers. A
 * process that is gone is left alone and no failure escapes, for use in a signal handler.
 */
export const signalGroup = (pid: number, signal: NodeJS.Signals): void => {
  try {
    process.kill(-pid, signal)
  } catch {
    try {
      process.kill(pid, signal)
    } catch {
      // Already gone.
    }
  }
}

/**
 * Lowers the processor priority of a process that has just started, and so of everything it starts,
 * so that heavy work gives way to the programs the user is using. A system that refuses, or a
 * process that already ended, leaves it as it is.
 */
export const giveWay = (pid: number): void => {
  try {
    if (getPriority(pid) < 10) setPriority(pid, 10)
  } catch {
    // Runs at the normal priority.
  }
}

/** Shows that the process behind a lease or waiting file is alive while it runs; never completes. */
const heartbeat = (path: string) =>
  Effect.forever(
    Effect.sleep(HEARTBEAT_MS).pipe(
      Effect.andThen(io(path, () => utimes(path, new Date(), new Date()))),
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
    (lease) => use(lease).pipe(Effect.raceFirst(heartbeat(lease.path))),
    releaseLease,
  )
