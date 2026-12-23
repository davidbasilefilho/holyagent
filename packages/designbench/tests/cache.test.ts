import { Database } from "bun:sqlite"
import { afterEach, describe, expect, test } from "bun:test"

import { boot } from "../src/db/boot.ts"
import type { Db } from "../src/db/boot.ts"

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

/** Serves one round and nothing else. */
const serveOneRound = () => {
  globalThis.fetch = (async (input: string) =>
    Response.json(
      input === "/data/rounds.json" ? [{ id: "2026-12-web-1" }] : [],
    )) as unknown as typeof fetch
}

/** A browser database over `bun:sqlite` that stops working after `good` statements. */
const failingAfter = (good: number, fail: () => Promise<never>) => {
  const sqlite = new Database(":memory:")
  let statements = 0
  return async () => ({
    execute: async (sql: string, params: ReadonlyArray<unknown> = []) =>
      statements++ < good
        ? (sqlite.query(sql).all(...(params as Array<never>)) as unknown as ReadonlyArray<never>)
        : fail(),
  })
}

const stuck = () => new Promise<never>(() => {})
const locked = () => Promise.reject(new Error("database is locked"))

/** Reads the rounds of a database the way a page does, and answers their ids. */
const roundsOf = async (db: Db) => {
  await db.collections.rounds.preload()
  return db.collections.rounds.toArray.map((round) => round.id)
}

describe("the rounds show when the browser's cache does not work", () => {
  test("a cache that cannot open leaves the page reading the network", async () => {
    serveOneRound()
    const db = await boot(() => Promise.reject(new Error("held by another tab")))
    expect(db.persisted).toBe(false)
    expect(await roundsOf(db)).toEqual(["2026-12-web-1"])
  })

  for (const [name, fail] of [
    ["is locked", locked],
    ["never answers", stuck],
  ] as const)
    for (const good of [0, 5, 20])
      test(`a cache that ${name} after ${good} statements is replaced by the network`, async () => {
        serveOneRound()
        const db = await boot(failingAfter(good, fail))
        db.collections.rounds.startSyncImmediate()
        const next = await db.replacement
        expect(next.persisted).toBe(false)
        expect(await roundsOf(next)).toEqual(["2026-12-web-1"])
      })

  test("a cache that works is kept", async () => {
    serveOneRound()
    const db = await boot(failingAfter(Number.POSITIVE_INFINITY, stuck))
    expect(await roundsOf(db)).toEqual(["2026-12-web-1"])
    const replaced = await Promise.race([db.replacement, Bun.sleep(50).then(() => undefined)])
    expect(replaced).toBeUndefined()
  })
})
