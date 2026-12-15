import { Effect } from "effect"

import { harnessOf, telemetryFolder } from "../telemetry/folder.ts"
import { savedRemoteProblem } from "../telemetry/remote.ts"
import type { TelemetryStatus } from "../telemetry/repository.ts"
import { writeSharedRemote } from "../telemetry/shared-remote.ts"
import { setRecording } from "../telemetry/switch.ts"
import { booleanFlag, stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import { type Call, type Command, Verbatim } from "./types.ts"

// The repository runs git, so a command loads it when it runs, not with the commands that list it:
// the bundle of a hook that only records a run never loads it.
const repository = () => Effect.promise(() => import("../telemetry/repository.ts"))

const folderOf = (call: Call) => telemetryFolder(harnessOf(call.env), call.env, Bun.main)

// The report modules load only when `telemetry report` runs, so no bundle that merely lists the
// command carries them.
const reporting = () =>
  Effect.all([
    Effect.promise(() => import("../telemetry/load.ts")),
    Effect.promise(() => import("../telemetry/report.ts")),
  ])

/** The command that turns the background sync on, shown where a person would look for it. */
const AUTOSYNC_COMMAND = "holyagent settings set telemetry.autosync true"

const topOf = (call: Call) =>
  Effect.gen(function* () {
    const given = stringFlag(call.args, "top")
    if (given === undefined) return undefined
    const top = /^[1-9]\d*$/.test(given) ? Number(given) : Number.NaN
    if (!Number.isSafeInteger(top))
      return yield* new Usage({
        message: `--top needs a whole number of one or more, got ${given}`,
        hint: "Usage: telemetry report [--json] [--top N] [--machine <id|name>]",
      })
    return top
  })

const outcome = (last: NonNullable<TelemetryStatus["lastSync"]>): string => {
  if (last.error !== undefined) return `failed at ${last.at}: ${last.error}`
  if (last.branch === undefined) return `ok at ${last.at}`
  const where =
    last.pullRequest === undefined ? "no pull request" : `pull request ${last.pullRequest}`
  return `on ${last.branch} at ${last.at}, ${where}${last.note === undefined ? "" : `: ${last.note}`}`
}

const show = (status: TelemetryStatus) => ({
  recording: status.recording,
  folder: status.folder,
  machine:
    status.machine === undefined
      ? "made at the first recorded run"
      : status.machine.name === status.machine.id
        ? status.machine.id
        : `${status.machine.name} (${status.machine.id})`,
  machines: status.machines,
  autosync: status.autosync,
  runs: status.runs,
  ...(status.lastRun === undefined ? {} : { lastRun: status.lastRun }),
  repository: status.repository ? "yes" : "made at the first sync",
  uncommitted: status.uncommitted,
  remote: status.remote ?? "none: nothing leaves this machine",
  ...(status.lastSync === undefined ? {} : { lastSync: outcome(status.lastSync) }),
  ...(status.warnings.length === 0 ? {} : { warnings: status.warnings }),
})

const status = (call: Call) =>
  repository().pipe(
    Effect.flatMap(({ statusOf }) => statusOf(folderOf(call), call.env)),
    Effect.map(show),
  )

/**
 * The `telemetry` subcommands that run on every surface that has the group. The command list is
 * matched first to last, so the bare `telemetry` status command ({@link TELEMETRY_STATUS}) comes
 * after every subcommand, including the ones other modules add to the group.
 */
export const TELEMETRY_SUBCOMMANDS: ReadonlyArray<Command> = [
  {
    path: ["telemetry", "report"],
    usage: "telemetry report [--json] [--top N] [--machine <id|name>]",
    summary:
      "Report the recorded runs of every machine: the slowest commands and hooks by p50 and p95, failures by exit code, a comparison between HolyAgent versions and a breakdown by machine",
    output:
      "the report as text, or with --json as indented JSON; both are the text of stdout (on the agent CLI, inside the TOON result)",
    notes: [
      "--top N lists the N slowest commands and N slowest hooks (10 by default)",
      "--machine limits the report to one machine, by its id or by its name (as shown in the Machines section; two machines with one name are both kept); `legacy` names the runs an older version wrote",
      "reads only the run records in the local telemetry folder; a line that cannot be read is counted as skipped, and nothing is sent anywhere",
    ],
    flags: { json: "boolean", top: "string", machine: "string" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const top = yield* topOf(call)
        const [{ loadRecords }, report] = yield* reporting()
        const folder = folderOf(call)
        const { readMachineId, sharedMachineFile } = yield* Effect.promise(
          () => import("../telemetry/machine.ts"),
        )
        const { telemetryMachineName } = yield* Effect.promise(
          () => import("../telemetry/setting.ts"),
        )
        const id = yield* readMachineId(folder, sharedMachineFile(call.env))
        const self =
          id === undefined ? undefined : { id, name: (yield* telemetryMachineName(call.env)) ?? id }
        const loaded = yield* loadRecords(folder, self)
        const wanted = stringFlag(call.args, "machine")
        const ids = wanted === undefined ? undefined : report.matchMachines(loaded.machines, wanted)
        if (wanted !== undefined && ids?.length === 0)
          return yield* new Usage({
            message: `No machine has the id or name ${wanted}`,
            hint:
              loaded.machines.length === 0
                ? "No runs are recorded yet."
                : `Machines: ${loaded.machines.map(({ id, name }) => (name === id ? id : `${name} (${id})`)).join(", ")}`,
          })
        const made = report.telemetryReport(
          ids === undefined
            ? loaded.records
            : loaded.records.filter(({ machine }) => ids.includes(machine ?? "")),
          {
            skipped: loaded.skipped,
            machines: loaded.machines,
            ...(top === undefined ? {} : { top }),
          },
        )
        const text = booleanFlag(call.args, "json")
          ? report.renderReportJson(made)
          : report.renderReportText(made)
        // A file left out for its size is said on stderr, so the text or JSON on stdout stays clean.
        return new Verbatim(
          `${text}\n`,
          loaded.warnings.map((warning) => `warning: ${warning}\n`).join(""),
          0,
        )
      }),
  },
  {
    path: ["telemetry", "remote"],
    usage: "telemetry remote <url>",
    summary:
      "Set the git remote the recorded runs are pushed to; nothing leaves this machine before this is run",
    notes: [
      "the URL is https://host/path (no username, password, query or fragment), ssh://[user@]host[:port]/path or user@host:path; file://, http://, git:// and local paths are refused; the push uses your own ssh key or git credential helper",
      "the URL is also saved for the other harnesses of this machine: a harness whose repository has no origin adopts it at its next run",
      "the records of every machine that shares the remote are merged on `main` without conflicts, because each machine writes only its own folder (the harnesses of one machine share it, and the sync joins the days they both wrote); if `main` refuses a direct push, the records go to `machines/<id>` (`machines/<id>-pi` or `machines/<id>-codex` for those harnesses) and, on github.com with an authenticated gh, a pull request is opened",
      "nothing is sent in the background until you opt in with `holyagent settings set telemetry.autosync true` (then at most once an hour: from the start of a session in Claude Code, from the first command run in Pi or Codex); `telemetry sync` shares now",
    ],
    // --adopt is the background run a recording run starts with the remote chosen at setup: it keeps
    // an origin the repository already has and keeps a failure for `telemetry` to show.
    flags: { adopt: "boolean" },
    stateless: true,
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const url = call.args.positionals[0] ?? ""
        const problem = savedRemoteProblem(url)
        if (problem !== undefined)
          return yield* new Usage({
            message: `Not a usable remote: ${problem}`,
            hint: "Give an https or ssh git URL without credentials, or user@host:path.",
          })
        const { setRemote, adoptRemoteInBackground } = yield* repository()
        if (booleanFlag(call.args, "adopt"))
          yield* adoptRemoteInBackground(folderOf(call), call.env, url)
        else {
          yield* setRemote(folderOf(call), call.env, url)
          // Kept for the other harnesses too, so a repository with no origin adopts this URL and
          // not the one saved before.
          yield* writeSharedRemote(call.env, url)
        }
        const shown = yield* status(call)
        return shown.autosync
          ? shown
          : {
              ...shown,
              hint: `Records are shared only when you run \`holyagent telemetry sync\`. To share them in the background (at the start of a session in Claude Code, or on the first command after an hour in Pi and Codex), run \`${AUTOSYNC_COMMAND}\`.`,
            }
      }),
  },
  {
    path: ["telemetry", "off"],
    usage: "telemetry off",
    summary:
      "Stop recording runs (sets telemetry.enable to false); records already made stay in the repository",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      setRecording(call.env, harnessOf(call.env), folderOf(call), false).pipe(
        Effect.flatMap(({ hint }) =>
          status(call).pipe(
            Effect.map((shown) => (hint === undefined ? shown : { ...shown, hint })),
          ),
        ),
      ),
  },
  {
    path: ["telemetry", "on"],
    usage: "telemetry on",
    summary:
      "Record runs again after `telemetry off` (sets telemetry.enable to true and removes the marker an older `telemetry off` left, or one `telemetry off` made when the config could not be written)",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      setRecording(call.env, harnessOf(call.env), folderOf(call), true).pipe(
        Effect.andThen(() => status(call)),
      ),
  },
  {
    path: ["telemetry", "sync"],
    usage: "telemetry sync",
    summary:
      "Commit the recorded runs to the telemetry repository now and, when a remote is set, merge the remote's main and push; if main refuses the push, push machines/<id> and open a pull request. Works whether or not telemetry.autosync is true",
    notes: [
      "exits 4 when the sync fails (the remote is unreachable, not an allowed remote, or its main conflicts: the merge is then aborted and nothing changes); the outcome is kept and shown by `telemetry`",
      "with telemetry.autosync true, the hook of a session start (Claude Code) or the first command run in Pi or Codex does this in the background, at most once an hour",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      repository().pipe(
        Effect.flatMap(({ sync }) => sync(folderOf(call), call.env)),
        Effect.flatMap((result) =>
          status(call).pipe(Effect.map((shown) => ({ ...result, ...shown }))),
        ),
      ),
  },
]

/** The bare `telemetry` command: whether runs are recorded, and where. */
export const TELEMETRY_STATUS: Command = {
  path: ["telemetry"],
  usage: "telemetry",
  summary:
    "Show whether runs are recorded, the folder of the telemetry repository, this machine's id and name, whether the background sync is on, how many runs it holds and the outcome of the last sync",
  notes: [
    "every hook and CLI run records its command or hook name, duration, exit code, HolyAgent version, harness, operating system and a random machine id, and, for a failed run, the name of its error when it is on a fixed list of HolyAgent's own (else `Other`), and nothing else: no message, argument, path, host or user name, environment value or content",
    "the repository is local; runs leave this machine only after `telemetry remote <url>`, by `telemetry sync` or, once you set telemetry.autosync, in the background; `telemetry off` stops recording",
  ],
  flags: {},
  stateless: true,
  positionals: 0,
  run: status,
}

/** The `telemetry` commands: every subcommand, then the status command. */
export const TELEMETRY_COMMANDS: ReadonlyArray<Command> = [
  ...TELEMETRY_SUBCOMMANDS,
  TELEMETRY_STATUS,
]
