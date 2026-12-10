import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"

import { spawn } from "@holyagent/core/state/process.ts"
import { Data, Effect } from "effect"

import { harnessOf } from "./folder.ts"
import { EVENTS_FOLDER, OFF_FILE, optedOut, SYNCED_FILE } from "./record.ts"
import { telemetryEnabled } from "./setting.ts"

/** A git command of the telemetry repository failed, or a push to its remote did. */
export class TelemetryFailed extends Data.TaggedError("TelemetryFailed")<{
  readonly step: string
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return `Telemetry ${this.step} failed: ${this.detail}`
  }
}

/** How long a push may take before it is given up. */
const PUSH_TIMEOUT = "60 seconds"

/** The file that keeps the outcome of the last push, so a silent background failure can be seen. */
const PUSH_FILE = "push.json"

/** The branch the records are committed on and pushed to. */
const BRANCH = "main"

/** Git variables that would point a command at some other repository or change what it reads. */
const isRepositoryVariable = (name: string) =>
  /^GIT_(DIR|WORK_TREE|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|COMMON_DIR|NAMESPACE|CEILING_DIRECTORIES|CONFIG.*)$/.test(
    name,
  )

const gitEnvironment = (env: Readonly<Record<string, string | undefined>>) => ({
  ...Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) =>
      value === undefined || isRepositoryVariable(name) ? [] : [[name, value]],
    ),
  ),
  // A background push has nobody to ask for a password.
  GIT_TERMINAL_PROMPT: "0",
  GIT_ASKPASS: "",
})

/**
 * Identity and signing for the commits of the repository, given on the command line so no user or
 * global configuration is needed or read for them, and no hook runs for them.
 */
const IDENTITY = [
  "-c",
  "user.name=HolyAgent telemetry",
  "-c",
  "user.email=telemetry@holyagent.invalid",
  "-c",
  "commit.gpgsign=false",
  "-c",
  `init.defaultBranch=${BRANCH}`,
]

const git = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  args: ReadonlyArray<string>,
) =>
  spawn("git", [...IDENTITY, ...args], { cwd: folder, env: gitEnvironment(env) }).pipe(
    Effect.map(({ code, stdout, stderr }) => ({
      code,
      stdout: new TextDecoder().decode(stdout).trim(),
      stderr: stderr.trim(),
    })),
  )

const gitOk = (
  step: string,
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  args: ReadonlyArray<string>,
) =>
  git(folder, env, args).pipe(
    Effect.flatMap((result) =>
      result.code === 0
        ? Effect.succeed(result.stdout)
        : Effect.fail(
            new TelemetryFailed({ step, detail: result.stderr || `exit ${result.code}` }),
          ),
    ),
  )

const ensureFolder = (folder: string) =>
  Effect.try({
    try: () => void mkdirSync(folder, { recursive: true }),
    catch: (cause) => new TelemetryFailed({ step: "folder", detail: String(cause) }),
  })

/** Makes the folder a git repository when it is not one yet. */
const ensureRepository = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  existsSync(join(folder, ".git"))
    ? Effect.void
    : ensureFolder(folder).pipe(Effect.andThen(gitOk("init", folder, env, ["init", "-q"])))

/**
 * True while the folder's marker allows recording. `telemetry off` used to write the marker and now
 * writes the `telemetry.enable` setting; the marker an older install has stays honoured.
 */
export const isRecording = (folder: string): boolean => !existsSync(join(folder, OFF_FILE))

/**
 * Whether runs of the harness in the environment are recorded: the marker allows it, the
 * environment does not opt out and the settings' `telemetry.enable` is not false for the harness.
 */
export const recordingAllowed = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
) =>
  optedOut(env) || !isRecording(folder)
    ? Effect.succeed(false)
    : telemetryEnabled(env, harnessOf(env))

/**
 * Removes the marker an older `telemetry off` wrote, so that `telemetry.enable` alone decides
 * again. Turning recording off no longer writes it: the setting does.
 */
export const clearMarker = (folder: string) =>
  Effect.try({
    try: () => rmSync(join(folder, OFF_FILE), { force: true }),
    catch: (cause) => new TelemetryFailed({ step: "setting", detail: String(cause) }),
  })

/**
 * Where records are sent: sets the `origin` remote of the repository, making the repository first.
 * Nothing is sent now; the next sync pushes. The throttle marker is removed so that one starts at
 * the next session.
 */
export const setRemote = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  url: string,
) =>
  Effect.gen(function* () {
    yield* ensureRepository(folder, env)
    const known = (yield* git(folder, env, ["remote", "get-url", "origin"])).code === 0
    yield* gitOk("remote", folder, env, ["remote", known ? "set-url" : "add", "origin", url])
    rmSync(join(folder, SYNCED_FILE), { force: true })
  })

/** The `origin` URL with any credential removed, or undefined when there is no remote. */
export const remoteOf = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  existsSync(join(folder, ".git"))
    ? git(folder, env, ["remote", "get-url", "origin"]).pipe(
        Effect.map(({ code, stdout }) =>
          code === 0 && stdout !== "" ? stdout.replace(/\/\/[^/@]*@/, "//") : undefined,
        ),
      )
    : Effect.succeed(undefined)

/** The run files below the events folder, oldest first. */
const eventFiles = (folder: string): ReadonlyArray<string> =>
  existsSync(join(folder, EVENTS_FOLDER))
    ? readdirSync(join(folder, EVENTS_FOLDER))
        .filter((name) => name.endsWith(".jsonl"))
        .toSorted()
    : []

/** The last push recorded by {@link sync}: when it ran and the error, when it failed. */
interface PushOutcome {
  readonly at: string
  readonly error?: string
}

/** The parsed JSON of a file the sync wrote, or undefined when it is missing or damaged. */
const readJson = <A>(file: string) =>
  Effect.try(() => JSON.parse(readFileSync(file, "utf8")) as A).pipe(
    Effect.orElseSucceed((): A | undefined => undefined),
  )

/** What `telemetry` shows: the state of recording and of the repository. */
export interface TelemetryStatus {
  readonly recording: boolean
  readonly folder: string
  readonly runs: number
  readonly lastRun: string | undefined
  readonly repository: boolean
  readonly uncommitted: number
  readonly remote: string | undefined
  readonly lastPush: PushOutcome | undefined
}

/** Reads the status of the telemetry folder; a folder that does not exist yet has no runs. */
export const statusOf = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  Effect.gen(function* () {
    const files = eventFiles(folder)
    const lines = files.flatMap((name) =>
      readFileSync(join(folder, EVENTS_FOLDER, name), "utf8")
        .split("\n")
        .filter(Boolean),
    )
    const last = yield* Effect.try(() => JSON.parse(lines.at(-1) ?? "") as { at: string }).pipe(
      Effect.orElseSucceed((): { at: string } | undefined => undefined),
    )
    const repository = existsSync(join(folder, ".git"))
    const dirty = repository
      ? (yield* git(folder, env, ["status", "--porcelain", "--", EVENTS_FOLDER])).stdout
      : ""
    return {
      recording: yield* recordingAllowed(folder, env),
      folder,
      runs: lines.length,
      lastRun: last?.at,
      repository,
      uncommitted: repository ? dirty.split("\n").filter(Boolean).length : files.length,
      remote: yield* remoteOf(folder, env),
      lastPush: yield* readJson<PushOutcome>(join(folder, PUSH_FILE)),
    } satisfies TelemetryStatus
  })

/** What a sync did. */
export interface SyncResult {
  readonly committed: boolean
  readonly pushed: boolean
}

/**
 * Commits the recorded runs to the repository (made on the first sync) and, when a remote was set
 * with `telemetry remote`, pushes them. Without a remote nothing leaves the machine. The outcome of
 * the push is kept in the folder; a failed push fails the sync, and the next one tries again. With
 * recording off, by `telemetry off` or by the environment, nothing is done.
 */
export const sync = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  Effect.gen(function* () {
    if (!(yield* recordingAllowed(folder, env)) || eventFiles(folder).length === 0)
      return { committed: false, pushed: false } satisfies SyncResult
    yield* ensureRepository(folder, env)
    yield* gitOk("add", folder, env, ["add", "-A", "--", EVENTS_FOLDER])
    const changed =
      (yield* gitOk("status", folder, env, ["status", "--porcelain", "--", EVENTS_FOLDER])) !== ""
    if (changed)
      yield* gitOk("commit", folder, env, [
        "commit",
        "-q",
        "--no-verify",
        "-m",
        `telemetry: runs up to ${new Date().toISOString()}`,
      ])
    if ((yield* remoteOf(folder, env)) === undefined) return { committed: changed, pushed: false }
    // The remote is the user's to choose but never a local path: `file` is off even for a remote
    // set by other means than `telemetry remote`.
    const pushed = yield* git(folder, env, [
      "-c",
      "protocol.file.allow=never",
      "push",
      "-q",
      "origin",
      `HEAD:refs/heads/${BRANCH}`,
    ]).pipe(
      Effect.timeoutOrElse({
        duration: PUSH_TIMEOUT,
        orElse: () => Effect.succeed({ code: -1, stdout: "", stderr: "timed out" }),
      }),
    )
    const at = new Date().toISOString()
    yield* Effect.try(() =>
      writeFileSync(
        join(folder, PUSH_FILE),
        JSON.stringify(
          pushed.code === 0 ? { at } : { at, error: pushed.stderr || `exit ${pushed.code}` },
        ),
      ),
    ).pipe(Effect.ignore)
    if (pushed.code !== 0)
      return yield* new TelemetryFailed({
        step: "push",
        detail: pushed.stderr || `exit ${pushed.code}`,
      })
    return { committed: changed, pushed: true } satisfies SyncResult
  })
