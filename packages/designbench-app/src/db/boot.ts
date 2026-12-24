import { createBrowserWASQLitePersistence } from "@tanstack/browser-db-sqlite-persistence"
import type { BrowserWASQLiteDatabase } from "@tanstack/browser-db-sqlite-persistence"
import { QueryClient } from "@tanstack/react-query"

import { createApiClient } from "./api.ts"
import type { ApiClient } from "./api.ts"
import { OPEN_LIMIT_MS, watchDatabase } from "./cache.ts"
import { createCollections } from "./collections.ts"
import type { Collections } from "./collections.ts"

/**
 * Everything the pages read and write through: the collections, the query client behind them and
 * the API.
 */
export interface Db {
  readonly queryClient: QueryClient
  readonly api: ApiClient
  readonly collections: Collections
  /** Whether rows survive a reload: `false` where the browser offers no private file system. */
  readonly persisted: boolean
  /**
   * Settles only when the browser's cache fails after it opened, with a database that reads the
   * network alone, for the page to go on with.
   */
  readonly replacement: Promise<Db>
}

/** Opens SQLite on the browser's private file system. */
const openDatabase = async (): Promise<BrowserWASQLiteDatabase> => {
  const { openBrowserWASQLiteOPFSDatabase } =
    await import("@tanstack/browser-db-sqlite-persistence")
  return openBrowserWASQLiteOPFSDatabase({
    databaseName: "designbench",
    timeoutMs: OPEN_LIMIT_MS,
  })
}

/** A database with rows held in memory for the visit, read from the network. */
const inMemory = (): Db => {
  const queryClient = new QueryClient()
  const api = createApiClient()
  return {
    queryClient,
    api,
    collections: createCollections(queryClient, api, undefined),
    persisted: false,
    replacement: new Promise(() => {}),
  }
}

/**
 * Opens the cache and builds the collections. Where the browser cannot keep a database (a private
 * window, an old engine) or another tab holds it, the site still works, with rows held in memory
 * for the visit.
 */
export const boot = async (
  open: () => Promise<BrowserWASQLiteDatabase> = openDatabase,
): Promise<Db> => {
  const database = await open().catch(() => undefined)
  if (database === undefined) return inMemory()

  const { promise: replacement, resolve } = Promise.withResolvers<Db>()
  let lost = false
  const lose = () => {
    if (lost) return
    lost = true
    resolve(inMemory())
    // A tab that gave up on the cache must not keep it from the others.
    void Promise.resolve(database.close?.()).catch(() => undefined)
  }
  const queryClient = new QueryClient()
  const api = createApiClient()
  const collections = createCollections(
    queryClient,
    api,
    createBrowserWASQLitePersistence({ database: watchDatabase(database, lose) }),
  )
  for (const collection of Object.values(collections))
    collection.on("status:change", ({ status }: { readonly status: string }) => {
      if (status === "crashed") lose()
    })
  return { queryClient, api, collections, persisted: true, replacement }
}
