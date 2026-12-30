import { createHash } from "node:crypto"
import { type FSWatcher, readdirSync, readFileSync, statfsSync, unlinkSync, watch } from "node:fs"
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
import {
  availableParallelism,
  cpus,
  freemem,
  getPriority,
  loadavg,
  setPriority,
  totalmem,
} from "node:os"
import { basename, dirname, join } from "node:path"

import { Data, Effect, Option, Schema } from "effect"

import {
  HEAVY_MEMORY_BYTES,
  heavyMemory,
  heavySlots,
  type MachineReading,
} from "../domain/budget.ts"
import type { Subprocess } from "../platform/index.ts"
import { commitFile, hasCode } from "../state/files.ts"
import { Conversation, lastSpoken, sameConversation } from "./conversation.ts"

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
const WAITING = /^waiting-(\d+-\d+)\.wait$/

/** A turn kept for a folder that is still preparing its heavy work; it lasts until its own time. */
const RESERVED = /^reserved-([\da-f]+)\.hold$/

/** The order the person gave to the jobs in line. */
const ORDER = "order.json"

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
  join(env.TMPDIR || env.TEMP || env.TMP || temp, `holyagent-lease-${process.getuid?.() ?? "user"}`)

/** The names of the files in `directory` that `pattern` matches and that a live process holds. */
const liveFiles = (directory: string, pattern: RegExp) =>
  io(directory, () => readdir(directory)).pipe(
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed([] as ReadonlyArray<string>),
    ),
    Effect.flatMap((names) =>
      Effect.filter(
        // By name, as a system gives them in an order of its own.
        names.filter((name) => pattern.test(name)).toSorted(),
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
  /** Whether it measures, so nothing else heavy may run beside it. */
  measure: Schema.optionalKey(Schema.Boolean),
  /** Whether it uses the graphics card, which one job has at a time. */
  card: Schema.optionalKey(Schema.Boolean),
  /** Whether it mostly writes to the disk, which one job does at a time. */
  disk: Schema.optionalKey(Schema.Boolean),
  /** What it uses that sessions share, such as a screen, and that one job has at a time. */
  uses: Schema.optionalKey(Schema.String),
  /** How long it should take. */
  minutes: Schema.optionalKey(Schema.Finite),
  /** Whether `minutes` is what the same command took the last time, and not what its caller said. */
  asLastTime: Schema.optionalKey(Schema.Boolean),
  /** The most memory the same command used the last time, in bytes. */
  memory: Schema.optionalKey(Schema.Finite),
  /** The turn it took over from a reservation, which stays its id in line. */
  turn: Schema.optionalKey(Schema.String),
  /** When a reservation ends, in epoch milliseconds; a job has none. */
  until: Schema.optionalKey(Schema.Finite),
  /** The conversation it belongs to; a version before it gives none. */
  from: Schema.optionalKey(Conversation),
})
/** A decoded description of a heavy check. */
export type HeavyJob = typeof HeavyJob.Type

// Sessions of different versions share the folder: a key that a later one adds must not hide the
// job from this one, which would then run beside a measurement or skip the job in line.
const decodeJob = Schema.decodeUnknownOption(Schema.fromJsonString(HeavyJob))

const Order = Schema.Struct({
  ids: Schema.Array(Schema.String),
  /** What the person said, for the other sessions to see who decided. */
  said: Schema.String,
  at: Schema.Finite,
})
const decodeOrder = Schema.decodeUnknownOption(Schema.fromJsonString(Order))

const HOLD = "hold.json"
/** How long a project stays first after its last job, so a forgotten hold does not keep the machine. */
export const HOLD_MINUTES = 120

const Hold = Schema.Struct({
  /** The repository, by its key in {@link Conversation}. */
  project: Schema.String,
  name: Schema.String,
  /** What the person said, for the other sessions to see who decided. */
  said: Schema.String,
  at: Schema.Finite,
  /** When it ends by itself, in epoch milliseconds. Each job of the project moves it. */
  end: Schema.Finite,
})
/** The project the person put first, which keeps the machine between its jobs too. */
export type Hold = typeof Hold.Type
const decodeHold = Schema.decodeUnknownOption(Schema.fromJsonString(Hold))

const isOf = (job: HeavyJob | undefined, hold: Hold): boolean => job?.from?.project === hold.project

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
            pid: Number.parseInt(text, 10),
            job: Option.getOrUndefined(decodeJob(text.slice(text.indexOf("\n") + 1))),
          })),
        ),
      ),
    ),
  )

/** A job in line, or a turn kept for one. */
interface Place {
  readonly name: string
  readonly job: HeavyJob
}

const reservedAs = (id: string) => `reserved-${id}.hold`

/** What names a place in line to the person and to the other sessions. */
const placeId = ({ name, job }: Place): string =>
  job.turn ?? WAITING.exec(name)?.[1] ?? RESERVED.exec(name)?.[1] ?? name

const MINUTE_MS = 60_000

/** How long a job counts as taking when nothing says it. */
const USUAL_MINUTES = 5

/** How much more a minute in line counts for the conversation the person wrote to last. */
const SPOKEN_WEIGHT = 4

/**
 * How much a job in line has earned its turn: how long it waited against how long it takes, so that
 * a short one passes a long one, and a long one still gets there by waiting. Work of the
 * conversation the person wrote to last earns it faster, since that is what they are looking at.
 */
const earned = (job: HeavyJob, spoken: Conversation | undefined, now: number): number => {
  // A turn has no length yet, and the job that takes it over keeps the place the turn had.
  const known = job.until === undefined && job.turn === undefined ? job.minutes : undefined
  const minutes = Math.max(known ?? USUAL_MINUTES, 0.5)
  const ratio = 1 + Math.max(0, now - job.since) / MINUTE_MS / minutes
  return job.from !== undefined && sameConversation(job.from, spoken)
    ? ratio * SPOKEN_WEIGHT
    : ratio
}

/**
 * The places in the order of service: the project put first, then as the person ordered, then
 * `first`, then {@link earned}.
 */
const inOrder = (
  places: ReadonlyArray<Place>,
  ids: ReadonlyArray<string>,
  spoken: Conversation | undefined,
  hold: Hold | undefined,
): ReadonlyArray<Place> => {
  const held = ({ job }: Place) => Number(hold !== undefined && isOf(job, hold))
  const now = Date.now()
  const rank = (place: Place) => {
    const at = ids.indexOf(placeId(place))
    return at === -1 ? ids.length : at
  }
  // A job that took over a turn stands exactly where the turn stood, for itself and for the others.
  const stands = ({ name, job }: Place) => (job.turn === undefined ? name : reservedAs(job.turn))
  return places.toSorted(
    (a, b) =>
      held(b) - held(a) ||
      rank(a) - rank(b) ||
      Number(b.job.first) - Number(a.job.first) ||
      earned(b.job, spoken, now) - earned(a.job, spoken, now) ||
      a.job.since - b.job.since ||
      (stands(a) < stands(b) ? -1 : 1),
  )
}

/** The text of a file of the lease folder, empty for one that is gone. */
const textOf = (path: string) =>
  io(path, () => readFile(path, "utf8")).pipe(Effect.orElseSucceed(() => ""))

/** The turns kept now; the file of one that ended stays until its folder reserves or runs again. */
const reservations = (directory: string) =>
  io(directory, () => readdir(directory)).pipe(
    Effect.orElseSucceed((): ReadonlyArray<string> => []),
    Effect.flatMap((names) =>
      Effect.forEach(
        names.filter((name) => RESERVED.test(name)),
        (name) =>
          textOf(join(directory, name)).pipe(
            Effect.map((text): ReadonlyArray<Place> => {
              const job = Option.getOrUndefined(decodeJob(text))
              return (job?.until ?? 0) > Date.now() && job !== undefined ? [{ name, job }] : []
            }),
          ),
      ),
    ),
    Effect.map((places) => places.flat()),
  )

const orderIn = (directory: string) =>
  textOf(join(directory, ORDER)).pipe(
    Effect.map((text) => Option.getOrUndefined(decodeOrder(text))),
  )

/** The hold of the project that goes first now. A job of it that runs long keeps it. */
const holdIn = (directory: string) =>
  Effect.gen(function* () {
    const hold = Option.getOrUndefined(decodeHold(yield* textOf(join(directory, HOLD))))
    if (hold === undefined || hold.end > Date.now()) return hold
    const running = yield* liveJobs(directory, FILE)
    return running.some(({ job }) => isOf(job, hold)) ? hold : undefined
  })

/** The places in line in the order of service, `mine` among them when it is not there yet. */
const queue = (directory: string, mine?: Place) =>
  Effect.gen(function* () {
    const waiting = (yield* liveJobs(directory, WAITING)).flatMap(({ name, job }) =>
      job === undefined ? [] : [{ name, job }],
    )
    const kept = yield* reservations(directory)
    const order = yield* orderIn(directory)
    const others = [...waiting, ...kept].filter(
      ({ name, job }) => name !== mine?.name && (mine === undefined || !isTurnOf(name, job, mine)),
    )
    return inOrder(
      mine === undefined ? others : [...others, mine],
      order?.ids ?? [],
      yield* lastSpoken(directory),
      yield* holdIn(directory),
    )
  })

/** Whether the place is the reservation that `mine` takes over. */
const isTurnOf = (name: string, job: HeavyJob, mine: Place): boolean =>
  job.until !== undefined && RESERVED.exec(name)?.[1] === mine.job.turn

/** A job in line as {@link heavyWork} gives it, with the id that `lease order` takes. */
export type WaitingJob = HeavyJob & { readonly id: string }

/** The heavy checks of every session of this user on the machine, for a caller to weigh its own. */
export interface HeavyWork {
  /** The checks that hold a slot; undefined for one whose file does not describe it. */
  readonly running: ReadonlyArray<HeavyJob | undefined>
  /** The process that holds the slot of each of them; NaN where its file does not say it. */
  readonly holders: ReadonlyArray<number>
  /** The checks in line and the turns kept for one, in the order in which they are served. */
  readonly waiting: ReadonlyArray<WaitingJob>
  /** What the person said when they ordered the line; absent when none of it is still waiting. */
  readonly order?: { readonly said: string; readonly at: number }
  /** The project that goes first, while it does. */
  readonly hold?: Hold
}

/** Reads which heavy checks run and wait under the lease in `directory` now. */
export const heavyWork = (directory: string): Effect.Effect<HeavyWork, LeaseIo> =>
  Effect.gen(function* () {
    const held = yield* liveJobs(directory, FILE)
    const waiting = (yield* queue(directory)).map((place) => ({
      ...place.job,
      id: placeId(place),
    }))
    const order = yield* orderIn(directory)
    const hold = yield* holdIn(directory)
    return {
      ...(hold === undefined ? {} : { hold }),
      running: held.map(({ job }) => job),
      holders: held.map(({ pid }) => pid),
      waiting,
      ...(order !== undefined && waiting.some(({ id }) => order.ids.includes(id))
        ? { order: { said: order.said, at: order.at } }
        : {}),
    }
  })

const written = (directory: string, name: string, content: unknown) =>
  io(directory, () => mkdir(directory, { recursive: true, mode: 0o700 })).pipe(
    Effect.andThen(commitFile(join(directory, name), JSON.stringify(content))),
    Effect.mapError((cause) => new LeaseIo({ path: join(directory, name), cause })),
  )

const HOLD_MS = HOLD_MINUTES * MINUTE_MS

/** Puts a project first until {@link endHold}, or until it had no heavy job for a while. */
export const holdFor = (directory: string, hold: Pick<Hold, "project" | "name" | "said">) =>
  written(directory, HOLD, { ...hold, at: Date.now(), end: Date.now() + HOLD_MS })

/** Ends the hold. */
export const endHold = (directory: string) => unlinked(join(directory, HOLD))

/** Keeps the project of `from` first for a while more, if it is. */
const renewHold = (directory: string, from: Conversation | undefined) =>
  holdIn(directory).pipe(
    Effect.flatMap((hold) =>
      hold === undefined || from?.project !== hold.project
        ? Effect.void
        : written(directory, HOLD, { ...hold, end: Date.now() + HOLD_MS }),
    ),
    Effect.ignore,
  )

/**
 * Puts the places with these ids at the head of the line, in this order, and keeps the person's
 * words beside it. Returns the ids that are not in line, and changes nothing when there is one.
 */
export const orderLine = (directory: string, ids: ReadonlyArray<string>, said: string) =>
  Effect.gen(function* () {
    const known = (yield* queue(directory)).map(placeId)
    const unknown = ids.filter((id) => !known.includes(id))
    if (unknown.length === 0) yield* written(directory, ORDER, { ids, said, at: Date.now() })
    return unknown
  })

const keyOf = (text: string) => createHash("sha1").update(text).digest("hex").slice(0, 8)
const reservedFile = (folder: string) => reservedAs(keyOf(folder))

/**
 * Keeps a turn for the heavy work that `job.folder` is preparing, until `until`: the others in line
 * see it as a job that waits, and the next `lease run` from that folder takes it. A folder has one,
 * so reserving again moves its end and keeps its place.
 */
export const reserveTurn = (
  directory: string,
  job: Omit<HeavyJob, "since" | "turn"> & { readonly until: number },
) =>
  Effect.gen(function* () {
    const name = reservedFile(job.folder)
    const held = (yield* reservations(directory)).find((place) => place.name === name)
    yield* written(directory, name, { ...job, since: held?.job.since ?? Date.now() })
    return keyOf(job.folder)
  })

/** Gives back the turn kept for `folder`; false when there was none. */
export const cancelTurn = (directory: string, folder: string) =>
  Effect.gen(function* () {
    const held = (yield* reservations(directory)).some(({ name }) => name === reservedFile(folder))
    yield* unlinked(join(directory, reservedFile(folder)))
    return held
  })

const Took = Schema.Struct({
  /** Absent for a command that has not succeeded yet. */
  minutes: Schema.optionalKey(Schema.Finite),
  /** In bytes; absent where the system does not say. */
  memory: Schema.optionalKey(Schema.Finite),
})
/** What a command took: how many minutes when it last succeeded, and how much memory. */
export type Took = typeof Took.Type
const decodeTook = Schema.decodeUnknownOption(Schema.fromJsonString(Took))
const tookFile = (job: Pick<HeavyJob, "command" | "folder">) =>
  `took-${keyOf(`${job.folder}\n${job.command}`)}.json`

/** What the same command took the last time in this folder. */
export const lastTook = (directory: string, job: Pick<HeavyJob, "command" | "folder">) =>
  textOf(join(directory, tookFile(job))).pipe(
    Effect.map((text): Took => Option.getOrElse(decodeTook(text), () => ({}))),
  )

/** Keeps what the command took, for {@link lastTook}. */
export const recordTook = (
  directory: string,
  job: Pick<HeavyJob, "command" | "folder">,
  took: Took,
) => written(directory, tookFile(job), took).pipe(Effect.ignore)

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

/**
 * The share of the last ten seconds in which something waited on the disk, in percent, or undefined
 * where the system does not say (only Linux does).
 */
export const diskWaitPercent = (): number | undefined => {
  try {
    const some = /^some avg10=([\d.]+)/m.exec(readFileSync("/proc/pressure/io", "utf8"))?.[1]
    return some === undefined ? undefined : Number(some)
  } catch {
    return undefined
  }
}

/** The type number Linux gives a folder that lives in memory (tmpfs). */
const TMPFS = 0x01021994

/**
 * How much of the machine's memory the files in its temporary folders hold, in bytes by folder, for
 * the folders that live in memory (`/tmp` on many Linux systems). Those files count against every
 * program until they are deleted. Empty where the temporary folders are on the disk.
 */
export const temporaryFilesInMemory = (
  folders: ReadonlyArray<string> = ["/tmp", "/dev/shm"],
): Readonly<Record<string, number>> =>
  process.platform !== "linux"
    ? {}
    : Object.fromEntries(
        folders.flatMap((folder) => {
          try {
            const { type, blocks, bfree, bsize } = statfsSync(folder)
            return type === TMPFS ? [[folder, (blocks - bfree) * bsize] as const] : []
          } catch {
            return []
          }
        }),
      )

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

/**
 * Wakes when a lease or a place in line appears or goes, or after the fallback; events before a
 * wait are kept. The drafts and cleanup locks of an attempt, a waiter's own included, and the
 * heartbeats change the folder too and wake nobody: a failed attempt would otherwise start the next
 * one at once.
 */
const openWatch = (directory: string) =>
  Effect.sync(() => {
    let fired = false
    let wake: (() => void) | undefined
    let watcher: FSWatcher | undefined
    try {
      watcher = watch(directory, (event, name) => {
        if (
          name !== null &&
          (event !== "rename" ||
            !(
              FILE.test(name) ||
              WAITING.test(name) ||
              RESERVED.test(name) ||
              name === ORDER ||
              name === HOLD
            ))
        )
          return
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
  readonly job?: Pick<
    HeavyJob,
    | "command"
    | "folder"
    | "measure"
    | "card"
    | "disk"
    | "uses"
    | "minutes"
    | "asLastTime"
    | "memory"
    | "from"
  >
  /** The memory of the machine and what is free of it, in bytes; as the system says when absent. */
  readonly memory?: { readonly total: number; readonly free: number }
  /** Reads how long things wait on the disk; {@link diskWaitPercent} when absent. */
  readonly diskWait?: () => number | undefined
  /** Goes before the others in line, for work the user is using or waiting for. */
  readonly first?: boolean
}

/** How long ago `since` was, in whole minutes. */
export const minutesSince = (since: number): number =>
  Math.max(0, Math.floor((Date.now() - since) / MINUTE_MS))

/** Whether one of `others` uses the same shared thing as `mine`. */
const shares = (mine: HeavyJob, others: ReadonlyArray<HeavyJob | undefined>): boolean =>
  mine.uses !== undefined && others.some((other) => other?.uses === mine.uses)

/**
 * Whether `mine` may not run beside `others`: a measurement runs alone, and the card, the disk and
 * each shared thing have one job.
 */
const clashes = (mine: HeavyJob, others: ReadonlyArray<HeavyJob | undefined>): boolean =>
  shares(mine, others) ||
  others.some(
    (other) =>
      mine.measure === true ||
      other?.measure === true ||
      (mine.card === true && other?.card === true) ||
      (mine.disk === true && other?.disk === true),
  )

/** How many of the jobs take a slot of the processor; one for the graphics card takes none. */
const onProcessor = (jobs: ReadonlyArray<HeavyJob | undefined>): number =>
  jobs.filter((job) => job?.card !== true).length

/** A running job as the message of a wait names it, with what is left of it where that is known. */
const describedHolder = (job: HeavyJob): string => {
  const ran = minutesSince(job.since)
  const left = job.minutes === undefined ? undefined : Math.ceil(job.minutes - ran)
  return `${job.command} (${[
    basename(job.folder),
    ...(job.measure === true ? ["measuring, so nothing else heavy runs"] : []),
    `${ran} min`,
    left === undefined
      ? "length unknown, as it was started without --minutes"
      : left > 0
        ? `about ${left} left`
        : "longer than expected",
  ].join(", ")})`
}

const memoryOf = (job: HeavyJob | undefined): number => job?.memory ?? HEAVY_MEMORY_BYTES

/**
 * Whether the memory carries `mine` beside `others`: what they are known to need fits in what all
 * heavy work may use, and `mine` in what is free now. What a job on the card holds is mostly on the
 * card, so for it only what is free now counts.
 */
const fitsMemory = (
  mine: HeavyJob,
  others: ReadonlyArray<HeavyJob | undefined>,
  { total, free }: { readonly total: number; readonly free: number },
): boolean => {
  const taken = others.reduce((sum, job) => sum + memoryOf(job), 0)
  return memoryOf(mine) <= (mine.card === true ? free : Math.min(free, heavyMemory(total) - taken))
}

/** From this share of time spent waiting on the disk, one more job makes the machine hard to use. */
const DISK_BUSY_PERCENT = 50

let waits = 0

/**
 * Waits for a free slot of the heavy-check lease and takes it. The number of slots is derived from
 * the machine at each attempt (see `heavySlots`). A waiter sleeps until a lease or a place in line
 * changes, with a timer only to notice a holder that died, so it never polls; `onWait` runs once
 * with the reason when the first attempt fails.
 *
 * Contenders are served as the person ordered them, then those with `first`, then by what they
 * {@link earned}: one that has to wait leaves a file in the folder that says so, and the ones after
 * it start only when a slot is left over for them. A measurement waits until nothing else runs, and
 * nothing starts beside it or ahead of its turn; a job for the graphics card waits for the one that
 * has it and takes no slot of the processor. Nothing starts beside a job when the memory does not
 * carry both, by what each used the last time. While the disk is busy nothing starts beside a job
 * that runs; with none running it is another program's doing, and waiting for that could take
 * forever. A turn that `job.folder` reserved is taken over with its place.
 */
export const acquireLease = (directory: string, options: LeaseOptions = {}) =>
  Effect.gen(function* () {
    yield* io(directory, () => mkdir(directory, { recursive: true, mode: 0o700 }))
    const watching = yield* openWatch(directory)
    const kept =
      options.job === undefined
        ? undefined
        : (yield* reservations(directory)).find(
            ({ name }) => name === reservedFile(options.job?.folder ?? ""),
          )
    const described = (since: number): HeavyJob => ({
      command: "",
      folder: "",
      ...options.job,
      since,
      first: options.first === true || kept?.job.first === true,
      ...(kept === undefined ? {} : { turn: placeId(kept) }),
    })
    const place = {
      name: `waiting-${process.pid}-${(waits += 1)}.wait`,
      job: described(kept?.job.since ?? Date.now()),
    }
    const placeFile = join(directory, place.name)
    const attempts = Effect.gen(function* () {
      let announced = false
      while (true) {
        // The slot count asks for cores and memory only, so no CPU sample delays the attempt.
        const reading = yield* readMachine(directory, { sampleMs: 0 })
        const slots = (options.slots ?? heavySlots)(reading)
        const line = yield* queue(directory, place)
        const ahead = line.slice(0, line.indexOf(place)).map(({ job }) => job)
        const running = (yield* liveJobs(directory, FILE)).map(({ job }) => job)
        const memory = options.memory ?? { total: totalmem(), free: reading.freeMemoryBytes }
        // Alone it always may: it meets the ceiling of its own, and waiting would not end.
        const fits = running.length === 0 || fitsMemory(place.job, [...running, ...ahead], memory)
        const free = place.job.card === true || onProcessor([...running, ...ahead]) < slots
        const diskBusy =
          running.length > 0 && ((options.diskWait ?? diskWaitPercent)() ?? 0) >= DISK_BUSY_PERCENT
        const hold = yield* holdIn(directory)
        const keptOut = hold !== undefined && !isOf(place.job, hold)
        const lease =
          !keptOut && free && fits && !diskBusy && !clashes(place.job, [...running, ...ahead])
            ? yield* tryAcquire(
                directory,
                // The jobs on the graphics card hold a file too, beside the slots.
                place.job.card === true
                  ? Math.max(slots, running.length) + 1
                  : slots + running.length - onProcessor(running),
                options.job === undefined ? undefined : described(Date.now()),
              )
            : undefined
        if (lease !== undefined) {
          // One that started at the same moment did not see this one, nor this one it: both step
          // back, and their places in line then say who goes first.
          const beside = (yield* liveJobs(directory, FILE)).filter(
            ({ name }) => name !== basename(lease.path),
          )
          if (
            !clashes(
              place.job,
              beside.map(({ job }) => job),
            )
          ) {
            yield* renewHold(directory, place.job.from)
            return lease
          }
          yield* releaseLease(lease)
        }
        if (!announced) {
          announced = true
          yield* created(placeFile, place.job)
          // Counted again after the failed attempt: a contender that took a slot in between would
          // otherwise leave the message with the count from before it.
          const now = yield* heavyWork(directory).pipe(
            Effect.map((work) => work.running),
            Effect.orElseSucceed((): HeavyWork["running"] => []),
          )
          const holders = now.flatMap((job) => (job === undefined ? [] : [describedHolder(job)]))
          yield* (options.onWait ?? (() => Effect.void))(
            [
              keptOut
                ? `waiting for ${hold.name}, which the user put first (“${hold.said}”) until all of its work is done`
                : diskBusy
                  ? "waiting for the disk, which what runs keeps busy"
                  : free && !fits
                    ? "waiting for memory: what this command needs does not fit beside what runs"
                    : free && shares(place.job, [...running, ...ahead])
                      ? `waiting for ${place.job.uses}, which one job uses at a time`
                      : place.job.card === true
                        ? "waiting for the graphics card, or for the measurement that keeps it"
                        : `waiting for a heavy-check slot: ${onProcessor(now)} of ${slots} in use on ${reading.cores} cores`,
              ...(holders.length === 0 ? [] : [`running: ${holders.join(", ")}`]),
              ...(ahead.length === 0 ? [] : [`${ahead.length} ahead in line`]),
              "light work needs no slot and can go on meanwhile",
            ].join("; "),
          )
        }
        yield* watching.wait
      }
    })
    return yield* attempts.pipe(
      Effect.raceFirst(heartbeat(placeFile)),
      Effect.ensuring(Effect.ignore(unlinked(placeFile))),
      Effect.ensuring(
        kept === undefined ? Effect.void : Effect.ignore(unlinked(join(directory, kept.name))),
      ),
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
 * so that heavy work gives way to the programs the user is using. macOS can refuse in the moment a
 * process starts, so it is tried again for about a second. A system that keeps refusing leaves the
 * process as it is.
 */
export const giveWay = (child: Subprocess, tries = 20): void => {
  if (child.exitCode !== null || child.signalCode !== null) return
  try {
    if (getPriority(child.pid) >= 10) return
    setPriority(child.pid, 10)
  } catch {
    // Tried again below.
  }
  if (tries > 1) setTimeout(() => giveWay(child, tries - 1), 50).unref()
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
    (lease) => releaseLease(lease).pipe(Effect.ensuring(renewHold(directory, options?.job?.from))),
  )
