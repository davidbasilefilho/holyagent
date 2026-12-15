import { readdir } from "node:fs/promises"
import { join, relative, sep } from "node:path"

import { Console, Effect } from "effect"

import {
  type Cloudflare,
  type Credentials,
  enableWorkersDev,
  ensureBucket,
  ensureDatabase,
  type FetchLike,
  makeCloudflare,
  putObject,
  queryDatabase,
  uploadWorker,
  verifyToken,
  workersSubdomain,
} from "./cloudflare.ts"
import { BenchmarkFile, PublishFailed } from "./errors.ts"
import {
  type Change,
  INDEX_SCHEMA,
  roundParams,
  type RoundRow,
  runParams,
  type RunRow,
  type SqlParam,
  UPSERT_ROUND,
  UPSERT_RUN,
} from "./results.ts"
import { parseJudgeReport, readJudgeReport, readRoundFile } from "./round-files.ts"
import { GATES, type Manifest } from "./schema.ts"
import { listRuns, type StoredRun } from "./store.ts"
import { cellLabel, renderRun } from "./viewer.ts"
import {
  BUCKET_BINDING,
  captureKey,
  contentTypeFor,
  DATABASE_BINDING,
  judgeKey,
  pageKey,
  siteKey,
} from "./worker/worker.ts"

/** The folder of a run that holds screenshots and the video. */
const CAPTURES = "captures"

/** The folder of an exported run that holds the built static site. */
export const SITE_DIR = "site"

/** The Worker module's file name inside the upload. */
export const WORKER_FILE = "worker.mjs"

/**
 * The Worker's compatibility date. Cloudflare's documentation says to set the current date when
 * uploading through the API (the default is 2021-11-02, before any flag took effect) and to move it
 * forward now and then. This one is the day the Worker was written; the Worker uses only Fetch, URL
 * and the R2 and D1 bindings, and no Node.js API, so no later flag changes it.
 */
export const COMPATIBILITY_DATE = "2026-12-15"

/** The name the Worker, the R2 bucket and the D1 database get when no flag names them. */
export const DEFAULT_NAME = "designbench"

/** One SQL statement of the plan. */
export interface PlannedStatement {
  readonly sql: string
  readonly params: ReadonlyArray<SqlParam>
}

/** One R2 object of the plan: where its bytes come from and the type it is stored with. */
export interface PlannedObject {
  readonly key: string
  readonly contentType: string
  /** A file read when the object is uploaded, or the text itself. */
  readonly source: { readonly path: string } | { readonly text: string }
}

/**
 * Everything publish will send, decided before the first request: the index statements and the R2
 * objects. Publishing the same folders again plans the same keys and the same rows, which is why a
 * second publish overwrites and never duplicates.
 */
export interface PublishPlan {
  readonly rounds: ReadonlyArray<string>
  readonly statements: ReadonlyArray<PlannedStatement>
  readonly objects: ReadonlyArray<PlannedObject>
  /** Run folders left out because their manifest does not decode, with the reason. */
  readonly skipped: ReadonlyArray<string>
}

const filesUnder = (directory: string) =>
  Effect.tryPromise({
    try: async () =>
      (await readdir(directory, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) =>
          relative(directory, join(entry.parentPath, entry.name)).split(sep).join("/"),
        )
        .toSorted((left, right) => left.localeCompare(right)),
    catch: (cause) =>
      cause instanceof Error && "code" in cause && cause.code === "ENOENT"
        ? undefined
        : new BenchmarkFile({ path: directory, cause }),
  }).pipe(
    Effect.catch((error) =>
      error === undefined ? Effect.succeed([] as Array<string>) : Effect.fail(error),
    ),
  )

const gatesPassed = (run: StoredRun) =>
  run.capture === undefined
    ? null
    : GATES.filter((gate) => run.capture?.gates[gate].status === "pass").length

const runRow = (run: StoredRun & { manifest: Manifest }): RunRow => ({
  round: run.round,
  runId: run.runId,
  condition: run.manifest.condition,
  cell: cellLabel(run.manifest.cell),
  model: run.manifest.cell.model,
  effort: run.manifest.cell.effort,
  exitStatus: run.manifest.exit.status,
  turns: run.manifest.turns,
  costUsd: run.manifest.costUsd,
  durationS: Math.round(
    (Date.parse(run.manifest.endedAt) - Date.parse(run.manifest.startedAt)) / 1000,
  ),
  gatesPassed: gatesPassed(run),
  gatesTotal: GATES.length,
  startedAt: run.manifest.startedAt,
  endedAt: run.manifest.endedAt,
})

const earliest = (values: ReadonlyArray<string>) =>
  values.toSorted((left, right) => left.localeCompare(right))[0] ?? ""
const latest = (values: ReadonlyArray<string>) =>
  values.toSorted((left, right) => right.localeCompare(left))[0] ?? ""

const hasManifest = (run: StoredRun): run is StoredRun & { manifest: Manifest } =>
  "cell" in run.manifest

/**
 * Reads the stored runs and the round files under `out` and plans the publish: for each round a row
 * with its HolyAgent version, dates, judge scores and verdict, changes and any reason it does not
 * count; for each run a row, its page and its captures; and, when the run has one, its built site.
 * `round` limits the plan to one round; without it every round under `out` is planned, so earlier
 * rounds are published again with the new one.
 */
export const planPublish = (out: string, round: string | undefined) =>
  Effect.gen(function* () {
    const all = (yield* listRuns(out)).filter((run) => round === undefined || run.round === round)
    const names = [...new Set(all.map((run) => run.round))].toSorted((left, right) =>
      left.localeCompare(right),
    )
    const skipped = all
      .filter((run) => !hasManifest(run))
      .map(
        (run) =>
          `${run.round}/${run.runId}: ${"message" in run.manifest ? run.manifest.message : ""}`,
      )
    const statements: Array<PlannedStatement> = INDEX_SCHEMA.map((sql) => ({ sql, params: [] }))
    const rows: Array<PlannedStatement> = []
    const objects: Array<PlannedObject> = []
    const published: Array<string> = []

    for (const name of names) {
      const runs = all.filter((run) => run.round === name).filter(hasManifest)
      if (runs.length === 0) continue
      published.push(name)
      const roundDir = join(out, name)
      const file = yield* readRoundFile(roundDir).pipe(
        Effect.mapError((error) => new PublishFailed({ detail: error.message })),
      )
      const report = yield* readJudgeReport(roundDir)
      const judge = report === undefined ? undefined : parseJudgeReport(report)
      const holyagent = runs.find((run) => run.manifest.cell.holyagent !== "none")?.manifest.cell
        .holyagent
      const row: RoundRow = {
        round: name,
        version: holyagent === undefined || holyagent === "none" ? null : holyagent.version,
        commitSha: holyagent === undefined || holyagent === "none" ? null : holyagent.commit,
        startedAt: earliest(runs.map((run) => run.manifest.startedAt)),
        endedAt: latest(runs.map((run) => run.manifest.endedAt)),
        verdict: judge?.verdict ?? null,
        verdictNote: judge?.summary ?? null,
        judgeHolyagent: judge?.holyagent ?? null,
        judgeBaseline: judge?.baseline ?? null,
        judgeMax: judge?.max ?? null,
        hasJudge: report !== undefined,
        invalid: file?.invalid ?? null,
        changes: (file?.changes ?? []).map((change): Change => ({
          title: change.title,
          ...(change.pr === undefined ? {} : { pr: change.pr }),
          ...(change.url === undefined ? {} : { url: change.url }),
        })),
      }
      rows.push({ sql: UPSERT_ROUND, params: roundParams(row) })
      if (report !== undefined)
        objects.push({
          key: judgeKey(name),
          contentType: contentTypeFor("report.md"),
          source: { text: report },
        })

      for (const run of runs.toSorted((left, right) => left.runId.localeCompare(right.runId))) {
        rows.push({ sql: UPSERT_RUN, params: runParams(runRow(run)) })
        const siteFiles = yield* filesUnder(join(run.dir, SITE_DIR))
        objects.push({
          key: pageKey(run.round, run.runId),
          contentType: contentTypeFor("page.html"),
          source: { text: renderRun(run, { site: siteFiles.includes("index.html") }) },
        })
        for (const captureName of yield* filesUnder(join(run.dir, CAPTURES)))
          objects.push({
            key: captureKey(run.round, run.runId, captureName),
            contentType: contentTypeFor(captureName),
            source: { path: join(run.dir, CAPTURES, captureName) },
          })
        for (const path of siteFiles)
          objects.push({
            key: siteKey(run.round, run.runId, path),
            contentType: contentTypeFor(path, true),
            source: { path: join(run.dir, SITE_DIR, path) },
          })
      }
    }
    if (published.length === 0)
      return yield* new PublishFailed({
        detail:
          round === undefined
            ? `no finished run under ${out}: run a round and export it first`
            : `round ${round} has no finished run under ${out}`,
      })
    return {
      rounds: published,
      statements: [...statements, ...rows],
      objects,
      skipped,
    } satisfies PublishPlan
  })

const WORKER_ENTRY = join(import.meta.dir, "worker", "worker.ts")

/** Bundles the Worker module into the single ES module Cloudflare takes. */
export const bundleWorker = () =>
  Effect.gen(function* () {
    const result = yield* Effect.tryPromise({
      try: () =>
        Bun.build({ entrypoints: [WORKER_ENTRY], target: "browser", format: "esm", minify: false }),
      catch: (cause) =>
        new PublishFailed({ detail: `the Worker did not bundle: ${String(cause)}` }),
    })
    const output = result.outputs[0]
    if (!result.success || output === undefined)
      return yield* new PublishFailed({
        detail: `the Worker did not bundle: ${result.logs.map((log) => log.message).join("; ")}`,
      })
    return yield* Effect.tryPromise({
      try: () => output.text(),
      catch: (cause) =>
        new PublishFailed({ detail: `the Worker did not bundle: ${String(cause)}` }),
    })
  })

/**
 * The upload form of the Worker script: a `metadata` part that names the module and binds the R2
 * bucket and the D1 database, and the module itself.
 */
export const workerForm = (bundle: string, bucket: string, databaseId: string) => {
  const metadata = {
    main_module: WORKER_FILE,
    compatibility_date: COMPATIBILITY_DATE,
    bindings: [
      { type: "r2_bucket", name: BUCKET_BINDING, bucket_name: bucket },
      { type: "d1", name: DATABASE_BINDING, id: databaseId },
    ],
  }
  const form = new FormData()
  form.append(
    "metadata",
    new File([JSON.stringify(metadata)], "metadata.json", { type: "application/json" }),
  )
  form.append(
    WORKER_FILE,
    new File([bundle], WORKER_FILE, { type: "application/javascript+module" }),
  )
  return form
}

/** What a publish needs besides the folders it reads. */
export interface PublishOptions {
  /** The folder of rounds: `<out>/<round>/<run>`. */
  readonly out: string
  /** One round to publish; every round under `out` when undefined. */
  readonly round: string | undefined
  readonly credentials: Credentials
  /** The Worker script, the R2 bucket and the D1 database. */
  readonly script: string
  readonly bucket: string
  readonly database: string
  readonly fetch: FetchLike
  /** Waits between tries of a throttled request; defaults to a real wait. */
  readonly sleep?: (milliseconds: number) => Effect.Effect<void>
  /** Receives one line per phase; defaults to the console. */
  readonly report?: (line: string) => Effect.Effect<void>
}

/** Where the published rounds are. */
export interface PublishResult {
  /** The Worker's address, `https://<script>.<subdomain>.workers.dev`. */
  readonly url: string
  /** The address of each published round. */
  readonly rounds: ReadonlyArray<{ readonly round: string; readonly url: string }>
  readonly objects: number
  readonly statements: number
  readonly skipped: ReadonlyArray<string>
}

const body = (source: PlannedObject["source"]) =>
  "text" in source ? source.text : Bun.file(source.path)

/**
 * Publishes the rounds: plans everything locally, bundles the Worker, checks the token with a
 * read-only request, then makes the bucket and database if they are missing, writes the index,
 * uploads every object, deploys the Worker and makes it answer on workers.dev. Anything that fails
 * before the token is accepted leaves Cloudflare unchanged. Every step overwrites by key, so
 * running it again, for one round or all of them, changes nothing but what changed on disk.
 */
export const publish = (options: PublishOptions) =>
  Effect.gen(function* () {
    const report = options.report ?? ((line: string) => Console.log(line))
    const plan = yield* planPublish(options.out, options.round)
    const bundle = yield* bundleWorker()
    const client: Cloudflare = makeCloudflare({
      credentials: options.credentials,
      fetch: options.fetch,
      ...(options.sleep === undefined ? {} : { sleep: options.sleep }),
    })
    yield* verifyToken(client)

    yield* ensureBucket(client, options.bucket)
    const databaseId = yield* ensureDatabase(client, options.database)
    yield* report(`index: ${plan.statements.length} statements for ${plan.rounds.length} round(s)`)
    for (const statement of plan.statements)
      yield* queryDatabase(client, databaseId, statement.sql, statement.params)
    yield* report(`objects: uploading ${plan.objects.length}`)
    yield* Effect.forEach(
      plan.objects,
      (object) =>
        putObject(client, options.bucket, object.key, body(object.source), object.contentType),
      { concurrency: 4, discard: true },
    )
    yield* uploadWorker(client, options.script, workerForm(bundle, options.bucket, databaseId))
    yield* enableWorkersDev(client, options.script)
    const subdomain = yield* workersSubdomain(client)
    const url = `https://${options.script}.${subdomain}.workers.dev`
    return {
      url,
      rounds: plan.rounds.map((round) => ({
        round,
        url: `${url}/rounds/${encodeURIComponent(round)}`,
      })),
      objects: plan.objects.length,
      statements: plan.statements.length,
      skipped: plan.skipped,
    } satisfies PublishResult
  })
