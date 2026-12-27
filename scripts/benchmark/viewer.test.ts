import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import type { CaptureReport } from "./schema.ts"
import { writeCapture, writeManifest } from "./store.ts"
import { aCapture, aGate, aManifest, aTuiCapture } from "./testing.ts"
import { startViewer } from "./viewer.ts"

let out = ""
let server: ReturnType<typeof Bun.serve> | undefined
let base = ""

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Stores a run with its capture files, as a finished round would leave it. */
const store = async (
  round: string,
  runId: string,
  manifest: ReturnType<typeof aManifest>,
  report?: CaptureReport,
) => {
  const dir = join(out, round, runId)
  await Effect.runPromise(writeManifest(dir, { ...manifest, round, runId }))
  if (report === undefined) return
  await Effect.runPromise(writeCapture(dir, { ...report, runId }))
  await mkdir(join(dir, "captures"), { recursive: true })
  for (const shot of report.screenshots) await writeFile(join(dir, shot.file), PNG)
  await writeFile(join(dir, "captures", "interaction.webm"), "video")
}

beforeAll(async () => {
  out = await mkdtemp(join(tmpdir(), "benchmark-viewer-"))
  const failing = aCapture("x", "pass")
  await store("r1", "holyagent-web-r1", aManifest("holyagent"), aCapture("x", "pass"))
  await store("r1", "baseline-web-r1", aManifest("baseline"), {
    ...failing,
    gates: {
      ...failing.gates,
      axe: aGate("fail", ["vision 2 at 375px: color-contrast (serious) on 3 element(s)"]),
    },
  })
  await store(
    "r1",
    "holyagent-web-r2",
    aManifest("holyagent", { cell: { ...aManifest("holyagent").cell, repeat: 2 } }),
  )
  await store(
    "r1",
    "baseline-web-r2",
    aManifest("baseline", {
      exit: { status: "failed", code: 1, detail: "<script>alert(1)</script>" },
    }),
  )
  await store(
    "r2",
    "baseline-web-r1",
    aManifest("baseline", { reusedFrom: { round: "r1", runId: "baseline-web-r1" } }),
  )
  const terminal = (condition: "holyagent" | "baseline") =>
    aManifest(condition, {
      cell: {
        ...aManifest(condition).cell,
        type: "tui",
        promptVersion: "tide-tui-v1",
        starterVersion: "tui-v1",
      },
    })
  const tuiFailing = aTuiCapture("x", "pass")
  await store("r3", "holyagent-tui-r1", terminal("holyagent"), aTuiCapture("x", "pass"))
  await store("r3", "baseline-tui-r1", terminal("baseline"), {
    ...tuiFailing,
    gates: {
      ...tuiFailing.gates,
      frames: aGate("fail", ["vision 3 at 80x24: row 2 holds a control character"]),
    },
  })
  await writeFile(join(out, "secret.txt"), "not served")
  await mkdir(join(out, "r1", "holyagent-web-r1", "workspace"), { recursive: true })
  await writeFile(join(out, "r1", "holyagent-web-r1", "workspace", "key.txt"), "not served")
  const started = Effect.runSync(startViewer(out, 0))
  server = started
  base = `http://127.0.0.1:${started.port}`
})

afterAll(async () => {
  await server?.stop(true)
  await rm(out, { recursive: true, force: true })
})

const get = async (path: string) => {
  const response = await fetch(`${base}${path}`)
  return { status: response.status, text: await response.text() }
}

describe("the results viewer", () => {
  test("serves a capture file, and nothing else under the output folder", async () => {
    const shot = await fetch(`${base}/files/r1/holyagent-web-r1/captures/vision-1-375.png`)
    expect(shot.status).toBe(200)
    expect(new Uint8Array(await shot.arrayBuffer())).toEqual(PNG)
    for (const path of [
      "/files/r1/holyagent-web-r1/workspace/key.txt",
      "/files/r1/holyagent-web-r1/captures/..%2Fmanifest.json",
      "/files/r1/..%2F..%2Fsecret.txt",
      "/files/r1/holyagent-web-r1/captures/missing.png",
      "/secret.txt",
    ])
      expect((await get(path)).status).toBe(404)
    expect((await fetch(`${base}/`, { method: "POST" })).status).toBe(405)
  })

  test("an unknown run is a 404 page, and run text is escaped", async () => {
    expect((await get("/compare?a=r1/nope&b=r1/holyagent-web-r1")).status).toBe(404)
    const { text } = await get(
      `/compare?a=${encodeURIComponent("r1/baseline-web-r2")}&b=${encodeURIComponent("r1/holyagent-web-r2")}`,
    )
    expect(text).not.toContain("<script>alert(1)</script>")
    expect(text).toContain("&lt;script&gt;alert(1)&lt;/script&gt;")
    expect(text).toContain("not captured")
  })
})
