import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"

import { Data, Effect } from "effect"

import {
  MAX_MACHINE_FILES,
  MAX_META_BYTES,
  MAX_SUMMARIES_BYTES,
  MAX_SUMMARY_BYTES,
  sizeOf,
} from "./limits.ts"
import { decodeMachineMeta, machineFolders } from "./runs.ts"
import { aggregate, decodeSummary, encodeSummary, mergeAll, type Summary } from "./v2/aggregate.ts"
import {
  classifyPath,
  machineMetaPath,
  machineReadmePath,
  machineSummaryPath,
  monthOf,
  monthReadmePath,
  ROOT_README,
  ROOT_SUMMARY,
  sessionFilePath,
  sessionReadmePath,
  SESSIONS,
} from "./v2/layout.ts"
import {
  renderMachineReadme,
  renderMonthReadme,
  renderRootReadme,
  renderSessionReadme,
} from "./v2/render.ts"
import { decodeSession, MAX_SESSION_BYTES, type Session } from "./v2/session.ts"

/** A README or a summary could not be made. */
export class DeriveFailed extends Data.TaggedError("DeriveFailed")<{ readonly detail: string }> {
  /** The description shown to the user. */
  override get message() {
    return `The telemetry pages could not be made: ${this.detail}`
  }
}

/** The files of a machine's folder kept free of session pages: its days, months, name and pages. */
const PAGE_RESERVE = 8_000

const failed = (cause: unknown) => new DeriveFailed({ detail: String(cause) })

/** The text of a file of at most `limit` bytes, or undefined when it is larger or cannot be read. */
const textOf = (file: string, limit: number): Effect.Effect<string | undefined> =>
  existsSync(file) && sizeOf(file) <= limit
    ? Effect.try(() => readFileSync(file, "utf8")).pipe(
        Effect.orElseSucceed((): string | undefined => undefined),
      )
    : Effect.succeed(undefined)

const namesIn = (folder: string, kind: "isDirectory" | "isFile"): ReadonlyArray<string> =>
  existsSync(folder)
    ? readdirSync(folder, { withFileTypes: true })
        .filter((entry) => entry[kind]())
        .map((entry) => entry.name)
        .toSorted()
    : []

/**
 * The session a file at `path` of the repository holds, or undefined when the text is no session or
 * its own fields give another path: a remote can write anything there.
 */
export const sessionAt = (path: string, text: string): Effect.Effect<Session | undefined> =>
  decodeSession(text).pipe(
    Effect.map((session) => (sessionFilePath(session) === path ? session : undefined)),
    Effect.orElseSucceed((): Session | undefined => undefined),
  )

/**
 * The sessions of a machine's folder. A remote can write these files, so one that is too large, is
 * no session or is not at the path its own fields give is left out.
 */
export const readSessions = (
  folder: string,
  machine: string,
): Effect.Effect<ReadonlyArray<Session>, DeriveFailed> =>
  Effect.gen(function* () {
    const root = join(folder, machine, SESSIONS)
    const paths = yield* Effect.try({
      try: () =>
        namesIn(root, "isDirectory").flatMap((month) =>
          namesIn(join(root, month), "isFile").map((name) => ({ month, name })),
        ),
      catch: failed,
    })
    const sessions: Array<Session> = []
    for (const { month, name } of paths) {
      const path = `${machine}/${SESSIONS}/${month}/${name}`
      if (classifyPath(path)?.kind !== "session") continue
      const text = yield* textOf(join(root, month, name), MAX_SESSION_BYTES)
      const session = yield* sessionAt(path, text ?? "")
      if (session !== undefined) sessions.push(session)
    }
    return sessions
  })

/** The label in a machine's `meta.json`, which the renderer checks before it shows it. */
const labelOf = (folder: string, machine: string): Effect.Effect<string | undefined> =>
  textOf(join(folder, machineMetaPath(machine)), MAX_META_BYTES).pipe(
    Effect.map((text) => {
      const meta = decodeMachineMeta(text ?? "")
      return meta._tag === "Some" ? meta.value.name : undefined
    }),
  )

/**
 * The summary a machine's folder holds, or undefined when it has none that covers that machine
 * alone.
 */
const readSummary = (folder: string, machine: string): Effect.Effect<Summary | undefined> =>
  textOf(join(folder, machineSummaryPath(machine)), MAX_SUMMARY_BYTES).pipe(
    Effect.flatMap((text) => decodeSummary(text ?? "")),
    Effect.map((summary) =>
      summary.scope === "machine" &&
      summary.machines.length === 1 &&
      summary.machines[0] === machine &&
      summary.keys.every((entry) => entry.machine === machine)
        ? summary
        : undefined,
    ),
    Effect.orElseSucceed((): Summary | undefined => undefined),
  )

const write = (folder: string, path: string, text: string): Effect.Effect<void, DeriveFailed> =>
  Effect.try({
    try: () => {
      const file = join(folder, path)
      if (existsSync(file) && readFileSync(file, "utf8") === text) return
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, text)
    },
    catch: failed,
  })

/**
 * Makes the READMEs and summaries of a telemetry folder again from the data in it: those of this
 * machine from its session files, and those at the root from the summary of every machine. Another
 * machine's folder is only read, and its session files only when a session it counts has a later
 * copy elsewhere. The same data gives the same bytes, so a run that brings nothing new changes no
 * file. A machine with no session gets no page, and neither does the root while no machine has
 * one.
 */
export const deriveFiles = (folder: string, machine: string): Effect.Effect<void, DeriveFailed> =>
  Effect.gen(function* () {
    const sessions = yield* readSessions(folder, machine)
    const summaries = new Map<string, Summary>()
    if (sessions.length > 0) {
      const summary = aggregate(sessions, { scope: "machine", machines: [machine] })
      summaries.set(machine, summary)
      const label = yield* labelOf(folder, machine)
      yield* write(folder, machineSummaryPath(machine), yield* encodeSummary(summary))
      yield* write(
        folder,
        machineReadmePath(machine),
        renderMachineReadme({ id: machine, label, summary, sessions }),
      )
      for (const month of new Set(sessions.map((session) => monthOf(session.startedAt))))
        yield* write(
          folder,
          monthReadmePath(machine, month),
          renderMonthReadme({ id: machine, label, month, sessions }),
        )
      // A session's page is a file more in a folder whose files are limited, and the sync would
      // refuse a folder over the limit, so when they do not all fit the older ones have none.
      const newest = sessions.toSorted((a, b) => (a.startedAt > b.startedAt ? -1 : 1))
      const room = Math.max(0, MAX_MACHINE_FILES - PAGE_RESERVE - sessions.length)
      for (const session of newest.slice(0, room))
        yield* write(folder, sessionReadmePath(session), renderSessionReadme(session))
      for (const session of newest.slice(room))
        yield* Effect.try({
          try: () => rmSync(join(folder, sessionReadmePath(session)), { force: true }),
          catch: failed,
        })
    }
    const others = yield* Effect.try({ try: () => machineFolders(folder), catch: failed })
    let room = MAX_SUMMARIES_BYTES
    for (const id of others.filter((other) => other !== machine)) {
      room -= sizeOf(join(folder, machineSummaryPath(id)))
      if (room < 0) break
      const summary = yield* readSummary(folder, id)
      if (summary !== undefined) summaries.set(id, summary)
    }
    if (summaries.size === 0) return
    const listed = [...summaries].toSorted(([a], [b]) => (a < b ? -1 : 1))
    const total = yield* mergeAll(
      listed.map(([, summary]) => summary),
      (id, without) =>
        readSessions(folder, id).pipe(
          Effect.map((all) => {
            const counted = new Set(summaries.get(id)?.keys.map((entry) => entry.key))
            return aggregate(
              all.filter(({ key }) => counted.has(key) && !without.has(key)),
              { scope: "machine", machines: [id] },
            )
          }),
        ),
    )
    yield* write(folder, ROOT_SUMMARY, yield* encodeSummary(total))
    const machines = yield* Effect.forEach(listed, ([id, summary]) =>
      labelOf(folder, id).pipe(Effect.map((label) => ({ id, label, summary }))),
    )
    yield* write(folder, ROOT_README, renderRootReadme({ summary: total, machines }))
  }).pipe(
    Effect.mapError((error) =>
      error._tag === "DeriveFailed" ? error : new DeriveFailed({ detail: error.message }),
    ),
  )
