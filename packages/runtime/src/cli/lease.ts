import { tmpdir } from "node:os"
import { dirname, resolve } from "node:path"

import {
  isLiveLease,
  type Lease,
  leaseDirectory,
  releaseOwnLeasesSync,
  signalGroup,
  withLease,
} from "@holyagent/core/lease/lease.ts"
import { definedEnv } from "@holyagent/core/setup/environment.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Effect } from "effect"

import { spawnProcess } from "../../../core/src/platform/index.ts"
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
  call: { cwd: string; env: Record<string, string> },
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

const leaseRun: Command = {
  path: ["lease", "run"],
  usage: "lease run <command> [arguments…]",
  summary:
    "Run a heavy check (a full test suite, a build) under the machine's heavy-check lease and return its exit code",
  notes: [
    "write `lease run -- <command>` so that the command's own flags (such as --help) reach it. The command runs in the current folder with this environment",
    "waits for a free slot without polling and says why it waits; the slot count is derived from the machine's cores and free memory when the command asks (a 4-core machine runs one heavy check at a time)",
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
      const argv =
        call.args.positionals[0] === "--" ? call.args.positionals.slice(1) : call.args.positionals
      if (argv.length === 0)
        return yield* new Usage({
          message: "lease run needs a command to run",
          hint: "Usage: holyagent-cli lease run -- <command> [arguments…]",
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
        return call.surface === "agent"
          ? spawn(argv[0] ?? "", argv.slice(1), { cwd: call.cwd, env }).pipe(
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
          : inherited(argv, { cwd: call.cwd, env }, group).pipe(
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
          : withLease(directory, (lease) => run(lease, group), { onWait })
      // The agent CLI returns the command's output and has no group of its own to stop.
      return yield* call.surface === "agent"
        ? starting({ stop: undefined })
        : endingOnSignals(directory, starting)
    }),
}

/** The `lease` commands: the heavy-check lease that keeps one machine from running too many at once. */
export const LEASE_COMMANDS: ReadonlyArray<Command> = [leaseRun]
