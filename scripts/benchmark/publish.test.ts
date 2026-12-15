import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Redacted } from "effect"

import type { Credentials } from "./cloudflare.ts"
import {
  COMPATIBILITY_DATE,
  planPublish,
  publish,
  type PublishOptions,
  workerForm,
} from "./publish.ts"
import { aJudgeReport, fakeCloudflare, seedRun } from "./testing-cloudflare.ts"

const ACCOUNT = "0123456789abcdef0123456789abcdef"
const TOKEN = "secret-token-value-1234567890"

let out = ""

const credentials = (token = TOKEN): Credentials => ({
  token: Redacted.make(token),
  accountId: ACCOUNT,
})

const options = (
  fake: ReturnType<typeof fakeCloudflare>,
  extra: Partial<PublishOptions> = {},
): PublishOptions => ({
  out,
  round: undefined,
  credentials: credentials(),
  script: "bench",
  bucket: "bench-bucket",
  database: "bench-db",
  fetch: fake.fetch,
  sleep: () => Effect.void,
  report: () => Effect.void,
  ...extra,
})

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), "benchmark-publish-"))
  // Round 1 is invalid and has no judge; round 2 is judged and lists its changes.
  await seedRun(out, "2026-12-web-1", {
    condition: "holyagent",
    version: "0.5.1",
    startedAt: "2026-12-15T00:00:00Z",
    endedAt: "2026-12-15T00:30:00Z",
    gates: "pass",
  })
  await seedRun(out, "2026-12-web-1", {
    condition: "baseline",
    startedAt: "2026-12-15T00:30:00Z",
    endedAt: "2026-12-15T01:00:00Z",
  })
  await writeFile(
    join(out, "2026-12-web-1", "round.json"),
    JSON.stringify({ invalid: "print mode stopped agents" }),
  )
  await seedRun(out, "2026-12-web-2", {
    condition: "holyagent",
    version: "0.5.9",
    commit: "b".repeat(40),
    startedAt: "2026-12-15T12:00:00Z",
    endedAt: "2026-12-15T12:30:00Z",
    gates: "pass",
    site: true,
  })
  await seedRun(out, "2026-12-web-2", {
    condition: "baseline",
    startedAt: "2026-12-15T12:30:00Z",
    endedAt: "2026-12-15T13:00:00Z",
    gates: "fail",
    costUsd: null,
  })
  await mkdir(join(out, "2026-12-web-2", "judge"), { recursive: true })
  await writeFile(
    join(out, "2026-12-web-2", "judge", "report.md"),
    aJudgeReport({ a: 603, b: 498, verdict: "A" }),
  )
  await writeFile(
    join(out, "2026-12-web-2", "round.json"),
    JSON.stringify({
      changes: [{ title: "fix print mode", pr: 329, url: "https://github.com/o/r/pull/329" }],
    }),
  )
})

afterAll(async () => {
  await rm(out, { recursive: true, force: true })
})

const plan = (round?: string) => Effect.runPromise(planPublish(out, round))

describe("the request plan", () => {
  test("names every R2 key of a round: run pages, captures, videos, the built site and the judge report", async () => {
    const { objects } = await plan("2026-12-web-2")
    const keys = objects.map((object) => object.key)
    expect(keys).toContain("pages/2026-12-web-2/holyagent-web-r1.html")
    expect(keys).toContain("pages/2026-12-web-2/baseline-web-r1.html")
    expect(keys).toContain("files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png")
    expect(keys).toContain("files/2026-12-web-2/holyagent-web-r1/captures/vision-5-1280.png")
    expect(keys).toContain("files/2026-12-web-2/holyagent-web-r1/captures/interaction.webm")
    expect(keys).toContain("sites/2026-12-web-2/holyagent-web-r1/index.html")
    expect(keys).toContain("sites/2026-12-web-2/holyagent-web-r1/_next/static/app.js")
    expect(keys).toContain("sites/2026-12-web-2/holyagent-web-r1/vision/1/index.html")
    expect(keys).toContain("files/2026-12-web-2/judge/report.md")
    expect(keys.some((key) => key.includes("2026-12-web-1"))).toBe(false)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test("stores each object with the content type the Worker serves it with", async () => {
    const { objects } = await plan("2026-12-web-2")
    const type = (key: string) => objects.find((object) => object.key === key)?.contentType
    expect(type("pages/2026-12-web-2/holyagent-web-r1.html")).toBe("text/html; charset=utf-8")
    expect(type("files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png")).toBe("image/png")
    expect(type("files/2026-12-web-2/holyagent-web-r1/captures/interaction.webm")).toBe(
      "video/webm",
    )
    expect(type("sites/2026-12-web-2/holyagent-web-r1/_next/static/app.js")).toBe(
      "text/javascript; charset=utf-8",
    )
    expect(type("files/2026-12-web-2/judge/report.md")).toBe("text/plain; charset=utf-8")
  })

  test("a run page links its screenshots, video and built site", async () => {
    const page = (await plan("2026-12-web-2")).objects.find(
      (object) => object.key === "pages/2026-12-web-2/holyagent-web-r1.html",
    )
    const html = page !== undefined && "text" in page.source ? page.source.text : ""
    expect(html).toContain("/files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png")
    expect(html).toContain("/files/2026-12-web-2/holyagent-web-r1/captures/interaction.webm")
    expect(html).toContain("/sites/2026-12-web-2/holyagent-web-r1/")
    const baseline = (await plan("2026-12-web-2")).objects.find(
      (object) => object.key === "pages/2026-12-web-2/baseline-web-r1.html",
    )
    expect(
      baseline !== undefined && "text" in baseline.source ? baseline.source.text : "",
    ).not.toContain("/sites/")
  })

  test("upserts the schema, then each round and run by its key", async () => {
    const { statements } = await plan("2026-12-web-2")
    expect(
      statements.slice(0, 2).map((statement) => statement.sql.split(/\s+/).slice(0, 3).join(" ")),
    ).toEqual(["CREATE TABLE IF", "CREATE TABLE IF"])
    const writes = statements.slice(2)
    expect(
      writes.map(
        (statement) =>
          statement.sql.includes("ON CONFLICT(round) DO UPDATE") ||
          statement.sql.includes("ON CONFLICT(round, run_id) DO UPDATE"),
      ),
    ).toEqual([true, true, true])
    expect(writes[0]?.params.slice(0, 2)).toEqual(["2026-12-web-2", "0.5.9"])
    expect(writes[1]?.params.slice(0, 3)).toEqual(["2026-12-web-2", "baseline-web-r1", "baseline"])
    expect(writes[2]?.params.slice(0, 3)).toEqual([
      "2026-12-web-2",
      "holyagent-web-r1",
      "holyagent",
    ])
  })

  test("carries the verdict, the judge's totals, the changes and the reason a round is invalid", async () => {
    const { statements } = await plan()
    const round = (name: string) =>
      statements.find(
        (statement) => statement.sql.includes("INTO rounds") && statement.params[0] === name,
      )?.params
    expect(round("2026-12-web-2")).toEqual([
      "2026-12-web-2",
      "0.5.9",
      "b".repeat(40),
      "2026-12-15T12:00:00Z",
      "2026-12-15T13:00:00Z",
      "baseline",
      "A wins (603 vs 498 of 750).",
      498,
      603,
      750,
      1,
      null,
      JSON.stringify([
        { title: "fix print mode", pr: 329, url: "https://github.com/o/r/pull/329" },
      ]),
    ])
    expect(round("2026-12-web-1")?.slice(5, 13)).toEqual([
      null,
      null,
      null,
      null,
      null,
      0,
      "print mode stopped agents",
      "[]",
    ])
  })

  test("plans the same keys and rows each time, so publishing again overwrites", async () => {
    expect(await plan()).toEqual(await plan())
  })

  test("leaves out a run whose manifest is damaged and says which", async () => {
    const dir = join(out, "2026-12-web-3", "holyagent-web-r1")
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, "manifest.json"), "{}")
    await seedRun(out, "2026-12-web-3", { condition: "baseline" })
    try {
      const planned = await plan("2026-12-web-3")
      expect(planned.skipped).toHaveLength(1)
      expect(planned.skipped[0]).toContain("2026-12-web-3/holyagent-web-r1")
      expect(
        planned.statements.filter((statement) => statement.sql.includes("INTO runs")),
      ).toHaveLength(1)
    } finally {
      await rm(join(out, "2026-12-web-3"), { recursive: true, force: true })
    }
  })

  test("fails for a round with no finished run and for a damaged round file", async () => {
    expect((await Effect.runPromise(Effect.flip(planPublish(out, "nope"))))._tag).toBe(
      "PublishFailed",
    )
    const dir = join(out, "2026-12-web-4")
    await seedRun(out, "2026-12-web-4", { condition: "baseline" })
    await writeFile(join(dir, "round.json"), "{ not json")
    try {
      const error = await Effect.runPromise(Effect.flip(planPublish(out, "2026-12-web-4")))
      expect(error).toMatchObject({ _tag: "PublishFailed" })
      expect(error.message).toContain("round.json")
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })
})

describe("the Worker upload form", () => {
  test("holds the metadata with both bindings and the module with its type", async () => {
    const form = workerForm("export default {}", "bench-bucket", "database-1")
    const metadata = form.get("metadata")
    const module = form.get("worker.mjs")
    expect(metadata).toBeInstanceOf(File)
    expect(module).toBeInstanceOf(File)
    expect((metadata as File).type).toStartWith("application/json")
    expect((module as File).type).toBe("application/javascript+module")
    // The API defaults to 2021-11-02 without a date, so the upload names a current one: a date in
    // the documented form, recent, and not after today.
    expect(COMPATIBILITY_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(COMPATIBILITY_DATE >= "2026-08-04").toBe(true)
    expect(COMPATIBILITY_DATE <= new Date().toISOString().slice(0, 10)).toBe(true)
    expect(JSON.parse(await (metadata as File).text())).toEqual({
      main_module: "worker.mjs",
      compatibility_date: COMPATIBILITY_DATE,
      bindings: [
        { type: "r2_bucket", name: "BUCKET", bucket_name: "bench-bucket" },
        { type: "d1", name: "DB", id: "database-1" },
      ],
    })
    expect(await (module as File).text()).toBe("export default {}")
  })
})

describe("publishing against a fake Cloudflare", () => {
  const fresh = () => fakeCloudflare({ expectedToken: TOKEN, accountId: ACCOUNT })

  test("uploads every object, writes the index, deploys the Worker and returns the workers.dev addresses", async () => {
    const fake = fresh()
    const result = await Effect.runPromise(publish(options(fake, { round: "2026-12-web-2" })))
    const planned = await plan("2026-12-web-2")
    expect([...fake.objects.keys()].toSorted()).toEqual(
      planned.objects.map((object) => object.key).toSorted(),
    )
    expect(
      fake.objects.get("files/2026-12-web-2/holyagent-web-r1/captures/interaction.webm"),
    ).toMatchObject({
      contentType: "video/webm",
    })
    expect(fake.objects.get("pages/2026-12-web-2/holyagent-web-r1.html")?.contentType).toBe(
      "text/html; charset=utf-8",
    )
    expect([...fake.buckets]).toEqual(["bench-bucket"])
    expect([...fake.databases.keys()]).toEqual(["bench-db"])
    expect(fake.db.query("SELECT count(*) AS n FROM runs").get()).toEqual({ n: 2 })
    expect(fake.scripts.get("bench")?.metadata).toMatchObject({
      bindings: [{ bucket_name: "bench-bucket" }, { id: "database-1" }],
    })
    expect(fake.scripts.get("bench")?.module).toContain("fetch")
    expect(result.url).toBe("https://bench.tester.workers.dev")
    expect(result.rounds).toEqual([
      { round: "2026-12-web-2", url: "https://bench.tester.workers.dev/rounds/2026-12-web-2" },
    ])
    expect(result.objects).toBe(planned.objects.length)
  })

  test("publishing again overwrites the same keys and rows and never duplicates", async () => {
    const fake = fresh()
    await Effect.runPromise(publish(options(fake, { round: "2026-12-web-2" })))
    const keys = [...fake.objects.keys()].toSorted()
    const first = fake.requests.length
    await Effect.runPromise(publish(options(fake, { round: "2026-12-web-2" })))
    expect([...fake.objects.keys()].toSorted()).toEqual(keys)
    expect(fake.buckets.size).toBe(1)
    expect(fake.databases.size).toBe(1)
    expect(fake.scripts.size).toBe(1)
    expect(fake.db.query("SELECT count(*) AS n FROM rounds").get()).toEqual({ n: 1 })
    expect(fake.db.query("SELECT count(*) AS n FROM runs").get()).toEqual({ n: 2 })
    const posts = (from: number, to?: number) =>
      fake.requests
        .slice(from, to)
        .filter((request) => request.method !== "GET")
        .map((request) => `${request.method} ${request.path}`)
        .toSorted()
    // The second pass makes the same writes, except the bucket and the database it finds already there.
    expect(posts(first).filter((line) => !line.includes("/d1/database/"))).toEqual(
      posts(0, first).filter(
        (line) =>
          !line.includes("/d1/database/") &&
          !line.endsWith("/r2/buckets") &&
          !line.endsWith("/d1/database"),
      ),
    )
  })

  test("the full history is published with one command and earlier rounds survive a later publish of one round", async () => {
    const fake = fresh()
    await Effect.runPromise(publish(options(fake, { round: "2026-12-web-1" })))
    await Effect.runPromise(publish(options(fake, { round: "2026-12-web-2" })))
    expect(fake.db.query("SELECT count(*) AS n FROM rounds").get()).toEqual({ n: 2 })
    const keys = [...fake.objects.keys()].toSorted()
    await Effect.runPromise(publish(options(fake)))
    expect(fake.db.query("SELECT count(*) AS n FROM rounds").get()).toEqual({ n: 2 })
    expect(fake.db.query("SELECT count(*) AS n FROM runs").get()).toEqual({ n: 4 })
    expect([...fake.objects.keys()].toSorted()).toEqual(keys)
  })

  test("a token Cloudflare rejects fails with the credential's name and changes nothing", async () => {
    const fake = fresh()
    const error = await Effect.runPromise(
      Effect.flip(publish(options(fake, { credentials: credentials("wrong-token") }))),
    )
    expect(error).toMatchObject({ _tag: "CredentialRejected", name: "CLOUDFLARE_API_TOKEN" })
    expect(error.message).not.toContain("wrong-token")
    expect(fake.buckets.size + fake.databases.size + fake.objects.size + fake.scripts.size).toBe(0)
    expect(
      fake.requests.every(
        (request) => request.method === "GET" && request.path.endsWith("/tokens/verify"),
      ),
    ).toBe(true)
  })

  test("nothing reaches Cloudflare when there is nothing to publish", async () => {
    const fake = fresh()
    const error = await Effect.runPromise(Effect.flip(publish(options(fake, { round: "missing" }))))
    expect(error._tag).toBe("PublishFailed")
    expect(fake.requests).toHaveLength(0)
  })

  test("never puts the token into a request body, an address or the report", async () => {
    const fake = fresh()
    const lines: Array<string> = []
    await Effect.runPromise(
      publish(
        options(fake, {
          round: "2026-12-web-2",
          report: (line) => Effect.sync(() => void lines.push(line)),
        }),
      ),
    )
    expect(JSON.stringify(fake.requests)).not.toContain(TOKEN)
    expect(lines.join("\n")).not.toContain(TOKEN)
    expect(lines.join("\n")).not.toContain(ACCOUNT)
    expect(fake.scripts.get("bench")?.module).not.toContain(TOKEN)
  })
})
