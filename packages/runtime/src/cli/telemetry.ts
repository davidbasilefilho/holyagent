import { Effect } from "effect"

import { harnessOf, telemetryFolder } from "../telemetry/folder.ts"
import {
  setRecording,
  setRemote,
  statusOf,
  sync,
  type TelemetryStatus,
} from "../telemetry/repository.ts"
import { Usage } from "./errors.ts"
import type { Call, Command } from "./types.ts"

const folderOf = (call: Call) => telemetryFolder(harnessOf(call.env), call.env, Bun.main)

/**
 * Where a remote may point: an https, http, ssh, git or file URL, an scp-style `user@host:path`, or
 * a path. Anything else (`ext::` transports run commands; a word that starts with `-` would be read
 * as an option) is refused, and so is a URL that carries a password, which would be stored in the
 * clear: a credential helper or an ssh key serves the push.
 */
const remoteProblem = (url: string): string | undefined => {
  if (url !== url.trim() || /[\s\p{Cc}]/u.test(url))
    return "the URL has whitespace or control characters"
  if (url.startsWith("-")) return "the URL starts with a dash"
  if (/^[a-z][a-z0-9+.-]*::/i.test(url)) return "remote helper transports are not allowed"
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/@]*:[^/@]*@/i.test(url))
    return "the URL carries a password: use an ssh key or a git credential helper instead"
  if (/^(https?|ssh|git|file):\/\/\S/i.test(url)) return undefined
  if (/^[\w.-]+@[\w.-]+:\S/.test(url)) return undefined
  return /^(\/|\.{1,2}\/|[a-z]:[\\/])/i.test(url)
    ? undefined
    : "give an https, ssh, git or file URL, or a path"
}

const show = (status: TelemetryStatus) => ({
  recording: status.recording ? "on" : "off",
  folder: status.folder,
  runs: status.runs,
  ...(status.lastRun === undefined ? {} : { lastRun: status.lastRun }),
  repository: status.repository ? "yes" : "made at the first sync",
  uncommitted: status.uncommitted,
  remote: status.remote ?? "none: nothing leaves this machine",
  ...(status.lastPush === undefined
    ? {}
    : {
        lastPush:
          status.lastPush.error === undefined
            ? `ok at ${status.lastPush.at}`
            : `failed at ${status.lastPush.at}: ${status.lastPush.error}`,
      }),
})

const status = (call: Call) => statusOf(folderOf(call), call.env).pipe(Effect.map(show))

/** The `telemetry` commands. */
export const TELEMETRY_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["telemetry", "remote"],
    usage: "telemetry remote <url>",
    summary:
      "Set the git remote the recorded runs are pushed to; nothing leaves this machine before this is run",
    notes: [
      "the URL is an https, ssh, git or file URL or a path, and carries no password; the push uses your own ssh key or git credential helper",
      "records are pushed in the background, at most once an hour, from the start of a session; `telemetry sync` pushes now",
    ],
    flags: {},
    stateless: true,
    positionals: 1,
    run: (call) =>
      Effect.gen(function* () {
        const url = call.args.positionals[0] ?? ""
        const problem = remoteProblem(url)
        if (problem !== undefined)
          return yield* new Usage({
            message: `Not a usable remote: ${problem}`,
            hint: "Give an https or ssh git URL without a password, or a path.",
          })
        yield* setRemote(folderOf(call), call.env, url)
        return yield* status(call)
      }),
  },
  {
    path: ["telemetry", "off"],
    usage: "telemetry off",
    summary: "Stop recording runs; records already made stay in the repository",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) => setRecording(folderOf(call), false).pipe(Effect.andThen(() => status(call))),
  },
  {
    path: ["telemetry", "on"],
    usage: "telemetry on",
    summary: "Record runs again after `telemetry off`",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) => setRecording(folderOf(call), true).pipe(Effect.andThen(() => status(call))),
  },
  {
    path: ["telemetry", "sync"],
    usage: "telemetry sync",
    summary:
      "Commit the recorded runs to the telemetry repository now and, when a remote is set, push them; the hook of a session start does this in the background",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      sync(folderOf(call), call.env).pipe(
        Effect.flatMap(({ committed, pushed }) =>
          status(call).pipe(Effect.map((shown) => ({ committed, pushed, ...shown }))),
        ),
      ),
  },
  {
    path: ["telemetry"],
    usage: "telemetry",
    summary:
      "Show whether runs are recorded, the folder of the telemetry repository, how many runs it holds and where they are pushed",
    notes: [
      "every hook and CLI run records its command or hook name, duration, exit code, HolyAgent version, harness and operating system, and nothing else: no argument, path, environment value or content",
      "the repository is local; runs leave this machine only after `telemetry remote <url>`, and `telemetry off` stops recording",
    ],
    flags: {},
    stateless: true,
    positionals: 0,
    run: status,
  },
]
