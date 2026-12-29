import { createHash } from "node:crypto"
import { join } from "node:path"

import { Effect, Schema } from "effect"

import type { Intent } from "../domain/intent.ts"
import { encodeJson, readJson } from "./files.ts"
import { intentFolder } from "./layout.ts"

/**
 * When the status of an Intent was written, and which status that was. It lies among the notes of
 * the Intent and not in its record, because versions before it refuse a record with a field they do
 * not know. They change a status without it, so the time counts only for the status it names.
 */
const StatusTime = Schema.Struct({ at: Schema.String, of: Schema.String })

const keyOf = (status: string) => createHash("sha1").update(status).digest("hex").slice(0, 16)

const file = (directory: string, intent: Intent) =>
  join(intentFolder(directory, intent), "notes", "status.json")

/** The file to write with an Intent whose status is new; none when `before` had the same one. */
export const statusTimeFile = (directory: string, intent: Intent, before: Intent | undefined) =>
  intent.status === undefined || intent.status === before?.status
    ? Effect.succeed([])
    : encodeJson(StatusTime, { at: new Date().toISOString(), of: keyOf(intent.status) }).pipe(
        Effect.map((content) => [{ path: file(directory, intent), content }]),
      )

/** When the Intent got the status it has; undefined for one written by a version before this. */
export const statusTime = (
  directory: string,
  intent: Intent | undefined,
): Effect.Effect<string | undefined> => {
  const { status } = intent ?? {}
  if (intent === undefined || status === undefined) return Effect.succeed(undefined)
  return readJson(StatusTime, file(directory, intent)).pipe(
    // Nobody can read it, so the status has no time.
    Effect.orElseSucceed(() => undefined),
    Effect.map((time) => (time?.of === keyOf(status) ? time.at : undefined)),
  )
}
