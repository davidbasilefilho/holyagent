import { createInterface } from "node:readline"

import { isReleaseChannel, RELEASE_CHANNEL_RULE } from "@holyagent/core/config/release-channel.ts"
import { Context, Effect, Option } from "effect"

import { homeDirectory } from "../setup/environment.ts"
import { errorMessage } from "../setup/errors.ts"
import { added, failed, hint, present, type Report, skipped } from "../setup/report.ts"
import { Shell, type ShellResult } from "../setup/shell.ts"
import { claudeDefaultFolder, type Harness, HARNESSES, telemetryFolder } from "./folder.ts"
import { savedRemoteProblem } from "./remote.ts"
import { type ReconcileOptions, reconcileSchedule, type ScheduleOutcome } from "./schedule.ts"
import { clearSharedRemote, readSharedRemote, writeSharedRemote } from "./shared-remote.ts"
import { setRecording, writeTelemetrySetting } from "./switch.ts"

type Env = Readonly<Record<string, string | undefined>>

// The repository module runs git, so it loads only when a remote is set or removed.
const repository = () => Effect.promise(() => import("./repository.ts"))

/** The name of the private repository setup creates in the signed-in account. */
export const REPOSITORY_NAME = "holyagent-telemetry"

/** Where setup sends the recorded runs. */
export type RemoteChoice =
  | { readonly kind: "create" }
  | { readonly kind: "none" }
  | { readonly kind: "url"; readonly url: string }

/**
 * The telemetry choices of one setup run: whether runs are recorded, where they are sent and
 * whether the background sync is on. A choice left out changes nothing that is already set.
 */
export interface TelemetryChoices {
  /** `telemetry.enable`: record runs, or not. */
  readonly enable?: boolean
  /** The `origin` remote of the telemetry repository. */
  readonly remote?: RemoteChoice
  /** `telemetry.autosync`: the background sync. */
  readonly autosync?: boolean
}

/** Whether any choice was made. */
export const hasTelemetryChoices = (choices: TelemetryChoices): boolean =>
  choices.enable !== undefined || choices.remote !== undefined || choices.autosync !== undefined

/** How long one `gh` call may take before it is given up. */
const GH_TIMEOUT = "60 seconds"

const TIMED_OUT: ShellResult = { exitCode: 124, stdout: "", stderr: "timed out after 60 seconds" }

/**
 * Runs `gh` through the Bun Shell, in the home directory and against github.com alone (the only
 * host telemetry uses), with its prompts and update notices off.
 */
const gh = (env: Env, args: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const shell = yield* Shell
    return yield* shell.run("gh", args, {
      cwd: homeDirectory(env),
      env: { GH_HOST: "github.com", GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
    })
  }).pipe(Effect.timeoutOrElse({ duration: GH_TIMEOUT, orElse: () => Effect.succeed(TIMED_OUT) }))

/** A GitHub account name: letters, digits, hyphens and, for managed accounts, underscores. */
const LOGIN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/

const TAKEN = /already exists|already taken|name already/i

/** The outcome of making the private repository: its URL, or the `!` line that says why not. */
type Created = { readonly url: string; readonly slug: string } | { readonly problem: string }

/**
 * Makes a private repository named {@link REPOSITORY_NAME} in the account `gh` is signed in to on
 * github.com. `--private` is always passed and no other visibility ever is, so the records cannot
 * be made public by it. `gh` runs only here, only after the choice was made; a missing `gh`, no
 * sign-in, a name that is taken and any other refusal come back as a line, never as a failure.
 */
const createRepository = (env: Env) =>
  Effect.gen(function* () {
    const shell = yield* Shell
    if (Option.isNone(yield* shell.which("gh")))
      return {
        problem:
          "! telemetry: gh is not installed, so no private repository was made: install it from https://cli.github.com, run `gh auth login`, then run setup again with --telemetry-remote create (or give the URL of a repository you already have)",
      } satisfies Created
    const status = yield* gh(env, ["auth", "status", "--hostname", "github.com"])
    if (status.exitCode !== 0)
      return {
        problem:
          "! telemetry: gh is not signed in to github.com, so no private repository was made: run `gh auth login`, then run setup again with --telemetry-remote create",
      } satisfies Created
    const account = yield* gh(env, ["api", "--hostname", "github.com", "user", "--jq", ".login"])
    const login = account.stdout.trim()
    if (account.exitCode !== 0 || !LOGIN.test(login))
      return { problem: failed("telemetry: gh api user", account) } satisfies Created
    const slug = `${login}/${REPOSITORY_NAME}`
    const url = `https://github.com/${slug}`
    const made = yield* gh(env, [
      "repo",
      "create",
      slug,
      "--private",
      "--description",
      "HolyAgent telemetry records",
    ])
    if (made.exitCode === 0) return { url, slug } satisfies Created
    if (TAKEN.test(`${made.stderr}\n${made.stdout}`))
      return {
        problem: `! telemetry: ${slug} already exists, so nothing was made: to use it, make sure it is private and run setup again with --telemetry-remote ${url}`,
      } satisfies Created
    return { problem: failed("telemetry: gh repo create", made) } satisfies Created
  })

const recordingLines = (
  env: Env,
  harness: Harness,
  folder: string,
  on: boolean,
  dryRun: boolean,
) => {
  const word = on ? "on" : "off"
  if (dryRun) return Effect.succeed([hint(`telemetry: would turn recording ${word}`)])
  return setRecording(env, harness, folder, on).pipe(
    Effect.map(({ changed, hint: note }) => [
      changed
        ? added(`telemetry: recording is ${word} (telemetry.enable ${on})`)
        : present(`telemetry: recording is already ${word}`),
      ...(note === undefined ? [] : [hint(`telemetry: ${note}`)]),
    ]),
    Effect.catch((error) =>
      Effect.succeed([`! telemetry: could not turn recording ${word}: ${errorMessage(error)}`]),
    ),
  )
}

const autosyncLines = (env: Env, harness: Harness, on: boolean, dryRun: boolean) => {
  const word = on ? "on" : "off"
  if (dryRun) return Effect.succeed([hint(`telemetry: would turn the background sync ${word}`)])
  return writeTelemetrySetting(env, harness, "autosync", on).pipe(
    Effect.map((changed) => [
      changed
        ? added(`telemetry: background sync is ${word} (telemetry.autosync ${on})`)
        : present(`telemetry: background sync is already ${word}`),
    ]),
    Effect.catch((error) =>
      Effect.succeed([
        `! telemetry: could not turn the background sync ${word}: ${errorMessage(error)}`,
      ]),
    ),
  )
}

/** The `!` line when the remote could not be kept for the other harnesses, else no line. */
const saveSharedRemote = (env: Env, url: string) =>
  writeSharedRemote(env, url).pipe(
    Effect.as([] as ReadonlyArray<string>),
    Effect.catch((error) =>
      Effect.succeed([
        `! telemetry: could not keep the remote for the other repositories: ${error.detail}`,
      ]),
    ),
  )

/** Sets the remote to a URL that setup checked, through the same rule as `telemetry remote`. */
const setUrl = (env: Env, folder: string, url: string, made: string | undefined, dryRun: boolean) =>
  Effect.gen(function* () {
    const problem = savedRemoteProblem(url)
    if (problem !== undefined) return [`! telemetry: not a usable remote: ${problem}`]
    const { remoteOf, setRemote } = yield* repository()
    const current = yield* remoteOf(folder, env)
    // Kept for every harness of this machine too: the repository the hooks record into is named
    // for the marketplace and does not exist when a cloud environment's setup script runs, so it
    // takes the remote from here when it first records.
    const saved = dryRun ? [] : yield* saveSharedRemote(env, url)
    if (current === url) return [present(`telemetry: remote is already ${url}`), ...saved]
    if (dryRun) return [hint(`telemetry: would set the remote to ${url}`)]
    yield* setRemote(folder, env, url)
    return [
      added(
        `telemetry: ${made === undefined ? "remote set to" : `created private repository ${made} and set the remote to`} ${url}${current === undefined ? "" : ` (was ${current})`}`,
      ),
      ...saved,
    ]
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed([`! telemetry: could not set the remote: ${errorMessage(error)}`]),
    ),
  )

/**
 * Removes the `origin` of one harness's repository when it is one of `urls`, the remote being
 * forgotten; a repository whose `origin` is another remote keeps it. A failure is a `!` line: a
 * repository left pushing is what the person asked to stop.
 */
const forgetIn = (env: Env, harness: Harness, urls: ReadonlyArray<string>, dryRun: boolean) =>
  Effect.gen(function* () {
    const { clearRemote, configuredRemotes } = yield* repository()
    const folder = telemetryFolder(harness, env, Bun.main)
    if (!(yield* configuredRemotes(folder, env)).some((url) => urls.includes(url))) return []
    if (dryRun)
      return [hint(`telemetry: would remove the remote from the ${harness} repository too`)]
    yield* clearRemote(folder, env)
    return [skipped(`telemetry: remote removed from the ${harness} repository too`)]
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed([
        `! telemetry: could not remove the remote from the ${harness} repository: ${errorMessage(error)}`,
      ]),
    ),
  )

/**
 * The repository a setup run sets the remote in. Claude Code's is the default folder, never the
 * installed plugin's hooks' one a CLI run records into (see `telemetryFolder`): the remote reaches
 * the hooks' repository through the saved remote, which one with an `origin` of its own keeps.
 */
const remoteFolder = (harness: Harness, env: Env): string =>
  harness === "claude" ? claudeDefaultFolder(env) : telemetryFolder(harness, env, Bun.main)

const remoteLines = (env: Env, folder: string, choice: RemoteChoice, dryRun: boolean) => {
  if (choice.kind === "url") return setUrl(env, folder, choice.url, undefined, dryRun)
  if (choice.kind === "create") {
    if (dryRun)
      return Effect.succeed([
        hint(
          `telemetry: would make the private repository ${REPOSITORY_NAME} in your GitHub account with gh and use it as the remote`,
        ),
      ])
    return createRepository(env).pipe(
      Effect.flatMap((created) =>
        "problem" in created
          ? Effect.succeed([created.problem])
          : setUrl(env, folder, created.url, created.slug, false),
      ),
    )
  }
  return Effect.gen(function* () {
    const { remoteOf, clearRemote, configuredRemotes } = yield* repository()
    const current = yield* remoteOf(folder, env)
    // The remote to forget: the one kept for the other harnesses, read before it is removed, and
    // this repository's own. A harness that adopted it has it as `origin`, and keeps pushing to it
    // unless that goes too; one whose `origin` is another remote keeps it.
    const kept = yield* readSharedRemote(env)
    const urls = [...(yield* configuredRemotes(folder, env)), ...(kept === undefined ? [] : [kept])]
    // `none` also forgets the remote kept for the other harnesses, so none of them adopts it again.
    const forgotten = dryRun
      ? []
      : yield* clearSharedRemote(env).pipe(
          Effect.as([] as ReadonlyArray<string>),
          Effect.catch((error) =>
            Effect.succeed([`! telemetry: could not forget the shared remote: ${error.detail}`]),
          ),
        )
    const own =
      current === undefined
        ? [present("telemetry: no remote is set")]
        : dryRun
          ? [hint(`telemetry: would remove the remote ${current}`)]
          : yield* clearRemote(folder, env).pipe(
              Effect.as([
                skipped(`telemetry: remote ${current} removed; the records stay on this machine`),
              ]),
            )
    const others = yield* Effect.forEach(
      HARNESSES.filter((harness) => telemetryFolder(harness, env, Bun.main) !== folder),
      (harness) => forgetIn(env, harness, urls, dryRun),
    )
    return [...own, ...others.flat(), ...forgotten]
  }).pipe(
    Effect.catch((error) =>
      Effect.succeed([`! telemetry: could not remove the remote: ${errorMessage(error)}`]),
    ),
  )
}

/**
 * Applies the telemetry choices of a setup run for a harness: recording on or off, the remote
 * (made, given or removed) and the background sync, in that order, each only when it was chosen. A
 * step that fails prints its `!` line and the others still run, so a missing or signed-out `gh`
 * never stops the rest of setup. With `dryRun` nothing is written and `gh` is not run.
 */
export const applyTelemetryChoices = Effect.fn("applyTelemetryChoices")(function* (
  env: Env,
  harness: Harness,
  choices: TelemetryChoices,
  dryRun: boolean,
) {
  const folder = telemetryFolder(harness, env, Bun.main)
  const lines: Array<string> = []
  if (choices.enable !== undefined)
    lines.push(...(yield* recordingLines(env, harness, folder, choices.enable, dryRun)))
  if (choices.remote !== undefined)
    lines.push(...(yield* remoteLines(env, remoteFolder(harness, env), choices.remote, dryRun)))
  if (choices.autosync !== undefined)
    lines.push(...(yield* autosyncLines(env, harness, choices.autosync, dryRun)))
  return { lines, ok: !lines.some((line) => line.startsWith("! ")) } satisfies Report
})

/** How long a period is said: `every 30 minutes`, `every minute`. */
const every = (minutes: number) => (minutes === 1 ? "every minute" : `every ${minutes} minutes`)

/**
 * The report lines for what reconciling the machine's background sync did (see
 * `reconcileSchedule`), as a setup run says it: a line for each change, `~` where nothing could be
 * scheduled and why, `!` where it failed, and nothing when there is nothing wanted and nothing
 * there. With `dryRun` they say what would happen.
 */
export const scheduleLines = (outcome: ScheduleOutcome, dryRun: boolean): ReadonlyArray<string> => {
  const did = (past: string, base: string) => (dryRun ? `would ${base}` : past)
  switch (outcome.kind) {
    case "idle":
    case "unscheduled":
      return []
    case "current":
      return [present(`telemetry: background sync job already runs ${every(outcome.minutes)}`)]
    case "registered":
      return [
        added(
          outcome.previous === undefined
            ? `telemetry: ${did("registered", "register")} the background sync job with Bun.cron, ${every(outcome.minutes)} (cron ${outcome.pattern})`
            : `telemetry: ${did("registered", "register")} the background sync job again with Bun.cron, ${every(outcome.minutes)} instead of ${every(outcome.previous)} (cron ${outcome.pattern})`,
        ),
      ]
    case "removed":
      return [
        skipped(`telemetry: ${did("removed", "remove")} the background sync job (Bun.cron.remove)`),
      ]
    case "loop":
      return [
        added(
          `telemetry: ${did("started", "start")} the background sync loop of this cloud container, ${every(outcome.minutes)}; records also leave at the end of each turn`,
        ),
      ]
    case "refused":
      return [hint(`telemetry: background sync is not scheduled: ${outcome.reason}`)]
    case "failed":
      return [`! telemetry: background sync job: ${outcome.detail}`]
  }
}

/**
 * Brings the machine's background sync job in line with the settings at the end of a setup run, as
 * the report lines of that step (see {@link scheduleLines}): registers it when `telemetry.autosync`
 * is on, registers it again for a changed `telemetry.syncInterval`, takes it away when the sync is
 * off or with `undo`, and in a cloud container starts the loop. It runs whether or not the run
 * carried telemetry flags, so a changed interval is applied by any later setup.
 */
export const scheduleStep = Effect.fn("scheduleStep")(function* (
  env: Env,
  options: Omit<ReconcileOptions, "bootstrap">,
) {
  const outcome = yield* reconcileSchedule(env, { ...options, bootstrap: true })
  const lines = scheduleLines(outcome, options.dryRun === true)
  return { lines, ok: outcome.kind !== "failed" } satisfies Report
})

/** Puts a question to the person and reads one line back; `undefined` at the end of the input. */
export class TelemetryPrompt extends Context.Service<
  TelemetryPrompt,
  { readonly ask: (question: string) => Effect.Effect<string | undefined> }
>()("holyagent/TelemetryPrompt") {}

/** Puts a question and reads one answer line; `undefined` at the end of the input. */
type Ask = (question: string) => Effect.Effect<string | undefined>

/**
 * Runs `use` with the terminal as the person: each question is written to stdout and one line read
 * from stdin, an empty line included, and the end of the input (Ctrl-D, a closed pipe) gives
 * `undefined`. The input is released when `use` ends, so the setup screen or the shell has it
 * back.
 */
const withTerminal = <A, E, R>(use: (ask: Ask) => Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      const lines = createInterface({ input: process.stdin })
      return { lines, next: lines[Symbol.asyncIterator]() }
    }),
    ({ next }) =>
      use((question) =>
        Effect.promise(() => {
          process.stdout.write(question)
          return next.next().then((line) => (line.done === true ? undefined : line.value))
        }),
      ),
    ({ lines }) => Effect.sync(() => lines.close()),
  )

/** How many times a question is put again after an answer that is not one of its choices. */
const ATTEMPTS = 3

/**
 * One question with numbered answers, the recommended one first: an empty answer takes it. Returns
 * the 0-based index chosen, or `undefined` at the end of the input or after {@link ATTEMPTS} answers
 * that are none of the choices.
 */
const choose = (ask: Ask, question: string, answers: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const menu = answers.map((answer, index) => `  ${index + 1}) ${answer}`).join("\n")
    const range = answers.length === 2 ? "1 or 2" : `1 to ${answers.length}`
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const text = yield* ask(
        `${attempt === 0 ? "" : `Please answer ${range}.\n`}${question}\n${menu}\nChoose ${range} [1]: `,
      )
      if (text === undefined) return undefined
      const given = text.trim()
      if (given === "") return 0
      const index = /^\d+$/.test(given) ? Number(given) - 1 : -1
      if (index >= 0 && index < answers.length) return index
    }
    return undefined
  })

/** A URL for the remote, asked until it passes the rule of `telemetry remote`. */
const askUrl = (ask: Ask) =>
  Effect.gen(function* () {
    let problem: string | undefined
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const text = yield* ask(
        `${problem === undefined ? "" : `Not usable: ${problem}.\n`}Repository URL (https://host/path, ssh://host/path or user@host:path): `,
      )
      const url = text?.trim()
      if (url === undefined || url === "") return undefined
      problem = savedRemoteProblem(url)
      if (problem === undefined) return url
    }
    return undefined
  })

/** What the questions found out, with the notes for the answers that were not given. */
export interface TelemetryAnswers {
  readonly choices: TelemetryChoices
  readonly notes: ReadonlyArray<string>
}

const INTRODUCTION =
  "Telemetry: HolyAgent can record how its own commands and hooks run (the command name, how long it took, the exit code, for a failed run the name of its error from a fixed list of HolyAgent's own, the HolyAgent version, the operating system and a random machine id; never messages, arguments, paths, host or user names, or any content) in a git repository on this machine. Nothing leaves the machine unless you give it a remote."

/**
 * Puts the three telemetry questions to the person, once: whether to record, where to share the
 * records (nowhere, a new private GitHub repository made with `gh`, or a repository they have) and,
 * when there is a remote, whether to sync in the background. The recommended answer is listed first
 * and an empty answer takes it. Recording off ends the questions, since there is nothing to share;
 * a remote that is already set is kept and not asked about again. A question the person does not
 * answer leaves its setting as it is. The answers are read from the terminal; the
 * {@link TelemetryPrompt} service replaces it for tests.
 */
export const askTelemetryChoices = Effect.fn("askTelemetryChoices")(function* (
  env: Env,
  harness: Harness,
) {
  const service = yield* Effect.serviceOption(TelemetryPrompt)
  if (Option.isSome(service)) return yield* questions(env, harness, service.value.ask)
  // Nobody answers on a process whose own streams are not a terminal, whatever the caller claims.
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true)
    return { choices: {}, notes: [] } satisfies TelemetryAnswers
  return yield* withTerminal((ask) => questions(env, harness, ask))
})

const questions = Effect.fn("telemetryQuestions")(function* (env: Env, harness: Harness, ask: Ask) {
  const notes: Array<string> = []
  const unanswered = (what: string) =>
    notes.push(hint(`telemetry: no answer about ${what}, so it is left as it was`))

  const record = yield* choose(ask, `${INTRODUCTION}\nRecord how HolyAgent runs on this machine?`, [
    "Yes, record it (recommended)",
    "No, record nothing",
  ])
  if (record === undefined) {
    unanswered("recording")
    return { choices: {}, notes } satisfies TelemetryAnswers
  }
  if (record === 1) return { choices: { enable: false }, notes } satisfies TelemetryAnswers

  const { remoteOf } = yield* repository()
  const current = yield* remoteOf(remoteFolder(harness, env), env).pipe(
    Effect.orElseSucceed(() => undefined),
  )
  let remote: RemoteChoice | undefined
  if (current === undefined) {
    const where = yield* choose(ask, "Where should the records be shared?", [
      "Nowhere: keep them on this machine (recommended)",
      "A new private GitHub repository in your account, made with gh",
      "A git repository you already have",
    ])
    if (where === undefined) unanswered("the remote")
    else if (where === 1) remote = { kind: "create" }
    else if (where === 2) {
      const url = yield* askUrl(ask)
      if (url === undefined) unanswered("the repository URL")
      else remote = { kind: "url", url }
    }
  }
  let autosync: boolean | undefined
  if (remote !== undefined || current !== undefined) {
    const sync = yield* choose(
      ask,
      "Share the records with the remote in the background (a job on this machine, every 30 minutes by default)?",
      [
        "Yes, sync in the background (recommended)",
        "No, only when I run `holyagent telemetry sync`",
      ],
    )
    if (sync === undefined) unanswered("the background sync")
    else autosync = sync === 0
  }
  return {
    choices: {
      enable: true,
      ...(remote === undefined ? {} : { remote }),
      ...(autosync === undefined ? {} : { autosync }),
    },
    notes,
  } satisfies TelemetryAnswers
})

/** An exact version for the release channel, asked until it is a channel. */
const askVersion = (ask: Ask) =>
  Effect.gen(function* () {
    let problem: string | undefined
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      const text = yield* ask(
        `${problem === undefined ? "" : `Not usable: ${problem}.\n`}Version (such as 0.5.0): `,
      )
      const version = text?.trim()
      if (version === undefined || version === "") return undefined
      if (isReleaseChannel(version)) return version
      problem = RELEASE_CHANNEL_RULE
    }
    return undefined
  })

const channelQuestion = (ask: Ask) =>
  Effect.gen(function* () {
    const picked = yield* choose(
      ask,
      "Release channel: a cloud environment's setup line runs `bunx holyagent@<channel>` as root each time a container starts. Which release should it run?",
      [
        "latest: the newest stable release, followed at every start (recommended)",
        "dev: the newest prerelease, followed at every start",
        "An exact version: it stays that release until you change it",
      ],
    )
    if (picked === undefined) return undefined
    return picked === 0 ? "latest" : picked === 1 ? "dev" : yield* askVersion(ask)
  })

/**
 * Puts the release channel question to the person, once, in the terminal setup: `latest`, `dev` or
 * an exact version, the recommended `latest` first, an empty answer taking it. Resolves to the
 * channel, or undefined at the end of the input or after answers that are none of the choices; the
 * caller then leaves the setting as it was. The {@link TelemetryPrompt} service replaces the
 * terminal for tests.
 */
export const askChannel = Effect.fn("askChannel")(function* () {
  const service = yield* Effect.serviceOption(TelemetryPrompt)
  if (Option.isSome(service)) return yield* channelQuestion(service.value.ask)
  // Nobody answers on a process whose own streams are not a terminal, whatever the caller claims.
  if (process.stdin.isTTY !== true || process.stdout.isTTY !== true) return undefined
  return yield* withTerminal(channelQuestion)
})
