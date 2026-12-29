import type { BrowserWASQLiteDatabase } from "@tanstack/browser-db-sqlite-persistence"

/** How long the cache may take to open before the page goes on without it. */
export const OPEN_LIMIT_MS = 3_000

/** How long one statement may take before the cache counts as stuck. */
export const STATEMENT_LIMIT_MS = 2_000

/**
 * Watches a browser database and calls `onStuck` when a statement gets no answer in time. Another
 * tab can hold the file (one the browser froze, or one of an older version), and the collections
 * wait for the cache before they ask the network, so the page would never show a row. A statement
 * that fails is left to the persistence layer, which probes for columns with ones it expects to.
 */
export const watchDatabase = (
  database: BrowserWASQLiteDatabase,
  onStuck: () => void,
): BrowserWASQLiteDatabase => ({
  execute: (sql, params) => {
    const late = setTimeout(onStuck, STATEMENT_LIMIT_MS)
    return database.execute(sql, params).finally(() => clearTimeout(late)) as never
  },
  close: () => database.close?.(),
})
