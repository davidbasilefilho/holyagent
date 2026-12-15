import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join, relative, sep } from "node:path"
import { deflateSync } from "node:zlib"

import { Effect } from "effect"

import { ExportFailed } from "./errors.ts"
import {
  DEFAULT_BUDGET_BYTES,
  defaultExportDeps,
  type ExportDeps,
  exportRound,
  exportRun,
  keepsSource,
  redactPaths,
} from "./export.ts"
import { planPublish } from "./publish.ts"
import { decodeCapture } from "./schema.ts"
import { seedRun } from "./testing-cloudflare.ts"

let scratch = ""
let repo = ""

beforeEach(async () => {
  scratch = await mkdtemp(join(tmpdir(), "benchmark-export-scratch-"))
  repo = await mkdtemp(join(tmpdir(), "benchmark-export-repo-"))
})

afterEach(async () => {
  await rm(scratch, { recursive: true, force: true })
  await rm(repo, { recursive: true, force: true })
})

const crc = (bytes: Uint8Array) => Bun.hash.crc32(bytes)

const u32 = (value: number) => {
  const bytes = new Uint8Array(4)
  new DataView(bytes.buffer).setUint32(0, value >>> 0)
  return bytes
}

const join8 = (...parts: ReadonlyArray<Uint8Array>) => {
  const all = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0))
  let at = 0
  for (const part of parts) {
    all.set(part, at)
    at += part.length
  }
  return all
}

const chunk = (type: string, data: Uint8Array) => {
  const body = join8(new TextEncoder().encode(type), data)
  return join8(u32(data.length), body, u32(crc(body)))
}

/** A noisy RGB PNG: it compresses poorly as PNG and well as lossy WebP. */
const aPng = (size = 64) => {
  const rows: Array<number> = []
  let seed = 7
  for (let y = 0; y < size; y++) {
    rows.push(0)
    for (let x = 0; x < size * 3; x++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      rows.push(((x + y) * 3 + (seed >> 24)) & 0xff)
    }
  }
  return join8(
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", join8(u32(size), u32(size), new Uint8Array([8, 2, 0, 0, 0]))),
    chunk("IDAT", deflateSync(new Uint8Array(rows))),
    chunk("IEND", new Uint8Array()),
  )
}

const names = async (root: string) =>
  (await readdir(root, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
    .toSorted()

const put = async (path: string, text: string | Uint8Array) => {
  await mkdir(join(path, ".."), { recursive: true })
  await writeFile(path, text)
}

/** A finished run with everything a scratch folder holds: committable parts and parts to leave out. */
const aScratchRun = async (
  round = "2026-12-web-2",
  condition: "holyagent" | "baseline" = "holyagent",
) => {
  const dir = await seedRun(scratch, round, { condition, gates: "pass" })
  const png = aPng()
  for (const name of await readdir(join(dir, "captures")))
    if (name.endsWith(".png")) await writeFile(join(dir, "captures", name), png)
  await put(join(dir, "prompt.md"), "prompt")
  await put(
    join(dir, "session-settings.json"),
    JSON.stringify({
      allowWrite: [`${scratch}/${round}/cache`],
      read: [`${homedir()}/.bun/bin`, "/opt/node22/bin"],
    }),
  )
  await put(join(dir, "session.jsonl"), "transcript with /home/someone/secret")
  await put(join(dir, "session.jsonl.stderr"), "stderr")
  await put(join(dir, "logs", "build.log"), "log")
  await put(join(dir, "cache", "x"), "cache")
  const workspace = join(dir, "workspace")
  for (const [path, text] of Object.entries({
    "app/page.tsx": "export default 1",
    "lib/util.ts": "export const x = 1",
    "lib/cache/keep.ts": "export const cache = 1",
    "package.json": "{}",
    "bun.lock": "lock",
    "next.config.ts": "export default {}",
    ".gitignore": "node_modules",
    ".oxfmtrc.json": "{}",
    "tsconfig.tsbuildinfo": "build info",
    "build.log": "log",
    "node_modules/x/index.js": "dependency",
    "app/node_modules/y.js": "nested dependency",
    ".next/BUILD_ID": "build",
    ".git/HEAD": "ref",
    ".worktrees/a/file": "worktree",
    ".claude/settings.json": "settings",
    ".holyagent/state": "state",
    ".check/big": "scratch",
    "cache/x": "cache",
    "out/index.html": "<html>site</html>",
    "out/_next/static/a.js": "console.log(1)",
  }))
    await put(join(workspace, path), text)
  return dir
}

const stubs = (overrides: Partial<ExportDeps> = {}): ExportDeps => ({
  encodeImage: (png) => Effect.succeed(png.slice(0, Math.floor(png.length / 4))),
  transcodeVideo: () => Effect.succeed(false),
  ...overrides,
})

const options = (deps: ExportDeps = stubs(), budgetBytes = DEFAULT_BUDGET_BYTES) => ({
  budgetBytes,
  deps,
})

const exportIt = (deps?: ExportDeps, budgetBytes?: number) =>
  Effect.runPromise(
    exportRun(scratch, repo, "2026-12-web-2", "holyagent-web-r1", options(deps, budgetBytes)),
  )

describe("what the export keeps and what it leaves out", () => {
  test("keeps the records, the captures, the prompt, the settings, the source and the built site", async () => {
    await aScratchRun()
    await exportIt()
    const kept = await names(join(repo, "2026-12-web-2", "holyagent-web-r1"))
    expect(kept).toEqual(
      [
        "manifest.json",
        "capture.json",
        "prompt.md",
        "session-settings.json",
        ...Array.from({ length: 5 }, (_, vision) =>
          [375, 768, 1280].map((width) => `captures/vision-${vision + 1}-${width}.webp`),
        ).flat(),
        "captures/interaction.webm",
        "source/app/page.tsx",
        "source/bun.lock",
        "source/lib/cache/keep.ts",
        "source/lib/util.ts",
        "source/next.config.ts",
        "source/package.json",
        "site/_next/static/a.js",
        "site/index.html",
      ].toSorted(),
    )
  })

  test("leaves out dependencies, caches, build output, scratch folders, logs and the raw transcripts", async () => {
    await aScratchRun()
    await exportIt()
    const files = await names(join(repo, "2026-12-web-2", "holyagent-web-r1"))
    const segments = new Set(files.flatMap((file) => file.split("/")))
    for (const left of [
      "node_modules",
      ".next",
      ".git",
      ".worktrees",
      ".claude",
      ".holyagent",
      ".check",
      "logs",
      "build.log",
      "tsconfig.tsbuildinfo",
      "session.jsonl",
      "session.jsonl.stderr",
    ])
      expect(segments.has(left), left).toBe(false)
    expect(files).not.toContain("source/cache/x")
    // A folder called cache is left out only at the top, where it is the install cache.
    expect(files).toContain("source/lib/cache/keep.ts")
  })

  test("sorts a workspace's paths the way the export does", () => {
    const table: ReadonlyArray<readonly [string, boolean, boolean]> = [
      ["app", true, true],
      ["node_modules", true, false],
      ["out", true, false],
      ["cache", true, false],
      [".next", true, false],
      [".claude", true, false],
      [".gitignore", false, false],
      // The formatter and linter find their settings in subfolders and would apply the generated
      // project's rules to its exported copy.
      [".oxfmtrc.json", false, false],
      [".oxlintrc.json", false, false],
      [".env", false, false],
      ["tsconfig.tsbuildinfo", false, false],
      ["app/node_modules", true, false],
      ["app/.cache", true, false],
      ["app/out", true, true],
      ["lib/cache", true, true],
      ["app/server.log", false, false],
      ["app/page.tsx", false, true],
    ]
    for (const [path, directory, kept] of table)
      expect(keepsSource(path, directory), path).toBe(kept)
  })

  test("removes this machine's folders from the session settings and nothing else", async () => {
    await aScratchRun()
    await exportIt()
    const text = await Bun.file(
      join(repo, "2026-12-web-2", "holyagent-web-r1", "session-settings.json"),
    ).text()
    expect(text).not.toContain(scratch)
    expect(text).not.toContain(homedir() === "/" ? "\u0000" : homedir())
    expect(text).toContain("<benchmark-out>/2026-12-web-2/cache")
    expect(text).toContain("/opt/node22/bin")
    expect(
      redactPaths("/a/b/c and /a/b", [
        ["/a/b", "~"],
        ["/a/b/c", "<c>"],
      ]),
    ).toBe("<c> and ~")
  })

  test("removes this machine's folders from a gate's findings in the capture report too", async () => {
    const dir = await aScratchRun()
    const path = join(dir, "capture.json")
    const report = JSON.parse(await Bun.file(path).text())
    const first = Object.keys(report.gates)[0] ?? ""
    report.gates[first].findings = [
      `at build (${scratch}/2026-12-web-2/holyagent-web-r1/workspace/x.js:1:1)`,
    ]
    await writeFile(path, JSON.stringify(report))
    await exportIt()
    const text = await Bun.file(
      join(repo, "2026-12-web-2", "holyagent-web-r1", "capture.json"),
    ).text()
    expect(text).not.toContain(scratch)
    expect(text).toContain(
      "at build (<benchmark-out>/2026-12-web-2/holyagent-web-r1/workspace/x.js:1:1)",
    )
  })
})

describe("the screenshots and the video", () => {
  test("stores the screenshots as WebP and rewrites the capture report to name them", async () => {
    await aScratchRun()
    const exported = await exportIt()
    expect(exported.converted).toBe(15)
    expect(exported.keptPng).toEqual([])
    const text = await Bun.file(
      join(repo, "2026-12-web-2", "holyagent-web-r1", "capture.json"),
    ).text()
    const report = await Effect.runPromise(decodeCapture("capture.json", text))
    expect(report.screenshots.every((shot) => shot.file.endsWith(".webp"))).toBe(true)
    expect(report.video).toBe("captures/interaction.webm")
    for (const shot of report.screenshots)
      expect(
        await Bun.file(join(repo, "2026-12-web-2", "holyagent-web-r1", shot.file)).exists(),
      ).toBe(true)
  })

  test("encodes with the real WebP encoder into a smaller file", async () => {
    await aScratchRun()
    const exported = await Effect.runPromise(
      exportRun(
        scratch,
        repo,
        "2026-12-web-2",
        "holyagent-web-r1",
        options({ ...defaultExportDeps, transcodeVideo: () => Effect.succeed(false) }),
      ),
    )
    expect(exported.converted).toBe(15)
    const bytes = await Bun.file(
      join(repo, "2026-12-web-2", "holyagent-web-r1", "captures", "vision-1-375.webp"),
    ).bytes()
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe("RIFF")
    expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe("WEBP")
    expect(bytes.length).toBeLessThan(aPng().length)
  })

  test("keeps a screenshot as PNG when it would not encode smaller, and the report still names it", async () => {
    await aScratchRun()
    const exported = await exportIt(
      stubs({
        encodeImage: (png) =>
          png.length > 0
            ? Effect.fail(new ExportFailed({ detail: "dimension too large" }))
            : Effect.succeed(png),
      }),
    )
    expect(exported.converted).toBe(0)
    expect(exported.keptPng).toHaveLength(15)
    const text = await Bun.file(
      join(repo, "2026-12-web-2", "holyagent-web-r1", "capture.json"),
    ).text()
    expect(
      (await Effect.runPromise(decodeCapture("capture.json", text))).screenshots[0]?.file,
    ).toBe("captures/vision-1-375.png")
    expect(
      await Bun.file(
        join(repo, "2026-12-web-2", "holyagent-web-r1", "captures", "vision-1-375.png"),
      ).exists(),
    ).toBe(true)
  })

  test("re-encodes the video when that gives a smaller file and copies it as it is otherwise", async () => {
    const dir = await aScratchRun()
    await writeFile(join(dir, "captures", "interaction.webm"), "a long original video".repeat(10))
    const smaller = stubs({
      transcodeVideo: (_from, to) => Effect.promise(() => Bun.write(to, "tiny").then(() => true)),
    })
    expect((await exportIt(smaller)).videoReencoded).toBe(true)
    expect(
      await Bun.file(
        join(repo, "2026-12-web-2", "holyagent-web-r1", "captures", "interaction.webm"),
      ).text(),
    ).toBe("tiny")
    const larger = stubs({
      transcodeVideo: (_from, to) =>
        Effect.promise(() => Bun.write(to, "x".repeat(1000)).then(() => true)),
    })
    expect((await exportIt(larger)).videoReencoded).toBe(false)
    expect(
      await Bun.file(
        join(repo, "2026-12-web-2", "holyagent-web-r1", "captures", "interaction.webm"),
      ).text(),
    ).toBe("a long original video".repeat(10))
  })
})

describe("the size budget", () => {
  test("reports each part's size and the total of an export", async () => {
    await aScratchRun()
    const exported = await exportIt()
    expect(exported.bytes).toBe(
      exported.parts.captures +
        exported.parts.source +
        exported.parts.site +
        exported.parts.records,
    )
    expect(exported.parts.site).toBe("<html>site</html>".length + "console.log(1)".length)
    expect(exported.bytes).toBeLessThan(DEFAULT_BUDGET_BYTES)
  })

  test("fails over the budget and names the parts that fill it", async () => {
    const dir = await aScratchRun()
    await put(join(dir, "workspace", "lib", "huge.ts"), "x".repeat(2000))
    const failure = await Effect.runPromise(
      Effect.flip(
        exportRun(scratch, repo, "2026-12-web-2", "holyagent-web-r1", options(stubs(), 1500)),
      ),
    )
    expect(failure).toMatchObject({ _tag: "ExportFailed" })
    expect(failure.message).toContain("over the 0.00 MiB budget")
    expect(failure.message).toContain("source")
    expect(failure.message).toContain("ffmpeg")
  })

  test("a default budget of about 5 MiB holds a run of this size", () => {
    expect(DEFAULT_BUDGET_BYTES).toBe(5 * 1024 * 1024)
  })
})

describe("exporting again and exporting rounds", () => {
  test("replaces a run's folder so nothing stale stays", async () => {
    const dir = await aScratchRun()
    await exportIt()
    await put(join(repo, "2026-12-web-2", "holyagent-web-r1", "source", "old.ts"), "stale")
    await rm(join(dir, "workspace", "lib", "util.ts"))
    await exportIt()
    const kept = await names(join(repo, "2026-12-web-2", "holyagent-web-r1"))
    expect(kept).not.toContain("source/old.ts")
    expect(kept).not.toContain("source/lib/util.ts")
    expect(kept).toContain("source/app/page.tsx")
  })

  test("copies the round's own files and keeps a round.json written in the repository", async () => {
    await aScratchRun()
    await put(join(scratch, "2026-12-web-2", "judge", "report.md"), "report")
    await put(join(scratch, "2026-12-web-2", "round.log"), "log")
    await put(join(scratch, "2026-12-web-2", "judge", "A", "site", "x"), "judge copy")
    await put(
      join(repo, "2026-12-web-2", "round.json"),
      JSON.stringify({ changes: [{ title: "kept" }] }),
    )
    const exported = await Effect.runPromise(exportRound(scratch, repo, "2026-12-web-2", options()))
    expect(exported.map((run) => run.runId)).toEqual(["holyagent-web-r1"])
    const files = await names(join(repo, "2026-12-web-2"))
    expect(files).toContain("judge/report.md")
    expect(files).toContain("round.json")
    expect(files.some((file) => file.startsWith("judge/A") || file === "round.log")).toBe(false)
    expect(await Bun.file(join(repo, "2026-12-web-2", "round.json")).text()).toContain("kept")
  })

  test("exports only a finished run", async () => {
    await mkdir(join(scratch, "2026-12-web-2", "holyagent-web-r1", "workspace"), {
      recursive: true,
    })
    const failure = await Effect.runPromise(
      Effect.flip(exportRun(scratch, repo, "2026-12-web-2", "holyagent-web-r1", options())),
    )
    expect(failure).toMatchObject({ _tag: "ExportFailed" })
  })

  test("what it writes publishes: the plan reads the exported folder and names the WebP files", async () => {
    await aScratchRun()
    await exportRound(scratch, repo, "2026-12-web-2", options()).pipe(Effect.runPromise)
    const plan = await Effect.runPromise(planPublish(repo, "2026-12-web-2"))
    const shot = plan.objects.find((object) => object.key.endsWith("vision-1-375.webp"))
    expect(shot?.contentType).toBe("image/webp")
    expect(
      plan.objects.some(
        (object) => object.key === "sites/2026-12-web-2/holyagent-web-r1/index.html",
      ),
    ).toBe(true)
    const page = plan.objects.find(
      (object) => object.key === "pages/2026-12-web-2/holyagent-web-r1.html",
    )
    expect(page !== undefined && "text" in page.source ? page.source.text : "").toContain(
      "vision-1-375.webp",
    )
  })
})
