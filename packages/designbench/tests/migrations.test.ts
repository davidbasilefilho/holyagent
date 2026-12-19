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

  test("keeps the maintainer's rows when another account took the login, and skips a key two old logins share", async () => {
    const binding = memoryD1()
    const migrations = await Effect.runPromise(readMigrations(join(import.meta.dir, "../drizzle")))
    for (const migration of migrations.filter((migration) => !migration.name.endsWith(LAST)))
      for (const sql of statementsOf(migration.sql)) binding.sqlite.exec(sql)
    const now = Date.now()
    binding.sqlite.exec(
      `INSERT INTO user (id, name, email, email_verified, github_login, github_id, created_at, updated_at)
       VALUES ('u1', 'Other', 'other@example.test', 1, 'davidbasilefilho', '999', ${now}, ${now}),
              ('u2', 'Ana', 'ana@example.test', 1, 'ana-new', '4242', ${now}, ${now})`,
    )
    binding.sqlite.exec(
      `INSERT INTO collaborators (login, github_id, permission, checked_at) VALUES ('ana-old', '4242', 'maintain', ${now})`,
    )
    for (const evaluator of ["davidbasilefilho", "ana-new", "ana-old"])
      binding.sqlite.exec(
        `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, updated_at)
         VALUES ('${evaluator}:r:holyagent:1:design-system', '${evaluator}', 'r', 'run', 'holyagent', 1, 'design-system', 600, ${now})`,
      )
    for (const sql of statementsOf(migrations.find((m) => m.name.endsWith(LAST))?.sql ?? ""))
      binding.sqlite.exec(sql)
    const rows = binding.sqlite
      .query("SELECT evaluator, writer FROM human_scores ORDER BY writer")
      .all() as Array<{ evaluator: string; writer: string }>
    expect(rows.find((row) => row.writer === "davidbasilefilho")?.evaluator).toBe("39467981")
    expect(rows.filter((row) => row.evaluator === "4242")).toHaveLength(1)
    expect(rows).toHaveLength(3)
  })
})

describe("the group-versus migration", () => {
  test("keeps every stored score as it was and adds the comparison column, empty", async () => {
    const binding = memoryD1()
    const migrations = await Effect.runPromise(readMigrations(join(import.meta.dir, "../drizzle")))
    const last = migrations.at(-1)
    expect(last?.name.endsWith("_group_versus")).toBe(true)
    for (const migration of migrations.slice(0, -1))
      for (const sql of statementsOf(migration.sql)) binding.sqlite.exec(sql)
    const now = Date.now()
    binding.sqlite.exec(
      `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, writer, updated_at)
       VALUES ('39467981:r:baseline:1:motion', '39467981', 'r', 'run', 'baseline', 1, 'motion', 650, 'davidbasilefilho', ${now})`,
    )
    for (const sql of statementsOf(last?.sql ?? "")) binding.sqlite.exec(sql)
    expect(
      binding.sqlite.query("SELECT id, criterion, score, versus FROM human_scores").all(),
    ).toEqual([
      { id: "39467981:r:baseline:1:motion", criterion: "motion", score: 650, versus: null },
    ])
    binding.sqlite.exec(
      `INSERT INTO human_scores (id, evaluator, round, run_id, condition, vision, criterion, score, versus, writer, updated_at)
       VALUES ('39467981:r:holyagent:1:look', '39467981', 'r', 'run', 'holyagent', 1, 'look', 800, 'better', 'davidbasilefilho', ${now})`,
    )
    expect(
      binding.sqlite.query("SELECT versus FROM human_scores WHERE criterion = 'look'").get(),
    ).toEqual({ versus: "better" })
  })
})
