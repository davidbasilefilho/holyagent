import { existsSync } from "node:fs"
import { resolve } from "node:path"

import { mainScript } from "@holyagent/core/platform/index.ts"
import { Effect } from "effect"

import { harnessOf, telemetryFolder } from "../telemetry/folder.ts"
import { savedRemoteProblem } from "../telemetry/remote.ts"
import type { TelemetryStatus } from "../telemetry/repository.ts"
import { writeSharedRemote } from "../telemetry/shared-remote.ts"
import { setRecording } from "../telemetry/switch.ts"
import { printable, userApproval } from "./approval.ts"
import { booleanFlag, stringFlag } from "./args.ts"
import { Usage } from "./errors.ts"
import { type Call, type Command, Verbatim } from "./types.ts"

// The repository runs git, so a command loads it when it runs, not with the commands that list it:
// the bundle of a hook that only records a run never loads it.
const repository = () => Effect.promise(() => import("../telemetry/repository.ts"))

// The scheduler's module carries the launcher's text, so it loads the same way.
const scheduler = () => Effect.promise(() => import("../telemetry/schedule.ts"))

const folderOf = (call: Call) => telemetryFolder(harnessOf(call.env), call.env, mainScript())

// The report modules load only when `telemetry report` runs, so no bundle that merely lists the
// command carries them.
const reporting = () =>
  Effect.all([
    Effect.promise(() => import("../telemetry/load.ts")),
    Effect.promise(() => import("../telemetry/report.ts")),
  ])

/** The hosts whose sessions the program reads. */
const SESSION_HOSTS = ["claude", "pi", "codex", "agy"] as const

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

const show = (status: TelemetryStatus, schedule: string) => ({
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
  schedule,
  runs: status.runs,
  ...(status.lastRun === undefined ? {} : { lastRun: status.lastRun }),
  repository: status.repository ? "yes" : "made at the first sync",
  uncommitted: status.uncommitted,
  remote: status.remote ?? "none: nothing leaves this machine",
  ...(status.lastSync === undefined ? {} : { lastSync: outcome(status.lastSync) }),
  ...(status.warnings.length === 0 ? {} : { warnings: status.warnings }),
})

const status = (call: Call) =>
  Effect.gen(function* () {
    const { statusOf } = yield* repository()
    const { describeSchedule } = yield* scheduler()
    const shown = yield* statusOf(folderOf(call), call.env)
    return show(shown, yield* describeSchedule(call.env))
  })

const OFF_USAGE = "telemetry off --user-answer <the user's words>"
const ON_USAGE = "telemetry on --user-answer <the user's words>"

// `on` and `off` write telemetry.enable, so they need the user's permission as `settings set` does.
const RECORDING_ANSWER_NOTE =
  "changes the telemetry.enable setting, so the agent CLI refuses it without --user-answer, the user's own words approving this change, asked for at the time and quoted as given; the public CLI a person runs needs none, and the result shows the answer when one is given"

// The user's words that approved the change, kept beside the status the result shows: as given for
// an agent, which reads them as data, and with control characters escaped for a terminal.
const withAnswer = <Shown extends object>(call: Call, shown: Shown, answer: string | undefined) =>
  answer === undefined
    ? shown
    : { ...shown, userAnswer: call.surface === "agent" ? answer : printable(answer) }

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
      "nothing is sent in the background until you opt in with `holyagent settings set telemetry.autosync true`: `holyagent setup`, or the next session start, then registers one job for the machine with Bun.cron (a sync every `telemetry.syncInterval` minutes, 30 by default; in a cloud container, at the end of each turn and by a loop at that interval); `telemetry sync` shares now",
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
              hint: `Records are shared only when you run \`holyagent-cli telemetry sync\`. To share them in the background (a job on this machine, every 30 minutes unless telemetry.syncInterval says otherwise), run \`${AUTOSYNC_COMMAND}\`: the next session start registers the job, or \`holyagent setup\` does now.`,
            }
      }),
  },
  {
    path: ["telemetry", "off"],
    usage: OFF_USAGE,
    summary:
      "Stop recording runs (sets telemetry.enable to false); records already made stay in the repository",
    notes: [RECORDING_ANSWER_NOTE],
    flags: { "user-answer": "string" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* userApproval(call, OFF_USAGE)
        const { hint } = yield* setRecording(call.env, harnessOf(call.env), folderOf(call), false)
        const shown = yield* status(call)
        return withAnswer(call, hint === undefined ? shown : { ...shown, hint }, answer)
      }),
  },
  {
    path: ["telemetry", "on"],
    usage: ON_USAGE,
    summary:
      "Record runs again after `telemetry off` (sets telemetry.enable to true and removes the marker an older `telemetry off` left, or one `telemetry off` made when the config could not be written)",
    notes: [RECORDING_ANSWER_NOTE],
    flags: { "user-answer": "string" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const answer = yield* userApproval(call, ON_USAGE)
        yield* setRecording(call.env, harnessOf(call.env), folderOf(call), true)
        return withAnswer(call, yield* status(call), answer)
      }),
  },
  {
    path: ["telemetry", "sync"],
    usage: "telemetry sync",
    summary:
      "Commit the recorded runs to the telemetry repository now and, when a remote is set, merge the remote's main and push; if main refuses the push, push machines/<id> and open a pull request. Works whether or not telemetry.autosync is true",
    notes: [
      "exits 4 when the sync fails (the remote is unreachable, not an allowed remote, or its main conflicts: the merge is then aborted and nothing changes); the outcome is kept and shown by `telemetry`",
      "with telemetry.autosync true, the job `holyagent setup` registered runs `telemetry scheduled` every telemetry.syncInterval minutes; in a cloud container the end of a turn with unsent records and a loop at that interval do it",
      "also brings the job in line with the settings: a changed telemetry.syncInterval re-registers it, and it is removed when no integration has telemetry.autosync true",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const { sync } = yield* repository()
        const { reconcileSchedule } = yield* scheduler()
        // Before the sync, which may fail: the job follows the settings whatever the remote says.
        yield* reconcileSchedule(call.env, { bootstrap: false })
        const result = yield* sync(folderOf(call), call.env)
        return { ...result, ...(yield* status(call)) }
      }),
  },
  {
    path: ["telemetry", "collect"],
    usage: "telemetry collect [--from <sessions> --to <folder> [--host <host>]]",
    summary:
      "Read the sessions of every host on this machine that changed since the last time and write how much they used and how long they took into the telemetry repository: a record and a page for each, and pages of all of them. The background sync does this first; safe to run again and to stop",
    output: "`sessions`: in one line, what was written, or why nothing was",
    notes: [
      "a record holds counts, tokens, costs, durations, times and names from fixed lists (kinds of tools, models, types of agents), and nothing else: no text of a session, command, path, name or session id",
      "needs a telemetry repository, which the first `telemetry sync` makes; sends nothing, and reads no host whose telemetry is off",
      "--from and --to read the transcripts of a host (--host, or Claude Code) below one folder and write the same files into another, with no git, network or setting, for a measurement of its own such as a benchmark",
    ],
    flags: { from: "string", to: "string", host: "string" },
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const [from, to] = [stringFlag(call.args, "from"), stringFlag(call.args, "to")]
        const host = stringFlag(call.args, "host")
        const { collectBetween, collectSessions } = yield* Effect.promise(
          () => import("../telemetry/collect.ts"),
        )
        if (from !== undefined && to !== undefined) {
          const [source, target] = [resolve(call.cwd, from), resolve(call.cwd, to)]
          if (!existsSync(source))
            return yield* new Usage({
              message: `There is no folder ${source}`,
              hint: "Give --from a folder with transcripts (*.jsonl).",
            })
          const read = SESSION_HOSTS.find((each) => each === (host ?? "claude"))
          if (read === undefined)
            return yield* new Usage({
              message: `No sessions of ${printable(host ?? "")} are read`,
              hint: `Give --host one of ${SESSION_HOSTS.join(", ")}.`,
            })
          return { sessions: yield* collectBetween(read, source, target, call.env) }
        }
        if (from !== undefined || to !== undefined || host !== undefined)
          return yield* new Usage({
            message: "--from, --to and --host go together",
            hint: "Give --from and --to, or none of them for the sessions of this machine.",
          })
        return { sessions: yield* collectSessions(call.env) }
      }),
  },
  {
    path: ["telemetry", "register"],
    usage: "telemetry register",
    summary:
      "Register the machine's background sync job with Bun.cron when telemetry.autosync is on and none is registered, or register it again for a changed telemetry.syncInterval, as `holyagent setup` does, and remove it when no integration has telemetry.autosync on. Needs no flags",
    notes: [
      "the first session start or command after an upgrade starts it in the background when the job is missing or has another period, at most once per period, so no setup run is needed; it registers nothing in a cloud container, where setup starts a loop, or when this runtime has no Bun.cron or the home is not the account's own",
      "never fails the caller: a failure is kept as one line, which `telemetry` and the next session start show, and the command exits 0",
      "it is a run that sets the job up, so it saves its own CLI for the job to fall back on, when that CLI and everything it loads are yours alone and inside your home; no folder of the environment (CLAUDE_CONFIG_DIR, CODEX_HOME, PI_CODING_AGENT_DIR, BUN_INSTALL) is saved, the job looks only in the standard folders of your account",
      "its own run is never recorded",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const { describeSchedule, reconcileSchedule } = yield* scheduler()
        yield* reconcileSchedule(call.env, { bootstrap: true })
        return { schedule: yield* describeSchedule(call.env) }
      }),
  },
  {
    path: ["telemetry", "scheduled"],
    usage: "telemetry scheduled",
    summary:
      "Sync the telemetry repository of every harness that has telemetry.autosync on, as the job `holyagent setup` registered does every telemetry.syncInterval minutes, then keep that job as the settings say. Needs no flags; the job runs it through the newest installed HolyAgent CLI",
    notes: [
      "each repository is synced as `telemetry sync` does, so a harness with no remote keeps its runs local; a failing repository does not stop the others, and the command exits 4 when any failed",
      "never registers a job that is not there (`holyagent setup` and `telemetry register` do): it re-registers the job for a changed telemetry.syncInterval and removes it when no integration has telemetry.autosync true; it keeps the CLI the job saved as it is, whatever its own environment says",
      "leaves out a harness whose telemetry.enable is false in the user config, whatever its telemetry.autosync says: the job's environment is the scheduler's bare one, so the config, not HOLYAGENT_TELEMETRY, is how recording is turned off for it",
      "its own run is never recorded, so a machine with no other HolyAgent run gains no telemetry folder from it",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      Effect.gen(function* () {
        const { scheduledRun } = yield* Effect.promise(() => import("../telemetry/scheduled.ts"))
        const { describeSchedule } = yield* scheduler()
        const done = yield* scheduledRun(call.env, mainScript())
        return {
          synced:
            done.synced.length === 0
              ? "no harness has telemetry.autosync on with a telemetry folder"
              : done.synced.map(({ harness }) => harness).join(", "),
          ...(done.sessions === undefined ? {} : { sessions: done.sessions }),
          schedule: yield* describeSchedule(call.env),
        }
      }),
  },
]

/** The bare `telemetry` command: whether runs are recorded, and where. */
export const TELEMETRY_STATUS: Command = {
  path: ["telemetry"],
  usage: "telemetry",
  summary:
    "Show whether runs are recorded, the folder of the telemetry repository, this machine's id and name, whether the background sync is on and how it is scheduled, how many runs it holds and the outcome of the last sync",
  notes: [
    "every hook and CLI run records its command or hook name, duration, exit code, HolyAgent version, harness, operating system and a random machine id, and, for a failed run, the name of its error when it is on a fixed list of HolyAgent's own (else `Other`), and nothing else: no message, argument, path, host or user name, environment value or content",
    "the repository is local; runs leave this machine only after `telemetry remote <url>`, by `telemetry sync` or, once you set telemetry.autosync, by the machine's background job (a cloud container's turn end and loop); `telemetry off` stops recording",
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
