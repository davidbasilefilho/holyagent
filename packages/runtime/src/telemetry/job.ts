import { readFileSync, realpathSync } from "node:fs"
import { userInfo } from "node:os"
import { join, resolve } from "node:path"

import { Context, Effect, Option } from "effect"

import { homeDirectory } from "../setup/environment.ts"

type Env = Readonly<Record<string, string | undefined>>

/**
 * The title the machine's job has in the operating system's scheduler. `Bun.cron` namespaces it for
 * the user and makes the crontab marker, the launchd label (`bun.cron.<title>`) and the Task
 * Scheduler task (`bun-cron-<title>`) from it, so there is one job for each user whatever the
 * harness that registered it.
 */
export const SCHEDULE_TITLE = "holyagent-telemetry-sync"

/** What setup registered, in the user-level telemetry folder: the period, the pattern and more. */
export const SCHEDULE_FILE = "schedule.json"

/**
 * The file of the user-level telemetry folder that holds the one line a failed registration of the
 * job left, which the next session start and `telemetry` show. A registration that works removes
 * it.
 */
export const NOTICE_FILE = "schedule-failed"

/**
 * The part of `Bun.cron` the schedule uses: `Bun.cron(script, pattern, title)` registers an
 * operating-system job (crontab on Linux, a LaunchAgent on macOS, a Task Scheduler task on Windows)
 * and `Bun.cron.remove(title)` takes it away. {@link Cron} replaces it for tests.
 */
export interface CronApi {
  (script: string, pattern: string, title: string): Promise<void>
  remove(title: string): Promise<void>
}

/**
 * Puts a `Bun.cron` of the caller's in place of the real one: the tests' way to see its calls.
 * `undefined` stands for a runtime that has no `Bun.cron`, which no test can take from Bun itself.
 */
export class Cron extends Context.Service<Cron, CronApi | undefined>()("holyagent/Cron") {}

const liveCron: CronApi = Object.assign(
  (script: string, pattern: string, title: string) => Bun.cron(script, pattern, title),
  { remove: (title: string) => Bun.cron.remove(title) },
)

/** Why no job is registered when Bun has no `Bun.cron`, as setup says it. */
export const NEEDS_BUN =
  "the background sync needs Bun with Bun.cron to schedule its job: install Bun, or run `bun upgrade`, then run setup again"

/** Why nothing is scheduled for a home that is not the account's own, as setup says it. */
export const FOREIGN_HOME =
  "this run's home is not the account's own (HOLYAGENT_HOME is set, or HOME is not the account's home), and the operating system starts a job as the account with its own home, so no job is scheduled"

/**
 * What a process prints for a passwd entry of the account: `getent passwd <uid>` on Linux, `id -P`
 * on macOS and the BSDs. The paths are absolute and the environment is bare, so nothing the caller
 * set steers what runs.
 */
const passwdEntry = (uid: number): ReadonlyArray<string> | undefined => {
  const command =
    process.platform === "darwin"
      ? ["/usr/bin/id", "-P"]
      : ["/usr/bin/getent", "passwd", String(uid)]
  const done = Bun.spawnSync(command, { stdin: "ignore", stderr: "ignore", env: {} })
  return done.exitCode === 0 ? done.stdout.toString().trim().split("\n")[0]?.split(":") : undefined
}

/**
 * The home of the account that runs this process, read from the account database and never from
 * `HOME`: Bun's `os.userInfo()` answers with `HOME` when it is set, so it cannot tell a sandbox
 * that sets `HOME` from the account. On Linux `/etc/passwd` is read for the user id, then `getent`
 * for an account a directory service holds; on macOS `id -P` prints the entry. Undefined when none
 * is found, which {@link ownsHome} treats as not the account's own, so nothing is registered on a
 * guess. Windows has the Win32 profile folder of `os.userInfo()`.
 */
const accountHome = (): Effect.Effect<string | undefined> => {
  if (process.platform === "win32")
    return Effect.try(() => userInfo().homedir).pipe(Effect.orElseSucceed(() => undefined))
  const uid = process.getuid?.()
  if (uid === undefined) return Effect.succeed(undefined)
  const inFile = Effect.try(
    () =>
      readFileSync("/etc/passwd", "utf8")
        .split("\n")
        .map((line) => line.split(":"))
        .find((fields) => fields[2] === String(uid))?.[5],
  ).pipe(Effect.orElseSucceed((): string | undefined => undefined))
  const home = process.platform === "darwin" ? 8 : 5
  const inDatabase = Effect.try(() => passwdEntry(uid)?.[home]).pipe(
    Effect.orElseSucceed((): string | undefined => undefined),
  )
  return Effect.flatMap(
    process.platform === "darwin" ? Effect.succeed(undefined) : inFile,
    (found) => (found === undefined || found === "" ? inDatabase : Effect.succeed(found)),
  )
}

/**
 * Whether the home this run reads its settings from is the home of the account that runs it (see
 * {@link accountHome}). The operating-system scheduler starts the job as that account, with that
 * account's home, so a job for any other home (`HOLYAGENT_HOME`, a `HOME` a sandbox or a test sets,
 * for the process or for the run) would read the wrong settings and sync the wrong repositories;
 * registering one would also leave a real entry in the account's scheduler for a sandbox.
 */
export const ownsHome = (env: Env): Effect.Effect<boolean> => {
  if ((env["HOLYAGENT_HOME"] ?? "").trim() !== "") return Effect.succeed(false)
  const canonical = (folder: string) =>
    Effect.try(() => realpathSync(folder)).pipe(
      Effect.orElseSucceed(() => resolve(folder)),
      Effect.map((real) => (process.platform === "win32" ? real.toLowerCase() : real)),
    )
  return accountHome().pipe(
    Effect.flatMap((account) =>
      account === undefined || account === ""
        ? Effect.succeed(false)
        : Effect.all([canonical(homeDirectory(env)), canonical(account)]).pipe(
            Effect.map(([own, theirs]) => own === theirs),
          ),
    ),
  )
}

/**
 * The scheduler to use, or why there is none: the injected {@link Cron}, else `Bun.cron` for the
 * account's own home. The one place that decides it, for the setup that registers the job and for
 * the session that registers it after an upgrade.
 */
export const cronFor = (env: Env) =>
  Effect.gen(function* () {
    const injected = yield* Effect.serviceOption(Cron)
    if (Option.isSome(injected))
      return injected.value === undefined
        ? ({ refused: NEEDS_BUN } as const)
        : ({ cron: injected.value } as const)
    if (typeof Bun === "undefined" || typeof Bun.cron !== "function")
      return { refused: NEEDS_BUN } as const
    if (!(yield* ownsHome(env))) return { refused: FOREIGN_HOME } as const
    return { cron: liveCron } as const
  })

/**
 * The period of the job saved in `folder` (see {@link SCHEDULE_FILE}), or undefined when none is
 * registered. A small read with no schema: the session that checks it runs in every hook.
 */
export const registeredMinutes = (folder: string): Effect.Effect<number | undefined> =>
  Effect.try(() => JSON.parse(readFileSync(join(folder, SCHEDULE_FILE), "utf8")) as unknown).pipe(
    Effect.map((saved) => {
      const minutes =
        typeof saved === "object" && saved !== null && "minutes" in saved
          ? saved.minutes
          : undefined
      return typeof minutes === "number" ? minutes : undefined
    }),
    Effect.orElseSucceed((): number | undefined => undefined),
  )

/** The line a failed registration left (see {@link NOTICE_FILE}), or undefined when there is none. */
export const registrationFailure = (folder: string): Effect.Effect<string | undefined> =>
  Effect.try(() => readFileSync(join(folder, NOTICE_FILE), "utf8").trim()).pipe(
    Effect.map((line) => (line === "" ? undefined : line)),
    Effect.orElseSucceed((): string | undefined => undefined),
  )
