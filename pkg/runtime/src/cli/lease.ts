import { availableParallelism, tmpdir } from "node:os"
import { dirname, resolve } from "node:path"

import { heavySlots } from "@holyagent/core/domain/budget.ts"
import { watchMemory, withCeiling } from "@holyagent/core/lease/ceiling.ts"
import { conversationOf, projectName } from "@holyagent/core/lease/conversation.ts"
import { graphicsCards } from "@holyagent/core/lease/graphics.ts"
import {
  busyCoresBetween,
  cancelTurn,
  diskWaitPercent,
  giveWay,
  type HeavyJob,
  endHold,
  heavyWork,
  HOLD_MINUTES,
  type Hold,
  holdFor,
  isLiveLease,
  lastTook,
  type Lease,
  leaseDirectory,
  minutesSince,
  orderLine,
  readMachine,
  recordTook,
  releaseOwnLeasesSync,
  reserveTurn,
  signalGroup,
  systemCpuTimes,
  temporaryFilesInMemory,
  type WaitingJob,
  withLease,
} from "@holyagent/core/lease/lease.ts"
import { busyUnder } from "@holyagent/core/lease/usage.ts"
import { spawnProcess, type Subprocess } from "@holyagent/core/platform/index.ts"
import { definedEnv } from "@holyagent/core/setup/environment.ts"
import { Effect } from "effect"

import { readFlags } from "./args.ts"
import { Usage } from "./errors.ts"
import { type Command, Passed } from "./types.ts"

/**
 * The signals that end this process while the command runs; the command, everything it started and
 * the lease go with it.
 */
const SIGNALS = [
  ["SIGINT", 130],
  ["SIGTERM", 143],
  ["SIGHUP", 129],
] as const

/** What a signal stops along with this process: the command's process group, once there is one. */
interface Group {
  stop: (() => void) | undefined
}

/**
 * Runs `use` with the signals of {@link SIGNALS} handled from before the lease is taken until after
 * it is released, so that no signal finds a lease file without a handler to remove it: the handler
 * stops the command's group when `use` has started one, removes this process's lease files in
 * `directory` and exits with the signal's code. A handler put in place only once the command runs
 * leaves the gap between creating the lease file and starting the command, where the signal's
 * default action ends the process with the lease file still there.
 */
const endingOnSignals = <A, E, R>(
  directory: string,
  use: (group: Group) => Effect.Effect<A, E, R>,
) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const group: Group = { stop: undefined }
      const handlers = SIGNALS.map(([signal, code]) => {
        const handler = () => {
          // None of these steps throws, so the exit below always comes, even for a lease already gone.
          group.stop?.()
          releaseOwnLeasesSync(directory)
          process.exit(code)
        }
        process.once(signal, handler)
        return [signal, handler] as const
      })
      return { group, handlers }
    }),
    ({ group }) => use(group),
    ({ handlers }) =>
      Effect.sync(() => {
        for (const [signal, handler] of handlers) process.removeListener(signal, handler)
      }),
  )

/**
 * Set for the command a `lease run` starts, to the path of the lease it holds. A `lease run` that
 * finds it in its environment runs inside that lease: the gates a repository wires through `lease
 * run` (mise's check, lint and test) start under an outer `lease run ... verify`, and a second wait
 * for the one heavy slot of a small machine would block on the slot its own parent holds, forever.
 * It counts only while that lease is held (see `isLiveLease`): a process that outlives the lease
 * keeps the variable, and its later `lease run` takes a slot of its own.
 */
export const HELD_LEASE_ENV = "HOLYAGENT_LEASE_HELD"

/**
 * Runs the command with this process's output; the exit code is the command's. Where the system has
 * process groups the command leads its own, so that a signal reaches what it started too and not
 * the command alone. The command's group is handed to `group`, which stops it on a signal.
 */
const inherited = (
  argv: ReadonlyArray<string>,
  call: {
    cwd: string
    env: Record<string, string>
    /** An agent's open pipe is ignored, since a command that reads it would never end. */
    stdin: "inherit" | "ignore"
    onStart: (child: Subprocess) => void
  },
  group: Group,
) =>
  Effect.callback<number>((resume) => {
    const child = spawnProcess({
      cmd: argv,
      cwd: call.cwd,
      env: call.env,
      stdin: call.stdin,
      stdout: "inherit",
      stderr: "inherit",
      detached: true,
    })
    call.onStart(child)
    // SIGTERM for every ending: a command started in the background of a script ignores SIGINT.
    const stop = () => signalGroup(child.pid, "SIGTERM")
    group.stop = stop
    void child.exited.then((code) => resume(Effect.succeed(code)))
    return Effect.sync(() => {
      group.stop = undefined
      // A command that already ended has nothing to stop, and its group id may be another's by now.
      if (child.exitCode === null) stop()
    })
  }).pipe(
    Effect.catchDefect((cause) =>
      Effect.sync(() => {
        process.stderr.write(`holyagent: cannot run ${argv[0]}: ${String(cause)}\n`)
        return 127
      }),
    ),
  )

/** A command line as others see it: on one line and short, since a script can be long. */
const shortened = (command: string) => {
  const line = command.replace(/\s+/g, " ")
  return line.length > 120 ? `${line.slice(0, 119)}…` : line
}

const gib = (mebibytes: number) => Number((mebibytes / 1024).toFixed(1))

/**
 * What the job says of itself beyond its command: a measurement, the card, the disk, what it
 * shares, its length.
 */
const traits = (job: HeavyJob) => ({
  ...(job.first ? { first: true } : {}),
  ...(job.measure === true ? { measuring: true } : {}),
  ...(job.card === true ? { graphicsCard: true } : {}),
  ...(job.disk === true ? { disk: true } : {}),
  ...(job.uses === undefined ? {} : { uses: job.uses }),
  ...(job.minutes === undefined
    ? job.until === undefined
      ? { expected: "unknown, as it was started without --minutes" }
      : {}
    : {
        expected: `${job.minutes} min, ${job.asLastTime === true ? "what it took the last time" : "as its session said"}`,
      }),
  ...(job.memory === undefined ? {} : { memoryLastTimeGiB: gib(job.memory / 1024 ** 2) }),
})

/** A running job, with the cores it kept busy where they were watched. */
const runningRow = (job: HeavyJob | undefined, busy?: number) => {
  const busyCores = busy === undefined ? {} : { busyCores: Number(busy.toFixed(1)) }
  return job === undefined
    ? { command: "(not described)", ...busyCores }
    : {
        command: job.command,
        folder: job.folder,
        minutes: minutesSince(job.since),
        ...busyCores,
        ...traits(job),
      }
}

const waitingRow = (job: WaitingJob) => ({
  id: job.id,
  command: job.until === undefined ? job.command : "(a turn kept while its work is prepared)",
  folder: job.folder,
  minutes: minutesSince(job.since),
  ...traits(job),
  ...(job.until === undefined
    ? {}
    : { keptForMinutes: Math.ceil((job.until - Date.now()) / 60_000) }),
})

const holdRow = ({ name, said, at }: Hold) => ({
  project: name,
  said,
  minutesAgo: minutesSince(at),
})

const leaseStatus: Command = {
  path: ["lease", "status"],
  usage: "lease status",
  summary:
    "Show the heavy work that every session of this user runs and waits for on this machine, and the cores, memory and graphics cards in use",
  notes: [
    "running and waiting list what goes through `lease run`, with the folder it runs in, the minutes since it started or began to wait and how long it should take, which --minutes says; busyCores of a running one is how many cores its processes kept busy for a second just now, so one that shows 0 each time you look does nothing on the processor and may be stuck; waiting is in the order of service, with the id that `lease order` takes, and order holds the person's words when they changed it. Other programs show only in the cores, memory, disk and graphics cards",
    "temporaryFilesInMemory lists the temporary folders that live in memory instead of on the disk, with what their files hold of it until they are deleted; only Linux gives it",
    "diskWaitPercent is the share of the last ten seconds in which something waited on the disk; only Linux gives it",
    "graphicsCards lists the cards of any maker, on Linux and macOS, with the figures their driver gives: an Intel card on Linux has only its name, and an Apple chip has no total because it shares the memory of the machine. It is absent where nothing answers, which does not mean that there is no card",
  ],
  flags: {},
  stateless: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const directory = leaseDirectory(call.env, tmpdir())
      const work = yield* heavyWork(directory)
      const [busy, machine, cards] = yield* Effect.all(
        [busyUnder(work.holders), readMachine(directory), graphicsCards(definedEnv(call.env))],
        { concurrency: "unbounded" },
      )
      const diskWait = diskWaitPercent()
      const inMemory = Object.entries(temporaryFilesInMemory())
      return {
        running: work.running.map((job, i) => runningRow(job, busy[i])),
        waiting: work.waiting.map(waitingRow),
        ...(work.hold === undefined ? {} : { hold: holdRow(work.hold) }),
        ...(work.order === undefined
          ? {}
          : { order: { said: work.order.said, minutesAgo: minutesSince(work.order.at) } }),
        slots: heavySlots(machine),
        cores: machine.cores,
        ...(machine.busyCores === undefined
          ? { loadAverage: Number(machine.loadAverage.toFixed(1)) }
          : { busyCores: Number(machine.busyCores.toFixed(1)) }),
        freeMemoryGiB: gib(machine.freeMemoryBytes / 1024 ** 2),
        ...(inMemory.length === 0
          ? {}
          : {
              temporaryFilesInMemory: inMemory.map(([folder, bytes]) => ({
                folder,
                usedGiB: gib(bytes / 1024 ** 2),
              })),
            }),
        ...(diskWait === undefined ? {} : { diskWaitPercent: diskWait }),
        ...(cards === undefined
          ? {}
          : {
              graphicsCards: cards.map((card) => ({
                name: card.name,
                ...(card.memoryUsedMiB === undefined
                  ? {}
                  : { usedMemoryGiB: gib(card.memoryUsedMiB) }),
                ...(card.memoryTotalMiB === undefined
                  ? {}
                  : { totalMemoryGiB: gib(card.memoryTotalMiB) }),
                ...(card.busyPercent === undefined ? {} : { busyPercent: card.busyPercent }),
              })),
            }),
      }
    }),
}

/** What `lease run` and `lease reserve` say of a job, as {@link readFlags} takes it. */
const JOB_FLAGS = {
  first: { kind: "switch" },
  measure: { kind: "switch" },
  card: { kind: "switch" },
  disk: { kind: "switch" },
  uses: { kind: "one" },
  minutes: { kind: "one" },
} as const

/** The name of a shared thing, in one form so that every session writes it the same. */
const SHARED_NAME = /^[a-z][a-z0-9-]{0,39}$/

const sharedName = (text: string | undefined, usage: string) =>
  text === undefined || SHARED_NAME.test(text)
    ? Effect.succeed(text)
    : Effect.fail(
        new Usage({
          message: `--uses takes a name that starts with a small letter and has only small letters, digits and hyphens, 40 at most, not "${text}"`,
          hint: `Usage: holyagent-cli ${usage}`,
        }),
      )

/** The number of minutes a flag gives, which is more than none and at most `most`. */
const minutesOf = (text: string | undefined, usage: string, most: number) => {
  const minutes = text === undefined ? undefined : Number(text)
  return minutes === undefined || (minutes > 0 && minutes <= most)
    ? Effect.succeed(minutes)
    : Effect.fail(
        new Usage({
          message: `--minutes takes a number above 0 and up to ${most}, not "${text}"`,
          hint: `Usage: holyagent-cli ${usage}`,
        }),
      )
}

/**
 * Splits the arguments of `lease run` where its own flags end and the command begins, since the
 * command's flags are not this command's to read.
 */
const splitCommand = (args: ReadonlyArray<string>) => {
  let at = 0
  while (at < args.length && args[at]?.startsWith("--") === true && args[at] !== "--")
    at += args[at] === "--minutes" || args[at] === "--uses" ? 2 : 1
  return { own: args.slice(0, at), argv: args.slice(args[at] === "--" ? at + 1 : at) }
}

/**
 * An install of dependencies, which writes tens of thousands of files: several at once keep the
 * disk busy enough to slow the whole machine, and few callers would think of `--disk` for one.
 */
const INSTALL =
  /(?:^|[\s/])(?:npm|pnpm|yarn|bun|deno|vp|pip3?|uv|cargo|composer|bundle|poetry)\s+(?:pip\s+)?(?:i|ci|install|add|sync|fetch)(?:\s|$)/

/** A command shorter than this is not worth remembering for whoever waits. */
const RECORDED_FROM_MINUTES = 0.1

const RUN_USAGE =
  "lease run [--measure] [--card] [--disk] [--uses <name>] [--minutes <n>] [--first] -- <command> [arguments…]"

const leaseRun: Command = {
  path: ["lease", "run"],
  usage: RUN_USAGE,
  summary:
    "Run heavy work (a full test suite, a build, a job on the graphics card) under the machine's heavy-check lease and return its exit code",
  notes: [
    "write `lease run -- <command>` so that the command's own flags (such as --help) reach it. The command runs in the current folder with this environment",
    "waits for a free slot without polling and says why it waits, what holds the slots and since when; the slot count is derived from the machine's cores and free memory when the command asks (a 4-core machine runs one heavy check at a time)",
    "the line, whatever session or repository a job is from: what the person ordered with `lease order`, then --first, then the longest wait against the time the job takes, so a short job passes a long one and a long one still gets its turn; a wait counts four times for the repository or session the person wrote to last (known in Claude Code only). What runs is left to finish",
    "--measure is for work whose times or frames count: it waits until nothing else heavy runs, nothing heavy starts beside it, and the others go on by themselves when it ends, with no message between sessions. At its end, stderr says how many cores programs outside the lease used meanwhile. Put every step of one measurement in one command, since others may start between two",
    "--card is for work on the graphics card: one such job runs at a time, while work on the processor goes on beside it. It takes no slot of the processor's, so it starts beside them as long as 2 GiB of memory are free",
    "--disk is for work that mostly writes to the disk, such as a large download or copy: one such job runs at a time. An install of dependencies (`bun install`, `npm ci` and the like) counts as one by itself. While things wait on the disk half of the time or more, nothing starts beside what runs (only Linux says so)",
    "--uses names a thing that sessions share, such as `agents-screen`, in small letters, digits and hyphens: one job that names it runs at a time, and the others wait for it. Whoever starts or ends the shared thing itself does so inside such a run, so that nobody ends what another uses",
    "--minutes says how long it should take, for whoever waits to decide by. Without it, what the same command took here the last time stands in",
    "--first goes ahead of the others in line, for work the user is using or waiting for now, not for work that only its agent waits for. Without it or --measure the command runs at a low processor priority, so the user's own programs come first",
    "the lease is a file in the OS temp folder, removed when the command ends or a SIGINT, SIGTERM or SIGHUP stops this process, which stops the command's whole process group too; a process that dies without releasing it leaves a file the next contender clears, because its process id or heartbeat is dead. Nothing is written to the repository, the config or the state branch",
    "on Linux, in a session the user's systemd started, the command has a ceiling of its own: 4096 processes and threads, and the memory that is free as it starts less 2 GiB for the user's programs, at least 2 GiB. All heavy commands together get half of the machine's memory (all but 8 GiB from 16 GiB on), the files they read included, so the user's programs keep the rest. Past it a command's own memory goes to swap, up to a quarter of the machine's memory, and then it is killed (exit code 137, or the failure of the part that was killed): run it with fewer parallel jobs then. With --measure it has that whole half and no swap, whatever is free",
    "the memory a command used here the last time is kept, and it starts beside others only when what they need fits together; a command not seen before counts as 2 GiB",
    "the exit code is the command's (127 when it cannot start). Its stdout and stderr are this command's own, as it writes them, on the agent CLI too",
    "a `lease run` started by the command of another (a repository gate that wraps its own steps in `lease run`) runs inside the outer lease instead of waiting for a second slot, so wrapping such a gate cannot deadlock it",
  ],
  flags: {},
  stateless: true,
  raw: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const { own, argv } = splitCommand(call.args.positionals)
      const { switches, values } = yield* readFlags(own, JOB_FLAGS, RUN_USAGE)
      const first = switches.has("first")
      const said = yield* minutesOf(values.minutes?.[0], RUN_USAGE, Number.MAX_SAFE_INTEGER)
      const uses = yield* sharedName(values.uses?.[0], RUN_USAGE)
      if (argv.length === 0)
        return yield* new Usage({
          message: "lease run needs a command to run",
          hint: `Usage: holyagent-cli ${RUN_USAGE}`,
        })
      // Said at once, so a caller watching a long wait sees why it waits.
      const say = (text: string) =>
        Effect.sync(() => void process.stderr.write(`holyagent: ${text}\n`))
      const run = (
        lease: Lease | undefined,
        group: Group,
        onStart?: (child: Subprocess) => void,
      ) => {
        const env = definedEnv(
          lease === undefined ? call.env : { ...call.env, [HELD_LEASE_ENV]: lease.path },
        )
        // Inside another lease the outer command's ceiling already holds.
        const command =
          lease === undefined
            ? argv
            : withCeiling(argv, { cwd: call.cwd, env, measure: switches.has("measure") })
        const stdin = call.surface === "agent" ? "ignore" : "inherit"
        const started = (child: Subprocess) => {
          if (!first && !switches.has("measure")) giveWay(child)
          onStart?.(child)
        }
        return inherited(command, { cwd: call.cwd, env, stdin, onStart: started }, group).pipe(
          Effect.map((code) => new Passed(code)),
        )
      }
      // Already inside a lease this process tree holds: run under it instead of waiting for it. The
      // variable counts only while the lease it names is held: a process that outlived its lease
      // keeps the variable, and must queue for a slot like any other. Only a lease of this machine's
      // lease folder counts, so a file merely named like one elsewhere cannot skip the queue.
      const directory = leaseDirectory(call.env, tmpdir())
      const held = call.env[HELD_LEASE_ENV] ?? ""
      const inside =
        held !== "" && dirname(resolve(held)) === resolve(directory) && (yield* isLiveLease(held))
      const named = { command: shortened(argv.join(" ")), folder: call.cwd }
      const from = yield* conversationOf(call.cwd, call.env.CLAUDE_CODE_SESSION_ID)
      const took = inside ? {} : yield* lastTook(directory, named)
      const last = said ?? took.minutes
      const timed = (lease: Lease, group: Group) =>
        Effect.gen(function* () {
          const started = Date.now()
          const before = systemCpuTimes()
          let mostMemory = (): number | undefined => undefined
          let ownSeconds = (): number | undefined => undefined
          const result = yield* run(lease, group, (child) => {
            mostMemory = watchMemory(child.pid)
            ownSeconds = child.cpuSeconds
          }).pipe(Effect.ensuring(Effect.sync(() => void mostMemory())))
          const seconds = (Date.now() - started) / 1000
          const minutes = seconds / 60
          const cores = availableParallelism()
          const busy = busyCoresBetween(before, systemCpuTimes(), cores)
          const own = ownSeconds()
          if (switches.has("measure") && busy !== undefined && own !== undefined) {
            const others = Math.max(0, busy - own / seconds).toFixed(1)
            yield* say(`other programs used ${others} of ${cores} cores while this measured`)
          }
          const memory = mostMemory() ?? took.memory
          // One that failed says nothing of its length, but the memory it reached was needed.
          const spent = result.code === 0 ? Number(minutes.toFixed(1)) : took.minutes
          if (minutes >= RECORDED_FROM_MINUTES)
            yield* recordTook(directory, named, {
              ...(spent === undefined ? {} : { minutes: spent }),
              ...(memory === undefined ? {} : { memory }),
            })
          return result
        })
      const starting = (group: Group) =>
        inside
          ? run(undefined, group)
          : withLease(directory, (lease) => timed(lease, group), {
              onWait: say,
              first,
              job: {
                ...named,
                from,
                ...(switches.has("measure") ? { measure: true } : {}),
                ...(switches.has("card") ? { card: true } : {}),
                ...(switches.has("disk") || INSTALL.test(named.command) ? { disk: true } : {}),
                ...(uses === undefined ? {} : { uses }),
                ...(last === undefined ? {} : { minutes: last }),
                ...(last === undefined || said !== undefined ? {} : { asLastTime: true }),
                ...(took.memory === undefined ? {} : { memory: took.memory }),
              },
            })
      return yield* endingOnSignals(directory, starting)
    }),
}

const leaseOrder: Command = {
  path: ["lease", "order"],
  usage: "lease order <id>… --said <words>",
  summary: "Put waiting jobs at the head of the line, in this order, because the person said so",
  notes: [
    "the ids are those of `lease status`, and may be of any session. The jobs that are not named keep their order behind them",
    "the order of the line is the person's to change: --said holds their words, which `lease status` shows to every session. It stops nothing that runs",
    "for work that is not in line yet, `lease reserve --first` keeps its turn",
  ],
  flags: { said: "string" },
  stateless: true,
  positionals: 1,
  repeats: true,
  run: (call) =>
    Effect.gen(function* () {
      const { said } = call.args.flags
      const ids = call.args.positionals
      if (ids.length === 0 || typeof said !== "string" || said.trim() === "")
        return yield* new Usage({
          message: "lease order needs the ids to serve first and what the person said",
          hint: "Usage: holyagent-cli lease order <id>… --said <words>",
        })
      const directory = leaseDirectory(call.env, tmpdir())
      const unknown = yield* orderLine(directory, ids, said.trim())
      if (unknown.length > 0)
        return yield* new Usage({
          message: `not in line: ${unknown.join(", ")}`,
          hint: "The ids are those of `holyagent-cli lease status`; a job that runs has none.",
        })
      return { waiting: (yield* heavyWork(directory)).waiting.map(waitingRow) }
    }),
}

const HOLD_USAGE = "lease hold [--for <folder>] --said <words> | lease hold --end [--said <words>]"

const leaseHold: Command = {
  path: ["lease", "hold"],
  usage: HOLD_USAGE,
  summary:
    "Put a project first on this machine because the user said so, until all of its work is done",
  notes: [
    "the project is that of this folder, or of --for. Heavy work of every other project waits, also while the line is empty, so the time between two jobs of the project is its own; what runs is left to finish. `lease status` shows the hold with the user's words to every session",
    "it ends when the project gives it back with --end, once nothing is left to do, work that is not in line yet included. A session of another project ends it only when the user told it so, with their words in --said, and tells nobody that the machine is free before that",
    `it also ends by itself ${HOLD_MINUTES} minutes after the last heavy job of the project. Another hold takes its place`,
  ],
  flags: { for: "string", said: "string", end: "boolean" },
  stateless: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const { flags } = call.args
      const refuse = (message: string) =>
        new Usage({ message, hint: `Usage: holyagent-cli ${HOLD_USAGE}` })
      const directory = leaseDirectory(call.env, tmpdir())
      const said = typeof flags.said === "string" ? flags.said.trim() : ""
      const folder = typeof flags.for === "string" ? resolve(call.cwd, flags.for) : call.cwd
      const { project } = yield* conversationOf(folder, undefined)
      const { hold } = yield* heavyWork(directory)
      if (flags.end === true) {
        if (hold !== undefined && hold.project !== project && said === "")
          return yield* refuse(
            `${hold.name} is first because the user said “${hold.said}”: only its own sessions end that, or the user, whose words go in --said`,
          )
        yield* endHold(directory)
        return { ended: hold !== undefined }
      }
      if (said === "") return yield* refuse("lease hold needs what the user said")
      const name = yield* projectName(folder)
      if (project === undefined || name === undefined)
        return yield* refuse(`${folder} is in no Git repository`)
      yield* holdFor(directory, { project, name, said })
      const work = yield* heavyWork(directory)
      return {
        ...(work.hold === undefined ? {} : { hold: holdRow(work.hold) }),
        running: work.running.map((job) => runningRow(job)),
        waiting: work.waiting.map(waitingRow),
      }
    }),
}

/** How long a turn is kept when the caller names no time, and at most. */
const RESERVED_MINUTES = { usual: 10, most: 120 } as const

const RESERVE_USAGE =
  "lease reserve [--minutes <n>] [--measure] [--card] [--uses <name>] [--first] | lease reserve --cancel"

const leaseReserve: Command = {
  path: ["lease", "reserve"],
  usage: RESERVE_USAGE,
  summary: "Keep a turn in line for heavy work that is still being prepared in this folder",
  notes: [
    `the next \`lease run\` from the same folder takes the turn with its place. It ends by itself after --minutes (${RESERVED_MINUTES.usual} without it, ${RESERVED_MINUTES.most} at most), counted from now and not from when the machine gets free; reserving again moves the end and keeps the place, and --cancel gives it back`,
    "what runs goes on. With --measure nothing heavy starts until the turn is used or ends, so give it only the time the preparation takes; --card, --uses and --first mean what they do in `lease run`",
  ],
  flags: {
    minutes: "string",
    measure: "boolean",
    card: "boolean",
    uses: "string",
    first: "boolean",
    cancel: "boolean",
  },
  stateless: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const { flags } = call.args
      const directory = leaseDirectory(call.env, tmpdir())
      if (flags.cancel === true) return { cancelled: yield* cancelTurn(directory, call.cwd) }
      const minutes =
        (yield* minutesOf(
          typeof flags.minutes === "string" ? flags.minutes : undefined,
          RESERVE_USAGE,
          RESERVED_MINUTES.most,
        )) ?? RESERVED_MINUTES.usual
      const uses = yield* sharedName(
        typeof flags.uses === "string" ? flags.uses : undefined,
        RESERVE_USAGE,
      )
      const id = yield* reserveTurn(directory, {
        command: "",
        folder: call.cwd,
        from: yield* conversationOf(call.cwd, call.env.CLAUDE_CODE_SESSION_ID),
        first: flags.first === true,
        ...(flags.measure === true ? { measure: true } : {}),
        ...(flags.card === true ? { card: true } : {}),
        ...(uses === undefined ? {} : { uses }),
        until: Date.now() + minutes * 60_000,
      })
      const { running, waiting } = yield* heavyWork(directory)
      return {
        id,
        keptForMinutes: minutes,
        running: running.map((job) => runningRow(job)),
        ahead: waiting.slice(
          0,
          waiting.findIndex((job) => job.id === id),
        ).length,
      }
    }),
}

/** The `lease` commands: the heavy-check lease that keeps one machine from running too many at once. */
export const LEASE_COMMANDS: ReadonlyArray<Command> = [
  leaseRun,
  leaseStatus,
  leaseReserve,
  leaseOrder,
  leaseHold,
]
