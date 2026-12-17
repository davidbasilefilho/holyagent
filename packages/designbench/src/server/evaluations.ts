import { and, eq } from "drizzle-orm"
import { Effect, Schema } from "effect"

import {
  CriterionId,
  Evaluation,
  ElementNote,
  Region,
  Reply,
} from "../../../../scripts/benchmark/scores.ts"
import { criterionLabel } from "../lib/rubric.ts"
import {
  mayScore,
  noteKey,
  progressOf,
  scoreKey,
  starsToScore,
  statusKey,
  STORED_STATUSES,
} from "../shared/evaluation.ts"
import type { NoteRow, ScoreRow, StatusRow, StoredStatus } from "../shared/evaluation.ts"
import { CRITERION_IDS } from "../shared/rubric.ts"
import { rubricVersion, typeOfRun } from "../shared/types.ts"
import type { TypeId } from "../shared/types.ts"
import type { Db } from "./d1.ts"
import { BadRequest, Conflict, NotFound, ServerFailure } from "./errors.ts"
import { humanNotes, humanScores, humanStatuses } from "./schema.ts"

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

/** The body of `PUT /api/statuses/:id`: where one vision of one run stands for its evaluator. */
export const StatusWrite = Schema.Struct({
  round: Name,
  condition: Condition,
  runId: Name,
  vision: Vision,
  status: Schema.Literals(STORED_STATUSES),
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
    const sizes = yield* parseJson(Schema.Array(Schema.String), row.sizes)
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
      ...(sizes === undefined ? {} : { sizes }),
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

/** The criteria an evaluator has scored in one vision of one run. */
const scoredCriteria = (
  db: Db,
  evaluator: string,
  round: string,
  condition: string,
  vision: number,
): Effect.Effect<ReadonlySet<string>, ServerFailure> =>
  Effect.tryPromise({
    try: () =>
      db
        .select({ criterion: humanScores.criterion })
        .from(humanScores)
        .where(
          and(
            eq(humanScores.evaluator, evaluator),
            eq(humanScores.round, round),
            eq(humanScores.condition, condition),
            eq(humanScores.vision, vision),
          ),
        ),
    catch: failure("could not read the scores of the vision"),
  }).pipe(Effect.map((rows) => progressOf(rows.map((row) => row.criterion)).scored))

/**
 * Stores one star rating as its 0 to 1000 score, replacing the earlier rating of the same
 * criterion. The path's id must be the key the body derives, so a client cannot write a row under
 * another row's key. Criteria are scored in the rubric's order: a criterion whose predecessors are
 * not all scored is refused, so no criterion is skipped. `evaluator` is the GitHub account id the
 * row is keyed by and `writer` the login it is recorded under.
 */
export const putScore = (
  db: Db,
  evaluator: string,
  id: string,
  body: unknown,
  writer: string,
): Effect.Effect<ScoreRow, BadRequest | Conflict | ServerFailure> =>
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
    const scored = yield* scoredCriteria(db, evaluator, write.round, write.condition, write.vision)
    if (!mayScore(write.criterion, scored)) {
      const first = CRITERION_IDS.find((criterion) => !scored.has(criterion)) ?? write.criterion
      return yield* new Conflict({
        reason: "out-of-order",
        detail: `score ${criterionLabel(first, typeOfRun(write.runId) ?? "web")} first: criteria are scored in order`,
      })
    }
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
      writer,
      updatedAt,
    }
    yield* Effect.tryPromise({
      try: () =>
        db
          .insert(humanScores)
          .values(values)
          .onConflictDoUpdate({
            target: humanScores.id,
            set: { runId: write.runId, score, writer, updatedAt },
          }),
      catch: failure("could not write the score"),
    })
    return toScoreRow(values)
  })

/**
 * Removes one star rating of the evaluator. Only the last scored criterion of a vision can go, so
 * removing never opens a gap, and a vision that was marked evaluated is no longer.
 */
export const deleteScore = (
  db: Db,
  evaluator: string,
  id: string,
): Effect.Effect<{ readonly id: string }, NotFound | Conflict | ServerFailure> =>
  Effect.gen(function* () {
    const found = yield* Effect.tryPromise({
      try: () =>
        db
          .select()
          .from(humanScores)
          .where(and(eq(humanScores.id, id), eq(humanScores.evaluator, evaluator))),
      catch: failure("could not read the score"),
    })
    const row = found[0]
    if (row === undefined) return yield* new NotFound({ detail: "no such score" })
    const scored = yield* scoredCriteria(db, evaluator, row.round, row.condition, row.vision)
    const index = CRITERION_IDS.indexOf(row.criterion as (typeof CRITERION_IDS)[number])
    if (CRITERION_IDS.slice(index + 1).some((criterion) => scored.has(criterion)))
      return yield* new Conflict({
        reason: "out-of-order",
        detail: "only the last scored criterion can be cleared, or the vision would have a gap",
      })
    yield* Effect.tryPromise({
      try: () =>
        db
          .delete(humanStatuses)
          .where(eq(humanStatuses.id, statusKey(evaluator, row.round, row.condition, row.vision))),
      catch: failure("could not reopen the vision"),
    })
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
      sizes: note.sizes === undefined ? null : JSON.stringify(note.sizes),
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

const toStatusRow = (row: typeof humanStatuses.$inferSelect): StatusRow => ({
  ...row,
  status: row.status as StoredStatus,
  updatedAt: row.updatedAt.getTime(),
})

/** Every status any evaluator has set. Reads need no login. */
export const listStatuses = (db: Db): Effect.Effect<ReadonlyArray<StatusRow>, ServerFailure> =>
  Effect.tryPromise({
    try: () => db.select().from(humanStatuses),
    catch: failure("could not read the statuses"),
  }).pipe(Effect.map((rows) => rows.map(toStatusRow)))

/**
 * Sets where one vision of one run stands for the evaluator. `done` is refused while any criterion
 * of the vision is unscored, so nothing is marked evaluated with a gap.
 */
export const putStatus = (
  db: Db,
  evaluator: string,
  id: string,
  body: unknown,
): Effect.Effect<StatusRow, BadRequest | Conflict | ServerFailure> =>
  Effect.gen(function* () {
    const write = yield* decode(StatusWrite, body)
    const expected = statusKey(evaluator, write.round, write.condition, write.vision)
    if (id !== expected)
      return yield* new BadRequest({ detail: `the id of this status is ${expected}` })
    if (write.status === "done") {
      const scored = yield* scoredCriteria(
        db,
        evaluator,
        write.round,
        write.condition,
        write.vision,
      )
      const missing = CRITERION_IDS.length - scored.size
      if (missing > 0)
        return yield* new Conflict({
          reason: "incomplete",
          detail: `${missing} of ${CRITERION_IDS.length} criteria are still unscored`,
        })
    }
    const values = {
      id,
      evaluator,
      round: write.round,
      condition: write.condition,
      runId: write.runId,
      vision: write.vision,
      status: write.status,
      updatedAt: new Date(),
    }
    yield* Effect.tryPromise({
      try: () =>
        db
          .insert(humanStatuses)
          .values(values)
          .onConflictDoUpdate({
            target: humanStatuses.id,
            set: { runId: values.runId, status: values.status, updatedAt: values.updatedAt },
          }),
      catch: failure("could not write the status"),
    })
    return toStatusRow(values)
  })

/** Clears the evaluator's status of one vision, which then shows what its scores say. */
export const deleteStatus = (
  db: Db,
  evaluator: string,
  id: string,
): Effect.Effect<{ readonly id: string }, NotFound | ServerFailure> =>
  Effect.gen(function* () {
    const removed = yield* Effect.tryPromise({
      try: () =>
        db
          .delete(humanStatuses)
          .where(and(eq(humanStatuses.id, id), eq(humanStatuses.evaluator, evaluator)))
          .returning({ id: humanStatuses.id }),
      catch: failure("could not remove the status"),
    })
    if (removed.length === 0) return yield* new NotFound({ detail: "no such status" })
    return { id }
  })

/** What `GET /api/export/:round` returns: the dev schema's file of one evaluator for a round. */
export interface RoundExport {
  readonly round: string
  /** The evaluator's name in the dev schema: the login their latest score was written under. */
  readonly evaluator: string
  readonly runs: ReadonlyArray<string>
  readonly evaluation: typeof Evaluation.Type
}

const VISION_TOTAL = 5

/**
 * Builds the evaluator's `human/<id>.json` for a round from stored rows; `evaluator` is the GitHub
 * account id the rows are keyed by. The dev schema needs every criterion of every vision, so an
 * export with any gap is refused, naming how many scores each run still lacks, instead of written
 * partly.
 */
export const buildExport = (
  evaluator: string,
  round: string,
  scores: ReadonlyArray<ScoreRow>,
  notes: ReadonlyArray<NoteRow>,
): Effect.Effect<RoundExport, BadRequest | Conflict> =>
  Effect.gen(function* () {
    const mine = scores.filter((row) => row.evaluator === evaluator && row.round === round)
    const byRun = Map.groupBy(mine, (row) => row.runId)
    const total = VISION_TOTAL * CRITERION_IDS.length
    if (byRun.size === 0)
      return yield* new Conflict({
        reason: "incomplete",
        detail: `${evaluator} has scored nothing in ${round}`,
      })
    const gaps = [...byRun]
      .map(
        ([runId, rows]) =>
          [
            runId,
            total - new Set(rows.map((row) => `${row.vision}/${row.criterion}`)).size,
          ] as const,
      )
      .filter(([, lacking]) => lacking > 0)
    if (gaps.length > 0)
      return yield* new Conflict({
        reason: "incomplete",
        detail: `the evaluation has gaps: ${gaps.map(([runId, lacking]) => `${runId} lacks ${lacking} of ${total} scores`).join(", ")}`,
      })
    // The file names its evaluator by login, as the committed `human/<id>.json` files do; the rows
    // are keyed by the immutable GitHub id, and each score records the login it was written under.
    const latest = mine.toSorted((a, b) => b.updatedAt - a.updatedAt)[0]
    const name = (latest?.writer || evaluator).toLowerCase()
    const runs = []
    for (const [runId, rows] of byRun) {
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
              ...(row.sizes === undefined ? {} : { sizes: row.sizes }),
              ...(row.region === undefined ? {} : { region: row.region }),
              ...(row.selector === undefined ? {} : { selector: row.selector }),
              ...(row.pattern === undefined ? {} : { pattern: row.pattern }),
              ...(row.about === undefined ? {} : { about: row.about }),
            }))
          return { vision, criteria, elementNotes }
        }),
      })
    }
    // Every run of a round is of one type, which its name carries; a name that does not say is web.
    const type: TypeId = typeOfRun(byRun.keys().next().value ?? "") ?? "web"
    const evaluation = yield* decode(Evaluation, {
      schemaVersion: 1,
      category: type,
      rubric: rubricVersion(type),
      evaluator: { kind: "human", id: name },
      runs,
    })
    return { round, evaluator: name, runs: [...byRun.keys()], evaluation }
  })
