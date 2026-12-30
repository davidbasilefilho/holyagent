import { mkdir } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Clock, Effect, Schema } from "effect"

import type { Env } from "../config/environment.ts"
import { userConfigFile } from "../config/user-file.ts"
import { newId } from "../domain/ids.ts"
import { commitFile, encodeJson, io, readJsonFiles, removeFile } from "./files.ts"

// What a session said it would deliver and in how many minutes, beside when it began and ended. This
// says how the person works, so it stays beside the notes of the machine and never enters the
// records. One file per aim, so sessions that write at once lose nothing.

/** An aim as `aims/<id>.json` holds it. */
export const SessionAim = Schema.Struct({
  id: Schema.String,
  /** What will be there at the end. */
  text: Schema.String,
  minutes: Schema.Int,
  /** The session that began it, where the host names one. */
  session: Schema.optionalKey(Schema.String),
  startedAt: Schema.String,
  /** Absent while the work goes on, and when nobody said that it ended. */
  endedAt: Schema.optionalKey(Schema.String),
})
/** What a session said it would deliver, and by when. */
export type SessionAim = typeof SessionAim.Type

const AIM_FILE = /^aim-[a-z\d]+-[a-z\d]+\.json$/

/** How many ended aims are kept. */
const KEPT = 20
/**
 * After this long an aim that nobody ended was forgotten, and says nothing about how long work
 * takes.
 */
const FORGOTTEN_MS = 24 * 60 * 60_000

const aimsFolder = (env: Env): string => join(dirname(userConfigFile(env)), "aims")
const aimFile = (env: Env, id: string): string => join(aimsFolder(env), `${id}.json`)

const now = Clock.currentTimeMillis.pipe(Effect.map((millis) => new Date(millis).toISOString()))

/** Every aim of the machine: those that ended, the last one first, and those that did not. */
const readAims = (env: Env) =>
  readJsonFiles(SessionAim, aimsFolder(env), AIM_FILE).pipe(
    Effect.map((aims) => {
      const latest = (of: (aim: SessionAim) => string) =>
        aims.toSorted((a, b) => (of(a) < of(b) ? 1 : -1))
      return {
        ended: latest((aim) => `${aim.endedAt} ${aim.id}`).filter(
          ({ endedAt }) => endedAt !== undefined,
        ),
        open: latest(({ id }) => id).filter(({ endedAt }) => endedAt === undefined),
      }
    }),
  )

const writeAim = (env: Env, aim: SessionAim) =>
  Effect.gen(function* () {
    const folder = aimsFolder(env)
    yield* io(folder, () => mkdir(folder, { recursive: true }))
    yield* commitFile(aimFile(env, aim.id), yield* encodeJson(SessionAim, aim))
    return aim
  })

/**
 * Begins an aim now. Answers it with the ended ones of the machine, the last one first, and with
 * those that `session` began and did not end. What is too old to tell anything is removed.
 */
export const startAim = (env: Env, aim: Pick<SessionAim, "text" | "minutes" | "session">) =>
  Effect.gen(function* () {
    const { ended, open } = yield* readAims(env)
    const startedAt = yield* now
    const started = yield* writeAim(env, { ...aim, id: yield* newId("aim"), startedAt })
    const isForgotten = (other: SessionAim) =>
      Date.parse(startedAt) - Date.parse(other.startedAt) > FORGOTTEN_MS
    yield* Effect.forEach([...ended.slice(KEPT), ...open.filter(isForgotten)], ({ id }) =>
      removeFile(aimFile(env, id)).pipe(Effect.ignore),
    )
    return {
      started,
      ended,
      open: open.filter(
        (other) =>
          !isForgotten(other) && aim.session !== undefined && other.session === aim.session,
      ),
    }
  })

/**
 * Ends the aim `id` now, or the last one that `session` began. Undefined when none that goes on is
 * meant: one that ended keeps its time.
 */
export const endAim = (
  env: Env,
  { id, session }: { readonly id?: string | undefined; readonly session?: string | undefined },
) =>
  Effect.gen(function* () {
    const { open } = yield* readAims(env)
    const aim = open.find((other) =>
      id === undefined ? session !== undefined && other.session === session : other.id === id,
    )
    if (aim === undefined) return undefined
    const endedAt = yield* now
    yield* writeAim(env, { ...aim, endedAt })
    return { ...aim, endedAt }
  })
