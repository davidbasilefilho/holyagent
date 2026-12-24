import { describe, expect, test } from "bun:test"
import { mkdtemp, readdir } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  scoreToStars as devScoreToStars,
  starsToScore as devStarsToScore,
} from "../../../scripts/benchmark/scores.ts"
import { findDatabaseId, patchConfig, workerSecrets } from "../scripts/deploy.ts"
import { flatName, flattenMigrations, statementsOf } from "../scripts/migrations.ts"
import { MAX_STARS, scoreToStars, starsToScore } from "../src/shared/evaluation.ts"

describe("finding the D1 database", () => {
  const listed = JSON.stringify([
    { uuid: "aaaa", name: "other" },
    { uuid: "bbbb", name: "designbench", created_at: "2026-12-16" },
  ])

  test("reuses the database that has the Worker's name", async () => {
    expect(await Effect.runPromise(findDatabaseId(listed, "designbench"))).toBe("bbbb")
  })

  test("reports that there is none, so the deploy creates it", async () => {
    expect(await Effect.runPromise(findDatabaseId("[]", "designbench"))).toBeUndefined()
  })

  test("refuses output that is not a list of databases", async () => {
    const failure = await Effect.runPromise(
      Effect.flip(findDatabaseId('{"error":"nope"}', "designbench")),
    )
    expect(failure._tag).toBe("DeployFailed")
  })
})

describe("the config the deploy uses", () => {
  const build = JSON.stringify({
    name: "designbench",
    d1_databases: [{ binding: "DB", database_name: "designbench", database_id: "0000" }],
  })

  test("names the real database and the flat migrations, and keeps the rest of the build", async () => {
    const patched = JSON.parse(
      await Effect.runPromise(
        patchConfig(build, { databaseId: "bbbb", migrationsDir: "migrations" }),
      ),
    )
    expect(patched).toEqual({
      name: "designbench",
      d1_databases: [
        {
          binding: "DB",
          database_name: "designbench",
          database_id: "bbbb",
          migrations_dir: "migrations",
        },
      ],
    })
  })

  test("refuses a build with no D1 database", async () => {
    const failure = await Effect.runPromise(
      Effect.flip(patchConfig('{"name":"x"}', { databaseId: "bbbb", migrationsDir: "migrations" })),
    )
    expect(failure.detail).toContain("no D1 database")
  })
})

describe("the GitHub credentials the Worker receives", () => {
  test("are passed as a pair when both are set", () => {
    expect(
      workerSecrets({
        DESIGNBENCH_GITHUB_CLIENT_ID: "id",
        DESIGNBENCH_GITHUB_CLIENT_SECRET: "secret",
      }),
    ).toEqual({
      DESIGNBENCH_GITHUB_CLIENT_ID: "id",
      DESIGNBENCH_GITHUB_CLIENT_SECRET: "secret",
    })
  })

  test("are skipped when either half is missing or empty, and the auth secret is never among them", () => {
    expect(workerSecrets({ DESIGNBENCH_GITHUB_CLIENT_ID: "id" })).toEqual({})
    expect(
      workerSecrets({ DESIGNBENCH_GITHUB_CLIENT_ID: "id", DESIGNBENCH_GITHUB_CLIENT_SECRET: "  " }),
    ).toEqual({})
    expect(workerSecrets({ BETTER_AUTH_SECRET: "x" })).toEqual({})
  })
})

describe("the migrations wrangler applies", () => {
  test("a Drizzle folder becomes a numbered flat file", () => {
    expect(flatName(0, "20261216131507_init")).toBe("0001_init.sql")
    expect(flatName(11, "20270101000000_add_votes")).toBe("0012_add_votes.sql")
  })

  test("statements split at Drizzle's breakpoints", () => {
    expect(
      statementsOf("CREATE TABLE a (x);\n--> statement-breakpoint\nCREATE INDEX i ON a (x);\n"),
    ).toEqual(["CREATE TABLE a (x);", "CREATE INDEX i ON a (x);"])
  })

  test("the committed migrations are flattened in order, each with its SQL", async () => {
    const out = await mkdtemp(join(tmpdir(), "designbench-migrations-"))
    const names = await Effect.runPromise(
      flattenMigrations(new URL("../drizzle", import.meta.url).pathname, out),
    )
    expect(names[0]).toBe("0001_init.sql")
    expect((await readdir(out)).toSorted()).toEqual([...names])
    expect(await Bun.file(join(out, "0001_init.sql")).text()).toContain("auth_config")
  })
})

describe("stars on the site and in the benchmark's schema", () => {
  test("convert exactly as scripts/benchmark/scores.ts does", () => {
    for (let half = -1; half <= MAX_STARS * 2 + 1; half += 1) {
      const stars = half / 2
      expect(starsToScore(stars)).toBe(devStarsToScore(stars))
    }
    expect(starsToScore(2.3)).toBeUndefined()
    for (const score of [0, 100, 250, 500, 640, 800, 1000])
      expect(scoreToStars(score)).toBe(devScoreToStars(score))
  })
})
