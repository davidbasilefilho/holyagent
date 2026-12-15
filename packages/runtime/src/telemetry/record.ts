import {
  appendFileSync,
  existsSync,
  mkdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs"
import { basename, dirname, join } from "node:path"

import { Effect } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { errorName } from "./errors.ts"
import { DEFAULT_CLAUDE_DATA, EVENTS_FOLDER, type Harness, telemetryFolder } from "./folder.ts"
import { claudeMachineId, ensureMachineId, sharedMachineFile } from "./machine.ts"
import { telemetryFlags } from "./setting.ts"
import { adoptableRemote } from "./shared-remote.ts"

export { EVENTS_FOLDER } from "./folder.ts"

/** The environment variable that turns recording and the background sync off when it is `off`. */
export const TELEMETRY_VARIABLE = "HOLYAGENT_TELEMETRY"

/** True when the environment opts out of telemetry with {@link TELEMETRY_VARIABLE}. */
export const optedOut = (env: Readonly<Record<string, string | undefined>>): boolean =>
  env[TELEMETRY_VARIABLE]?.trim().toLowerCase() === "off"

/** The file inside the telemetry folder whose presence turns recording off. */
export const OFF_FILE = "off"

/** The file inside the telemetry folder whose modification time is the last start of a sync. */
export const SYNCED_FILE = "synced"

/** The longest the background sync is held back after the last one started. */
export const SYNC_INTERVAL_MS = 60 * 60 * 1000

/** The hook whose run also starts the background sync, once per session, in Claude Code. */
const SYNC_TRIGGER = "hook session-start"

/** The start of every hook's name. */
const HOOK_PREFIX = "hook "

/** The run of the sync itself, which never starts another. */
const SYNC_COMMAND = "telemetry sync"

/**
 * Whether a recorded run may start the background sync. Claude Code has a session-start hook, which
 * starts it once per session. A CLI run of Claude Code (any command but a hook) starts it too when
 * it records to the default folder `plugins/data/holyagent`, which no hook records to: there is no
 * installed plugin's folder to find (see `telemetryFolder`), so nothing else would ever sync it. Pi
 * and Codex have no such hook the CLI sees (Pi's extension runs in process, and Codex has no
 * hooks), so the first run of any command after {@link SYNC_INTERVAL_MS} starts it there; the run
 * of the sync itself does not.
 */
const startsSync = (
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
    writeFileSync(marker, "", { flag: "wx" })
    return true
  }).pipe(Effect.orElseSucceed(() => false))

/**
 * Starts the sync in a process of its own, so a slow or failing git and a push to a remote can
 * neither delay nor fail the run: the new process is detached, reads and writes nothing of this
 * one, and a start that fails is ignored. At most one start per {@link SYNC_INTERVAL_MS}, claimed
 * with {@link claimStart} before the process starts and given up again when the process cannot be
 * started, so the next run tries.
 */
const syncSoon = (folder: string, context: RunContext, script: string) =>
  claimStart(join(folder, SYNCED_FILE), SYNC_INTERVAL_MS).pipe(
    Effect.flatMap((claimed) =>
      claimed
        ? Effect.try(() =>
            Bun.spawn({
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
 * Appends one run to the telemetry repository's working files, `events/<machine id>/<UTC
 * day>.jsonl`: a folder for each machine, so machines that share a remote never write the same path
 * (every harness of one machine records under one id, see `ensureMachineId`). It is a single
 * synchronous append (the folders and the machine id are made the first time), with no git process:
 * committing and pushing happen in the sync, which a run starts in the background only when the
 * effective `telemetry.autosync` for the harness is on (see {@link startsSync} for which run). A
 * folder that holds the {@link OFF_FILE} marker (an older `telemetry off`), an environment that
 * sets {@link TELEMETRY_VARIABLE} to `off`, or a user config whose effective `telemetry.enable` for
 * the harness is false, records nothing. Every failure is ignored, because telemetry must never
 * change the run it records.
 */
export const recordRun = (context: RunContext): Effect.Effect<void> => {
  if (optedOut(context.env)) return Effect.void
  const script = context.script ?? Bun.main
  const folder = telemetryFolder(context.harness, context.env, script)
  if (existsSync(join(folder, OFF_FILE))) return Effect.void
  // One read of the user config gives both settings.
  return telemetryFlags(context.env, context.harness).pipe(
    Effect.flatMap(({ enable, autosync }) =>
      enable ? append(context, folder, script, autosync) : Effect.void,
    ),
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
 * that may start it (see {@link startsSync}); the process is `telemetry remote <url> --adopt`,
 * which keeps an origin set meanwhile and leaves a failure for `telemetry` to show. A repository
 * with an `origin` keeps it: nothing starts then. Two small file reads decide, and one start per
 * {@link ADOPT_RETRY_MS} is claimed with {@link claimStart}, so that runs which begin together
 * start it once.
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
                    Bun.spawn({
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

const append = (
  context: RunContext,
  folder: string,
  script: string,
  autosync: boolean,
): Effect.Effect<void> =>
  ensureMachineId(folder, sharedMachineFile(context.env), claudeMachineId(context.env)).pipe(
    Effect.flatMap((machine) => {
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
      const directory = join(folder, EVENTS_FOLDER, machine)
      const file = join(directory, `${day(at)}.jsonl`)
      const line = `${JSON.stringify(record)}\n`
      return Effect.try(() => appendFileSync(file, line)).pipe(
        Effect.catch(() =>
          Effect.try(() => {
            mkdirSync(directory, { recursive: true })
            appendFileSync(file, line)
          }),
        ),
      )
    }),
    Effect.flatMap(() =>
      startsSync(context, folder) && context.command !== ADOPT_COMMAND
        ? adoptSoon(folder, context, script)
        : Effect.void,
    ),
    Effect.flatMap(() =>
      autosync && startsSync(context, folder) ? syncSoon(folder, context, script) : Effect.void,
    ),
    Effect.ignore,
  )
