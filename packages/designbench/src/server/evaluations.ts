import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"

import {
  CriterionId,
  Evaluation,
  ElementNote,
  Region,
  Reply,
} from "../../../../scripts/benchmark/scores.ts"
import { noteKey, scoreKey, starsToScore } from "../shared/evaluation.ts"
import type { NoteRow, ScoreRow } from "../shared/evaluation.ts"
import { CRITERION_IDS } from "../shared/rubric.ts"
import type { Db } from "./d1.ts"
import { BadRequest, NotFound, ServerFailure } from "./errors.ts"
import { humanNotes, humanScores } from "./schema.ts"

const Name = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/))
const Condition = Schema.Literals(["baseline", "holyagent"])
const Vision = Schema.Number.check(Schema.isInt(), Schema.isBetween({ minimum: 1, maximum: 5 }))

/** The body of `PUT /api/scores/:id`: one criterion of one vision of one run, in stars. */
export const ScoreWrite = Schema.Struct({
  round: Name,
  condition: Condition,
  runId: Name,
  vision: Vision,
  criterion: CriterionId,
  stars: Schema.Number,
})

/** The body of `PUT /api/notes/:id`: the dev schema's element note, and where it belongs. */
export const NoteWrite = Schema.Struct({
  round: Name,
  condition: Condition,
  runId: Name,
  vision: Vision,
  note: ElementNote,
})

const strict = { onExcessProperty: "error" } as const

/** Decodes a request body or path with a schema, refusing unknown fields first. */
export const decode = <S extends Schema.Decoder<unknown>>(
  schema: S,
  input: unknown,
): Effect.Effect<S["Type"], BadRequest> =>
  Schema.decodeUnknownEffect(
    schema,
    strict,
  )(input).pipe(Effect.mapError((error) => new BadRequest({ detail: error.message })))

const failure = (detail: string) => (cause: unknown) => new ServerFailure({ detail, cause })

const toScoreRow = (row: typeof humanScores.$inferSelect): ScoreRow => ({
  ...row,
  updatedAt: row.updatedAt.getTime(),
})

const parseJson = <A, I>(schema: Schema.Codec<A, I>, text: string | null) =>
  text === null
    ? Effect.succeed(undefined)
    : Schema.decodeUnknownEffect(Schema.fromJsonString(schema))(text).pipe(
        Effect.mapError(failure("a stored note is not valid JSON")),
      )

const toNoteRow = (row: typeof humanNotes.$inferSelect): Effect.Effect<NoteRow, ServerFailure> =>
  Effect.gen(function* () {
    const widths = yield* parseJson(Schema.Array(Schema.Number), row.widths)
    const region = yield* parseJson(Region, row.region)
    const about = yield* parseJson(Reply, row.about)
    return {
      id: row.id,
      noteId: row.noteId,
      evaluator: row.evaluator,
      round: row.round,
      condition: row.condition,
      runId: row.runId,
      vision: row.vision,
      criterion: row.criterion,
      element: row.element,
      note: row.note,
      ...(widths === undefined ? {} : { widths }),
      ...(region === undefined ? {} : { region }),
      ...(row.selector === null ? {} : { selector: row.selector }),
      ...(row.pattern === null ? {} : { pattern: row.pattern }),
      ...(about === undefined ? {} : { about }),
      createdAt: row.createdAt.getTime(),
      updatedAt: row.updatedAt.getTime(),
    }
  })

/** Every score the evaluator has given. Reads need no login. */
export const listScores = (db: Db): Effect.Effect<ReadonlyArray<ScoreRow>, ServerFailure> =>
  Effect.tryPromise({
    try: () => db.select().from(humanScores),
    catch: failure("could not read the scores"),
  }).pipe(Effect.map((rows) => rows.map(toScoreRow)))

/** Every note the evaluator has written. Reads need no login. */
export const listNotes = (db: Db): Effect.Effect<ReadonlyArray<NoteRow>, ServerFailure> =>
  Effect.tryPromise({
    try: () => db.select().from(humanNotes),
    catch: failure("could not read the notes"),
  }).pipe(Effect.flatMap((rows) => Effect.forEach(rows, toNoteRow)))

/**
 * Stores one star rating as its 0 to 1000 score, replacing the earlier rating of the same
 * criterion. The path's id must be the key the body derives, so a client cannot write a row under
 * another row's key.
 */
export const putScore = (
  db: Db,
  evaluator: string,
  id: string,
  body: unknown,
): Effect.Effect<ScoreRow, BadRequest | ServerFailure> =>
  Effect.gen(function* () {
    const write = yield* decode(ScoreWrite, body)
    const score = starsToScore(write.stars)
    if (score === undefined)
      return yield* new BadRequest({ detail: "stars are 0 to 5 in steps of one half" })
    const expected = scoreKey(
      evaluator,
      write.round,
      write.condition,
      write.vision,
      write.criterion,
    )
    if (id !== expected)
      return yield* new BadRequest({ detail: `the id of this score is ${expected}` })
    const updatedAt = new Date()
    const values = {
      id,
      evaluator,
      round: write.round,
      condition: write.condition,
      runId: write.runId,
      vision: write.vision,
      criterion: write.criterion,
      score,
      updatedAt,
    }
    yield* Effect.tryPromise({
      try: () =>
        db
          .insert(humanScores)
          .values(values)
          .onConflictDoUpdate({
            target: humanScores.id,
            set: { runId: write.runId, score, updatedAt },
          }),
      catch: failure("could not write the score"),
    })
    return toScoreRow(values)
  })

/** Removes one star rating of the evaluator. */
export const deleteScore = (
  db: Db,
  evaluator: string,
  id: string,
): Effect.Effect<{ readonly id: string }, NotFound | ServerFailure> =>
  Effect.gen(function* () {
    const removed = yield* Effect.tryPromise({
      try: () =>
        db
          .delete(humanScores)
          .where(and(eq(humanScores.id, id), eq(humanScores.evaluator, evaluator)))
          .returning({ id: humanScores.id }),
      catch: failure("could not remove the score"),
    })
    if (removed.length === 0) return yield* new NotFound({ detail: "no such score" })
    return { id }
  })

/** Stores one element note, replacing the earlier note of the same name in the same vision. */
export const putNote = (
  db: Db,
  evaluator: string,
  id: string,
  body: unknown,
): Effect.Effect<NoteRow, BadRequest | ServerFailure> =>
  Effect.gen(function* () {
    const write = yield* decode(NoteWrite, body)
    const { note } = write
    if (note.id === undefined) return yield* new BadRequest({ detail: "a note needs an id" })
    const expected = noteKey(evaluator, write.round, write.condition, write.vision, note.id)
    if (id !== expected)
      return yield* new BadRequest({ detail: `the id of this note is ${expected}` })
    const now = new Date()
    const values = {
      id,
      noteId: note.id,
      evaluator,
      round: write.round,
      condition: write.condition,
      runId: write.runId,
      vision: write.vision,
      criterion: note.criterion,
      element: note.element,
      note: note.note,
      widths: note.widths === undefined ? null : JSON.stringify(note.widths),
      region: note.region === undefined ? null : JSON.stringify(note.region),
      selector: note.selector ?? null,
      pattern: note.pattern ?? null,
      about: note.about === undefined ? null : JSON.stringify(note.about),
      createdAt: now,
      updatedAt: now,
    }
    const { id: _id, createdAt: _created, ...changes } = values
    yield* Effect.tryPromise({
      try: () =>
        db
          .insert(humanNotes)
          .values(values)
          .onConflictDoUpdate({ target: humanNotes.id, set: changes }),
      catch: failure("could not write the note"),
    })
    const stored = yield* Effect.tryPromise({
      try: () => db.select().from(humanNotes).where(eq(humanNotes.id, id)),
      catch: failure("could not read the note back"),
    })
    const row = stored[0]
    if (row === undefined)
      return yield* new ServerFailure({ detail: "the note is missing after the write" })
    return yield* toNoteRow(row)
  })

/** Removes one element note of the evaluator. */
export const deleteNote = (
  db: Db,
  evaluator: string,
  id: string,
): Effect.Effect<{ readonly id: string }, NotFound | ServerFailure> =>
  Effect.gen(function* () {
    const removed = yield* Effect.tryPromise({
      try: () =>
        db
          .delete(humanNotes)
          .where(and(eq(humanNotes.id, id), eq(humanNotes.evaluator, evaluator)))
          .returning({ id: humanNotes.id }),
      catch: failure("could not remove the note"),
    })
    if (removed.length === 0) return yield* new NotFound({ detail: "no such note" })
    return { id }
  })

/** What `GET /api/export/:round` returns: the dev schema's file when a run is complete. */
export interface RoundExport {
  readonly round: string
  readonly complete: ReadonlyArray<string>
  readonly missing: Readonly<Record<string, number>>
  readonly evaluation: typeof Evaluation.Type | null
}

const VISION_TOTAL = 5

/**
 * Builds the evaluator's `human/<id>.json` for a round from stored rows. A run is written only when
 * every criterion of every vision has a score, as the dev schema requires; the others are listed
 * with how many scores they still lack.
 */
export const buildExport = (
  evaluator: string,
  round: string,
  scores: ReadonlyArray<ScoreRow>,
  notes: ReadonlyArray<NoteRow>,
): Effect.Effect<RoundExport, BadRequest> =>
  Effect.gen(function* () {
    const mine = scores.filter((row) => row.evaluator === evaluator && row.round === round)
    const byRun = Map.groupBy(mine, (row) => row.runId)
    const total = VISION_TOTAL * CRITERION_IDS.length
    const complete: Array<string> = []
    const missing: Record<string, number> = {}
    const runs = []
    for (const [runId, rows] of byRun) {
      const lacking = total - new Set(rows.map((row) => `${row.vision}/${row.criterion}`)).size
      if (lacking > 0) {
        missing[runId] = lacking
        continue
      }
      complete.push(runId)
      runs.push({
        runId,
        visions: Array.from({ length: VISION_TOTAL }, (_, index) => {
          const vision = index + 1
          const criteria = Object.fromEntries(
            CRITERION_IDS.map((id) => [
              id,
              {
                score:
                  rows.find((row) => row.vision === vision && row.criterion === id)?.score ?? 0,
                note: "",
              },
            ]),
          )
          const elementNotes = notes
            .filter(
              (row) =>
                row.evaluator === evaluator &&
                row.round === round &&
                row.runId === runId &&
                row.vision === vision,
            )
            .map((row) => ({
              id: row.noteId,
              element: row.element,
              criterion: row.criterion,
              note: row.note,
              ...(row.widths === undefined ? {} : { widths: row.widths }),
              ...(row.region === undefined ? {} : { region: row.region }),
              ...(row.selector === undefined ? {} : { selector: row.selector }),
              ...(row.pattern === undefined ? {} : { pattern: row.pattern }),
              ...(row.about === undefined ? {} : { about: row.about }),
            }))
          return { vision, criteria, elementNotes }
        }),
      })
    }
    const evaluation =
      runs.length === 0
        ? null
        : yield* decode(Evaluation, {
            schemaVersion: 1,
            category: "web",
            rubric: "web-v1",
            evaluator: { kind: "human", id: evaluator },
            runs,
          })
    return { round, complete, missing, evaluation }
  })
