import {
  closeSync,
  constants,
  existsSync,
  fchmodSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from "node:fs"
import { userInfo } from "node:os"
import { join, resolve } from "node:path"

import { holyagentHome } from "@holyagent/core/config/user-file.ts"
import { cronScheduler, spawnProcessSync } from "@holyagent/core/platform/index.ts"
import type { AtomicWriteOptions } from "@holyagent/core/setup/atomic-file.ts"
import { homeDirectory } from "@holyagent/core/setup/environment.ts"
import { Context, Effect, Option } from "effect"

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
 * The file of the user-level telemetry folder that holds the one line a failure of the job left,
 * which the next session start and `telemetry` show: a registration that failed (a registration
 * that works removes it) or what the launcher refused to read or run (see {@link LAUNCHER_REFUSED};
 * the launcher removes that line when a sync refuses nothing).
 */
export const NOTICE_FILE = "schedule-failed"

/**
 * What a line the launcher wrote into {@link NOTICE_FILE} starts with, which tells it from the line
 * of a failed registration; `launcher.txt`, which is standalone, holds the same words. The rest of
 * the line names what it refused (the saved CLI, schedule.json, an installed CLI, the launcher) and
 * why (not absolute, outside your home, owned by another account, writable by others or by its
 * group, a link, too many files), with no path.
 */
export const LAUNCHER_REFUSED = "launcher refused: "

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
  const done = spawnProcessSync(command, { env: {} })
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
  if (holyagentHome(env) !== undefined) return Effect.succeed(false)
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

/** What the files the job reads and runs are written with: the owner alone reads and writes. */
export const OWNER_ONLY: AtomicWriteOptions = { mode: 0o600, folderMode: 0o700 }

/**
 * Takes the group and other bits off `path` when it is a folder or a regular file the account owns.
 * A link is skipped, and so is anything another account owns: the path is opened without following
 * a link (and without waiting on a pipe) and the mode is changed on that open file, so a link put
 * in its place after the check cannot send the change to another file.
 */
const narrowed = (path: string, kind: "folder" | "file") =>
  Effect.acquireUseRelease(
    Effect.try(() =>
      openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK),
    ),
    (descriptor) =>
      Effect.try(() => {
        const stat = fstatSync(descriptor)
        if (kind === "file" ? !stat.isFile() : !stat.isDirectory()) return
        if (stat.uid !== process.getuid?.()) return
        if ((stat.mode & 0o077) !== 0)
          fchmodSync(descriptor, (stat.mode & 0o700) | (kind === "file" ? 0o600 : 0o700))
      }),
    (descriptor) => Effect.try(() => closeSync(descriptor)).pipe(Effect.ignore),
  ).pipe(Effect.ignore)

/**
 * Whether `folder` is a folder (not a link to one) that the account owns, as its own files are
 * judged: the only kind whose modes a run may change.
 */
const ownFolder = (folder: string) =>
  Effect.try(() => {
    const stat = lstatSync(folder)
    return stat.isDirectory() && stat.uid === process.getuid?.()
  }).pipe(Effect.orElseSucceed(() => false))

/**
 * Makes the user-level telemetry folder, owner only (`0o700`), and takes the group and other bits
 * off the folder and off the files in it when an earlier run or another writer left them (a `mkdir
 * -p` under a permissive umask). The job runs what this folder holds as the account, so a folder
 * another account can write to is a way to run code as it. A folder that is a link or that another
 * account owns is left as it is, and so is each file in it that is a link or another account's
 * (nothing here follows a link or changes what the account does not own). Nothing here fails the
 * caller, and there are no modes to change on Windows.
 */
export const secureFolder = (folder: string): Effect.Effect<void> =>
  Effect.gen(function* () {
    yield* Effect.try(() => {
      mkdirSync(folder, { recursive: true, mode: 0o700 })
    }).pipe(Effect.ignore)
    if (process.platform === "win32" || !(yield* ownFolder(folder))) return
    yield* narrowed(folder, "folder")
    const names = yield* Effect.try(() => readdirSync(folder)).pipe(
      Effect.orElseSucceed((): string[] => []),
    )
    yield* Effect.forEach(names, (name) => narrowed(join(folder, name), "file"), {
      discard: true,
    })
  })

/** The most a failure line has, so one cannot flood a session's context. */
const MAX_LINE = 200

/**
 * One short line from a failure's text: the home folder is shown as `~`, control and invisible
 * characters (a terminal escape, a line separator) and runs of whitespace become one space, and
 * what is left is cut to 200 characters. The line reaches the screen, `telemetry` and the context
 * of the next session, so it never carries more than that, whatever the operating system or the
 * crontab said.
 */
export const boundedLine = (text: string, home?: string): string => {
  const shown = home === undefined || home.length < 2 ? text : text.replaceAll(home, "~")
  const line = shown
    .replaceAll(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
  const letters = Array.from(line)
  return letters.length <= MAX_LINE ? line : `${letters.slice(0, MAX_LINE - 1).join("")}…`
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
    // Node has no scheduler of its own, and a Bun before `Bun.cron` has none either.
    const liveCron: CronApi | undefined = cronScheduler()
    if (liveCron === undefined) return { refused: NEEDS_BUN } as const
    if (!(yield* ownsHome(env))) return { refused: FOREIGN_HOME } as const
    return { cron: liveCron } as const
  })

/**
 * Whether the Bun a job was registered with is still there. The scheduler starts the job by that
 * path, so a job whose Bun an upgrade removed fails at every period with nobody told. A record with
 * no Bun is from before it was kept, and counts as gone so that the job is registered once more.
 */
export const bunRuns = (bun: unknown): boolean => typeof bun === "string" && existsSync(bun)

/**
 * The period of the job saved in `folder` (see {@link SCHEDULE_FILE}), or undefined when none is
 * registered or its Bun is gone (see {@link bunRuns}). A small read with no schema: the session
 * that checks it runs in every hook.
 */
export const registeredMinutes = (folder: string): Effect.Effect<number | undefined> =>
  Effect.try(() => JSON.parse(readFileSync(join(folder, SCHEDULE_FILE), "utf8")) as unknown).pipe(
    Effect.map((saved) => {
      const minutes =
        typeof saved === "object" && saved !== null && "minutes" in saved
          ? saved.minutes
          : undefined
      const bun = typeof saved === "object" && saved !== null && "bun" in saved && saved.bun
      return typeof minutes === "number" && bunRuns(bun) ? minutes : undefined
    }),
    Effect.orElseSucceed((): number | undefined => undefined),
  )

/**
 * The line a failed registration left (see {@link NOTICE_FILE}), or undefined when there is none.
 * It is bounded again here (see {@link boundedLine}), because the file is plain text anything may
 * have written.
 */
export const registrationFailure = (folder: string): Effect.Effect<string | undefined> =>
  Effect.try(() => boundedLine(readFileSync(join(folder, NOTICE_FILE), "utf8"))).pipe(
    Effect.map((line) => (line === "" ? undefined : line)),
    Effect.orElseSucceed((): string | undefined => undefined),
  )
