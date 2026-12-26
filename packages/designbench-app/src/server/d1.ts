import { drizzle } from "drizzle-orm/d1"

import type { D1Binding } from "./env.ts"

/** Opens Drizzle over a D1 binding; the tables are the ones of `schema.ts`. */
export const openDb = (binding: D1Binding) => drizzle(binding as Parameters<typeof drizzle>[0])

/** The Drizzle handle every server module uses. */
export type Db = ReturnType<typeof openDb>
