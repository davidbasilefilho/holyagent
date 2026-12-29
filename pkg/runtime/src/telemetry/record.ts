import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"

import { mainScript, readByteRange, spawnProcess } from "@holyagent/core/platform/index.ts"
import { Effect, Schema } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { inCloud, userTelemetryFolder } from "./cloud.ts"
import { errorName } from "./errors.ts"
import {
  DEFAULT_CLAUDE_DATA,
  type Harness,
  localTelemetryFolder,
  telemetryFolder,
} from "./folder.ts"
import { cronFor, registeredMinutes, secureFolder } from "./job.ts"
import { claudeMachineId, ensureMachineId, sharedMachineFile } from "./machine.ts"
import { telemetryAutosyncAny, telemetryFlags, telemetrySyncInterval } from "./setting.ts"
import { adoptableRemote, hasRemote } from "./shared-remote.ts"

/** The environment variable that turns recording and the background sync off when it is `off`. */
export const TELEMETRY_VARIABLE = "HOLYAGENT_TELEMETRY"

/** True when the environment opts out of telemetry with {@link TELEMETRY_VARIABLE}. */
export const optedOut = (env: Readonly<Record<string, string | undefined>>): boolean =>
  env[TELEMETRY_VARIABLE]?.trim().toLowerCase() === "off"

/** The file inside the telemetry folder whose presence turns recording off. */
export const OFF_FILE = "off"

/**
 * The file inside the telemetry folder whose modification time is the last start of a sync that a
 * run started, which holds the next such start back (see {@link CLOUD_COOLDOWN_MS}).
 */
export const SYNCED_FILE = "synced"

/**
 * The file inside the telemetry folder whose modification time is the start of the last sync that
 * succeeded: a record written after it is not sent yet. Written by the sync, never by a recording
 * run.
 */
export const SENT_FILE = "sent"

/**
 * The longest a start of the sync from the end of a turn is held back after the last one, so a
 * burst of turns (or of Codex commands) starts one sync and not one for each.
 */
export const CLOUD_COOLDOWN_MS = 60 * 1000

/** The hook whose run also starts the background work of a run, once per session, in Claude Code. */
const SYNC_TRIGGER = "hook session-start"

/** The hook that runs when a turn of Claude Code ends. */
const STOP_HOOK = "hook stop-reminder"

/** The start of every hook's name. */
const HOOK_PREFIX = "hook "

/** The run of the sync itself, which never starts another. */
const SYNC_COMMAND = "telemetry sync"

/**
 * The run of the scheduled job (see `reconcileSchedule`), which is never recorded: it fires every
 * `telemetry.syncInterval` minutes, so its lines would outnumber the runs of the person's own, and
 * it belongs to no harness (it syncs all of them), so a record of it would make a repository for
 * one the machine may not use.
 */
export const SCHEDULED_COMMAND = "telemetry scheduled"

/**
 * The run that registers the machine's job in the background after an upgrade (see
 * {@link registerSoon}), which is never recorded either: it is the HolyAgent's own, started by a run
 * that is recorded, and it starts no other.
 */
export const REGISTER_COMMAND = "telemetry register"

/**
 * The file of the user-level telemetry folder whose modification time is the last start of a
 * registration of the job, which holds the next one back for a period (see {@link registerSoon}).
 */
export const REGISTERING_FILE = "registering"

/**
 * Whether a recorded run may start background work of its own: the adoption of the remote chosen at
 * setup (see {@link adoptSoon}) and the registration of the machine's job after an upgrade (see
 * {@link registerSoon}). Claude Code has a session-start hook, which starts them once per session. A
 * CLI run of Claude Code (any command but a hook) starts them too when it records to the default
 * folder `plugins/data/holyagent`, which no hook records to: there is no installed plugin's folder
 * to find (see `telemetryFolder`), so nothing else would ever adopt it. Pi and Codex have no such
 * hook the CLI sees (Pi's extension runs in process, and Codex has no hooks), so the first run of
 * any command starts them there; the run of the sync itself does not. The sync is not started from
 * here on a machine: the registered job does that (see {@link cloudSync} for a cloud container).
 */
const startsBackground = (
  { harness, command }: { harness: Harness; command: string },
  folder: string,
): boolean =>
  harness === "claude"
    ? command === SYNC_TRIGGER ||
      (command !== SYNC_COMMAND &&
        !command.startsWith(HOOK_PREFIX) &&
        basename(dirname(folder)) === DEFAULT_CLAUDE_DATA)
    : command !== SYNC_COMMAND

/**
 * What a run records, and nothing else: the command or hook name, how long the process ran, its
 * exit code, the HolyAgent version, the harness, the operating system and the random id of the
 * machine (see `ensureMachineId`). A failed run whose error is a tagged error adds the `error`: its
 * `_tag` when it is one of `ERROR_NAMES`, else the placeholder `UNLISTED_ERROR`. No message,
 * argument, path, host name, user name, environment value or content reaches a record.
 */
export interface RunRecord {
  readonly at: string
  readonly command: string
  readonly ms: number
  readonly exit: number
  readonly version: string
  readonly harness: Harness
  readonly os: string
  readonly machine: string
  readonly error?: string
}

/**
 * The name of the command an argument list runs: the words of the longest command path it starts
 * with (`hook session-start`, `intent show`), never an argument, after the project option of Pi.
 * `help`, `version` and anything that names no command get a fixed name, so a mistyped word is not
 * recorded.
 */
export const commandName = (
  argv: ReadonlyArray<string>,
  commands: ReadonlyArray<{ readonly path: ReadonlyArray<string> }>,
): string => {
  // Pi's agent entry takes the project as a leading `--project <dir>`, which names no command.
  const words = argv[0] === "--project" ? argv.slice(2) : argv
  const [first] = words
  if (first === undefined || first === "--help" || first === "-h" || first === "help") return "help"
  if (first === "--version" || first === "-v") return "version"
  const found = commands
    .filter(({ path }) => path.every((word, index) => words[index] === word))
    .toSorted((a, b) => b.path.length - a.path.length)[0]
  return found === undefined ? "unknown" : found.path.join(" ")
}

/** What a run is recorded from: the process around the command. */
export interface RunContext {
  readonly command: string
  readonly durationMs: number
  readonly exitCode: number
  /**
   * The `_tag` of the error the run failed with, when it failed with one. Only a name of
   * `ERROR_NAMES` is recorded; any other tag becomes the placeholder `UNLISTED_ERROR`.
   */
  readonly errorTag?: string
  readonly harness: Harness
  readonly env: Readonly<Record<string, string | undefined>>
  /** The running bundle, which locates the plugin's data folder when the host gave none. */
  readonly script?: string
  /**
   * The working directory of the run, which decides whether a directory keeps the run's telemetry
   * (see `localTelemetryFolder`); the process's own when absent.
   */
  readonly cwd?: string
}

const day = (at: string) => at.slice(0, 10)

/**
 * Claims `marker` for one start per `intervalMs`, also when several runs begin at once: the marker
 * is created exclusively, after a stale one is renamed away, which only one run can do; a marker
 * that turns out fresh once renamed was another run's claim and goes back. Says whether this run
 * holds the claim; one that lost it (the marker went or came back under it) or could not make the
 * marker holds none, and starts nothing. The caller gives the marker up again when its start
 * fails.
 */
const claimStart = (marker: string, intervalMs: number): Effect.Effect<boolean> =>
  Effect.try(() => {
    if (existsSync(marker)) {
      if (Date.now() - statSync(marker).mtimeMs < intervalMs) return false
      const stale = `${marker}.${process.pid}`
      renameSync(marker, stale)
      // A run that stalled between the check above and the rename can have renamed away the fresh
      // marker another run made meanwhile: that marker goes back, and this run starts nothing.
      const fresh = Date.now() - statSync(stale).mtimeMs < intervalMs
      if (fresh && !existsSync(marker)) renameSync(stale, marker)
      else rmSync(stale, { force: true })
      if (fresh) return false
    }
    writeFileSync(marker, "", { flag: "wx", mode: 0o600 })
    return true
  }).pipe(Effect.orElseSucceed(() => false))

/**
 * Starts the sync in a process of its own, so a slow or failing git and a push to a remote can
 * neither delay nor fail the run: the new process is detached, reads and writes nothing of this
 * one, and a start that fails is ignored. At most one start per {@link CLOUD_COOLDOWN_MS}, claimed
 * with {@link claimStart} before the process starts and given up again when the process cannot be
 * started, so the next run tries.
 */
const syncSoon = (folder: string, context: RunContext, script: string) =>
  claimStart(join(folder, SYNCED_FILE), CLOUD_COOLDOWN_MS).pipe(
    Effect.flatMap((claimed) =>
      claimed
        ? Effect.try(() =>
            spawnProcess({
              cmd: [process.execPath, ...process.execArgv, script, "telemetry", "sync"],
              env: { ...context.env, HOLYAGENT_HOST: context.harness },
              stdin: "ignore",
              stdout: "ignore",
              stderr: "ignore",
              detached: true,
            }).unref(),
          ).pipe(
            Effect.tapError(() =>
              Effect.try(() => rmSync(join(folder, SYNCED_FILE), { force: true })).pipe(
                Effect.ignore,
              ),
            ),
          )
        : Effect.void,
    ),
    Effect.ignore,
  )

/**
 * Appends one run to the telemetry repository's working files, `<machine id>/<UTC day>.jsonl`: a
 * folder for each machine, so machines that share a remote never write the same path (every harness
 * of one machine records under one id, see `ensureMachineId`). It is a single synchronous append
 * (the folders and the machine id are made the first time), with no git process: committing and
 * pushing happen in the sync. On a machine the scheduled job starts it (see `reconcileSchedule`);
 * only in a cloud container, which has no scheduler and is lost with the session, does a run start
 * it, from the end of a turn (see {@link cloudSync}), and only when the effective
 * `telemetry.autosync` for the harness is on. A folder that holds the {@link OFF_FILE} marker (an
 * older `telemetry off`), an environment that sets {@link TELEMETRY_VARIABLE} to `off`, or a user
 * config whose effective `telemetry.enable` for the harness is false, records nothing, and neither
 * do the run of the scheduled job ({@link SCHEDULED_COMMAND}) and the one that registers it
 * ({@link REGISTER_COMMAND}). Every failure is ignored, because telemetry must never change the run
 * it records.
 */
export const recordRun = (context: RunContext): Effect.Effect<void> => {
  if (
    optedOut(context.env) ||
    context.command === SCHEDULED_COMMAND ||
    context.command === REGISTER_COMMAND
  )
    return Effect.void
  const script = context.script ?? mainScript()
  const folder = telemetryFolder(context.harness, context.env, script)
  if (existsSync(join(folder, OFF_FILE))) return Effect.void
  // One read of the user config gives both settings.
  return telemetryFlags(context.env, context.harness).pipe(
    Effect.flatMap(({ enable, autosync }) => {
      // Off means off everywhere: a repository can carry the folder that opts a directory in, and it
      // must not record for a person who turned recording off.
      if (!enable) return Effect.void
      const local = localTelemetryFolder(context.cwd ?? process.cwd(), context.env)
      return local === undefined
        ? append(context, folder, script, autosync)
        : appendLocal(context, local)
    }),
  )
}

/** The run that sets a remote, which never starts the adoption of one. */
const ADOPT_COMMAND = "telemetry remote"

/** The file inside the telemetry folder whose modification time is the last start of an adoption. */
export const ADOPTING_FILE = "adopting"

/** How long an adoption that started is left alone before a run tries it again. */
const ADOPT_RETRY_MS = 5 * 60 * 1000

/**
 * Gives the repository the remote chosen at setup (see `sharedRemoteFile`) when it has none, in a
 * process of its own, as {@link syncSoon} starts the sync: the run that records stays free of git,
 * so the hot hook bundles carry none, and a slow or failing git can neither delay nor fail it. The
 * plugin's data folder is named for the marketplace and does not exist yet when a cloud
 * environment's setup script sets the remote, so the hooks' repository takes it from the first run
 * that may start it (see {@link startsBackground}); the process is `telemetry remote <url>
 * --adopt`, which keeps an origin set meanwhile and leaves a failure for `telemetry` to show. A
 * repository with an `origin` keeps it: nothing starts then. Two small file reads decide, and one
 * start per {@link ADOPT_RETRY_MS} is claimed with {@link claimStart}, so that runs which begin
 * together start it once.
 */
const adoptSoon = (folder: string, context: RunContext, script: string) =>
  adoptableRemote(folder, context.env).pipe(
    Effect.flatMap((url) =>
      url === undefined
        ? Effect.void
        : claimStart(join(folder, ADOPTING_FILE), ADOPT_RETRY_MS).pipe(
            Effect.flatMap((claimed) =>
              claimed
                ? Effect.try(() =>
                    spawnProcess({
                      cmd: [
                        process.execPath,
                        ...process.execArgv,
                        script,
                        ...ADOPT_COMMAND.split(" "),
                        url,
                        "--adopt",
                      ],
                      env: { ...context.env, HOLYAGENT_HOST: context.harness },
                      stdin: "ignore",
                      stdout: "ignore",
                      stderr: "ignore",
                      detached: true,
                    }).unref(),
                  ).pipe(
                    Effect.tapError(() =>
                      Effect.try(() => rmSync(join(folder, ADOPTING_FILE), { force: true })).pipe(
                        Effect.ignore,
                      ),
                    ),
                  )
                : Effect.void,
            ),
          ),
    ),
    Effect.ignore,
  )

/**
 * Registers the machine's background sync job after an upgrade of HolyAgent or of Bun, from the run
 * that may start background work (see {@link startsBackground}), so that a machine with
 * `telemetry.autosync` on keeps syncing without a setup run: versions before the job started the
 * sync from the session. Small file reads decide, none of which starts a process: some integration
 * has the sync on, this is not a cloud container (its loop is started by setup), the job is not
 * registered yet, has another period than `telemetry.syncInterval` or was registered with a Bun
 * that is gone, and the runtime has `Bun.cron` for this home (see `cronFor`, whose guard keeps a
 * sandbox, a test or a `HOLYAGENT_HOME` from registering an entry for the account). Then `telemetry
 * register` runs in a process of its own, as {@link syncSoon} starts the sync, so the session never
 * waits for the scheduler; one start per period is claimed with {@link claimStart}. That process
 * leaves a failure as one line (see `NOTICE_FILE`) and exits quietly. No environment variable of
 * the session reaches what the job runs: the job looks for a CLI only in the account's standard
 * folders.
 */
const registerSoon = (context: RunContext, script: string) =>
  Effect.gen(function* () {
    const user = userTelemetryFolder(context.env)
    if (user === undefined || inCloud(context.env) || !(yield* telemetryAutosyncAny(context.env)))
      return
    const minutes = yield* telemetrySyncInterval(context.env)
    if ((yield* registeredMinutes(user)) === minutes) return
    if ("refused" in (yield* cronFor(context.env))) return
    const marker = join(user, REGISTERING_FILE)
    yield* secureFolder(user)
    if (!(yield* claimStart(marker, minutes * 60 * 1000))) return
    yield* Effect.try(() =>
      spawnProcess({
        cmd: [process.execPath, ...process.execArgv, script, ...REGISTER_COMMAND.split(" ")],
        env: { ...context.env, HOLYAGENT_HOST: context.harness },
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
        detached: true,
      }).unref(),
    ).pipe(
      Effect.tapError(() => Effect.try(() => rmSync(marker, { force: true })).pipe(Effect.ignore)),
    )
  }).pipe(Effect.ignore)

/**
 * Appends the record of a run to the run file of `machine` in `folder` (the folders are made the
 * first time), and gives the folder of the machine and the record's line without its newline.
 */
const write = (
  context: RunContext,
  folder: string,
  machine: string,
): Effect.Effect<{ readonly directory: string; readonly line: string }, unknown> => {
  const at = new Date().toISOString()
  const record: RunRecord = {
    at,
    command: context.command,
    ms: Math.round(context.durationMs * 10) / 10,
    exit: context.exitCode,
    version,
    harness: context.harness,
    os: process.platform,
    machine,
    ...(context.errorTag === undefined ? {} : { error: errorName(context.errorTag) }),
  }
  const directory = join(folder, machine)
  const file = join(directory, `${day(at)}.jsonl`)
  const line = `${JSON.stringify(record)}\n`
  return Effect.try(() => appendFileSync(file, line)).pipe(
    Effect.catch(() =>
      Effect.try(() => {
        mkdirSync(directory, { recursive: true })
        appendFileSync(file, line)
      }),
    ),
    Effect.as({ directory, line: line.trimEnd() }),
  )
}

/**
 * Appends the record of a run whose directory opted in (see `localTelemetryFolder`) to the
 * directory's own folder. Nothing of the account is written and no sync or background job starts,
 * so the run can neither mix into the account's records nor start anything that sends them.
 */
const appendLocal = (context: RunContext, folder: string): Effect.Effect<void> =>
  ensureMachineId(folder).pipe(
    Effect.flatMap((machine) => write(context, folder, machine)),
    Effect.ignore,
  )

const append = (
  context: RunContext,
  folder: string,
  script: string,
  autosync: boolean,
): Effect.Effect<void> =>
  ensureMachineId(folder, sharedMachineFile(context.env), claudeMachineId(context.env)).pipe(
    Effect.flatMap((machine) => write(context, folder, machine)),
    Effect.tap(() =>
      startsBackground(context, folder) && context.command !== ADOPT_COMMAND
        ? adoptSoon(folder, context, script).pipe(Effect.andThen(registerSoon(context, script)))
        : Effect.void,
    ),
    Effect.flatMap(({ directory, line }) =>
      autosync ? cloudSync(context, folder, script, directory, line) : Effect.void,
    ),
    Effect.ignore,
  )

/** What the end of a turn's run needs of a record to say that others are still to be sent. */
const Sent = Schema.Struct({ at: Schema.String, command: Schema.String })

const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(Sent))

/** How much of the end of a run file the check for unsent records reads. */
const TAIL_BYTES = 64 * 1024

/**
 * Whether a record that no sync has taken is in `directory` besides the one `own` run has just
 * written, given as its line of the file and not by its time, since another run can record in the
 * same millisecond: one occurrence of that line is this run's own. A record of another run (the
 * sync's own are not counted, since a sync records itself after it has sent) written after the
 * start of the last successful sync (see {@link SENT_FILE}; a folder that never synced has none, so
 * every record counts). The newest two run files are looked at, so the first turn after UTC
 * midnight still sees the last ones of the day before, and only the end of each, so the check reads
 * at most {@link TAIL_BYTES} of a file and starts no process.
 */
const hasUnsent = (folder: string, directory: string, own: string): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    let ownSeen = false
    const sent = yield* Effect.try(() => statSync(join(folder, SENT_FILE)).mtimeMs).pipe(
      Effect.orElseSucceed(() => 0),
    )
    const files = yield* Effect.try(() =>
      readdirSync(directory)
        .filter((name) => name.endsWith(".jsonl"))
        .toSorted()
        .slice(-2)
        .map((name) => join(directory, name)),
    ).pipe(Effect.orElseSucceed((): string[] => []))
    for (const file of files) {
      const size = yield* Effect.try(() => {
        const { mtimeMs, size } = statSync(file)
        return mtimeMs > sent ? size : 0
      }).pipe(Effect.orElseSucceed(() => 0))
      if (size === 0) continue
      const tail = yield* Effect.tryPromise(() =>
        readByteRange(file, Math.max(0, size - TAIL_BYTES), size).then((bytes) =>
          new TextDecoder().decode(bytes),
        ),
      ).pipe(Effect.orElseSucceed(() => ""))
      const found = tail.split("\n").some((text) => {
        if (text === own && !ownSeen) {
          ownSeen = true
          return false
        }
        const decoded = decodeLine(text)
        return (
          decoded._tag === "Some" &&
          decoded.value.command !== SYNC_COMMAND &&
          Date.parse(decoded.value.at) > sent
        )
      })
      if (found) return true
    }
    return false
  })

/**
 * Whether a run ends a turn of the harness, the moment a cloud container may be lost next: the Stop
 * hook of Claude Code, and any command of Codex, which has no hook the CLI sees, so the next
 * command after a record is the nearest it gets. Pi has no cloud route.
 */
const endsTurn = ({ harness, command }: { harness: Harness; command: string }): boolean =>
  harness === "claude" ? command === STOP_HOOK : harness === "codex" && command !== SYNC_COMMAND

/**
 * In a cloud container (see {@link inCloud}) starts the sync from the run that ends a turn (see
 * {@link endsTurn}) when the repository has somewhere to send to (an `origin`, or the remote chosen
 * at setup, which the sync adopts) and records are unsent (see {@link hasUnsent}), so that they
 * leave before the container is lost with the session, with no scheduler there to do it; at most
 * one start per {@link CLOUD_COOLDOWN_MS}. The sync runs in a process of its own, as
 * {@link syncSoon} does, so the run never waits for git. The caller has checked the effective
 * `telemetry.autosync`.
 */
const cloudSync = (
  context: RunContext,
  folder: string,
  script: string,
  directory: string,
  own: string,
): Effect.Effect<void> =>
  endsTurn(context) && inCloud(context.env)
    ? hasRemote(folder, context.env).pipe(
        Effect.flatMap((somewhere) =>
          somewhere ? hasUnsent(folder, directory, own) : Effect.succeed(false),
        ),
        Effect.flatMap((unsent) => (unsent ? syncSoon(folder, context, script) : Effect.void)),
      )
    : Effect.void
