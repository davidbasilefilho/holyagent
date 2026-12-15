import { Database } from "bun:sqlite"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import type { FetchLike } from "./cloudflare.ts"
import type { CaptureReport, Condition, Manifest } from "./schema.ts"
import { writeCapture, writeManifest } from "./store.ts"
import { aCapture, aManifest } from "./testing.ts"
import type { D1DatabaseLike, R2BucketLike } from "./worker/worker.ts"

/** Test doubles for Cloudflare's REST API, R2 and D1; not part of any command. */

/** An object the fake R2 holds. */
export interface FakeObject {
  readonly contentType: string
  readonly bytes: Uint8Array
}

/** A request the fake saw, without its headers, so the token is never kept. */
export interface SeenRequest {
  readonly method: string
  readonly path: string
}

/** What the fake Cloudflare account holds after the requests it answered. */
export interface FakeCloudflare {
  readonly fetch: FetchLike
  readonly db: Database
  readonly buckets: Set<string>
  readonly databases: Map<string, string>
  readonly objects: Map<string, FakeObject>
  readonly scripts: Map<string, { readonly metadata: unknown; readonly module: string }>
  readonly requests: Array<SeenRequest>
}

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const ok = (result: unknown) => reply(200, { success: true, errors: [], messages: [], result })

/** The JSON text of a request's body; the client sends JSON as a string. */
const bodyText = (init: RequestInit) => (typeof init.body === "string" ? init.body : "")

const failure = (status: number, code: number, message: string) =>
  reply(status, { success: false, errors: [{ code, message }], messages: [], result: null })

/**
 * A fake of the Cloudflare REST API that keeps buckets, objects, D1 databases (in SQLite) and
 * Worker scripts in memory. It accepts only `expectedToken` and answers the way the real API does
 * for the calls publish makes, so the whole publish runs without the network.
 */
export const fakeCloudflare = (options: {
  readonly expectedToken: string
  readonly accountId: string
}): FakeCloudflare => {
  const state: FakeCloudflare = {
    fetch: () => Promise.reject(new Error("unset")),
    db: new Database(":memory:"),
    buckets: new Set(),
    databases: new Map(),
    objects: new Map(),
    scripts: new Map(),
    requests: [],
  }
  const account = `/accounts/${options.accountId}`
  const handle: FetchLike = async (url, init) => {
    const target = new URL(url)
    const path = target.pathname.replace(/^\/client\/v4/, "")
    const method = init.method ?? "GET"
    state.requests.push({ method, path })
    const headers = new Headers(init.headers)
    if (headers.get("authorization") !== `Bearer ${options.expectedToken}`)
      return failure(401, 1000, "Invalid API Token")
    if (path === "/user/tokens/verify" || path === `${account}/tokens/verify`)
      return ok({ id: "token", status: "active" })
    if (!path.startsWith(account)) return failure(404, 7003, "No route for that URI")
    const rest = path.slice(account.length)

    if (rest === "/r2/buckets" && method === "POST") {
      const { name } = JSON.parse(bodyText(init)) as { name: string }
      state.buckets.add(name)
      return ok({ name })
    }
    const bucket = /^\/r2\/buckets\/([^/]+)$/.exec(rest)
    if (bucket?.[1] !== undefined && method === "GET")
      return state.buckets.has(bucket[1])
        ? ok({ name: bucket[1] })
        : failure(404, 10006, "The specified bucket does not exist.")
    const object = /^\/r2\/buckets\/([^/]+)\/objects\/(.+)$/.exec(rest)
    if (object?.[1] !== undefined && object[2] !== undefined && method === "PUT") {
      if (!state.buckets.has(object[1]))
        return failure(404, 10006, "The specified bucket does not exist.")
      const bytes = await new Response(init.body as BodyInit).bytes()
      state.objects.set(decodeURIComponent(object[2]), {
        contentType: headers.get("content-type") ?? "",
        bytes,
      })
      return ok({})
    }

    if (rest === "/d1/database" && method === "GET") {
      const name = target.searchParams.get("name")
      return ok(
        [...state.databases]
          .filter(([known]) => known === name)
          .map(([known, uuid]) => ({ uuid, name: known })),
      )
    }
    if (rest === "/d1/database" && method === "POST") {
      const { name } = JSON.parse(bodyText(init)) as { name: string }
      const uuid = `database-${state.databases.size + 1}`
      state.databases.set(name, uuid)
      return ok({ uuid, name })
    }
    const query = /^\/d1\/database\/([^/]+)\/query$/.exec(rest)
    if (query !== null && method === "POST") {
      const { sql, params } = JSON.parse(bodyText(init)) as {
        sql: string
        params: Array<string | number | null>
      }
      state.db.prepare(sql).run(...params)
      return ok([{ success: true, results: [], meta: {} }])
    }

    const script = /^\/workers\/scripts\/([^/]+)$/.exec(rest)
    if (script?.[1] !== undefined && method === "PUT" && init.body instanceof FormData) {
      const metadata = init.body.get("metadata")
      const module = init.body.get("worker.mjs")
      state.scripts.set(script[1], {
        metadata:
          typeof metadata === "string" || metadata === null
            ? metadata
            : JSON.parse(await metadata.text()),
        module:
          typeof module === "string" || module === null ? (module ?? "") : await module.text(),
      })
      return ok({ id: script[1] })
    }
    if (/^\/workers\/scripts\/[^/]+\/subdomain$/.exec(rest) !== null && method === "POST")
      return ok({ enabled: true })
    if (rest === "/workers/subdomain" && method === "GET") return ok({ subdomain: "tester" })
    return failure(404, 7003, `No route for ${method} ${rest}`)
  }
  return { ...state, fetch: handle }
}

/** A D1 binding over a SQLite database, with the same `prepare`, `bind` and `all` the Worker uses. */
export const d1From = (db: Database): D1DatabaseLike => ({
  prepare: (sql) => {
    let values: Array<string | number | null> = []
    const statement = {
      bind: (...next: ReadonlyArray<string | number | null>) => {
        values = [...next]
        return statement
      },
      all: () =>
        Promise.resolve({
          results: db.prepare(sql).all(...values) as Array<Record<string, unknown>>,
        }),
    }
    return statement
  },
})

/** An R2 binding over a map of objects. */
export const bucketFrom = (objects: ReadonlyMap<string, FakeObject>): R2BucketLike => ({
  get: (key) => {
    const found = objects.get(key)
    return Promise.resolve(
      found === undefined
        ? null
        : {
            body: new Response(new Uint8Array(found.bytes)).body as ReadableStream,
            size: found.bytes.length,
          },
    )
  },
})

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** What a stored run is made of in a test. */
export interface SeededRun {
  readonly condition: Condition
  readonly version?: string
  readonly commit?: string
  readonly startedAt?: string
  readonly endedAt?: string
  readonly turns?: number
  readonly costUsd?: number | null
  /** The status of all six gates, or undefined for a run capture did not run for. */
  readonly gates?: "pass" | "fail"
  /** Writes `site/index.html`, a script and a vision page. */
  readonly site?: boolean
  readonly repeat?: number
}

/** Stores a finished run under `<out>/<round>/<condition>-web-r<repeat>`, as a round leaves it. */
export const seedRun = async (out: string, round: string, run: SeededRun) => {
  const repeat = run.repeat ?? 1
  const runId = `${run.condition}-web-r${repeat}`
  const base = aManifest(run.condition)
  const manifest: Manifest = {
    ...base,
    round,
    runId,
    cell: {
      ...base.cell,
      repeat,
      holyagent:
        run.condition === "holyagent"
          ? { version: run.version ?? "0.5.0", commit: run.commit ?? "a".repeat(40) }
          : "none",
    },
    startedAt: run.startedAt ?? "2026-12-14T10:00:00Z",
    endedAt: run.endedAt ?? "2026-12-14T10:20:00Z",
    turns: run.turns ?? 42,
    costUsd: run.costUsd === undefined ? 1.5 : run.costUsd,
  }
  const dir = join(out, round, runId)
  await Effect.runPromise(writeManifest(dir, manifest))
  if (run.gates !== undefined) {
    const report: CaptureReport = aCapture(runId, run.gates)
    await Effect.runPromise(writeCapture(dir, report))
    await mkdir(join(dir, "captures"), { recursive: true })
    for (const shot of report.screenshots) await writeFile(join(dir, shot.file), PNG)
    await writeFile(join(dir, "captures", "interaction.webm"), "video")
  }
  if (run.site === true) {
    await mkdir(join(dir, "site", "_next", "static"), { recursive: true })
    await mkdir(join(dir, "site", "vision", "1"), { recursive: true })
    await writeFile(join(dir, "site", "index.html"), "<html>home</html>")
    await writeFile(join(dir, "site", "_next", "static", "app.js"), "console.log(1)")
    await writeFile(join(dir, "site", "vision", "1", "index.html"), "<html>vision 1</html>")
  }
  return dir
}

/** A judge report in the shape the real ones have, with A=baseline and B=holyagent. */
export const aJudgeReport = (options: {
  readonly a: number
  readonly b: number
  readonly verdict: "A" | "B"
}) => `Blinding: A=baseline (Anthropic frontend-design skill), B=holyagent

result: Verdict ${options.verdict}. Build A scored ${options.a} of 750.
judge-report: ${options.verdict} wins (${options.a} vs ${options.b} of 750).

=== FULL REPORT ===

A1 (total ${options.a - 100})
- design system 9: consistent.
A2 (total 100)
B1 (total ${options.b})
`
