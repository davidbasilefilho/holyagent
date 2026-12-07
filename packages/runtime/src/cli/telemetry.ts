import { Effect } from "effect"

import { harnessOf, telemetryFolder } from "../telemetry/folder.ts"
import type { TelemetryStatus } from "../telemetry/repository.ts"
import { Usage } from "./errors.ts"
import type { Call, Command } from "./types.ts"

// The repository runs git, so a command loads it when it runs, not with the commands that list it:
// the bundle of a hook that only records a run never loads it.
const repository = () => Effect.promise(() => import("../telemetry/repository.ts"))

const folderOf = (call: Call) => telemetryFolder(harnessOf(call.env), call.env, Bun.main)

const FORMS = "give an https:// or ssh:// URL, or user@host:path"

/**
 * Where a remote may point: an `https://` or `ssh://` URL, or an scp-style `user@host:path`.
 * Everything else is refused: `file://`, `http://`, `git://` and local paths (they would let a
 * remote read or write this machine or send the records in the clear), `ext::` transports (they run
 * commands), and a word that starts with `-` (it would be read as an option). The URL is stored in
 * `.git/config`, so an https URL carries no userinfo (a token, or a password hidden by
 * percent-encoding), no query and no fragment: a credential helper or an ssh key serves the push.
 * An ssh host never starts with `-`, which ssh would read as an option.
 */
const remoteProblem = (url: string): string | undefined => {
  if (url !== url.trim() || /[\s\p{Cc}]/u.test(url))
    return "the URL has whitespace or control characters"
  if (url.startsWith("-")) return "the URL starts with a dash"
  if (/^[a-z][a-z0-9+.-]*::/i.test(url)) return "remote helper transports are not allowed"
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url)?.[1]?.toLowerCase()
  if (scheme === undefined) {
    const scp = /^[\w.-]+@([\w.-]+):\S/.exec(url)
    if (scp === null) return FORMS
    return scp[1]?.startsWith("-") === true ? "the host starts with a dash" : undefined
  }
  if (scheme !== "https" && scheme !== "ssh") return `${scheme}:// is not allowed: ${FORMS}`
  if (/[?#]/.test(url)) return "the URL has a query or a fragment"
  const [authority = "", path = ""] = url.slice(scheme.length + 3).split(/\/(.*)/s)
  if (path === "") return "the URL has no path"
  const at = authority.lastIndexOf("@")
  if (scheme === "https" && at >= 0)
    return "the URL carries a username or password: use a git credential helper instead"
  if (scheme === "ssh" && authority.slice(0, at + 1).includes(":"))
    return "the URL carries a password: use an ssh key instead"
  const host = authority.slice(at + 1).replace(/:\d*$/, "")
  if (host === "") return "the URL has no host"
  return host.startsWith("-") || authority.startsWith("-")
    ? "the host starts with a dash"
    : undefined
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

const status = (call: Call) =>
  repository().pipe(
    Effect.flatMap(({ statusOf }) => statusOf(folderOf(call), call.env)),
    Effect.map(show),
  )

/** The `telemetry` commands. */
export const TELEMETRY_COMMANDS: ReadonlyArray<Command> = [
  {
    path: ["telemetry", "remote"],
    usage: "telemetry remote <url>",
    summary:
      "Set the git remote the recorded runs are pushed to; nothing leaves this machine before this is run",
    notes: [
      "the URL is https://host/path (no username, password, query or fragment), ssh://[user@]host[:port]/path or user@host:path; file://, http://, git:// and local paths are refused; the push uses your own ssh key or git credential helper",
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
            hint: "Give an https or ssh git URL without credentials, or user@host:path.",
          })
        const { setRemote } = yield* repository()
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
    run: (call) =>
      repository().pipe(
        Effect.flatMap(({ setRecording }) => setRecording(folderOf(call), false)),
        Effect.andThen(() => status(call)),
      ),
  },
  {
    path: ["telemetry", "on"],
    usage: "telemetry on",
    summary: "Record runs again after `telemetry off`",
    flags: {},
    stateless: true,
    positionals: 0,
    run: (call) =>
      repository().pipe(
        Effect.flatMap(({ setRecording }) => setRecording(folderOf(call), true)),
        Effect.andThen(() => status(call)),
      ),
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
      repository().pipe(
        Effect.flatMap(({ sync }) => sync(folderOf(call), call.env)),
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
