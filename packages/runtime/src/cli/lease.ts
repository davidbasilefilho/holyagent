import { tmpdir } from "node:os"
import { dirname, resolve } from "node:path"

import { heavySlots } from "@holyagent/core/domain/budget.ts"
import { graphicsCards } from "@holyagent/core/lease/graphics.ts"
import {
  giveWay,
  type HeavyJob,
  heavyWork,
  isLiveLease,
  type Lease,
  leaseDirectory,
  minutesSince,
  readMachine,
  releaseOwnLeasesSync,
  signalGroup,
  withLease,
} from "@holyagent/core/lease/lease.ts"
import { spawnProcess } from "@holyagent/core/platform/index.ts"
import { definedEnv } from "@holyagent/core/setup/environment.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Effect } from "effect"

import { Usage } from "./errors.ts"
import { type Command, Verbatim } from "./types.ts"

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
 * Runs the command with this process's terminal; the exit code is the command's. Where the system
 * has process groups the command leads its own, so that a signal reaches what it started too and
 * not the command alone. The command's group is handed to `group`, which stops it on a signal.
 */
const inherited = (
  argv: ReadonlyArray<string>,
  call: { cwd: string; env: Record<string, string>; onStart: ((pid: number) => void) | undefined },
  group: Group,
) =>
  Effect.callback<number>((resume) => {
    const grouped = process.platform !== "win32"
    const child = spawnProcess({
      cmd: argv,
      cwd: call.cwd,
      env: call.env,
      stdin: "inherit",
      stdout: "inherit",
      stderr: "inherit",
      detached: grouped,
    })
    call.onStart?.(child.pid)
    // SIGTERM for every ending: a command started in the background of a script ignores SIGINT.
    const stop = () => (grouped ? signalGroup(child.pid, "SIGTERM") : child.kill("SIGTERM"))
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

const jobRow = (job: HeavyJob | undefined) =>
  job === undefined
    ? { command: "(not described)" }
    : { command: job.command, folder: job.folder, minutes: minutesSince(job.since) }

const gib = (mebibytes: number) => Number((mebibytes / 1024).toFixed(1))

const leaseStatus: Command = {
  path: ["lease", "status"],
  usage: "lease status",
  summary:
    "Show the heavy work that every session of this user runs and waits for on this machine, and the cores, memory and graphics cards in use",
  notes: [
    "running and waiting list what goes through `lease run`, with the folder it runs in and the minutes since it started or began to wait; waiting is in the order of service. Other programs show only in the cores, memory and graphics cards",
    "graphicsCards lists the cards of any maker, on Linux, macOS and Windows, with the figures their driver gives: an Intel card on Linux has only its name, and an Apple chip has no total because it shares the memory of the machine. It is absent where nothing answers, which does not mean that there is no card",
  ],
  flags: {},
  stateless: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const directory = leaseDirectory(call.env, tmpdir())
      const [work, machine, cards] = yield* Effect.all(
        [heavyWork(directory), readMachine(directory), graphicsCards(definedEnv(call.env))],
        { concurrency: "unbounded" },
      )
      return {
        running: work.running.map(jobRow),
        waiting: work.waiting.map((job) => ({ ...jobRow(job), first: job.first })),
        slots: heavySlots(machine),
        cores: machine.cores,
        ...(machine.busyCores === undefined
          ? { loadAverage: Number(machine.loadAverage.toFixed(1)) }
          : { busyCores: Number(machine.busyCores.toFixed(1)) }),
        freeMemoryGiB: gib(machine.freeMemoryBytes / 1024 ** 2),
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

const leaseRun: Command = {
  path: ["lease", "run"],
  usage: "lease run [--first] <command> [arguments…]",
  summary:
    "Run heavy work (a full test suite, a build, a job on the graphics card) under the machine's heavy-check lease and return its exit code",
  notes: [
    "write `lease run -- <command>` so that the command's own flags (such as --help) reach it. The command runs in the current folder with this environment",
    "waits for a free slot without polling and says why it waits, what holds the slots and since when; checks are served in the order they came, whatever session or repository they are from; the slot count is derived from the machine's cores and free memory when the command asks (a 4-core machine runs one heavy check at a time)",
    "--first, before the command, goes ahead of the others in line, for work the user is using or waiting for now. Without it the command runs at a low processor priority, so the user's own programs come first",
    "the lease is a file in the OS temp folder, removed when the command ends or a SIGINT, SIGTERM or SIGHUP stops this process, which stops the command's whole process group too; a process that dies without releasing it leaves a file the next contender clears, because its process id or heartbeat is dead. Nothing is written to the repository, the config or the state branch",
    "the exit code is the command's (127 when it cannot start). On the agent CLI the command's stdout and stderr come back in the TOON result",
    "a `lease run` started by the command of another (a repository gate that wraps its own steps in `lease run`) runs inside the outer lease instead of waiting for a second slot, so wrapping such a gate cannot deadlock it",
  ],
  flags: {},
  stateless: true,
  raw: true,
  positionals: 0,
  run: (call) =>
    Effect.gen(function* () {
      const first = call.args.positionals[0] === "--first"
      const rest = first ? call.args.positionals.slice(1) : call.args.positionals
      const argv = rest[0] === "--" ? rest.slice(1) : rest
      if (argv.length === 0)
        return yield* new Usage({
          message: "lease run needs a command to run",
          hint: "Usage: holyagent-cli lease run [--first] -- <command> [arguments…]",
        })
      const waited: Array<string> = []
      // Said at once on stderr on every surface, so a caller watching a long wait sees why it waits;
      // the agent surface also returns it in the result.
      const onWait = (text: string) =>
        Effect.sync(() => {
          if (call.surface === "agent") waited.push(`${text}\n`)
          process.stderr.write(`holyagent: ${text}\n`)
        })
      const run = (lease: Lease | undefined, group: Group) => {
        const env = definedEnv(
          lease === undefined ? call.env : { ...call.env, [HELD_LEASE_ENV]: lease.path },
        )
        const onStart = first ? undefined : giveWay
        return call.surface === "agent"
          ? spawn(argv[0] ?? "", argv.slice(1), {
              cwd: call.cwd,
              env,
              ...(onStart === undefined ? {} : { onStart }),
            }).pipe(
              Effect.map(
                (result) =>
                  new Verbatim(
                    new TextDecoder().decode(result.stdout),
                    `${waited.join("")}${result.stderr}`,
                    result.code,
                  ),
              ),
              Effect.catchDefect((cause) =>
                Effect.succeed(
                  new Verbatim("", `holyagent: cannot run ${argv[0]}: ${String(cause)}\n`, 127),
                ),
              ),
            )
          : inherited(argv, { cwd: call.cwd, env, onStart }, group).pipe(
              Effect.map((code) => new Verbatim("", "", code)),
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
      const starting = (group: Group) =>
        inside
          ? run(undefined, group)
          : withLease(directory, (lease) => run(lease, group), {
              onWait,
              first,
              job: { command: shortened(argv.join(" ")), folder: call.cwd },
            })
      // The agent CLI returns the command's output and has no group of its own to stop.
      return yield* call.surface === "agent"
        ? starting({ stop: undefined })
        : endingOnSignals(directory, starting)
    }),
}

/** The `lease` commands: the heavy-check lease that keeps one machine from running too many at once. */
export const LEASE_COMMANDS: ReadonlyArray<Command> = [leaseRun, leaseStatus]
