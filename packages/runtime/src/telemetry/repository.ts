import {
  appendFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs"
import { delimiter, dirname, isAbsolute, join, resolve } from "node:path"

import { which } from "@holyagent/core/platform/index.ts"
import { spawn } from "@holyagent/core/state/process.ts"
import { Data, Effect, Option, Schema } from "effect"

import { authorSettings, CommitAuthor, commitAuthor } from "./author.ts"
import { deriveFiles, sessionAt } from "./derive.ts"
import { EVENTS_FOLDER, type Harness, harnessOf } from "./folder.ts"
import { MAX_FILE_BYTES, MAX_LINE_CHARS, sizeOf, tooLarge } from "./limits.ts"
import {
  claudeMachineId,
  DAY_FILE,
  daysIn,
  ensureMachineId,
  isMachineId,
  MACHINE_META_FILE,
  moveDay,
  readMachineId,
  sharedMachineFile,
} from "./machine.ts"
import { markerSet } from "./marker.ts"
import { optedOut, SENT_FILE, SYNCED_FILE } from "./record.ts"
import { githubRepository, type GithubRepository, remoteProblem } from "./remote.ts"
import type { MachineInfo } from "./report.ts"
import { isKnownFile, isRunFile, META_PATH, newLines, runLines, scanRunFiles } from "./runs.ts"
import {
  telemetryAutosync,
  telemetryConfigProblem,
  telemetryEnabled,
  telemetryMachineName,
} from "./setting.ts"
import { adoptableRemote } from "./shared-remote.ts"
import { misplacedPaths, treeProblem } from "./tree.ts"
import { compareCopies } from "./v2/aggregate.ts"
import { classifyPath, machineMetaPath, SPARSE_PATTERNS } from "./v2/layout.ts"
import type { Session } from "./v2/session.ts"

type Env = Readonly<Record<string, string | undefined>>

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

/** How long a fetch, a push or a call to GitHub may take before it is given up. */
const REMOTE_TIMEOUT = "60 seconds"

/** The file that keeps the outcome of the last sync, so a silent background failure can be seen. */
const PUSH_FILE = "push.json"

/** The branch the records are committed on and pushed to. */
const BRANCH = "main"

/** The remote-tracking ref that holds a fetched branch, `main` or a machine's own. */
const trackingOf = (branch: string): string => `refs/remotes/origin/${branch}`

/** The folder of branches below which each machine's own branch lives, `machines/<id>`. */
const BRANCH_PREFIX = "machines/"

/**
 * The branch that takes a harness's records when `main` refuses them: `machines/<id>` for Claude
 * Code, and `machines/<id>-<harness>` for Pi and Codex. Every harness of a machine records under
 * the same id but keeps a repository of its own. The suffix keeps their histories apart so they
 * rarely need merging; two repositories that do push to one branch (a data folder made again under
 * the same id) are still safe, because a push refused as behind merges the branch first (see
 * {@link proposeBranch}).
 */
export const branchOf = (machine: string, harness: Harness): string =>
  `${BRANCH_PREFIX}${machine}${harness === "claude" ? "" : `-${harness}`}`

/**
 * The variables a git or gh process receives, by upper-cased name (Windows names are not case
 * sensitive): where programs and the person's own git, ssh and gh settings are found, proxies and
 * certificates, and the sign-ins of ssh and gh. Nothing else is passed, so a variable of the
 * caller's cannot redirect git to another repository, change the helper programs it runs or reach a
 * program it starts.
 */
const PASSED_VARIABLES: ReadonlySet<string> = new Set([
  "PATH",
  "PATHEXT",
  "HOME",
  "USERPROFILE",
  "HOMEDRIVE",
  "HOMEPATH",
  "APPDATA",
  "LOCALAPPDATA",
  "PROGRAMDATA",
  "SYSTEMROOT",
  "SYSTEMDRIVE",
  "WINDIR",
  "COMSPEC",
  "TEMP",
  "TMP",
  "TMPDIR",
  "USER",
  "USERNAME",
  "LOGNAME",
  "XDG_CONFIG_HOME",
  "XDG_DATA_HOME",
  "XDG_CACHE_HOME",
  "XDG_STATE_HOME",
  "XDG_RUNTIME_DIR",
  "SSH_AUTH_SOCK",
  "SSH_AGENT_PID",
  "GIT_SSH",
  "GIT_SSH_COMMAND",
  "HTTP_PROXY",
  "HTTPS_PROXY",
  "ALL_PROXY",
  "NO_PROXY",
  "SSL_CERT_FILE",
  "SSL_CERT_DIR",
  "CURL_CA_BUNDLE",
  "GIT_SSL_CAINFO",
  "GIT_SSL_CAPATH",
])

/** The sign-in variables of gh, passed to gh alone: git has no use for a GitHub token. */
const GH_VARIABLES: ReadonlySet<string> = new Set([
  "GH_TOKEN",
  "GITHUB_TOKEN",
  "GH_ENTERPRISE_TOKEN",
  "GITHUB_ENTERPRISE_TOKEN",
  "GH_HOST",
  "GH_CONFIG_DIR",
])

/**
 * The absolute entries of a `PATH` value: a relative or empty entry would search the working
 * directory.
 */
const absoluteEntries = (value: string): string =>
  value
    .split(delimiter)
    .filter((directory) => isAbsolute(directory))
    .join(delimiter)

const gitEnvironment = (env: Readonly<Record<string, string | undefined>>, forGh: boolean) => ({
  ...Object.fromEntries(
    Object.entries(env).flatMap(([name, value]) => {
      const key = name.toUpperCase()
      if (value === undefined || !(PASSED_VARIABLES.has(key) || (forGh && GH_VARIABLES.has(key))))
        return []
      return [[name, key === "PATH" ? absoluteEntries(value) : value]]
    }),
  ),
  // A background push has nobody to ask for a password.
  GIT_TERMINAL_PROMPT: "0",
  GIT_ASKPASS: "",
  // The messages this file matches (a push refused as behind, a ref that is not there) are
  // English whatever the person's language is.
  LC_ALL: "C",
  LANGUAGE: "C",
})

/**
 * The folder git and gh start in: one the telemetry remote cannot write to. They run against the
 * telemetry folder with `git -C`, never inside it, so a program a remote smuggled into the folder
 * is never found by a search of the working directory (Windows looks there first).
 */
export const neutralFolder = (platform: NodeJS.Platform, env: Env): string =>
  platform === "win32" ? (env["SystemRoot"] ?? "C:\\Windows") : "/"

const NEUTRAL_FOLDER = neutralFolder(process.platform, process.env)

/** The null device of a platform, which `core.hooksPath` points at so that no hook can run. */
export const nullDevice = (platform: NodeJS.Platform): string =>
  platform === "win32" ? "NUL" : "/dev/null"

/**
 * The absolute path of a program found on the absolute entries of the environment's `PATH`, so the
 * program that runs is one the person installed and not one found by a relative entry, an empty
 * entry or the working directory.
 */
const programPath = (name: string, env: Env): string | undefined => {
  const entry = Object.entries(env).find(([key]) => key.toUpperCase() === "PATH")
  return which(name, { PATH: absoluteEntries(entry?.[1] ?? ""), cwd: NEUTRAL_FOLDER }) ?? undefined
}

/** What a started program returned; a program that is missing or cannot be started reads as -2. */
interface Finished {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
  /** Set when the output was cut at the most bytes asked for. */
  readonly truncated?: true
}

const runProgram = (
  name: string,
  env: Env,
  args: ReadonlyArray<string>,
  more: Readonly<Record<string, string>> = {},
  maxOutputBytes = Number.POSITIVE_INFINITY,
): Effect.Effect<Finished> => {
  const program = programPath(name, env)
  if (program === undefined)
    return Effect.succeed({ code: -2, stdout: "", stderr: `${name} was not found on PATH` })
  return spawn(program, args, {
    cwd: NEUTRAL_FOLDER,
    env: { ...gitEnvironment(env, name === "gh"), ...more },
    maxOutputBytes,
  }).pipe(
    Effect.map(({ code, stdout, stderr, truncated }) => ({
      code,
      stdout: new TextDecoder().decode(stdout).trim(),
      stderr: stderr.trim(),
      ...(truncated ? { truncated } : {}),
    })),
    Effect.catchDefect(() =>
      Effect.succeed({ code: -2, stdout: "", stderr: `${name} could not be started` }),
    ),
  )
}

/**
 * What every git command of the repository gets on its command line, beside the author of its
 * commits (see `commitAuthor`): no signing and no hook for them. The same line turns off what a
 * repository's own files could use to run something or reach elsewhere (hooks, the file system
 * monitor, redirects, links in the working tree) and restricts the working tree to the files the
 * sync knows (see `SPARSE_PATTERNS`): a remote's other top-level files are kept in git's objects
 * and never written here, where a reader or a program could pick them up. Git's automatic
 * maintenance stays in the foreground: left in the background, its repack removes object folders
 * while the next command of the sync writes into them, and that command fails.
 */
const GIT_SETTINGS = [
  "-c",
  "commit.gpgsign=false",
  "-c",
  `init.defaultBranch=${BRANCH}`,
  "-c",
  "core.symlinks=false",
  "-c",
  `core.hooksPath=${nullDevice(process.platform)}`,
  "-c",
  "core.fsmonitor=false",
  "-c",
  "core.sparseCheckout=true",
  "-c",
  "core.sparseCheckoutCone=false",
  // A file moved out of `events/` would otherwise be paired with whatever looks like it.
  "-c",
  "merge.renames=false",
  "-c",
  "http.followRedirects=false",
  "-c",
  "maintenance.autoDetach=false",
  "-c",
  "gc.autoDetach=false",
]

const git = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  args: ReadonlyArray<string>,
  maxOutputBytes?: number,
) =>
  Effect.flatMap(CommitAuthor, (author) =>
    runProgram(
      "git",
      env,
      [
        "--literal-pathspecs",
        "-C",
        resolve(folder),
        ...authorSettings(author),
        ...GIT_SETTINGS,
        ...args,
      ],
      {},
      maxOutputBytes,
    ),
  )

/**
 * What git prints when another git process is writing the same repository at that moment: a held
 * `config.lock` or other lock file, or, for two `git init` runs at once, a template file the other
 * run copied between this run's check and its copy. Each is gone once the other process finishes.
 */
const CONCURRENT_WRITE =
  /could not lock config file|\.lock': File exists|cannot copy '[^']*' to '[^']*': File exists/

/**
 * {@link git} for a command that writes the repository's config (`init` and `remote add`, `set-url`
 * or `remove`): a recording run adopting the saved remote in the background may be running the same
 * command at that moment, and git then refuses at once instead of waiting (see
 * {@link CONCURRENT_WRITE}), so the command is tried again a few times before its result counts.
 * Running `init` again is safe: on a repository the other run made, it only fills in what is
 * missing.
 */
const gitConfigWrite = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  args: ReadonlyArray<string>,
  attempt = 1,
): Effect.Effect<Finished> =>
  git(folder, env, args).pipe(
    Effect.flatMap((result) =>
      result.code !== 0 && attempt < 20 && CONCURRENT_WRITE.test(result.stderr)
        ? Effect.sleep("25 millis").pipe(
            Effect.andThen(gitConfigWrite(folder, env, args, attempt + 1)),
          )
        : Effect.succeed(result),
    ),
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

/** The files of older versions that may be on disk, as patterns like `SPARSE_PATTERNS`. */
const OLD_PATTERNS = [
  "*.jsonl",
  `${"[0-9a-f]".repeat(12)}/*.jsonl`,
  `${"[0-9a-f]".repeat(12)}/${MACHINE_META_FILE}`,
].map((name) => `/${EVENTS_FOLDER}/${name}`)

/**
 * The files of the repository's own `info` folder, which no remote can set: no filter, diff driver,
 * line-ending conversion or ident expansion for any file (a remote's own attributes cannot switch
 * one on), the plain text merge, and a working tree of the files the sync knows and the events
 * folder of older versions (see {@link GIT_SETTINGS}).
 */
const INFO_FILES: Readonly<Record<string, string>> = {
  attributes: "* -filter -diff -text -ident -working-tree-encoding merge=text\n",
  "sparse-checkout": `${[...OLD_PATTERNS, ...SPARSE_PATTERNS].join("\n")}\n`,
}

const writeInfoFiles = (folder: string) =>
  Effect.try({
    try: () => {
      const info = join(folder, ".git", "info")
      mkdirSync(info, { recursive: true })
      for (const [name, body] of Object.entries(INFO_FILES)) {
        const file = join(info, name)
        if (existsSync(file) && readFileSync(file, "utf8") === body) continue
        // An older version that syncs this folder sets its own patterns and takes files off the disk.
        rmSync(join(folder, ".git", APPLIED_FILE), { force: true })
        writeFileSync(file, body)
      }
    },
    catch: (cause) => new TelemetryFailed({ step: "config", detail: String(cause) }),
  })

/** The file below `.git` that holds the patterns the working tree was last made with. */
const APPLIED_FILE = "holyagent-patterns"

/**
 * Takes out of the last commit what `treeProblem` refuses for its place, such as a submodule named
 * like a day file. An older version merged such entries without writing them; none is a record, and
 * the working tree of this version would get a folder where a run is recorded.
 */
const dropMisplaced = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const paths = misplacedPaths((yield* listTree(folder, env, "HEAD")) ?? "")
    if (paths.length === 0) return
    // `--sparse`, because these entries are not on the disk. A command line holds a few hundred.
    for (let at = 0; at < paths.length; at += 200)
      yield* gitOk("move", folder, env, [
        "rm",
        "-r",
        "-f",
        "-q",
        "--cached",
        "--sparse",
        "--ignore-unmatch",
        "--",
        ...paths.slice(at, at + 200),
      ])
    if ((yield* gitOk("move", folder, env, ["diff", "--cached", "--name-only"])) === "") return
    yield* gitOk("commit", folder, env, [
      "commit",
      "-q",
      "--no-verify",
      "-m",
      "telemetry: leave out links and files that are no records",
    ])
  })

/**
 * Applies new patterns of the working tree to a repository an older version made: git marks the
 * files it left out, and leaves them out until it reads the tree again. Git refuses in the middle
 * of a merge; the next sync then tries again.
 */
const applyPatterns = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const applied = join(folder, ".git", APPLIED_FILE)
    const patterns = INFO_FILES["sparse-checkout"] ?? ""
    if (existsSync(applied) && readFileSync(applied, "utf8") === patterns) return
    const commits = (yield* git(folder, env, ["rev-parse", "-q", "--verify", "HEAD"])).code === 0
    if (commits) {
      const merging =
        (yield* mergeRecorded(folder, env)) || (yield* unmergedPaths(folder, env)).length > 0
      if (merging) return
      yield* dropMisplaced(folder, env)
      if ((yield* git(folder, env, ["read-tree", "-m", "-u", "HEAD"])).code !== 0) return
    }
    yield* Effect.try(() => writeFileSync(applied, patterns)).pipe(Effect.ignore)
  })

/** Makes the folder a git repository when it is not one yet, and sets its own `info` files. */
const ensureRepository = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  // HEAD and config, not only `.git`: a background adopt's `git init` makes the folder first, and a
  // run that skipped `init` then would find no repository. `init` on a complete one changes nothing.
  (existsSync(join(folder, ".git", "HEAD")) && existsSync(join(folder, ".git", "config"))
    ? Effect.void
    : ensureFolder(folder).pipe(
        Effect.andThen(gitConfigWrite(folder, env, ["init", "-q"])),
        Effect.flatMap((result) =>
          result.code === 0
            ? Effect.void
            : Effect.fail(
                new TelemetryFailed({
                  step: "init",
                  detail: result.stderr || `exit ${result.code}`,
                }),
              ),
        ),
      )
  ).pipe(Effect.andThen(writeInfoFiles(folder)), Effect.andThen(applyPatterns(folder, env)))

/**
 * Whether runs of the harness in the environment are recorded: the marker allows it, the
 * environment does not opt out and the settings' `telemetry.enable` is not false for the harness.
 */
export const recordingAllowed = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
) =>
  optedOut(env) || markerSet(folder) ? Effect.succeed(false) : telemetryEnabled(env, harnessOf(env))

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
    const added = known
      ? false
      : (yield* gitConfigWrite(folder, env, ["remote", "add", "origin", url])).code === 0
    // A run that adopts the saved remote may add `origin` between the two commands: then it is set.
    if (!added) {
      const set = yield* gitConfigWrite(folder, env, ["remote", "set-url", "origin", url])
      if (set.code !== 0)
        return yield* new TelemetryFailed({
          step: "remote",
          detail: set.stderr || `exit ${set.code}`,
        })
    }
    rmSync(join(folder, SYNCED_FILE), { force: true })
  })

/**
 * Gives a repository the remote chosen at setup (see `sharedRemoteFile`) when it has none: the
 * repository is made first, an `origin` it already has is kept as it is, and the throttle marker is
 * removed so that a sync starts at the next session. Resolves to whether the remote was added.
 */
export const adoptRemote = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  url: string,
) =>
  Effect.gen(function* () {
    yield* ensureRepository(folder, env)
    if ((yield* git(folder, env, ["remote", "get-url", "origin"])).code === 0) return false
    const added = yield* gitConfigWrite(folder, env, ["remote", "add", "origin", url])
    if (added.code !== 0) {
      // An origin set meanwhile (by `telemetry remote`, beside this run) is kept, as one set before.
      if ((yield* git(folder, env, ["remote", "get-url", "origin"])).code === 0) return false
      return yield* new TelemetryFailed({
        step: "remote",
        detail: added.stderr || `exit ${added.code}`,
      })
    }
    rmSync(join(folder, SYNCED_FILE), { force: true })
    return true
  })

/**
 * {@link adoptRemote} for the process a recording run starts in the background: it never fails,
 * because nobody waits for it, and a failure is kept as the last sync's outcome so that `telemetry`
 * shows why the remote chosen at setup is missing instead of reporting nothing.
 */
export const adoptRemoteInBackground = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
  url: string,
) =>
  adoptRemote(folder, env, url).pipe(
    Effect.catch((error) =>
      saveOutcome(folder, {
        at: new Date().toISOString(),
        error: `the remote chosen at setup could not be set: ${error.message}`,
      }).pipe(Effect.as(false)),
    ),
  )

/**
 * Removes the `origin` remote, so that no later sync sends anything; the records stay. Does nothing
 * when the folder is not a repository yet or has no remote, and resolves to whether one was
 * removed.
 */
export const clearRemote = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  Effect.gen(function* () {
    if (!existsSync(join(folder, ".git"))) return false
    if ((yield* git(folder, env, ["remote", "get-url", "origin"])).code !== 0) return false
    const removed = yield* gitConfigWrite(folder, env, ["remote", "remove", "origin"])
    if (removed.code !== 0)
      return yield* new TelemetryFailed({
        step: "remote",
        detail: removed.stderr || `exit ${removed.code}`,
      })
    return true
  })

/**
 * The `origin` URLs exactly as configured, credentials included and no `insteadOf` rewrite applied,
 * which is the form a remote is added in: what setup compares a repository's remote with, to tell
 * the remote it forgets from one the person set on their own. Empty when the folder is not a
 * repository or has no remote.
 */
export const configuredRemotes = (
  folder: string,
  env: Readonly<Record<string, string | undefined>>,
): Effect.Effect<ReadonlyArray<string>> =>
  existsSync(join(folder, ".git"))
    ? git(folder, env, ["config", "--get-all", "remote.origin.url"]).pipe(
        Effect.map((result) => (result.code === 0 ? result.stdout.split("\n") : [])),
        Effect.map((urls) => urls.filter((url) => url !== "")),
      )
    : Effect.succeed([])

/**
 * A remote URL without the credentials it may carry (the text before the last `@` of the
 * authority).
 */
const scrub = (url: string): string => url.replace(/\/\/[^/]*@/, "//")

/**
 * Every URL git would use for `origin`, fetching and pushing, as configured and with `insteadOf`
 * rewrites applied: `remote get-url --all` and `--push --all` list each of several.
 */
const urlsOf = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const lines = (text: string) => text.split("\n").filter((line) => line !== "")
    const configured = yield* git(folder, env, ["config", "--get-all", "remote.origin.url"])
    const fetching = yield* git(folder, env, ["remote", "get-url", "--all", "origin"])
    const pushing = yield* git(folder, env, ["remote", "get-url", "--push", "--all", "origin"])
    return {
      configured: lines(configured.stdout),
      all: [
        ...new Set([
          ...lines(configured.stdout),
          ...lines(fetching.stdout),
          ...lines(pushing.stdout),
        ]),
      ],
      shown: [...new Set([...lines(fetching.stdout), ...lines(pushing.stdout)])],
    }
  })

/**
 * The `origin` URLs with any credential removed (several are joined), or undefined when there is no
 * remote.
 */
export const remoteOf = (folder: string, env: Readonly<Record<string, string | undefined>>) =>
  existsSync(join(folder, ".git"))
    ? urlsOf(folder, env).pipe(
        Effect.map(({ shown: urls }) =>
          urls.length === 0 ? undefined : urls.map((url) => clean(scrub(url), 200)).join(", "),
        ),
      )
    : Effect.succeed(undefined)

/**
 * The outcome of the last sync, kept in {@link PUSH_FILE}: when it ran and what it did. A push to
 * `main` has the time alone; `error` says why a sync failed; `branch` is the machine's own branch
 * that took the records because `main` refused them, with the `pullRequest` that proposes them when
 * one was opened or was already open, and a `note` that says why a part did not happen. Files an
 * older version wrote (`at`, `error`) read the same.
 */
const SyncOutcome = Schema.Struct({
  at: Schema.String,
  error: Schema.optionalKey(Schema.String),
  branch: Schema.optionalKey(Schema.String),
  pullRequest: Schema.optionalKey(Schema.String),
  note: Schema.optionalKey(Schema.String),
})

/** The last sync recorded by {@link sync}; see {@link SyncOutcome} for the fields. */
export type SyncOutcome = typeof SyncOutcome.Type

const decodeOutcome = Schema.decodeUnknownOption(Schema.fromJsonString(SyncOutcome), {
  onExcessProperty: "error",
})

const readOutcome = (folder: string) =>
  Effect.try(() => readFileSync(join(folder, PUSH_FILE), "utf8")).pipe(
    Effect.map((text) => {
      const decoded = decodeOutcome(text)
      return decoded._tag === "Some" ? decoded.value : undefined
    }),
    Effect.orElseSucceed((): SyncOutcome | undefined => undefined),
  )

const saveOutcome = (folder: string, outcome: SyncOutcome) =>
  Effect.try(() => writeFileSync(join(folder, PUSH_FILE), JSON.stringify(outcome))).pipe(
    Effect.ignore,
  )

/**
 * Notes in {@link SENT_FILE} that a sync which began at `startedAt` (epoch milliseconds) reached
 * the remote: the file's modification time is the start, not the end, so a record written while the
 * sync ran still counts as unsent. The end of a cloud turn reads it (see `hasUnsent`). The file is
 * replaced, never written through a link. A failure is ignored, because the next sync marks again.
 */
export const markSent = (folder: string, startedAt: number) => {
  const file = join(folder, SENT_FILE)
  const temporary = `${file}.${process.pid}.${crypto.randomUUID().slice(0, 8)}`
  // Made new under another name and put in place in one step, so a link at `sent` is replaced and
  // the file it points to is neither written nor given a time.
  return Effect.try(() => {
    writeFileSync(temporary, "", { flag: "wx", mode: 0o600 })
    utimesSync(temporary, startedAt / 1000, startedAt / 1000)
    renameSync(temporary, file)
  }).pipe(
    Effect.ensuring(Effect.try(() => rmSync(temporary, { force: true })).pipe(Effect.ignore)),
    Effect.ignore,
  )
}

/** What `telemetry` shows: the state of recording and of the repository. */
export interface TelemetryStatus {
  readonly recording: boolean
  readonly folder: string
  /** This machine's id and the name it is shown by; undefined until its first recorded run. */
  readonly machine: MachineInfo | undefined
  /** The machines that have run files in the folder, this one included. */
  readonly machines: number
  /** Whether the background sync is on for this integration (`telemetry.autosync`). */
  readonly autosync: boolean
  /** The runs of every machine the folder holds. */
  readonly runs: number
  readonly lastRun: string | undefined
  readonly repository: boolean
  readonly uncommitted: number
  readonly remote: string | undefined
  readonly lastSync: SyncOutcome | undefined
  /** Things worth a look: a config that cannot be read, and run files skipped for their size. */
  readonly warnings: ReadonlyArray<string>
}

/**
 * What the status needs of a day's lines (see `runLines`): how many it reads and the last of them.
 * A line is read when it is not blank and not longer than {@link
 * MAX_LINE_CHARS}.
 */
const countLines = (
  lines: ReadonlyArray<string>,
): { readonly count: number; readonly last: string } => {
  let count = 0
  let last = ""
  for (const line of lines) {
    if (line === "" || line.length > MAX_LINE_CHARS) continue
    count += 1
    last = line
  }
  return { count, last }
}

/** Reads the status of the telemetry folder; a folder that does not exist yet has no runs. */
export const statusOf = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const id = yield* readMachineId(folder, sharedMachineFile(env))
    const { files, warnings } = scanRunFiles(folder, id)
    const read = yield* Effect.forEach(files, (file) =>
      Effect.try(() => countLines(runLines(file))).pipe(
        Effect.orElseSucceed(() => ({ count: 0, last: "" })),
        Effect.map((found) => ({ machine: file.machine, ...found })),
      ),
    )
    const own = read.filter(({ machine }) => machine === id)
    const newest = (own.length > 0 ? own : read).findLast(({ last }) => last !== "")?.last ?? ""
    const last = yield* Effect.try(() => JSON.parse(newest) as { at: string }).pipe(
      Effect.orElseSucceed((): { at: string } | undefined => undefined),
    )
    const repository = existsSync(join(folder, ".git"))
    const dirty = repository
      ? yield* changedPaths(folder, env).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
      : files
    const problem = yield* telemetryConfigProblem(env)
    return {
      recording: yield* recordingAllowed(folder, env),
      folder,
      machine:
        id === undefined ? undefined : { id, name: (yield* telemetryMachineName(env)) ?? id },
      machines: new Set(files.map(({ machine }) => machine)).size,
      autosync: yield* telemetryAutosync(env, harnessOf(env)),
      runs: read.reduce((total, { count }) => total + count, 0),
      lastRun: last?.at,
      repository,
      uncommitted: dirty.length,
      remote: yield* remoteOf(folder, env),
      lastSync: yield* readOutcome(folder),
      warnings: [...(problem === undefined ? [] : [problem]), ...warnings],
    } satisfies TelemetryStatus
  })

/** What a sync did. */
export interface SyncResult {
  readonly committed: boolean
  /** True when the records are on the remote, on `main` or, when it refused them, on `branch`. */
  readonly pushed: boolean
  /** The machine's own branch that took the records because `main` refused the push. */
  readonly branch?: string
  /** The pull request that proposes that branch, opened now or already open. */
  readonly pullRequest?: string
  /**
   * Why the records are on a branch, why no pull request was opened, or what the sync left out of
   * them (conflict marker lines that a killed merge left in run files).
   */
  readonly note?: string
}

/** The parts of a sync that reached the remote, beyond a push to `main`. */
type Published = Omit<SyncResult, "committed" | "pushed">

/** The flat day file of an older version, which belongs to the machine that wrote it. */
/** The file below `.git` that records that the flat files of an older version were dealt with. */
const ADOPTED_FILE = "holyagent-adopted"

/**
 * Moves the flat `events/<day>.jsonl` files this machine wrote before run files had a folder for
 * each machine into its own folder, once: at the first sync of a version that has machine folders.
 * Older versions never fetched, so a repository that has not fetched its remote holds only this
 * machine's flat files, and those move, also when it pushed them. One that has (git left a
 * `FETCH_HEAD`; a push leaves none, though it creates the remote-tracking `main`) may hold flat
 * files other machines pushed, and nothing tells them from this machine's own, so none move: they
 * read as the {@link LEGACY_MACHINE}'s, which is where a machine that lost its `machine.json` on a
 * version that fetched would otherwise have taken them for its own. The first pass is recorded in
 * `.git/holyagent-adopted`, so a later one never runs: a remote that deletes this machine's
 * `meta.json`, or a lost `machine.json`, cannot make the flat files that arrive from a remote count
 * as this machine's. An existing `meta.json` also means the pass is done. Files that arrive from a
 * remote later stay flat and read as the `legacy` machine's. The old file and the new one are
 * joined when both exist for a day, unless the result would pass {@link MAX_FILE_BYTES}, in which
 * case the flat file stays where it is. Without the move, two machines that each kept a flat file
 * for one day would conflict at their first merge.
 */
const adoptFlatFiles = (folder: string, env: Env, machine: string) =>
  Effect.gen(function* () {
    const done = join(folder, ".git", ADOPTED_FILE)
    if (existsSync(done)) return
    // `git fetch` always writes `FETCH_HEAD`, and a push never does. The remote-tracking ref is no
    // sign of a fetch: a push creates it too, and a repository that only ever pushed holds nothing
    // but its own flat files.
    const fetched = existsSync(join(folder, ".git", "FETCH_HEAD"))
    yield* Effect.try({
      try: () => {
        const events = join(folder, EVENTS_FOLDER)
        const own = join(events, machine)
        if (!fetched && !existsSync(join(own, MACHINE_META_FILE)))
          for (const entry of readdirSync(events, { withFileTypes: true })) {
            if (!entry.isFile() || !DAY_FILE.test(entry.name)) continue
            const source = join(events, entry.name)
            const target = join(own, entry.name)
            if (sizeOf(source) + sizeOf(target) > MAX_FILE_BYTES) continue
            mkdirSync(own, { recursive: true })
            if (existsSync(target)) {
              appendFileSync(target, readFileSync(source))
              rmSync(source)
            } else renameSync(source, target)
          }
        writeFileSync(done, "")
      },
      catch: (cause) => new TelemetryFailed({ step: "adopt", detail: String(cause) }),
    })
  })

/**
 * Moves this machine's run files from `events/<id>/`, where versions before 0.5.3 wrote them, to
 * its own folder (see {@link moveDay}). It runs in every sync, because an older version of another
 * harness, or a session that was open during the upgrade, can still write there. The old
 * `meta.json` goes; {@link writeMeta} writes the new one.
 */
const moveEvents = (folder: string, machine: string) =>
  Effect.gen(function* () {
    const from = join(folder, EVENTS_FOLDER, machine)
    if (!existsSync(from)) return
    for (const name of yield* Effect.try(() => daysIn(from)))
      yield* moveDay(join(from, name), join(folder, machine, name))
    // Removed only when empty; another sync may be doing the same.
    yield* Effect.try(() => {
      rmSync(join(from, MACHINE_META_FILE), { force: true })
      rmdirSync(from)
      rmdirSync(dirname(from))
    }).pipe(Effect.ignore)
  }).pipe(
    Effect.mapError(
      (error) =>
        new TelemetryFailed({
          step: "move",
          detail: String(error instanceof Error ? (error.cause ?? error) : error),
        }),
    ),
  )

/**
 * Writes this machine's `meta.json` (its id and name) when it differs from what is there. The file
 * is a few dozen bytes; one of another size (a remote can write it) is replaced without being
 * read.
 */
const writeMeta = (folder: string, machine: string, name: string) =>
  Effect.try({
    try: () => {
      const file = join(folder, machineMetaPath(machine))
      const body = `${JSON.stringify({ id: machine, name })}\n`
      if (
        existsSync(file) &&
        sizeOf(file) === Buffer.byteLength(body) &&
        readFileSync(file, "utf8") === body
      )
        return
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, body)
    },
    catch: (cause) => new TelemetryFailed({ step: "meta", detail: String(cause) }),
  })

/**
 * Text that came back from a remote or a tool, made safe to store and print: no control characters,
 * and short.
 */
const clean = (text: string, limit = 300): string =>
  text
    .replaceAll(/[\p{Cc}\p{Cf}]/gu, " ")
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, limit)

/** A remote URL for a message, without the credentials it may carry. */
const shown = (url: string): string => clean(scrub(url), 120)

const TIMED_OUT = { code: -1, stdout: "", stderr: "timed out" }

/**
 * Runs git against the remote: with the `file` transport off even for a remote set by other means
 * than `telemetry remote`, objects checked as they arrive, and {@link REMOTE_TIMEOUT} to finish.
 */
const remoteGit = (folder: string, env: Env, args: ReadonlyArray<string>) =>
  git(folder, env, [
    "-c",
    "protocol.file.allow=never",
    "-c",
    "transfer.fsckObjects=true",
    ...args,
  ]).pipe(
    Effect.timeoutOrElse({ duration: REMOTE_TIMEOUT, orElse: () => Effect.succeed(TIMED_OUT) }),
  )

/**
 * The URL of `origin` as configured, after checking every URL git would use for it (as configured,
 * with `insteadOf` rewrites applied, and for a push, each of several) against {@link remoteProblem}:
 * a remote set by other means than `telemetry remote`, or rewritten by a git config, is held to the
 * same rule before anything is fetched, pushed or asked of GitHub.
 */
const checkedRemote = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const { configured, all } = yield* urlsOf(folder, env)
    for (const url of all) {
      const problem = remoteProblem(url)
      if (problem !== undefined)
        return yield* new TelemetryFailed({
          step: "remote",
          detail: `${shown(url)} is not an allowed remote: ${problem}`,
        })
    }
    return configured[0] ?? ""
  })

/**
 * The lines both sides of a conflicted run file hold, each once, in time order. A run file is
 * append-only, so a conflict only means that both sides hold lines the other lacks (a squash or
 * rebase merge of a machine's branch re-created its files without the history this machine has),
 * and a line that is in both is the same record. Each line starts with the time of its run, so
 * sorting orders them, and both machines settle on the same bytes, which keeps later merges clean.
 */
const unionOfLines = (...texts: ReadonlyArray<string>): string => {
  const lines = [
    ...new Set(texts.flatMap((text) => text.split("\n")).filter((line) => line.trim() !== "")),
  ].toSorted()
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`
}

/** A line git writes into a file it left conflicted: the start, middle and end of a conflict. */
const CONFLICT_MARKER = /^(?:<{7}|={7}|>{7}|\|{7})(?: |$)/

/** The text of a conflicted working file without git's conflict marker lines. */
const withoutMarkers = (text: string): string =>
  text
    .split("\n")
    .filter((line) => !CONFLICT_MARKER.test(line))
    .join("\n")

/** The paths a merge left unmerged. */
const unmergedPaths = (folder: string, env: Env) =>
  gitOk("merge", folder, env, ["diff", "--name-only", "--diff-filter=U", "-z"]).pipe(
    Effect.map((listed) => listed.split("\0").filter((path) => path !== "")),
  )

/**
 * The text git holds for `ref` (`HEAD:<path>`, `MERGE_HEAD:<path>` or a stage of the index,
 * `:2:<path>` for this repository's side of a conflict and `:3:<path>` for the remote's): empty
 * when it holds none. Fails when the file is larger than a run file may be.
 */
const blobAt = (folder: string, env: Env, path: string, ref: string) =>
  git(folder, env, ["cat-file", "-s", ref]).pipe(
    Effect.flatMap((size) =>
      size.code !== 0
        ? Effect.succeed("")
        : Number(size.stdout) > MAX_FILE_BYTES
          ? Effect.fail(
              new TelemetryFailed({ step: "merge", detail: tooLarge(path, Number(size.stdout)) }),
            )
          : git(folder, env, ["cat-file", "blob", ref]).pipe(
              Effect.map((shownFile) => shownFile.stdout),
            ),
    ),
  )

/**
 * The later of two copies of the session file at `path` (see `compareCopies`). One that is no
 * session, or not the session of that path (see `sessionAt`), loses.
 */
const laterSession = (path: string, ours: string, theirs: string): Effect.Effect<string> => {
  const copy = ({ lastAt, usage, state, machine }: Session) => ({
    lastAt,
    calls: usage.calls,
    state,
    machine,
  })
  return Effect.all([sessionAt(path, ours), sessionAt(path, theirs)]).pipe(
    Effect.map(([a, b]) => {
      if (b === undefined) return a === undefined && ours === "" ? theirs : ours
      return a !== undefined && compareCopies(copy(a), copy(b)) >= 0 ? ours : theirs
    }),
  )
}

/**
 * Settles what a merge left conflicted, when every conflicted path is one the sync can settle
 * without losing a record: a run file takes the union of both sides' lines and of the lines
 * appended to the working file meanwhile ({@link unionOfLines}); a session file takes the later
 * copy ({@link laterSession}); a machine's `meta.json`, README or summary takes this machine's own
 * file for itself and the root, and the remote's for another machine (`machine` is undefined when
 * this machine has no id yet, so every one is another machine's), and is gone when that side has
 * none. The READMEs and summaries are then made again from the merged data ({@link arrange}). Says
 * false, changing nothing, when a conflicted path is anything else (such as a folder where a file
 * is expected) or there is none, leaving the merge for the caller to abort; fails when a file
 * cannot be read or written.
 */
const settleConflicts = (folder: string, env: Env, machine: string | undefined) =>
  Effect.gen(function* () {
    const paths = yield* unmergedPaths(folder, env)
    if (paths.length === 0 || !paths.every(isKnownFile)) return false
    for (const path of paths) {
      const kind = classifyPath(path)
      if (!isRunFile(path) && kind?.kind !== "session") {
        const owner =
          META_PATH.exec(path)?.[1] ?? (kind && "machine" in kind ? kind.machine : machine)
        const ours = owner === machine
        const taken = yield* git(folder, env, [
          "checkout",
          ours ? "--ours" : "--theirs",
          "--",
          path,
        ])
        yield* gitOk(
          "merge",
          folder,
          env,
          taken.code === 0 ? ["add", "--", path] : ["rm", "-q", "-f", "--", path],
        )
        continue
      }
      const ours = yield* blobAt(folder, env, path, `:2:${path}`)
      const theirs = yield* blobAt(folder, env, path, `:3:${path}`)
      const later = kind?.kind === "session" ? yield* laterSession(path, ours, theirs) : undefined
      yield* Effect.try({
        // A command that records a run appends to the working file at any time, with no lock, so
        // the file is read again right before it is replaced and its lines (the two sides git put
        // there with its markers, and any run appended since the merge stopped) join the union:
        // the stages alone would drop a run that landed after them.
        try: () => {
          const file = join(folder, path)
          if (later !== undefined) return writeFileSync(file, `${later.trimEnd()}\n`)
          const appended = existsSync(file) ? withoutMarkers(readFileSync(file, "utf8")) : ""
          return writeFileSync(file, unionOfLines(ours, theirs, appended))
        },
        catch: (cause) => new TelemetryFailed({ step: "merge", detail: String(cause) }),
      })
      yield* gitOk("merge", folder, env, ["add", "--", path])
    }
    return true
  })

/** Whether git records a merge in progress, stopped on conflicts or not yet committed. */
const mergeRecorded = (folder: string, env: Env) =>
  git(folder, env, ["rev-parse", "-q", "--verify", "MERGE_HEAD"]).pipe(
    Effect.map((result) => result.code === 0),
  )

/**
 * Concludes the merge in progress with the commit its message already holds. Git records the merge
 * (`MERGE_HEAD`) a moment after it writes the unmerged index entries, so a merge a kill cut short
 * there has none, and its commit takes a message of its own, unless the settled index is HEAD's
 * (the remote held a subset of this repository's lines): there is nothing to commit then, and git
 * would refuse.
 */
const commitMerge = (folder: string, env: Env) =>
  Effect.gen(function* () {
    if (yield* mergeRecorded(folder, env))
      return yield* gitOk("merge", folder, env, ["commit", "-q", "--no-verify", "--no-edit"])
    const unchanged = yield* git(folder, env, ["diff", "--cached", "--quiet", "HEAD"])
    if (unchanged.code === 0) return ""
    return yield* gitOk("merge", folder, env, [
      "commit",
      "-q",
      "--no-verify",
      "-m",
      "telemetry: settle an interrupted merge",
    ])
  })

/** The runs {@link rescueRuns} keeps: the lines to add to each run file once it is restored. */
type RescuedRuns = ReadonlyArray<{ readonly path: string; readonly lines: ReadonlyArray<string> }>

/** The run files named in the NUL-separated output of a git command that lists paths. */
const runPathsIn = (listed: string): ReadonlyArray<string> =>
  listed.split("\0").filter((path) => isRunFile(path))

/**
 * The commits the open merge brings in: `MERGE_HEAD` when git records the merge, else the tips of
 * the remote branches this repository fetched, which a merge cut short before git recorded it was
 * merging.
 */
const incomingTips = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const recorded = yield* git(folder, env, ["rev-parse", "-q", "--verify", "MERGE_HEAD"])
    if (recorded.code === 0) return [recorded.stdout]
    const fetched = yield* gitOk("merge", folder, env, [
      "for-each-ref",
      "--format=%(objectname)",
      "refs/remotes/origin",
    ])
    return fetched.split("\n").filter((tip) => tip !== "")
  })

/**
 * The runs a command appended to run files since the merge began, which a reset or an abort would
 * drop: of every run file that differs from HEAD (a conflicted one, one the merge staged, one that
 * only gained lines), the lines that are in none of the sides of the merge, HEAD's and the remote's
 * (the commits {@link incomingTips} names, and the stages of a conflicted file). The lines of the
 * two conflict sides git wrote into the file, and its marker lines, are not runs of the appended
 * kind. A file the merge brought in whole (it equals an incoming side's file) holds no appended
 * line, so it is not read: a few git processes list the files, whatever the number the merge
 * touched cleanly, and only the files that differ from every side are read, with git processes of
 * their own. Of a file over the size of a run file, whose other side cannot be read, only what
 * follows the last conflict counts, which is where a run lands. Fails, so that nothing is reset,
 * when a file cannot be listed or read.
 */
const rescueRuns = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const tips = yield* incomingTips(folder, env)
    const conflicted = new Set(
      (yield* unmergedPaths(folder, env)).filter((path) => isRunFile(path)),
    )
    let candidates = new Set(
      runPathsIn(yield* gitOk("merge", folder, env, ["diff", "--name-only", "-z", "HEAD"])),
    )
    for (const tip of tips) {
      const apart = new Set(
        runPathsIn(yield* gitOk("merge", folder, env, ["diff", "--name-only", "-z", tip])),
      )
      candidates = new Set([...candidates].filter((path) => apart.has(path)))
    }
    const rescued: Array<{ readonly path: string; readonly lines: ReadonlyArray<string> }> = []
    for (const path of new Set([...candidates, ...conflicted])) {
      const file = join(folder, path)
      if (!existsSync(file)) continue
      const large = sizeOf(file) > MAX_FILE_BYTES
      if (large && !conflicted.has(path)) continue
      const known = new Set<string>()
      const refs = [
        `HEAD:${path}`,
        ...tips.map((tip) => `${tip}:${path}`),
        ...(conflicted.has(path) ? [`:2:${path}`, `:3:${path}`] : []),
      ]
      for (const ref of refs) {
        // A side that cannot be read (too large) holds nothing known: more lines are kept, never fewer.
        const side = yield* blobAt(folder, env, path, ref).pipe(Effect.orElseSucceed(() => ""))
        for (const line of side.split("\n")) known.add(line)
      }
      const working = yield* Effect.try({
        try: () => {
          const text = readFileSync(file, "utf8")
          const end = text.lastIndexOf("\n>>>>>>> ")
          return withoutMarkers(large ? (end < 0 ? "" : text.slice(end)) : text)
        },
        catch: (cause) => new TelemetryFailed({ step: "merge", detail: String(cause) }),
      })
      const lines = working.split("\n").filter((line) => line.trim() !== "" && !known.has(line))
      if (lines.length > 0) rescued.push({ path, lines })
    }
    return rescued
  })

/**
 * The characters kept of each of the two reasons an abort that fails reports (what git said, and
 * the files that could not be restored), so that both survive the cut of the failure text.
 */
const PART_LIMIT = 140

/**
 * Adds the rescued runs ({@link rescueRuns}) to the restored files, each line once, in a folder a
 * reset removed too. Every file is tried, whatever one that fails; the failures are then reported
 * together, as plain text of at most {@link PART_LIMIT} characters.
 */
const restoreRuns = (folder: string, rescued: RescuedRuns) =>
  Effect.forEach(rescued, ({ path, lines }) =>
    Effect.try({
      try: () => {
        const file = join(folder, path)
        mkdirSync(dirname(file), { recursive: true })
        const text = existsSync(file) ? readFileSync(file, "utf8") : ""
        const present = new Set(text.split("\n"))
        const missing = [...new Set(lines)].filter((line) => !present.has(line))
        if (missing.length > 0)
          appendFileSync(
            file,
            `${text === "" || text.endsWith("\n") ? "" : "\n"}${missing.join("\n")}\n`,
          )
      },
      catch: (cause) => new TelemetryFailed({ step: "merge", detail: `${path}: ${String(cause)}` }),
    }).pipe(
      Effect.map(() => undefined),
      Effect.catch((failure) => Effect.succeed(failure)),
    ),
  ).pipe(
    Effect.flatMap((outcomes) => {
      const failures = outcomes.filter((outcome) => outcome !== undefined)
      return failures.length === 0
        ? Effect.void
        : Effect.fail(
            new TelemetryFailed({
              step: "merge",
              detail: clean(failures.map((failure) => failure.detail).join("; "), PART_LIMIT),
            }),
          )
    }),
  )

/**
 * Puts the repository back as it was before the merge, which drops every uncommitted change, so the
 * runs appended since are rescued first and added again after ({@link rescueRuns}). `merge --abort`
 * refuses when a file the merge staged cleanly has gained a run since, and when no merge is
 * recorded (a kill cut it short): then `reset --hard HEAD` does the same, after the rescue is
 * repeated for the runs that landed while git refused. A reset that fails may have changed files
 * before it did, so the rescued runs are added again then too, before the sync fails with git's
 * reason: no run is dropped, and the repository stays as git left it.
 */
const abortMerge = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const rescued = yield* rescueRuns(folder, env)
    const aborted = yield* git(folder, env, ["merge", "--abort"])
    if (aborted.code === 0) return yield* restoreRuns(folder, rescued)
    const again = yield* rescueRuns(folder, env)
    const reset = yield* git(folder, env, ["reset", "--hard", "HEAD"])
    const restoring = restoreRuns(folder, [...rescued, ...again])
    if (reset.code === 0) return yield* restoring
    const unrestored = yield* restoring.pipe(
      Effect.map(() => ""),
      Effect.catch((failure) => Effect.succeed(`; ${failure.detail}`)),
    )
    return yield* new TelemetryFailed({
      step: "merge",
      detail: `${clean(reset.stderr || `exit ${reset.code}`, PART_LIMIT)}${unrestored}`,
    })
  })

/**
 * Concludes the merge in progress, which stopped on conflicts: settles them and commits the merge
 * ({@link settleConflicts}), or, when a path cannot be settled, aborts it ({@link abortMerge}).
 * Says whether the merge was committed. A commit that fails after a successful settle fails the
 * sync and leaves the settled merge open, so the next sync commits it ({@link finishOpenMerge})
 * with every run it holds; an abort there would put the files back and rest on the rescue alone.
 */
const concludeMerge = (folder: string, env: Env, machine: string | undefined) =>
  Effect.gen(function* () {
    const settled = yield* settleConflicts(folder, env, machine).pipe(
      Effect.catch(() => Effect.succeed(false)),
    )
    if (!settled) {
      yield* abortMerge(folder, env)
      return false
    }
    yield* commitMerge(folder, env)
    return true
  })

/** What the sync says when a merge an earlier sync left open is still open after it tried. */
const UNFINISHED = "a merge an earlier sync left open could be neither committed nor aborted"

/**
 * Whether the index of the open merge holds every run line and session the remote's side holds in a
 * file that differs between the two sides. It does not after a kill cut an abort short: git writes
 * the index back to HEAD's, and removes `MERGE_HEAD` a moment later, so committing that state would
 * record a merge that dropped the remote's runs. Only the files the index does not hold as
 * `MERGE_HEAD` does are read (a file the merge brought in whole holds its runs), so the cost does
 * not grow with the number of files the merge touched cleanly, and the first file that lacks a run
 * decides. A session file is held when the index has the same or a later copy. Anything that cannot
 * be checked counts as no.
 */
const holdsTheirRuns = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const differing = yield* gitOk("merge", folder, env, [
      "diff",
      "--cached",
      "--no-renames",
      "--name-only",
      "--diff-filter=MDT",
      "-z",
      "MERGE_HEAD",
    ])
    for (const path of differing.split("\0")) {
      if (classifyPath(path)?.kind !== "session") continue
      const staged = yield* blobAt(folder, env, path, `:0:${path}`)
      const theirs = yield* blobAt(folder, env, path, `MERGE_HEAD:${path}`)
      if ((yield* laterSession(path, staged, theirs)) !== staged) return false
    }
    for (const path of runPathsIn(differing)) {
      const theirs = yield* blobAt(folder, env, path, `MERGE_HEAD:${path}`)
      if (newLines(yield* blobAt(folder, env, path, `:0:${path}`), theirs).length > 0) return false
    }
    return true
  }).pipe(Effect.orElseSucceed(() => false))

/**
 * Concludes a merge that a sync killed in the middle left open. A stopped merge keeps its state in
 * the repository (unmerged index entries, conflict marker lines in the run files, `MERGE_HEAD`),
 * and the next `git add` and `git commit` would commit those marker lines as if they were records.
 * So, before anything is committed, a merge that is open (git records it, or its unmerged entries
 * are there, which a kill a moment earlier leaves) is settled the way the sync's own merge is and
 * committed, or aborted with the runs that landed since kept ({@link concludeMerge}). A merge with
 * no conflict left is committed when its index holds the remote's runs, else aborted. A step that
 * fails, or a merge still open afterwards, fails the sync before anything is committed, with the
 * repository as it is and no run dropped; `telemetry` shows the failure and the next sync tries
 * again.
 */
const finishOpenMerge = (folder: string, env: Env, machine: string | undefined) =>
  Effect.gen(function* () {
    const merging = yield* mergeRecorded(folder, env)
    const conflicted = (yield* unmergedPaths(folder, env)).length > 0
    if (!merging && !conflicted) return
    const concluding =
      merging && !conflicted && (yield* holdsTheirRuns(folder, env))
        ? commitMerge(folder, env).pipe(Effect.asVoid)
        : concludeMerge(folder, env, machine).pipe(Effect.asVoid)
    yield* concluding.pipe(
      Effect.mapError(
        (error) =>
          new TelemetryFailed({ step: "merge", detail: `${UNFINISHED}: ${clean(error.detail)}` }),
      ),
    )
    if ((yield* mergeRecorded(folder, env)) || (yield* unmergedPaths(folder, env)).length > 0)
      return yield* new TelemetryFailed({ step: "merge", detail: UNFINISHED })
  })

/** How old a lock file of the repository must be to count as one a killed git left behind. */
const STALE_LOCK_MS = 60 * 60 * 1000

/** The lock files git makes in `gitDir` (the index, `HEAD`, `ORIG_HEAD`, `config`) and below `refs`. */
const lockFilesIn = (gitDir: string): ReadonlyArray<string> => {
  const found: Array<string> = []
  const visit = (dir: string, deep: boolean) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (deep) visit(join(dir, entry.name), true)
      } else if (entry.name.endsWith(".lock")) found.push(join(dir, entry.name))
    }
  }
  visit(gitDir, false)
  visit(join(gitDir, "refs"), true)
  return found
}

/**
 * Removes the lock files a killed git left in the repository (`index.lock`, `HEAD.lock`,
 * `ORIG_HEAD.lock`, `packed-refs.lock`, `config.lock` and the lock of a ref): while one is there,
 * every later `git add`, `commit`, `merge` or `fetch` that needs it fails with "File exists", and
 * so does every sync. A git of a sync holds a lock for seconds, so a lock more than
 * {@link STALE_LOCK_MS} old is taken for a dead git's and removed; a younger one is left alone.
 * Nothing proves that no git holds an old lock (a git suspended for that long would lose it), and
 * nothing is done when a lock cannot be read or removed.
 */
const clearStaleLocks = (folder: string) =>
  Effect.gen(function* () {
    const locks = yield* Effect.try(() => lockFilesIn(join(folder, ".git"))).pipe(
      Effect.orElseSucceed((): ReadonlyArray<string> => []),
    )
    for (const lock of locks)
      yield* Effect.try(() => {
        if (Date.now() - statSync(lock).mtimeMs > STALE_LOCK_MS) rmSync(lock, { force: true })
      }).pipe(Effect.ignore)
  })

/** Puts a file that is no run file right when it holds conflict markers; see {@link dropMarkerLines}. */
const repairSides = (folder: string, env: Env, path: string) =>
  Effect.gen(function* () {
    const file = join(folder, path)
    const read = Effect.try({
      try: () => readFileSync(file, "utf8"),
      catch: (cause) => new TelemetryFailed({ step: "add", detail: String(cause) }),
    })
    const text = yield* read
    if (withoutMarkers(text) === text) return
    if (classifyPath(path)?.kind !== "session")
      return yield* git(folder, env, ["checkout", "HEAD", "--", path]).pipe(Effect.asVoid)
    let later = ""
    for (const side of withoutMarkers(text).split("\n"))
      later = yield* laterSession(path, later, side)
    return yield* Effect.try({
      try: () => writeFileSync(file, `${later}\n`),
      catch: (cause) => new TelemetryFailed({ step: "add", detail: String(cause) }),
    })
  })

/**
 * The files the sync knows (`isKnownFile`) that differ from the last commit, a file git does not
 * track yet or one that is gone included. Whatever else is in the folder stays on the machine. `git
 * status` would leave out what a `.gitignore` of the remote names, so it is not asked.
 */
const changedPaths = (folder: string, env: Env) =>
  Effect.all([
    gitOk("status", folder, env, ["ls-files", "-z", "--others", "--modified", "--deleted"]),
    gitOk("status", folder, env, ["diff", "--cached", "--no-renames", "--name-only", "-z"]),
  ]).pipe(
    Effect.map((listed) => [
      ...new Set(listed.flatMap((paths) => paths.split("\0")).filter(isKnownFile)),
    ]),
  )

/**
 * Puts back into the working files what the commit `ref` holds of them and they lack: the lines of
 * a run file, which only ever grows, and a session file that is gone or an earlier copy. A file
 * over {@link MAX_FILE_BYTES} goes to `large` when there is one, and else stays as it is: it can be
 * a day this machine really filled.
 */
const keepHeld = (
  folder: string,
  env: Env,
  ref: string,
  paths: ReadonlyArray<string>,
  large?: (path: string, held: string) => Effect.Effect<void, TelemetryFailed>,
) =>
  Effect.forEach(
    paths,
    (path) =>
      Effect.gen(function* () {
        const session = classifyPath(path)?.kind === "session"
        if (!session && !isRunFile(path)) return
        const file = join(folder, path)
        const over = sizeOf(file) > MAX_FILE_BYTES
        if (over && large === undefined) return
        // One that is too large to be a run file is no loss to the reports, which leave it out.
        const held = yield* blobAt(folder, env, path, `${ref}:${path}`).pipe(
          Effect.orElseSucceed(() => ""),
        )
        if (held === "") return
        if (over) return yield* large?.(path, held) ?? Effect.void
        const text = yield* Effect.try({
          try: () => (existsSync(file) ? readFileSync(file, "utf8") : ""),
          catch: (cause) => new TelemetryFailed({ step: "keep", detail: String(cause) }),
        })
        const later = session ? yield* laterSession(path, text, held) : ""
        yield* Effect.try({
          try: () => {
            mkdirSync(dirname(file), { recursive: true })
            if (session) {
              if (later !== text) writeFileSync(file, `${later.trimEnd()}\n`)
              return
            }
            const missing = newLines(text, held)
            if (missing.length > 0)
              appendFileSync(
                file,
                `${text === "" || text.endsWith("\n") ? "" : "\n"}${missing.join("\n")}\n`,
              )
          },
          catch: (cause) => new TelemetryFailed({ step: "keep", detail: String(cause) }),
        })
      }),
    { discard: true },
  )

/**
 * Takes git's conflict marker lines out of the run files that changed since the last commit, and
 * says how many it took and which files the sync can commit changed. A git killed in the middle of
 * a merge can leave them in a working file beside an index that knows of no conflict, and `git add
 * -A` would commit them as if they were records. A record is a JSON line, so a line that matches
 * {@link CONFLICT_MARKER} is never one; the lines between the markers are the records of both
 * sides, and stay. A session file is one line, so the later of the two sides stays, and any other
 * file goes back to its last commit. A file is rewritten only when it holds a marker line.
 */
const dropMarkerLines = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const paths = yield* changedPaths(folder, env)
    let dropped = 0
    for (const path of paths) {
      const file = join(folder, path)
      if (!existsSync(file) || sizeOf(file) > MAX_FILE_BYTES) continue
      if (!isRunFile(path)) {
        yield* repairSides(folder, env, path)
        continue
      }
      dropped += yield* Effect.try({
        try: () => {
          const text = readFileSync(file, "utf8")
          const kept = withoutMarkers(text)
          if (kept === text) return 0
          writeFileSync(file, kept)
          return text.split("\n").length - kept.split("\n").length
        },
        catch: (cause) => new TelemetryFailed({ step: "add", detail: String(cause) }),
      })
    }
    return { dropped, paths }
  })

/** The file below `.git` that lists the paths of a commit, which can be too many for a command line. */
const PATHS_FILE = "holyagent-paths"

/**
 * Commits what is not committed yet ({@link changedPaths}). Says whether it made a commit and how
 * many conflict marker lines it left out of the files first ({@link dropMarkerLines}). A command
 * that records a run appends to a file of this repository at any time, with no lock, so the sync
 * commits again right before it merges (see {@link integrate}).
 */
const commitRuns = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const { dropped, paths } = yield* dropMarkerLines(folder, env)
    // A day file can lack lines of the last commit: git may have left the file out of the working
    // tree when another harness of an older version merged it, and a run then began a new one.
    yield* keepHeld(
      folder,
      env,
      "HEAD",
      paths.filter((path) => isRunFile(path) && existsSync(join(folder, path))),
    )
    if (paths.length > 0) {
      const list = join(folder, ".git", PATHS_FILE)
      yield* Effect.try({
        try: () => writeFileSync(list, paths.join("\0")),
        catch: (cause) => new TelemetryFailed({ step: "add", detail: String(cause) }),
      })
      yield* gitOk("add", folder, env, [
        "add",
        "-A",
        "-f",
        `--pathspec-from-file=${list}`,
        "--pathspec-file-nul",
      ])
    }
    const changed =
      (yield* gitOk("status", folder, env, ["diff", "--cached", "--name-only"])) !== ""
    if (changed)
      yield* gitOk("commit", folder, env, [
        "commit",
        "-q",
        "--no-verify",
        "-m",
        `telemetry: runs up to ${new Date().toISOString()}`,
      ])
    return { changed, dropped }
  })

/** What git says when a merge would overwrite a file that has changes not committed yet. */
const WOULD_OVERWRITE = /would be overwritten/i

/** How many times the merge is tried again when a run is recorded between its commit and the merge. */
const MERGE_ATTEMPTS = 3

/** The most output read of the list of a tree: more than {@link MAX_TREE_FILES} files print. */
const MAX_LISTING_BYTES = 32 * 1024 * 1024

/**
 * The files in the tree of a commit, as `git ls-tree -r -l -z` gives them. A few objects can stand
 * for a tree of any size, so there is no list past {@link MAX_LISTING_BYTES} or the time a remote
 * has.
 */
const listTree = (folder: string, env: Env, ref: string) =>
  git(folder, env, ["ls-tree", "-r", "-l", "-z", ref], MAX_LISTING_BYTES).pipe(
    Effect.timeoutOption(REMOTE_TIMEOUT),
    Effect.flatMap((listed) => {
      if (Option.isNone(listed) || listed.value.truncated === true) return Effect.succeed(undefined)
      const { code, stdout, stderr } = listed.value
      return code === 0
        ? Effect.succeed(stdout)
        : Effect.fail(new TelemetryFailed({ step: "ls-tree", detail: stderr || `exit ${code}` }))
    }),
  )

/** What is wrong with the tree of a commit (see `treeProblem`). */
const treeProblemAt = (folder: string, env: Env, ref: string) =>
  listTree(folder, env, ref).pipe(
    Effect.map((listing) =>
      listing === undefined ? "it holds more files than the sync reads" : treeProblem(listing),
    ),
  )

/** The most older commits a merge may compare with; two histories have one, rarely two. */
const MAX_MERGE_BASES = 32

/**
 * How long a merge may take. Histories that cross again and again make git repeat its work for each
 * crossing, so a small one can keep it busy for hours. The largest tree the sync takes needs
 * seconds.
 */
const MERGE_TIMEOUT = "2 minutes"

/**
 * What is wrong with the older commits that git reads in a merge with `ref`, or undefined. Git
 * compares both sides with the last commit they share, and when there are several it first merges
 * those with one another, by what they share in turn. A remote chooses these commits, so each needs
 * a tree of a size git can read.
 */
const historyProblem = (folder: string, env: Env, ref: string) =>
  Effect.gen(function* () {
    const seen = new Set<string>()
    const pairs: Array<readonly [string, string]> = [["HEAD", ref]]
    // The list grows while it is read.
    for (const [ours, theirs] of pairs) {
      const { stdout } = yield* git(folder, env, ["merge-base", "--all", ours, theirs])
      const bases = stdout.split("\n").filter((base) => base !== "")
      const added = bases.filter((base) => !seen.has(base))
      if (seen.size + added.length > MAX_MERGE_BASES)
        return "its history has too many branches that cross"
      for (const base of added) {
        seen.add(base)
        if ((yield* listTree(folder, env, base)) === undefined)
          return "an older commit of it holds more files than the sync reads"
      }
      if (added.length > 0)
        for (const [index, base] of bases.entries())
          for (const other of bases.slice(index + 1)) pairs.push([base, other])
    }
    return undefined
  }).pipe(
    Effect.timeoutOrElse({
      duration: REMOTE_TIMEOUT,
      orElse: () => Effect.succeed("its history takes too long to read"),
    }),
  )

/**
 * Puts the copy `held` of one of this machine's files back in the place of a file over the size
 * limit that came from the remote. A day file that has every line of `held` stays, because this
 * machine can have filled it. The runs that landed after the merge follow the lines of `held`.
 */
const replaceLarge = (folder: string, env: Env) => (path: string, held: string) =>
  Effect.gen(function* () {
    const file = join(folder, path)
    const merged = Number(yield* gitOk("keep", folder, env, ["cat-file", "-s", `HEAD:${path}`]))
    yield* Effect.try({
      try: () => {
        if (!isRunFile(path)) return writeFileSync(file, `${held}\n`)
        if (newLines(readFileSync(file, "utf8"), held).length === 0) return
        // The new file is whole before it takes the place of the large one, which a second name
        // keeps in reach for a run that lands in between.
        const [next, aside] = ["next", "aside"].map((name) =>
          join(folder, ".git", `holyagent-${name}-${crypto.randomUUID()}`),
        ) as [string, string]
        const late = readFileSync(file).subarray(merged)
        writeFileSync(next, Buffer.concat([Buffer.from(`${held}\n`), late]))
        linkSync(file, aside)
        renameSync(next, file)
        const later = readFileSync(aside).subarray(merged + late.length)
        if (later.length > 0) appendFileSync(file, later)
        rmSync(aside)
      },
      catch: (cause) => new TelemetryFailed({ step: "keep", detail: String(cause) }),
    })
  })

/**
 * The files below `.git` that say what this machine had before a merge, one for each merge: a
 * commit and the machine's id.
 */
const BEFORE_FILE = /^holyagent-before-[0-9a-f-]+$/

/** How old such a file must be to go: no sync that could still need it runs that long. */
const BEFORE_KEPT_MS = 60 * 60 * 1000

/** What this machine had before a merge. */
interface Before {
  readonly commit: string
  readonly machine: string
}

/**
 * Gives this machine back what a merge took from its own folder. Only this machine writes there, so
 * a line or a session that it held before and the remote removed is still a record of it. Git keeps
 * the history, but the reports read the files.
 */
const keepOwn = (folder: string, env: Env, { commit, machine }: Before) =>
  gitOk("merge", folder, env, [
    "diff",
    "--no-renames",
    "--name-only",
    "--diff-filter=MDT",
    "-z",
    commit,
    "HEAD",
    "--",
    machine,
  ]).pipe(
    Effect.flatMap((listed) =>
      keepHeld(folder, env, commit, listed.split("\0"), replaceLarge(folder, env)),
    ),
  )

/**
 * Does {@link keepOwn} for the merges of syncs that ended before they did. A file of a sync that
 * still runs is read too, which changes nothing, and stays: only an old one goes.
 */
const keepOwnOfOthers = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const gitDir = join(folder, ".git")
    for (const name of readdirSync(gitDir).filter((entry) => BEFORE_FILE.test(entry))) {
      const file = join(gitDir, name)
      const [commit = "", machine = ""] = yield* Effect.try(() =>
        readFileSync(file, "utf8").split(" "),
      ).pipe(Effect.orElseSucceed((): ReadonlyArray<string> => []))
      if (/^[0-9a-f]{40,64}$/.test(commit) && isMachineId(machine))
        yield* keepOwn(folder, env, { commit, machine })
      yield* Effect.try(() => {
        if (Date.now() - statSync(file).mtimeMs > BEFORE_KEPT_MS) rmSync(file, { force: true })
      }).pipe(Effect.ignore)
    }
  })

/**
 * Brings a branch of the remote into this repository, `main` unless a machine's own branch is asked
 * for (see {@link proposeBranch}): fetches it and merges it. Machines write different files, so the
 * merge is a plain one, and unrelated histories (two machines that each made their own repository,
 * a machine whose branch the remote squashed into `main`, or a branch another repository of this
 * machine grew) are joined. The fetch takes a network round trip, during which a command may record
 * a run into a day file the remote also changed (another harness of this machine pushed that day).
 * Git refuses to merge over a file with uncommitted lines, so the runs are committed again right
 * before the merge, and the merge is tried again (at most {@link MERGE_ATTEMPTS} times) when a run
 * lands in the instant between that commit and the merge. The merge is refused before it changes
 * anything, so no record is lost or doubled by the retry. Conflicts that can only be two copies of
 * one append-only file are settled and committed ({@link concludeMerge}); any other conflict aborts
 * the merge, which puts the folder back as it was except for the runs recorded since the merge
 * stopped, and the sync fails with the reason. A remote without that branch yet has nothing to
 * bring. Only the files the sync knows are ever written to the working tree (see
 * {@link GIT_SETTINGS}): the remote's others stay in git's objects, whatever their names. Links are
 * never made in the working tree (`core.symlinks=false`), so a link a remote holds becomes a plain
 * file that no reader follows.
 */
const integrate = (folder: string, env: Env, machine: string, branch: string = BRANCH) =>
  Effect.gen(function* () {
    const tracking = trackingOf(branch)
    const fetched = yield* remoteGit(folder, env, [
      "fetch",
      "-q",
      "--no-tags",
      "--no-recurse-submodules",
      "origin",
      `+refs/heads/${branch}:${tracking}`,
    ])
    if (fetched.code !== 0) {
      if (/couldn't find remote ref/i.test(fetched.stderr)) return
      return yield* new TelemetryFailed({ step: "fetch", detail: clean(fetched.stderr) })
    }
    // What the merge would read and bring into the folder is bounded before anything is written.
    const tooBig =
      (yield* treeProblemAt(folder, env, tracking)) ??
      (yield* historyProblem(folder, env, tracking))
    if (tooBig !== undefined)
      return yield* new TelemetryFailed({
        step: "merge",
        detail: `the remote's ${branch} was not merged: ${tooBig}`,
      })
    // For the next sync, when this one is killed between the merge and the end of keepOwn.
    const beforeFile = join(folder, ".git", `holyagent-before-${crypto.randomUUID()}`)
    let before: Before = { commit: "HEAD", machine }
    const keep = () =>
      keepOwn(folder, env, before).pipe(
        Effect.andThen(Effect.sync(() => rmSync(beforeFile, { force: true }))),
      )
    let merged: Finished = { code: 0, stdout: "", stderr: "" }
    for (let left = MERGE_ATTEMPTS; left > 0; left -= 1) {
      yield* commitRuns(folder, env)
      before = { commit: yield* gitOk("merge", folder, env, ["rev-parse", "HEAD"]), machine }
      yield* Effect.try({
        try: () => writeFileSync(beforeFile, `${before.commit} ${machine}`),
        catch: (cause) => new TelemetryFailed({ step: "merge", detail: String(cause) }),
      })
      merged = yield* git(folder, env, [
        "merge",
        "-q",
        "--no-edit",
        "--no-verify",
        "--allow-unrelated-histories",
        "-m",
        `telemetry: merge origin/${branch}`,
        tracking,
      ]).pipe(
        Effect.timeoutOrElse({ duration: MERGE_TIMEOUT, orElse: () => Effect.succeed(TIMED_OUT) }),
      )
      if (merged === TIMED_OUT) {
        // Left by the git that was stopped: it holds the lock from the start of a merge.
        rmSync(join(folder, ".git", "index.lock"), { force: true })
        return yield* new TelemetryFailed({
          step: "merge",
          detail: `merging origin/${branch} took over ${MERGE_TIMEOUT} and was stopped`,
        })
      }
      if (merged.code === 0) return yield* keep()
      if (!WOULD_OVERWRITE.test(merged.stderr)) break
    }
    // Every attempt was refused before it changed anything: nothing conflicted and there is nothing
    // to settle or abort. The runs that arrived stay in the folder, and the next sync commits them.
    if (WOULD_OVERWRITE.test(merged.stderr))
      return yield* new TelemetryFailed({
        step: "merge",
        detail: `runs kept arriving while origin/${branch} was merged; the next sync tries again`,
      })
    // What git said is shown to the person, so it is plain text and short on this route too.
    const concluded = yield* concludeMerge(folder, env, machine).pipe(
      Effect.mapError(
        (error) => new TelemetryFailed({ step: error.step, detail: clean(error.detail) }),
      ),
    )
    if (concluded) return yield* keep()
    return yield* new TelemetryFailed({
      step: "merge",
      detail: `merging origin/${branch} conflicted and was aborted: ${clean(merged.stderr || merged.stdout)}`,
    })
  })

/**
 * Puts a merged folder in order before it is pushed: this machine's run files that came back in
 * `events` move ({@link moveEvents}), the READMEs and summaries are made again from the merged data
 * (see `deriveFiles`), and what that changed is committed. Pages that cannot be made keep no record
 * back: the sync goes on and the reason is given.
 */
const arrange = (folder: string, env: Env, machine: string) =>
  Effect.gen(function* () {
    yield* moveEvents(folder, machine)
    const problem = yield* deriveFiles(folder, machine).pipe(
      Effect.as(undefined),
      Effect.catchDefect((defect) => Effect.fail(new Error(String(defect)))),
      Effect.catch((error) => Effect.succeed(clean(error.message))),
    )
    const { changed } = yield* commitRuns(folder, env)
    return { changed, problem }
  })

/** Runs `gh` with prompts and update notices off; a `gh` that cannot be started reads as exit -2. */
const gh = (env: Env, args: ReadonlyArray<string>) =>
  runProgram("gh", env, args, { GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" }).pipe(
    Effect.timeoutOrElse({ duration: REMOTE_TIMEOUT, orElse: () => Effect.succeed(TIMED_OUT) }),
  )

// GitHub's replies carry many fields; only the address of the page is read, and only a pull request
// page on github.com is accepted.
const PullRequest = Schema.Struct({ html_url: Schema.String })
const decodePulls = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Array(PullRequest)))
const decodePull = Schema.decodeUnknownOption(Schema.fromJsonString(PullRequest))
const PULL_PAGE = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/

/**
 * The pull request from the machine's branch to `main` on github.com: the one that is already open,
 * else a new one, through `gh api` (the GitHub API with the person's own `gh` sign-in). Says why
 * none when `gh` is missing or not signed in, or GitHub refuses.
 */
const pullRequest = (
  folder: string,
  env: Env,
  repository: GithubRepository,
  branch: string,
  label: string,
) =>
  Effect.gen(function* () {
    const signedIn = yield* gh(env, ["auth", "status", "--hostname", "github.com"])
    if (signedIn.code !== 0)
      return {
        note: `no pull request opened: gh is not installed or not signed in to github.com (run gh auth login); open one from ${branch} to ${BRANCH}`,
      }
    const slug = `${repository.owner}/${repository.name}`
    const head = encodeURIComponent(`${repository.owner}:${branch}`)
    const open = yield* gh(env, [
      "api",
      "--hostname",
      "github.com",
      "-X",
      "GET",
      `repos/${slug}/pulls?state=open&base=${BRANCH}&head=${head}`,
    ])
    const existing =
      open.code === 0
        ? Option.getOrUndefined(decodePulls(open.stdout))?.find(({ html_url }) =>
            PULL_PAGE.test(html_url),
          )
        : undefined
    if (existing !== undefined) return { pullRequest: existing.html_url }
    const created = yield* gh(env, [
      "api",
      "--hostname",
      "github.com",
      "-X",
      "POST",
      `repos/${slug}/pulls`,
      "-f",
      `title=telemetry: runs from ${label}`,
      "-f",
      `head=${branch}`,
      "-f",
      `base=${BRANCH}`,
      "-f",
      "body=HolyAgent telemetry records from one machine, proposed by `holyagent-cli telemetry sync` because the protected main branch refused a direct push. Different machines write different folders, so their records do not conflict; the README and summary at the root can, and the next sync clears that. The harnesses of one machine (Claude Code, Pi, Codex) share its folder and each keeps its own branch, so after you merge one of those pull requests, the others may show a conflict on the same day file; leave them, because the next sync of each harness merges main and brings its branch up to date.",
    ])
    const page = created.code === 0 ? Option.getOrUndefined(decodePull(created.stdout)) : undefined
    if (page !== undefined && PULL_PAGE.test(page.html_url)) return { pullRequest: page.html_url }
    return {
      note: `no pull request opened: ${clean(created.stderr || created.stdout || "GitHub gave no pull request")}`,
    }
  })

/** A push `main` refused only because the remote moved on since the fetch. */
const BEHIND = /non-fast-forward|fetch first|stale info/i

/**
 * How many times a sync fetches again when the remote moves between its fetch and its push, for
 * `main` and for the machine's own branch.
 */
const ATTEMPTS = 3

/**
 * Puts the records on the machine's own branch, `machines/<id>` (see {@link branchOf}), when `main`
 * refused a direct push for a reason other than being behind (a protected branch, no permission),
 * and proposes them by pull request when the remote is on github.com. The branch is never forced:
 * it only grows. A branch the remote already holds with a history this repository did not grow from
 * (the host's "Update branch" advanced it, the plugin's data folder was removed and made again
 * while the machine's id stayed, or an older version pushed it under an id that is the shared one
 * now) refuses the push as behind, so the branch is fetched and merged like `main` (see
 * {@link integrate}: unrelated histories are joined and the run files that both hold are settled to
 * their union), and pushed again, at most {@link ATTEMPTS} times. No later sync is left to fail on
 * a name another history took.
 */
const proposeBranch = (
  folder: string,
  env: Env,
  remote: string,
  machine: string,
  label: string,
  refusal: string,
) =>
  Effect.gen(function* () {
    const branch = branchOf(machine, harnessOf(env))
    const reason = `${BRANCH} refused the push (${clean(refusal, 160)})`
    let pushed = { code: 1, stdout: "", stderr: "" }
    for (let attempt = 1; ; attempt += 1) {
      pushed = yield* remoteGit(folder, env, ["push", "-q", "origin", `HEAD:refs/heads/${branch}`])
      if (pushed.code === 0 || !BEHIND.test(pushed.stderr) || attempt === ATTEMPTS) break
      yield* integrate(folder, env, machine, branch)
      yield* arrange(folder, env, machine)
    }
    if (pushed.code !== 0)
      return yield* new TelemetryFailed({
        step: "push",
        detail: `${reason}; ${branch} refused it too (${clean(pushed.stderr, 160)})`,
      })
    const repository = githubRepository(remote)
    if (repository === undefined)
      return {
        branch,
        note: `${reason}; the remote is not on github.com, so open a pull request from ${branch} to ${BRANCH} yourself`,
      } satisfies Published
    const proposed = yield* pullRequest(folder, env, repository, branch, label)
    const note = "note" in proposed ? `${reason}; ${proposed.note}` : reason
    return { branch, ...proposed, note } satisfies Published
  })

/**
 * Brings the remote in and pushes. The remote is fetched and merged, then `main` is pushed; a push
 * refused as behind (another machine pushed in between) starts over. A push refused for any other
 * reason goes to the machine's own branch with a pull request (see {@link proposeBranch}). Each
 * remote operation first passes {@link checkedRemote}.
 */
const publish = (folder: string, env: Env, machine: string, label: string) =>
  Effect.gen(function* () {
    const remote = yield* checkedRemote(folder, env)
    let note: { readonly note?: string } = {}
    for (let left = ATTEMPTS; left > 0; left -= 1) {
      yield* integrate(folder, env, machine)
      const { problem } = yield* arrange(folder, env, machine)
      note = problem === undefined ? {} : { note: problem }
      // The next sync, here and on every other machine, would refuse to merge such a tree.
      const tooBig = yield* treeProblemAt(folder, env, "HEAD")
      if (tooBig !== undefined)
        return yield* new TelemetryFailed({ step: "push", detail: `nothing was sent: ${tooBig}` })
      const pushed = yield* remoteGit(folder, env, [
        "push",
        "-q",
        "origin",
        `HEAD:refs/heads/${BRANCH}`,
      ])
      if (pushed.code === 0) return note satisfies Published
      if (pushed.stderr === TIMED_OUT.stderr)
        return yield* new TelemetryFailed({ step: "push", detail: "timed out" })
      if (!BEHIND.test(pushed.stderr))
        return yield* proposeBranch(folder, env, remote, machine, label, pushed.stderr)
    }
    return yield* new TelemetryFailed({
      step: "push",
      detail: `origin/${BRANCH} changed on each of ${ATTEMPTS} attempts; the next sync tries again`,
    })
  })

/**
 * Commits the recorded runs to the repository (made on the first sync) and, when a remote was set
 * with `telemetry remote`, shares them. Without a remote nothing leaves the machine. With one, it
 * fetches the remote's `main` and merges it (every machine writes only its own folder, so the merge
 * has nothing to conflict on), then pushes `main`. When `main` refuses the push for a reason other
 * than being behind, the records go to `machines/<id>` and a pull request is opened for them (see
 * {@link proposeBranch}). The outcome is kept in the folder and shown by `telemetry`; a failed sync
 * fails the command, and the next one tries again. The commits carry the person's own git identity
 * (see `commitAuthor`). With recording off, by `telemetry off` or by the environment, nothing is
 * done.
 */
export const sync = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const own = yield* readMachineId(folder, sharedMachineFile(env))
    if (!(yield* recordingAllowed(folder, env)) || scanRunFiles(folder, own).files.length === 0)
      return { committed: false, pushed: false } satisfies SyncResult
    const author = yield* commitAuthor(
      (args) =>
        runProgram("git", env, args).pipe(
          Effect.map(({ code, stdout }) => (code === 0 ? stdout : "")),
        ),
      env,
    )
    return yield* syncRuns(folder, env).pipe(
      // Kept for `telemetry` to show (see saveOutcome).
      Effect.tapError((error) =>
        saveOutcome(folder, {
          at: new Date().toISOString(),
          error: `${error.step}: ${clean(error.detail)}`,
        }),
      ),
      Effect.provideService(CommitAuthor, author),
    )
  })

/** The steps of {@link sync}, once there are runs to share. */
const syncRuns = (folder: string, env: Env) =>
  Effect.gen(function* () {
    const startedAt = Date.now()
    yield* clearStaleLocks(folder)
    yield* ensureRepository(folder, env)
    // A repository with no remote takes the one chosen at setup, so this sync shares its runs.
    const adoptable = yield* adoptableRemote(folder, env)
    if (adoptable !== undefined) yield* adoptRemote(folder, env, adoptable).pipe(Effect.ignore)
    // Before anything is committed: see finishOpenMerge.
    yield* finishOpenMerge(folder, env, yield* readMachineId(folder, sharedMachineFile(env)))
    yield* keepOwnOfOthers(folder, env)
    const machine = yield* ensureMachineId(
      folder,
      sharedMachineFile(env),
      claudeMachineId(env),
    ).pipe(
      Effect.mapError((error) => new TelemetryFailed({ step: "machine", detail: error.detail })),
    )
    const name = (yield* telemetryMachineName(env)) ?? machine
    // Only an older version wrote there, so a folder without it has no flat files to adopt.
    if (existsSync(join(folder, EVENTS_FOLDER))) yield* adoptFlatFiles(folder, env, machine)
    yield* moveEvents(folder, machine)
    yield* writeMeta(folder, machine, name)
    const { changed, dropped } = yield* commitRuns(folder, env)
    // Lines that were not records are reported like the lines a report cannot read.
    const skipped =
      dropped === 0
        ? undefined
        : `${dropped} conflict marker ${dropped === 1 ? "line" : "lines"} a killed merge left in run files ${dropped === 1 ? "was" : "were"} not committed`
    if ((yield* remoteOf(folder, env)) === undefined) {
      const arranged = yield* arrange(folder, env, machine)
      const notes = [skipped, arranged.problem].filter((part) => part !== undefined).join("; ")
      return {
        committed: changed || arranged.changed,
        pushed: false,
        ...(notes === "" ? {} : { note: notes }),
      } satisfies SyncResult
    }
    const harness = harnessOf(env)
    const who = name === machine ? machine : `${name} (${machine})`
    const label = harness === "claude" ? who : `${who}, ${harness}`
    const published: Published = yield* publish(folder, env, machine, label)
    const note = [skipped, published.note].filter((part) => part !== undefined).join("; ")
    const reported: Published = note === "" ? published : { ...published, note }
    yield* saveOutcome(folder, { at: new Date().toISOString(), ...reported })
    yield* markSent(folder, startedAt)
    return { committed: changed, pushed: true, ...reported } satisfies SyncResult
  })
