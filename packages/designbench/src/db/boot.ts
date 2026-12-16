import { QueryClient } from "@tanstack/react-query"

import { createApiClient } from "./api.ts"
import type { ApiClient } from "./api.ts"
import { createCollections } from "./collections.ts"
import type { Collections, Persistence } from "./collections.ts"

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
}

/**
 * Opens the browser database (SQLite on the private file system) for the collections to persist
 * into.
 */
const openPersistence = async (): Promise<Persistence> => {
  const { createBrowserWASQLitePersistence, openBrowserWASQLiteOPFSDatabase } =
    await import("@tanstack/browser-db-sqlite-persistence")
  const database = await openBrowserWASQLiteOPFSDatabase({ databaseName: "designbench" })
  return createBrowserWASQLitePersistence({ database })
}

/**
 * Opens the cache and builds the collections. Where the browser cannot keep a database (a private
 * window, an old engine) the site still works, with rows held in memory for the visit.
 */
export const boot = async (): Promise<Db> => {
  const persistence = await openPersistence().catch(() => undefined)
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1 } } })
  const api = createApiClient()
  return {
    queryClient,
    api,
    collections: createCollections(queryClient, api, persistence),
    persisted: persistence !== undefined,
  }
}
