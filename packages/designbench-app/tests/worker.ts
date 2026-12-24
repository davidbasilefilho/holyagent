import { createApp } from "../src/server/app.ts"
import { resolveContext } from "../src/server/context.ts"
import type { WorkerEnv } from "../src/server/env.ts"
import type { migratedD1 } from "./d1.ts"

/** The address the tests serve the site at. */
export const ORIGIN = "https://designbench.test"

/** The Worker as Nitro hands it a request: the environment rides on `request.runtime`. */
export const workerCall = (env: WorkerEnv, origin = ORIGIN) => {
  const app = createApp(resolveContext)
  return (
    method: string,
    path: string,
    init: { body?: unknown; cookie?: string; origin?: string | null } = {},
  ) => {
    const sentFrom = init.origin === undefined ? origin : init.origin
    const request = new Request(`${origin}${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        ...(sentFrom === null ? {} : { origin: sentFrom }),
        ...(init.cookie === undefined ? {} : { cookie: init.cookie }),
      },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    })
    Object.assign(request, { runtime: { cloudflare: { env } } })
    return app.fetch(request)
  }
}

/** The tables a sign-in could write. */
const TABLES = ["user", "account", "session", "verification"] as const
/** How many rows each of {@link TABLES} holds. */
export const rowCounts = (binding: Awaited<ReturnType<typeof migratedD1>>) =>
  Object.fromEntries(
    TABLES.map((table) => [
      table,
      (binding.sqlite.query(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n,
    ]),
  )
/** What {@link rowCounts} answers for a database nothing signed in to. */
export const NO_ROWS = { user: 0, account: 0, session: 0, verification: 0 }

/** A Worker configured with the GitHub pair and this site's address. */
export const GITHUB = {
  DESIGNBENCH_GITHUB_CLIENT_ID: "client-id",
  DESIGNBENCH_GITHUB_CLIENT_SECRET: "client-secret",
  DESIGNBENCH_BASE_URL: ORIGIN,
}

/** The function {@link workerCall} returns. */
export type Call = ReturnType<typeof workerCall>
