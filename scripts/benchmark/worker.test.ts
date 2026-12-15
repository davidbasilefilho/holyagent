import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect, Redacted } from "effect"

import { bundleWorker, publish } from "./publish.ts"
import { aJudgeReport, bucketFrom, d1From, fakeCloudflare, seedRun } from "./testing-cloudflare.ts"
import { contentTypeFor, handle, type WorkerEnv } from "./worker/worker.ts"

const ACCOUNT = "0123456789abcdef0123456789abcdef"
const TOKEN = "secret-token-value-1234567890"

let out = ""
let env: WorkerEnv

const get = (path: string, init: RequestInit = {}) =>
  handle(new Request(`https://bench.test${path}`, init), env)

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), "benchmark-worker-"))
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
    gates: "pass",
  })
  await writeFile(
    join(out, "2026-12-web-1", "round.json"),
    JSON.stringify({ invalid: "print mode stopped agents" }),
  )
  await seedRun(out, "2026-12-web-2", {
    condition: "holyagent",
    version: "0.5.9",
    startedAt: "2026-12-15T12:00:00Z",
    endedAt: "2026-12-15T12:30:00Z",
    gates: "pass",
    site: true,
    turns: 30,
  })
  await seedRun(out, "2026-12-web-2", {
    condition: "baseline",
    startedAt: "2026-12-15T12:30:00Z",
    endedAt: "2026-12-15T13:00:00Z",
    gates: "fail",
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
  const fake = fakeCloudflare({ expectedToken: TOKEN, accountId: ACCOUNT })
  await Effect.runPromise(
    publish({
      out,
      round: undefined,
      credentials: { token: Redacted.make(TOKEN), accountId: ACCOUNT },
      script: "bench",
      bucket: "bench-bucket",
      database: "bench-db",
      fetch: fake.fetch,
      sleep: () => Effect.void,
      report: () => Effect.void,
    }),
  )
  env = { BUCKET: bucketFrom(fake.objects), DB: d1From(fake.db) }
})

afterAll(async () => {
  await rm(out, { recursive: true, force: true })
})

describe("the pages from D1", () => {
  test("the home page lists the rounds in order with version, commit, verdict and the invalid mark", async () => {
    const response = await get("/")
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8")
    const html = await response.text()
    expect(html.indexOf("2026-12-web-1")).toBeLessThan(html.indexOf("2026-12-web-2"))
    expect(html).toContain("0.5.9 @ aaaaaaaaa")
    expect(html).toContain("print mode stopped agents")
    expect(html).toContain("<strong>baseline</strong>")
    expect(html).toContain("80.4%")
  })

  test("the comparison page follows the metrics over the rounds and leaves the invalid round out", async () => {
    const html = await (await get("/compare")).text()
    expect(html).toContain("Gates passed")
    expect(html).toContain("print mode stopped agents")
    expect(html).toContain("Count invalid rounds in the changes")
    expect(await (await get("/compare?invalid=1")).text()).toContain("Leave invalid rounds out")
  })

  test("a round page shows its changes, runs and judge report link; an unknown round is a 404 page", async () => {
    const html = await (await get("/rounds/2026-12-web-2")).text()
    expect(html).toContain("#329 fix print mode")
    expect(html).toContain("/rounds/2026-12-web-2/holyagent-web-r1")
    expect(html).toContain("/files/2026-12-web-2/judge/report.md")
    const missing = await get("/rounds/nope")
    expect(missing.status).toBe(404)
    expect(missing.headers.get("content-type")).toBe("text/html; charset=utf-8")
  })
})

describe("the files from R2", () => {
  test("serves a run page, a screenshot, the video and the judge report with their content types", async () => {
    const page = await get("/rounds/2026-12-web-2/holyagent-web-r1")
    expect(page.status).toBe(200)
    expect(page.headers.get("content-type")).toBe("text/html; charset=utf-8")
    expect(await page.text()).toContain("Gates")
    const shot = await get("/files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png")
    expect(shot.headers.get("content-type")).toBe("image/png")
    expect(shot.headers.get("x-content-type-options")).toBe("nosniff")
    expect((await shot.bytes())[1]).toBe(0x50)
    const video = await get("/files/2026-12-web-2/holyagent-web-r1/captures/interaction.webm")
    expect(video.headers.get("content-type")).toBe("video/webm")
    const report = await get("/files/2026-12-web-2/judge/report.md")
    expect(report.headers.get("content-type")).toBe("text/plain; charset=utf-8")
    expect(await report.text()).toContain("Blinding: A=baseline")
  })

  test("answers a HEAD request like a GET", async () => {
    const response = await get("/files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png", {
      method: "HEAD",
    })
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("image/png")
  })

  test("maps extensions to content types", () => {
    expect(contentTypeFor("a.webp")).toBe("image/webp")
    expect(contentTypeFor("a.svg")).toBe("image/svg+xml")
    expect(contentTypeFor("a.woff2")).toBe("font/woff2")
    expect(contentTypeFor("a.css")).toBe("text/css; charset=utf-8")
    expect(contentTypeFor("index.txt", true)).toBe("text/x-component")
    expect(contentTypeFor("index.txt")).toBe("text/plain; charset=utf-8")
    expect(contentTypeFor("noextension")).toBe("application/octet-stream")
  })
})

describe("read only", () => {
  test("every method but GET and HEAD gets 405 and writes nothing", async () => {
    for (const method of ["POST", "PUT", "DELETE", "PATCH", "OPTIONS"]) {
      for (const path of [
        "/",
        "/rounds/2026-12-web-2",
        "/files/2026-12-web-2/holyagent-web-r1/captures/vision-1-375.png",
        "/anything",
      ]) {
        const response = await get(path, { method, ...(method === "OPTIONS" ? {} : { body: "x" }) })
        expect(response.status).toBe(405)
        expect(response.headers.get("allow")).toBe("GET, HEAD")
      }
    }
  })

  test("the Worker's source has no write call to the bucket or the database", async () => {
    const source = await Bun.file(join(import.meta.dir, "worker", "worker.ts")).text()
    const results = await Bun.file(join(import.meta.dir, "results.ts")).text()
    expect(source).not.toMatch(/\.(put|delete|run|batch|createMultipartUpload)\(|DB\.exec/)
    expect(results).not.toMatch(/\.prepare\(/)
  })
})

describe("what nothing answers", () => {
  test("unsafe or unknown paths are 404 pages", async () => {
    for (const path of [
      "/files/2026-12-web-2/holyagent-web-r1/captures/..%2Fmanifest.json",
      "/files/2026-12-web-2/holyagent-web-r1/logs/build.log",
      "/files/2026-12-web-2/holyagent-web-r1/captures/missing.png",
      "/files/2026-12-web-2/judge/other.md",
      "/rounds/%2e%2e/x",
      "/rounds/2026-12-web-2/missing-run",
      "/rounds/2026-12-web-2/holyagent-web-r1/extra",
      "/sites/2026-12-web-2/holyagent-web-r1/..%2F..%2Fsecret",
      "/nothing/here",
      "/%E0%A4%A",
    ]) {
      const response = await get(path)
      expect(response.status, path).toBe(404)
    }
  })
})

describe("a run's built site", () => {
  test("opens at its address and sets the cookie that resolves its absolute paths", async () => {
    const home = await get("/sites/2026-12-web-2/holyagent-web-r1/")
    expect(home.status).toBe(200)
    expect(await home.text()).toBe("<html>home</html>")
    const cookie = home.headers.get("set-cookie") ?? ""
    expect(cookie).toContain("site=2026-12-web-2~holyagent-web-r1")
    expect(cookie).toContain("HttpOnly")
    const asset = await get("/_next/static/app.js", {
      headers: { cookie: "site=2026-12-web-2~holyagent-web-r1" },
    })
    expect(asset.status).toBe(200)
    expect(asset.headers.get("content-type")).toBe("text/javascript; charset=utf-8")
    const vision = await get("/vision/1/", {
      headers: { cookie: "site=2026-12-web-2~holyagent-web-r1" },
    })
    expect(await vision.text()).toBe("<html>vision 1</html>")
    const noSlash = await get("/vision/1", {
      headers: { cookie: "site=2026-12-web-2~holyagent-web-r1" },
    })
    expect(await noSlash.text()).toBe("<html>vision 1</html>")
  })

  test("serves a page of the site by its own address without the cookie", async () => {
    expect(await (await get("/sites/2026-12-web-2/holyagent-web-r1/vision/1/")).text()).toBe(
      "<html>vision 1</html>",
    )
  })

  test("without the cookie the site's absolute paths belong to nobody", async () => {
    expect((await get("/_next/static/app.js")).status).toBe(404)
    expect((await get("/vision/1/")).status).toBe(404)
  })

  test("the cookie never replaces a route of the Worker or reaches another run's files", async () => {
    const cookie = { headers: { cookie: "site=2026-12-web-2~holyagent-web-r1" } }
    expect(await (await get("/", cookie)).text()).toContain("Benchmark rounds")
    expect((await get("/_next/static/other.js", cookie)).status).toBe(404)
    expect(
      (
        await get("/_next/static/app.js", {
          headers: { cookie: "site=2026-12-web-2~baseline-web-r1" },
        })
      ).status,
    ).toBe(404)
  })
})

describe("the bundled Worker", () => {
  test("is one module with no Node import that answers requests when loaded", async () => {
    const bundle = await Effect.runPromise(bundleWorker())
    expect(bundle).not.toMatch(/from\s*["']node:/)
    expect(bundle).not.toContain("effect")
    const file = join(out, "bundled.mjs")
    await writeFile(file, bundle)
    const loaded = (await import(file)) as {
      default: { fetch: (request: Request, env: WorkerEnv) => Promise<Response> }
    }
    const response = await loaded.default.fetch(new Request("https://bench.test/"), env)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("Benchmark rounds")
    expect(
      (await loaded.default.fetch(new Request("https://bench.test/", { method: "POST" }), env))
        .status,
    ).toBe(405)
  })
})
