import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { Effect } from "effect"

import { readMigrations, statementsOf } from "../scripts/migrations.ts"
import { memoryD1 } from "./d1.ts"

const LAST = "_evaluator_ids"

describe("the evaluator-id migration", () => {
  test("keys login rows by the GitHub id the login belonged to and records the login as the writer", async () => {
    const binding = memoryD1()
    const migrations = await Effect.runPromise(readMigrations(join(import.meta.dir, "../drizzle")))
    const before = migrations.filter((migration) => !migration.name.endsWith(LAST))
    const last = migrations.find((migration) => migration.name.endsWith(LAST))
    expect(last).toBeDefined()
    for (const migration of before)
      for (const sql of statementsOf(migration.sql)) binding.sqlite.exec(sql)

    const now = Date.now()
    binding.sqlite.exec(
      `INSERT INTO user (id, name, email, email_verified, github_login, github_id, created_at, updated_at)
       VALUES ('u1', 'Ana', 'ana@example.test', 1, 'Ana-Dev', '4242', ${now}, ${now})`,
    )
    for (const [evaluator, criterion] of [
      ["ana-dev", "design-system"],
      ["davidbasilefilho", "design-system"],
      ["nobody-known", "design-system"],
    ])
      binding.sqlite.exec(
        `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, updated_at)
         VALUES ('${evaluator}:r:holyagent:1:${criterion}', '${evaluator}', 'r', 'run', 'holyagent', 1, '${criterion}', 600, ${now})`,
      )
    binding.sqlite.exec(
      `INSERT INTO human_statuses (id, evaluator, round, run_id, condition, vision, status, updated_at)
       VALUES ('ana-dev:r:holyagent:1:status', 'ana-dev', 'r', 'run', 'holyagent', 1, 'revisit', ${now})`,
    )

    for (const sql of statementsOf(last?.sql ?? "")) binding.sqlite.exec(sql)

    expect(
      binding.sqlite.query("SELECT id, evaluator, writer FROM human_scores ORDER BY writer").all(),
    ).toEqual([
      { id: "4242:r:holyagent:1:design-system", evaluator: "4242", writer: "ana-dev" },
      {
        id: "39467981:r:holyagent:1:design-system",
        evaluator: "39467981",
        writer: "davidbasilefilho",
      },
      {
        id: "nobody-known:r:holyagent:1:design-system",
        evaluator: "nobody-known",
        writer: "nobody-known",
      },
    ])
    expect(binding.sqlite.query("SELECT id, evaluator FROM human_statuses").all()).toEqual([
      { id: "4242:r:holyagent:1:status", evaluator: "4242" },
    ])
    expect(
      binding.sqlite.query("SELECT name FROM sqlite_master WHERE name = '_login_ids'").all(),
    ).toEqual([])
  })
})
