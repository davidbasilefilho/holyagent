import { Database } from "bun:sqlite"
import { join } from "node:path"

import { Effect } from "effect"

import { readMigrations, statementsOf } from "../scripts/migrations.ts"
import type { D1Binding, D1Statement } from "../src/server/env.ts"

type Param = string | number | bigint | boolean | null | Uint8Array

const toParam = (value: unknown): Param =>
  typeof value === "boolean" ? Number(value) : (value as Param)

const statement = (
  db: Database,
  sql: string,
  params: ReadonlyArray<unknown> = [],
): D1Statement => ({
  bind: (...values) => statement(db, sql, values),
  all: async () => ({
    results: db.query(sql).all(...params.map(toParam)) as Array<Record<string, unknown>>,
  }),
  raw: async () => db.query(sql).values(...params.map(toParam)) as Array<Array<unknown>>,
  first: async <T>() => (db.query(sql).get(...params.map(toParam)) as T | null) ?? null,
  run: async () => {
    const result = db.query(sql).run(...params.map(toParam))
    return { success: true, meta: { changes: result.changes, last_row_id: result.lastInsertRowid } }
  },
})

/** A D1 binding over an in-memory SQLite database, for tests: the same calls Drizzle makes on D1. */
export const memoryD1 = (): D1Binding & { readonly sqlite: Database } => {
  const sqlite = new Database(":memory:")
  sqlite.exec("PRAGMA foreign_keys = ON")
  return {
    sqlite,
    prepare: (sql) => statement(sqlite, sql),
    batch: async (statements) => Promise.all(statements.map((one) => one.run())),
    exec: async (sql) => {
      sqlite.exec(sql)
      return {}
    },
  }
}

/**
 * A migrated in-memory D1: every `drizzle/` migration applied, as `wrangler d1 migrations apply`
 * does.
 */
export const migratedD1 = async (): Promise<ReturnType<typeof memoryD1>> => {
  const binding = memoryD1()
  const migrations = await Effect.runPromise(readMigrations(join(import.meta.dir, "../drizzle")))
  for (const migration of migrations)
    for (const sql of statementsOf(migration.sql)) binding.sqlite.exec(sql)
  return binding
}
