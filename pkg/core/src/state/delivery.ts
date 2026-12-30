// `open` with the `wx` flag is the atomic create-if-absent: Bun has no exclusive-create API, and
// the hooks of parallel tool calls run at the same time, so a check followed by a write could
// deliver twice.
import { createHash } from "node:crypto"
import { lstat, mkdir, open, rm, writeFile } from "node:fs/promises"
import { tmpdir, userInfo } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import type { DispatchedTask } from "../domain/t3.ts"
import { readTextPrefix } from "../platform/index.ts"
import { StateIo } from "./errors.ts"
import { hasCode, io } from "./files.ts"

/** Ids the host makes are UUIDs or short words; anything else is not turned into a file name. */
const SAFE_SESSION = /^[\w.-]{1,80}$/

/**
 * True when the id is safe to use as the name of a marker file: word characters, dots and dashes,
 * and not a dot-only name such as `..`.
 */
export const isSessionId = (id: string | undefined): id is string =>
  id !== undefined && SAFE_SESSION.test(id) && !/^\.+$/.test(id)

/**
 * Where the markers live: outside every repository and state worktree, in the temporary folder of
 * the machine, which the system clears on its own, so nothing accumulates. The folder is per user,
 * because the temporary folder is shared on many hosts and another account must not be able to
 * create, own or lock the folder this one writes to.
 */
const markers = () =>
  join(
    tmpdir(),
    `holyagent-sessions-${(process.getuid?.() ?? userInfo().username).toString().replace(/[^\w.-]/g, "_")}`,
  )

const markerOf = (sessionId: string) => join(markers(), sessionId)

/**
 * Makes the marker folder private (mode 0700) when it is absent and checks, without following a
 * link, that it is a real directory owned by this user and closed to others. Anything else is an
 * error, so no marker is written into a folder another account controls.
 */
const ensureMarkers = () => {
  const folder = markers()
  const uid = process.getuid?.()
  return io(folder, () => mkdir(folder, { recursive: true, mode: 0o700 })).pipe(
    Effect.andThen(io(folder, () => lstat(folder))),
    Effect.filterOrFail(
      (found) =>
        found.isDirectory() &&
        (uid === undefined || (found.uid === uid && (found.mode & 0o022) === 0)),
      () =>
        new StateIo({
          path: folder,
          cause: new Error("not a private directory owned by the current user"),
        }),
    ),
  )
}

/**
 * Makes the marker of a session with the exclusive-create flag, which never follows a link: true
 * when this call made it and false when it already existed. The caller checks the id with
 * {@link isSessionId}.
 */
const create = (sessionId: string) =>
  ensureMarkers().pipe(
    Effect.andThen(
      io(markerOf(sessionId), () => open(markerOf(sessionId), "wx").then((file) => file.close())),
    ),
    Effect.as(true),
    // Only the marker itself existing means "already there"; EEXIST from the folder is a failure.
    Effect.catchIf(
      (error) => error.path === markerOf(sessionId) && hasCode(error.cause, "EEXIST"),
      () => Effect.succeed(false),
    ),
  )

/**
 * Records that the root rules reached a session, for a caller that delivered them without asking
 * first (SessionStart). A marker that exists already is the goal reached. The caller checks the id
 * with {@link isSessionId}.
 */
export const markRulesDelivered = (sessionId: string) => create(sessionId).pipe(Effect.asVoid)

/**
 * Claims the delivery of the root rules to a session: true for the first caller and false for every
 * later one, even when callers race. Fails when the marker folder is unusable. The caller checks
 * the id with {@link isSessionId}.
 */
export const claimRulesDelivery = create

/**
 * Writes a marker that holds text, replacing an earlier one: the file is removed and made again
 * with the exclusive-create flag, so no write follows a link. Fails when the marker folder is
 * unusable.
 */
const writeMarker = (file: string, text: string) =>
  ensureMarkers().pipe(
    Effect.andThen(
      io(file, () => rm(file, { force: true }).then(() => writeFile(file, text, { flag: "wx" }))),
    ),
    Effect.asVoid,
  )

/** The start of a marker's text, trimmed; undefined when it has none or cannot be read. */
const readMarker = (file: string, bytes: number): Effect.Effect<string | undefined> =>
  ensureMarkers().pipe(
    Effect.andThen(io(file, () => readTextPrefix(file, bytes))),
    Effect.map((text) => text.trim() || undefined),
    Effect.orElseSucceed(() => undefined),
  )

/** The marker that holds the version a session started with, beside the marker of the rules. */
const startedOf = (sessionId: string) => markerOf(`${sessionId}.started`)

/**
 * Records the HolyAgent version a session runs, in a marker of its own that holds the version as
 * text. A record of an earlier start is replaced, since a resumed session may be a new process that
 * loaded a newer plugin. Fails when the marker folder is unusable. The caller checks the id with
 * {@link isSessionId}.
 */
export const recordStartedVersion = (sessionId: string, version: string) =>
  writeMarker(startedOf(sessionId), version)

/** The longest record {@link readStartedVersion} reads: a version is far shorter. */
const STARTED_BYTES = 80

/**
 * The text {@link recordStartedVersion} stored for a session, trimmed; undefined when none was
 * stored, when it is empty or when the marker folder or file cannot be read. At most the first
 * {@link STARTED_BYTES} bytes are read, so a file that is not a record costs nothing. The caller
 * checks the id with {@link isSessionId} and the text before it uses it.
 */
export const readStartedVersion = (sessionId: string): Effect.Effect<string | undefined> =>
  readMarker(startedOf(sessionId), STARTED_BYTES)

/** The marker of a session its agent paused. */
const pausedOf = (sessionId: string) => markerOf(`${sessionId}.paused`)

/**
 * Pauses a session: nothing HolyAgent does at the end of a turn wakes it until its next message.
 * Fails when the marker folder is unusable. The caller checks the id with {@link isSessionId}.
 */
export const pauseSession = (sessionId: string) => writeMarker(pausedOf(sessionId), "paused")

/** Whether a session is paused. The caller checks the id with {@link isSessionId}. */
export const isPaused = (sessionId: string): Effect.Effect<boolean> =>
  readMarker(pausedOf(sessionId), STARTED_BYTES).pipe(Effect.map((text) => text !== undefined))

/** Ends the pause of a session, if it has one, because a message reached it. */
export const endPause = (sessionId: string): Effect.Effect<void> =>
  io(pausedOf(sessionId), () => rm(pausedOf(sessionId), { force: true })).pipe(Effect.ignore)

/** The marker of a T3 Code thread, whose id is too long and has characters no file name takes. */
const threadOf = (threadId: string) =>
  markerOf(`${createHash("sha256").update(threadId).digest("hex").slice(0, 32)}.thread`)

/**
 * The longest record {@link readThreadTask} reads: an agent's name, an id, folder, brief path and
 * work tree.
 */
const THREAD_BYTES = 8192

/** Where a dispatched Assignment's records, brief and work tree live on this machine. */
export interface DispatchNote {
  readonly folder: string
  readonly briefPath: string
  readonly workTree: string
}

/** The marker that holds where a dispatched Assignment's records, brief and work tree are. */
const briefOf = (assignmentId: string) => markerOf(`${assignmentId}.brief`)

/** Records where a dispatched Assignment's records, brief and work tree are, for the thread's hooks. */
export const recordDispatchNote = (assignmentId: string, note: DispatchNote) =>
  isSessionId(assignmentId)
    ? writeMarker(briefOf(assignmentId), [note.folder, note.briefPath, note.workTree].join("\n"))
    : Effect.void

/** The {@link DispatchNote} stored for an Assignment; undefined with none. */
export const readDispatchNote = (assignmentId: string): Effect.Effect<DispatchNote | undefined> =>
  isSessionId(assignmentId)
    ? readMarker(briefOf(assignmentId), THREAD_BYTES).pipe(
        Effect.map((text) => {
          const [folder, briefPath, workTree] = text?.split("\n") ?? []
          return folder && briefPath
            ? { folder, briefPath, workTree: workTree || folder }
            : undefined
        }),
      )
    : Effect.succeed(undefined)

/** Records the Assignment a T3 Code thread was opened for, so its later events know the thread. */
export const recordThreadTask = (threadId: string, task: DispatchedTask) =>
  writeMarker(
    threadOf(threadId),
    [
      task.agent,
      task.assignmentId,
      task.folder ?? "",
      task.briefPath ?? "",
      task.workTree ?? "",
    ].join("\n"),
  )

/** The Assignment {@link recordThreadTask} stored for a T3 Code thread; undefined with none. */
export const readThreadTask = (threadId: string): Effect.Effect<DispatchedTask | undefined> =>
  readMarker(threadOf(threadId), THREAD_BYTES).pipe(
    Effect.map((text) => {
      const [agent, assignmentId, folder, briefPath, workTree] = text?.split("\n") ?? []
      return agent === undefined || assignmentId === undefined
        ? undefined
        : {
            agent,
            assignmentId,
            ...(folder ? { folder } : {}),
            ...(briefPath ? { briefPath } : {}),
            ...(workTree ? { workTree } : {}),
          }
    }),
  )
