import { open, stat } from "node:fs/promises"

import { Effect, Option, Schema } from "effect"

import { io } from "./files.ts"
import { firedWithin, markFired, readTouched, touchedFile } from "./reminders.ts"

/** How long a session that was told about unrecorded messages is not told again. */
const TOLD_GAP_MS = 30 * 60_000

/** How much of the end of a transcript is read: hours of work, without loading a whole long one. */
const TAIL_BYTES = 8 * 1024 * 1024

const Queued = Schema.Struct({
  type: Schema.Literal("queued_command"),
  commandMode: Schema.optionalKey(Schema.String),
})
/** The fields of a transcript line that tell a person's message from the host's own lines. */
const Line = Schema.Struct({
  type: Schema.Literals(["user", "attachment"]),
  timestamp: Schema.String,
  promptSource: Schema.optionalKey(Schema.String),
  isSidechain: Schema.optionalKey(Schema.Boolean),
  attachment: Schema.optionalKey(Schema.Unknown),
})
const decodeLine = Schema.decodeUnknownOption(Schema.fromJsonString(Line))
const decodeQueued = Schema.decodeUnknownOption(Queued)

/** When a line that holds a message sent to the session arrived, or undefined for any other line. */
const messageTime = (text: string): number | undefined => {
  if (!text.includes('"queued_command"') && !text.includes('"promptSource"')) return undefined
  const line = Option.getOrUndefined(decodeLine(text))
  if (line === undefined || line.isSidechain === true) return undefined
  const sent =
    line.type === "user"
      ? line.promptSource !== undefined && line.promptSource !== "system"
      : Option.getOrUndefined(decodeQueued(line.attachment))?.commandMode === "prompt"
  return sent ? Date.parse(line.timestamp) : undefined
}

const readTail = (file: string) =>
  Effect.acquireUseRelease(
    io(file, () => open(file)),
    (handle) =>
      Effect.gen(function* () {
        const { size } = yield* io(file, () => handle.stat())
        const length = Math.min(size, TAIL_BYTES)
        const { buffer } = yield* io(file, () =>
          handle.read(Buffer.alloc(length), 0, length, size - length),
        )
        return buffer.toString("utf8")
      }),
    (handle) => Effect.promise(() => handle.close()),
  )

/**
 * The reminder for a session that stops with messages newer than its last change to the records, or
 * undefined when there is nothing to say: a session that used no Intent, no such message, or one
 * told less than {@link TOLD_GAP_MS} ago. A request that came in the middle of the work is carried
 * out and then lost with the conversation, and only the session can tell which message held one.
 */
export const unrecordedReminder = (
  directory: string,
  sessionId: string,
  transcript: string | undefined,
) =>
  Effect.gen(function* () {
    if (transcript === undefined) return undefined
    const told = `${sessionId}-unrecorded`
    if (yield* firedWithin(directory, told, TOLD_GAP_MS)) return undefined
    if ((yield* readTouched(directory, sessionId)).intents.length === 0) return undefined
    // The session's own file is written with every change it makes to a record.
    const file = touchedFile(directory, sessionId)
    const recorded = (yield* io(file, () => stat(file))).mtimeMs
    const count = (yield* readTail(transcript))
      .split("\n")
      .filter((line) => (messageTime(line) ?? 0) > recorded).length
    if (count === 0) return undefined
    yield* markFired(directory, told).pipe(Effect.ignore)
    return `holyagent: ${count} message${count === 1 ? "" : "s"} came after this session last changed its Intent. Record what a later session needs from ${count === 1 ? "it" : "them"}: a request, a limit, a correction, an order to stop, and what it replaces in the status. When there is nothing to record, go on and say nothing about it.`
  })
