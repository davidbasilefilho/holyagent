import { persistedCollectionOptions } from "@tanstack/browser-db-sqlite-persistence"
import { queryCollectionOptions } from "@tanstack/query-db-collection"
import { createCollection } from "@tanstack/react-db"
import type { QueryClient } from "@tanstack/react-query"

import { DATA_FILES } from "../shared/data.ts"
import type { JudgeNoteRow, JudgeScoreRow, RoundRow, RunRow } from "../shared/data.ts"
import type { NoteRow, ScoreRow, StatusRow } from "../shared/evaluation.ts"
import type { ApiClient } from "./api.ts"

/**
 * What a persisted collection needs from the browser's SQLite persistence; `undefined` keeps rows
 * in memory only.
 */
export type Persistence = Parameters<typeof persistedCollectionOptions>[0]["persistence"]

/**
 * The version of the persisted rows' shape. A bump drops the cache and refetches it from the
 * server.
 */
export const SCHEMA_VERSION = 6

/**
 * How long the browser waits for the network before it renders restored rows. Zero renders them as
 * soon as the restore finishes, and the network answer is applied over them when it arrives.
 */
const RESTORED_FIRST = { strategy: "network-first", networkTimeoutMs: 0 } as const

/** The options of the static, read-only collections: JSON the exporter wrote beside the site. */
const staticOptions = <T extends { readonly id: string }>(
  queryClient: QueryClient,
  id: string,
  url: string,
) =>
  queryCollectionOptions<T>({
    id,
    queryKey: ["designbench", id],
    queryClient,
    queryFn: async () => {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`${url} answered ${response.status}`)
      return (await response.json()) as Array<T>
    },
    getKey: (row) => row.id,
    staleTime: 60_000,
    refetchOnWindowFocus: false,
  })

/** Wraps a collection's sync options in SQLite persistence when the browser offers it. */
const withPersistence = <O extends { readonly id?: string }>(
  options: O,
  persistence: Persistence | undefined,
) =>
  persistence === undefined
    ? // A page that moves off a failed cache holds both kinds for a moment, and a live query tells
      // two collections apart by their id.
      { ...options, id: `${options.id}-in-memory` }
    : persistedCollectionOptions({
        ...(options as unknown as Parameters<typeof persistedCollectionOptions>[0]),
        persistence,
        schemaVersion: SCHEMA_VERSION,
        initialRender: RESTORED_FIRST,
      })

/**
 * The collections of the site: the benchmark's rounds, runs and the judge's critique, which are
 * static files, and the evaluators' scores, notes and statuses, which are read from the API and
 * written through it with optimistic mutations. Each is a Query collection, persisted in the
 * browser, so a later visit renders from the restored rows and the network only confirms them.
 */
export const createCollections = (
  queryClient: QueryClient,
  api: ApiClient,
  persistence: Persistence | undefined,
) => {
  const rounds = createCollection(
    withPersistence(
      staticOptions<RoundRow>(queryClient, "rounds", DATA_FILES.rounds),
      persistence,
    ) as ReturnType<typeof staticOptions<RoundRow>>,
  )
  const runs = createCollection(
    withPersistence(
      staticOptions<RunRow>(queryClient, "runs", DATA_FILES.runs),
      persistence,
    ) as ReturnType<typeof staticOptions<RunRow>>,
  )
  const judgeScores = createCollection(
    withPersistence(
      staticOptions<JudgeScoreRow>(queryClient, "judge-scores", DATA_FILES.judgeScores),
      persistence,
    ) as ReturnType<typeof staticOptions<JudgeScoreRow>>,
  )
  const judgeNotes = createCollection(
    withPersistence(
      staticOptions<JudgeNoteRow>(queryClient, "judge-notes", DATA_FILES.judgeNotes),
      persistence,
    ) as ReturnType<typeof staticOptions<JudgeNoteRow>>,
  )

  let scoreQueue: Promise<unknown> = Promise.resolve()
  const inOrder = <T>(write: () => Promise<T>): Promise<T> => {
    const next = scoreQueue.then(write, write)
    scoreQueue = next.catch(() => undefined)
    return next
  }
  const humanScoreOptions = queryCollectionOptions<ScoreRow>({
    id: "human-scores",
    queryKey: ["designbench", "human-scores"],
    queryClient,
    queryFn: api.scores,
    getKey: (row) => row.id,
    refetchOnWindowFocus: false,
    // Criteria are scored in order and the server refuses one whose predecessor it has not stored
    // yet, so score writes go out one after another even when two are made in quick succession.
    onInsert: ({ transaction, collection }) =>
      inOrder(async () => {
        for (const mutation of transaction.mutations) await api.putScore(mutation.modified)
        await collection.utils.refetch()
      }),
    onUpdate: ({ transaction, collection }) =>
      inOrder(async () => {
        for (const mutation of transaction.mutations) await api.putScore(mutation.modified)
        await collection.utils.refetch()
      }),
    onDelete: ({ transaction, collection }) =>
      inOrder(async () => {
        for (const mutation of transaction.mutations) await api.deleteScore(String(mutation.key))
        await collection.utils.refetch()
      }),
  })
  const humanNoteOptions = queryCollectionOptions<NoteRow>({
    id: "human-notes",
    queryKey: ["designbench", "human-notes"],
    queryClient,
    queryFn: api.notes,
    getKey: (row) => row.id,
    refetchOnWindowFocus: false,
    onInsert: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations) await api.putNote(mutation.modified)
      await collection.utils.refetch()
    },
    // The only change a saved note takes is to its words.
    onUpdate: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations)
        await api.editNote(String(mutation.key), mutation.modified.note)
      await collection.utils.refetch()
    },
    onDelete: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations) await api.deleteNote(String(mutation.key))
      await collection.utils.refetch()
    },
  })
  const humanStatusOptions = queryCollectionOptions<StatusRow>({
    id: "human-statuses",
    queryKey: ["designbench", "human-statuses"],
    queryClient,
    queryFn: api.statuses,
    getKey: (row) => row.id,
    refetchOnWindowFocus: true,
    onInsert: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations) await api.putStatus(mutation.modified)
      await collection.utils.refetch()
    },
    onUpdate: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations) await api.putStatus(mutation.modified)
      await collection.utils.refetch()
    },
    onDelete: async ({ transaction, collection }) => {
      for (const mutation of transaction.mutations) await api.deleteStatus(String(mutation.key))
      await collection.utils.refetch()
    },
  })
  const humanScores = createCollection(
    withPersistence(humanScoreOptions, persistence) as typeof humanScoreOptions,
  )
  const humanNotes = createCollection(
    withPersistence(humanNoteOptions, persistence) as typeof humanNoteOptions,
  )
  const humanStatuses = createCollection(
    withPersistence(humanStatusOptions, persistence) as typeof humanStatusOptions,
  )
  return { rounds, runs, judgeScores, judgeNotes, humanScores, humanNotes, humanStatuses }
}

/** The collections of the site. */
export type Collections = ReturnType<typeof createCollections>
