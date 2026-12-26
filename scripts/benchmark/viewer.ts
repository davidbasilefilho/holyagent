import { join } from "node:path"

import { Effect } from "effect"

import { BenchmarkUsage } from "./errors.ts"
import {
  type CaptureReport,
  captureType,
  type Cell,
  gateResults,
  type Manifest,
  screenshotsOf,
  sizeLabel,
  VISION_COUNT,
} from "./schema.ts"
import { listRuns, type StoredRun } from "./store.ts"
import type { TypeGate } from "./types/contract.ts"
import { typeSpec } from "./types/registry.ts"

const ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
}

/** Escapes text for HTML. Every value a manifest or capture holds goes through it. */
export const esc = (value: string | number) =>
  String(value).replace(/[&<>"']/g, (c) => ESCAPES[c] ?? c)

const STYLE = `
body{font:14px/1.45 system-ui,sans-serif;margin:0;padding:1.5rem;color:#1b1f23;background:#fafafa}
h1{font-size:1.3rem;margin:0 0 1rem}h2{font-size:1.05rem;margin:1.5rem 0 .5rem}h3{font-size:.95rem;margin:1rem 0 .4rem}
table{border-collapse:collapse;width:100%;background:#fff}th,td{border:1px solid #d0d7de;padding:.35rem .6rem;text-align:left;vertical-align:top}
th{background:#f0f2f4;font-weight:600}a{color:#0550ae}code{background:#eef0f2;padding:0 .25rem}
.pass{color:#116329;font-weight:600}.fail{color:#a40e26;font-weight:600}.skipped{color:#6e7781}
.cell{margin:.25rem 0 .75rem;color:#57606a}.cols{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
.shots{display:grid;grid-template-columns:repeat(3,1fr);gap:.4rem}.shots figure{margin:0}
.shots img{width:100%;border:1px solid #d0d7de;background:#fff}figcaption{font-size:.8rem;color:#57606a}
video{width:100%;background:#000}pre{white-space:pre-wrap;margin:.2rem 0;font-size:.8rem}
form{margin:1rem 0;display:flex;gap:.5rem;align-items:center;flex-wrap:wrap}
`

const page = (title: string, body: string) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>`

/** The id a run goes by in links: `<round>/<runId>`. */
export const runKey = (run: StoredRun) => `${run.round}/${run.runId}`

const holyagentLabel = (holyagent: Cell["holyagent"]) =>
  holyagent === "none" ? "none" : `${holyagent.version} @ ${holyagent.commit.slice(0, 9)}`

/** The text that names a cell, so runs of one cell sit together. */
export const cellLabel = (cell: Cell) =>
  [
    `${cell.type}`,
    `HolyAgent ${holyagentLabel(cell.holyagent)}`,
    `${cell.harness.name} ${cell.harness.version}`,
    `${cell.model}, ${cell.effort}`,
    `prompt ${cell.promptVersion}`,
    ...(cell.briefsVersion === undefined ? [] : [`briefs ${cell.briefsVersion}`]),
    `starter ${cell.starterVersion}`,
  ].join(" | ")

const duration = (manifest: Manifest) => {
  const seconds = Math.round((Date.parse(manifest.endedAt) - Date.parse(manifest.startedAt)) / 1000)
  return seconds >= 60 ? `${Math.floor(seconds / 60)} min ${seconds % 60} s` : `${seconds} s`
}

const gateCell = (capture: CaptureReport | undefined, gate: TypeGate) => {
  if (capture === undefined) return `<span class="skipped">not captured</span>`
  const result = gateResults(capture)[gate.id]
  if (result === undefined) return `<span class="skipped">not recorded</span>`
  return `<span class="${result.status}" title="${esc(result.summary)}">${result.status}</span>`
}

/** The gates a capture of its type holds, in the order its spec shows them. */
const gatesOf = (capture: CaptureReport) => typeSpec(captureType(capture)).gates

const gateSummary = (capture: CaptureReport | undefined) => {
  if (capture === undefined) return `<span class="skipped">not captured</span>`
  const gates = gatesOf(capture)
  const results = gateResults(capture)
  const passed = gates.filter((gate) => results[gate.id]?.status === "pass").length
  const cls = passed === gates.length ? "pass" : "fail"
  return `<span class="${cls}">${passed}/${gates.length} gates</span>`
}

/** The page that lists every run, grouped by cell, with a form that picks two to compare. */
export const renderIndex = (runs: ReadonlyArray<StoredRun>) => {
  const groups = new Map<string, Array<StoredRun & { manifest: Manifest }>>()
  const damaged: Array<StoredRun> = []
  for (const run of runs) {
    if ("cell" in run.manifest) {
      const label = cellLabel(run.manifest.cell)
      groups.set(label, [...(groups.get(label) ?? []), { ...run, manifest: run.manifest }])
    } else damaged.push(run)
  }
  const options = runs
    .map((run) => `<option value="${esc(runKey(run))}">${esc(runKey(run))}</option>`)
    .join("")
  const sections = [...groups.entries()]
    .toSorted(([left], [right]) => left.localeCompare(right))
    .map(([label, members]) => {
      const rows = members
        .toSorted((left, right) => runKey(left).localeCompare(runKey(right)))
        .map(
          (run) => `<tr>
<td><a href="/compare?a=${encodeURIComponent(runKey(run))}&amp;b=${encodeURIComponent(runKey(run))}">${esc(runKey(run))}</a></td>
<td>${esc(run.manifest.condition)}</td><td>${run.manifest.cell.repeat}</td>
<td>${esc(run.manifest.exit.status)}</td><td>${run.manifest.turns}</td>
<td>${run.manifest.costUsd === null ? "n/a" : `$${run.manifest.costUsd.toFixed(2)}`}</td>
<td>${duration(run.manifest)}</td><td>${gateSummary(run.capture)}</td></tr>`,
        )
        .join("")
      return `<h2>${esc(label)}</h2><table><tr><th>Run</th><th>Condition</th><th>Repeat</th><th>Exit</th><th>Turns</th><th>Cost</th><th>Time</th><th>Gates</th></tr>${rows}</table>`
    })
    .join("")
  const problems = damaged
    .map(
      (run) =>
        `<li><code>${esc(runKey(run))}</code>: ${esc("message" in run.manifest ? run.manifest.message : "")}</li>`,
    )
    .join("")
  return page(
    "Benchmark runs",
    `<h1>Benchmark runs</h1>
${runs.length === 0 ? "<p>No finished runs yet.</p>" : ""}
<form action="/compare" method="get"><label>A <select name="a">${options}</select></label><label>B <select name="b">${options}</select></label><button type="submit">Compare</button></form>
${sections}${problems === "" ? "" : `<h2>Unreadable manifests</h2><ul>${problems}</ul>`}`,
  )
}

const fileUrl = (run: StoredRun, file: string) =>
  `/files/${encodeURIComponent(run.round)}/${encodeURIComponent(run.runId)}/${file
    .split("/")
    .map(encodeURIComponent)
    .join("/")}`

const facts = (manifest: Manifest) => {
  const tokens = manifest.tokens
  const rows: ReadonlyArray<readonly [string, string]> = [
    ["Condition", manifest.condition],
    ["HolyAgent", holyagentLabel(manifest.cell.holyagent)],
    ["Harness", `${manifest.cell.harness.name} ${manifest.cell.harness.version}`],
    ["Model, effort", `${manifest.cell.model}, ${manifest.cell.effort}`],
    ["Prompt, starter", `${manifest.cell.promptVersion}, ${manifest.cell.starterVersion}`],
    ...(manifest.cell.briefsVersion === undefined
      ? []
      : [["Vision briefs", manifest.cell.briefsVersion] as const]),
    ["Repeat", String(manifest.cell.repeat)],
    [
      "Exit",
      `${manifest.exit.status}${manifest.exit.detail === undefined ? "" : `: ${manifest.exit.detail}`}`,
    ],
    ["Time", duration(manifest)],
    ["Turns", String(manifest.turns)],
    [
      "Tokens",
      `${tokens.input} in, ${tokens.output} out, ${tokens.cacheCreation} cache write, ${tokens.cacheRead} cache read`,
    ],
    ["Cost", manifest.costUsd === null ? "not reported" : `$${manifest.costUsd.toFixed(2)}`],
    ["Tries", String(manifest.attempts.length)],
    ...(manifest.reusedFrom === undefined
      ? []
      : [["Reused from", `${manifest.reusedFrom.round}/${manifest.reusedFrom.runId}`] as const]),
  ]
  return `<table>${rows.map(([name, value]) => `<tr><th>${esc(name)}</th><td>${esc(value)}</td></tr>`).join("")}</table>`
}

const findings = (capture: CaptureReport | undefined, gate: TypeGate) => {
  const found = capture === undefined ? [] : (gateResults(capture)[gate.id]?.findings ?? [])
  return found.length === 0 ? "" : `<pre>${esc(found.join("\n"))}</pre>`
}

const shots = (
  run: StoredRun & { manifest: Manifest },
  capture: CaptureReport | undefined,
  vision: number,
) =>
  `<div class="shots">${typeSpec(run.manifest.cell.type)
    .sizes.map((size) => {
      const label = sizeLabel(size)
      const shot =
        capture === undefined
          ? undefined
          : screenshotsOf(capture).find((s) => s.vision === vision && s.label === label)
      return shot === undefined
        ? `<figure><figcaption>${esc(label)}: none</figcaption></figure>`
        : `<figure><a href="${fileUrl(run, shot.file)}"><img loading="lazy" src="${fileUrl(run, shot.file)}" alt="Vision ${vision} at ${esc(label)}"></a><figcaption>${esc(label)}</figcaption></figure>`
    })
    .join("")}</div>`

/**
 * The page that shows two runs of one type side by side: each one's cell and numbers, the type's
 * gates in one table with both results, the pictures of every vision at the type's sizes, and the
 * interaction video.
 */
export const renderCompare = (
  left: StoredRun & { manifest: Manifest },
  right: StoredRun & { manifest: Manifest },
) => {
  const both = [left, right] as const
  const gateRows = typeSpec(left.manifest.cell.type)
    .gates.map(
      (gate) =>
        `<tr><th>${esc(gate.label)}</th>${both
          .map((run) => `<td>${gateCell(run.capture, gate)}${findings(run.capture, gate)}</td>`)
          .join("")}</tr>`,
    )
    .join("")
  const visionRows = Array.from({ length: VISION_COUNT }, (_, index) => index + 1)
    .map(
      (vision) =>
        `<h3>Vision ${vision}</h3><div class="cols">${both.map((run) => shots(run, run.capture, vision)).join("")}</div>`,
    )
    .join("")
  const videos = both
    .map((run) =>
      run.capture?.video === undefined
        ? `<p class="skipped">no video</p>`
        : `<video controls preload="metadata" src="${fileUrl(run, run.capture.video)}"></video>`,
    )
    .join("")
  return page(
    `${runKey(left)} and ${runKey(right)}`,
    `<p><a href="/">All runs</a></p>
<h1>${esc(runKey(left))} and ${esc(runKey(right))}</h1>
<div class="cols"><div>${facts(left.manifest)}</div><div>${facts(right.manifest)}</div></div>
<h2>Gates</h2><table><tr><th>Gate</th><th>${esc(left.runId)}</th><th>${esc(right.runId)}</th></tr>${gateRows}</table>
<h2>Screenshots</h2>${visionRows}
<h2>Interaction</h2><div class="cols">${videos}</div>`,
  )
}

const SAFE_SEGMENT = /^[A-Za-z0-9][A-Za-z0-9._-]*$/
const FILE_FOLDERS = new Set(["captures", "logs"])

const html = (body: string, status = 200) =>
  new Response(body, { status, headers: { "content-type": "text/html; charset=utf-8" } })

const notFound = () => new Response("not found", { status: 404 })

/**
 * Answers one request. `/` lists the runs, `/compare?a=<round>/<run>&b=<round>/<run>` compares two
 * runs of the same type, and `/files/<round>/<run>/<captures|logs>/<name>` serves a stored file;
 * nothing else under the output folder is reachable.
 */
export const respond = (out: string, request: Request) =>
  Effect.gen(function* () {
    const url = new URL(request.url)
    if (request.method !== "GET") return new Response("method not allowed", { status: 405 })
    if (url.pathname === "/") return html(renderIndex(yield* listRuns(out)))
    if (url.pathname === "/compare") {
      const runs = yield* listRuns(out)
      const find = (key: string | null) =>
        runs.find((run) => runKey(run) === key && "cell" in run.manifest)
      const left = find(url.searchParams.get("a"))
      const right = find(url.searchParams.get("b"))
      if (
        left === undefined ||
        right === undefined ||
        !("cell" in left.manifest) ||
        !("cell" in right.manifest)
      )
        return html(
          page("Not found", `<p>Pick two finished runs. <a href="/">All runs</a></p>`),
          404,
        )
      if (left.manifest.cell.type !== right.manifest.cell.type)
        return html(
          page(
            "Different types",
            `<p>Only runs of the same type compare: ${esc(left.manifest.cell.type)} and ${esc(right.manifest.cell.type)}. <a href="/">All runs</a></p>`,
          ),
          400,
        )
      return html(
        renderCompare({ ...left, manifest: left.manifest }, { ...right, manifest: right.manifest }),
      )
    }
    const parts = url.pathname.split("/").slice(1).map(decodeURIComponent)
    const [root, round, runId, folder, ...rest] = parts
    if (
      root !== "files" ||
      round === undefined ||
      runId === undefined ||
      folder === undefined ||
      !FILE_FOLDERS.has(folder) ||
      rest.length !== 1 ||
      ![round, runId, ...rest].every((segment) => SAFE_SEGMENT.test(segment))
    )
      return notFound()
    const file = Bun.file(join(out, round, runId, folder, ...rest))
    return (yield* Effect.promise(() => file.exists())) ? new Response(file) : notFound()
  })

/** Starts the viewer on `127.0.0.1`; port 0 lets the system pick one. */
export const startViewer = (out: string, port: number) =>
  Effect.try({
    try: () =>
      Bun.serve({
        hostname: "127.0.0.1",
        port,
        fetch: (request) =>
          Effect.runPromise(
            respond(out, request).pipe(
              Effect.catch((error) =>
                Effect.succeed(new Response(`error: ${error.message}`, { status: 500 })),
              ),
            ),
          ),
      }),
    catch: (cause) => new BenchmarkUsage({ detail: `cannot start the viewer: ${String(cause)}` }),
  })
