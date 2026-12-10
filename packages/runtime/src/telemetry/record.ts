import { appendFileSync, existsSync, mkdirSync, statSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { Effect } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { type Harness, telemetryFolder } from "./folder.ts"
import { telemetryEnabled } from "./setting.ts"

/** The environment variable that turns recording and the background sync off when it is `off`. */
export const TELEMETRY_VARIABLE = "HOLYAGENT_TELEMETRY"

/** True when the environment opts out of telemetry with {@link TELEMETRY_VARIABLE}. */
export const optedOut = (env: Readonly<Record<string, string | undefined>>): boolean =>
  env[TELEMETRY_VARIABLE]?.trim().toLowerCase() === "off"

/** The file inside the telemetry folder whose presence turns recording off. */
export const OFF_FILE = "off"

/** The file inside the telemetry folder whose modification time is the last start of a sync. */
export const SYNCED_FILE = "synced"

/** The folder of the repository that holds the run records, below the telemetry folder. */
export const EVENTS_FOLDER = "events"

/** The longest the background sync is held back after the last one started. */
export const SYNC_INTERVAL_MS = 60 * 60 * 1000

/** The hook whose run also starts the background sync, once per session. */
const SYNC_TRIGGER = "hook session-start"

/**
 * What a run records, and nothing else: the command or hook name, how long the process ran, its
 * exit code, the HolyAgent version, the harness and the operating system. No argument, path,
 * environment value or content reaches a record.
 */
export interface RunRecord {
  readonly at: string
  readonly command: string
  readonly ms: number
  readonly exit: number
  readonly version: string
  readonly harness: Harness
  readonly os: string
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
  readonly harness: Harness
  readonly env: Readonly<Record<string, string | undefined>>
  /** The running bundle, which locates the plugin's data folder when the host gave none. */
  readonly script?: string
}

const day = (at: string) => at.slice(0, 10)

/**
 * Starts the sync in a process of its own, so a slow or failing git and a push to a remote can
 * neither delay nor fail the run: the new process is detached, reads and writes nothing of this
 * one, and a start that fails is ignored. At most one start per {@link SYNC_INTERVAL_MS}.
 */
const syncSoon = (folder: string, context: RunContext, script: string) =>
  Effect.try(() => {
    const marker = join(folder, SYNCED_FILE)
    if (existsSync(marker) && Date.now() - statSync(marker).mtimeMs < SYNC_INTERVAL_MS) return
    writeFileSync(marker, "")
    Bun.spawn({
      cmd: [process.execPath, ...process.execArgv, script, "telemetry", "sync"],
      env: { ...context.env, HOLYAGENT_HOST: context.harness },
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
      detached: true,
    }).unref()
  }).pipe(Effect.ignore)

/**
 * Appends one run to the telemetry repository's working files, `events/<UTC day>.jsonl`. It is a
 * single synchronous append (the folder is made the first time), with no git process: committing
 * and pushing happen in the background sync that the session-start hook starts. A folder that holds
 * the {@link OFF_FILE} marker (an older `telemetry off`), an environment that sets
 * {@link TELEMETRY_VARIABLE} to `off`, or a user config whose effective `telemetry.enable` for the
 * harness is false, records nothing. Every failure is ignored, because telemetry must never change
 * the run it records.
 */
export const recordRun = (context: RunContext): Effect.Effect<void> => {
  if (optedOut(context.env)) return Effect.void
  const script = context.script ?? Bun.main
  const folder = telemetryFolder(context.harness, context.env, script)
  if (existsSync(join(folder, OFF_FILE))) return Effect.void
  return telemetryEnabled(context.env, context.harness).pipe(
    Effect.flatMap((enabled) => (enabled ? append(context, folder, script) : Effect.void)),
  )
}

const append = (context: RunContext, folder: string, script: string): Effect.Effect<void> => {
  const at = new Date().toISOString()
  const record: RunRecord = {
    at,
    command: context.command,
    ms: Math.round(context.durationMs * 10) / 10,
    exit: context.exitCode,
    version,
    harness: context.harness,
    os: process.platform,
  }
  const file = join(folder, EVENTS_FOLDER, `${day(at)}.jsonl`)
  const line = `${JSON.stringify(record)}\n`
  return Effect.try(() => appendFileSync(file, line)).pipe(
    Effect.catch(() =>
      Effect.try(() => {
        mkdirSync(join(folder, EVENTS_FOLDER), { recursive: true })
        appendFileSync(file, line)
      }),
    ),
    Effect.flatMap(() =>
      context.command === SYNC_TRIGGER ? syncSoon(folder, context, script) : Effect.void,
    ),
    Effect.ignore,
  )
}
