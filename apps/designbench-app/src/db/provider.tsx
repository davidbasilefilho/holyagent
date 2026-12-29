/** @jsxImportSource react */
import { QueryClientProvider } from "@tanstack/react-query"
import { createContext, Suspense, use, useContext, useEffect, useState } from "react"
import type { ReactNode } from "react"

import type { Db } from "./boot.ts"
import { hasVisited, loadDb } from "./client.ts"
import { startLiveUpdates } from "./live.ts"

const DbContext = createContext<Db | null>(null)

/** The database of the page; it throws when read outside the provider, which is a bug in the page. */
export const useDb = (): Db => {
  const db = useContext(DbContext)
  if (db === null) throw new Error("useDb needs a DbProvider above it")
  return db
}

/**
 * Reads the opened database, suspending until it is open, shares it with the pages below and keeps
 * the evaluators' collections live for every viewer. When the browser's cache fails later, the
 * pages go on with a database that reads the network alone.
 */
function Opened({ children }: { readonly children: ReactNode }) {
  const opened = use(loadDb())
  const [db, setDb] = useState(opened)
  useEffect(() => {
    const follow = async () => setDb(await opened.replacement)
    void follow()
  }, [opened])
  useEffect(() => startLiveUpdates(db.collections), [db])
  return (
    <DbContext value={db}>
      <QueryClientProvider client={db.queryClient}>{children}</QueryClientProvider>
    </DbContext>
  )
}

/**
 * Opens the local database before the pages render. A visit after the first renders nothing in the
 * place of the page for the moment the cache takes to open, then straight from the restored rows;
 * only the very first visit shows a skeleton, because there is nothing cached to show yet.
 */
export function DbProvider({
  children,
  skeleton,
}: {
  readonly children: ReactNode
  readonly skeleton: ReactNode
}) {
  return (
    <Suspense fallback={hasVisited() ? null : skeleton}>
      <Opened>{children}</Opened>
    </Suspense>
  )
}
