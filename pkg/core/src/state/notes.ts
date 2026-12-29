import { mkdir, readdir, rm } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Clock, Effect, Random, Schema } from "effect"

import type { Env } from "../config/environment.ts"
import { userConfigFile } from "../config/user-file.ts"
import { commitFile, encodeJson, hasCode, io, readJson } from "./files.ts"

// What only this machine needs to know, such as the folder a piece of work keeps its builds in. The
// records of the work travel and may be public, so they name no local path; these notes stay in the
// user's own `.holyagent` folder, where every session of the machine reads them, whatever its
// repository. One file per note, so sessions that write at once lose nothing.

/** A note as `notes/<id>.json` holds it. */
export const Note = Schema.Struct({
  id: Schema.String,
  text: Schema.String,
  /** The folder or file the note is about. */
  path: Schema.optionalKey(Schema.String),
  /** The folder of the project whose session wrote it. */
  project: Schema.String,
  /** The Intent that was in use, which the note is shown with. */
  intent: Schema.optionalKey(Schema.String),
  at: Schema.String,
})
/** A note that only this machine has. */
export type Note = typeof Note.Type

const NOTE_FILE = /^note-[a-z\d]+\.json$/

/** The folder of the user's notes, beside their config file. */
export const notesFolder = (env: Env): string => join(dirname(userConfigFile(env)), "notes")

/** Every note of the machine, the oldest first. */
export const readNotes = (env: Env) =>
  Effect.gen(function* () {
    const folder = notesFolder(env)
    const names = yield* io(folder, () => readdir(folder)).pipe(
      Effect.catchIf(
        (error) => hasCode(error.cause, "ENOENT"),
        () => Effect.succeed([]),
      ),
    )
    const notes = yield* Effect.forEach(
      names.filter((name) => NOTE_FILE.test(name)),
      (name) => readJson(Note, join(folder, name)),
    )
    return notes
      .filter((note) => note !== undefined)
      .toSorted((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  })

/** Writes a note and returns it with its id and time. */
export const addNote = (env: Env, note: Omit<Note, "id" | "at">) =>
  Effect.gen(function* () {
    const folder = notesFolder(env)
    const digits = yield* Random.nextIntBetween(36 ** 5, 36 ** 6 - 1)
    const added: Note = {
      ...note,
      id: `note-${digits.toString(36)}`,
      at: new Date(yield* Clock.currentTimeMillis).toISOString(),
    }
    yield* io(folder, () => mkdir(folder, { recursive: true }))
    yield* commitFile(join(folder, `${added.id}.json`), yield* encodeJson(Note, added))
    return added
  })

/** Removes the note `id`; false when there is none. */
export const removeNote = (env: Env, id: string) => {
  const path = join(notesFolder(env), `${id}.json`)
  if (!NOTE_FILE.test(`${id}.json`)) return Effect.succeed(false)
  return io(path, () => rm(path)).pipe(
    Effect.as(true),
    Effect.catchIf(
      (error) => hasCode(error.cause, "ENOENT"),
      () => Effect.succeed(false),
    ),
  )
}
