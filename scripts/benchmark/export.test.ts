import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { MAX_PATH_LENGTH } from "../repo-paths.ts"
import {
  bundleState,
  exportRound,
  HOLYAGENT_STATE_FILE,
  ignoredPaths,
  keepInSource,
  shortenLongPaths,
} from "./export.ts"
import { KIT_FILE, MAX_FRAME_BYTES } from "./judge-kit.ts"
import { detachedArguments } from "./main.ts"
import { CRITERION_IDS } from "./rubrics/web-v1.ts"
import { aCapture, aManifest } from "./testing.ts"

const withFolder = async (body: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-export-"))
  try {
    await body(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const put = async (path: string, text: string) => {
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, text)
}

describe("keepInSource", () => {
  const workspace = "/w"
  test("drops build output, the session's state and records, and nested Oxfmt configs", () => {
    expect(keepInSource(workspace, "/w/node_modules")).toBe(false)
    expect(keepInSource(workspace, "/w/app/.next")).toBe(false)
    expect(keepInSource(workspace, "/w/out")).toBe(false)
    expect(keepInSource(workspace, "/w/.holyagent")).toBe(false)
    expect(keepInSource(workspace, "/w/.oxfmtrc.json")).toBe(false)
    expect(keepInSource(workspace, "/w/tools/.oxfmtrc.jsonc")).toBe(false)
  })

  test("drops scratch screenshots and keeps images in the app's own folders", () => {
    expect(keepInSource(workspace, "/w/vision-1-desktop.png")).toBe(false)
    expect(keepInSource(workspace, "/w/.shots/a.jpeg")).toBe(false)
    expect(keepInSource(workspace, "/w/public/hero.png")).toBe(true)
    expect(keepInSource(workspace, "/w/app/icon.png")).toBe(true)
  })

  test("keeps source files, a top folder named like a dropped one deeper down included", () => {
    expect(keepInSource(workspace, "/w")).toBe(true)
    expect(keepInSource(workspace, "/w/app/page.tsx")).toBe(true)
    expect(keepInSource(workspace, "/w/app/out")).toBe(true)
    expect(keepInSource(workspace, "/w/oxlint.json")).toBe(true)
  })

  test("drops the type's own build output and a left-over capture driver, and keeps a web-named folder of another type", () => {
    expect(keepInSource(workspace, "/w/dist", "dist")).toBe(false)
    expect(keepInSource(workspace, "/w/out", "dist")).toBe(true)
    expect(keepInSource(workspace, "/w/src/vision/1/index.tsx", "dist")).toBe(true)
    expect(keepInSource(workspace, "/w/.benchmark-capture")).toBe(false)
    expect(keepInSource(workspace, "/w/tsconfig.tsbuildinfo")).toBe(false)
  })
})

describe("ignoredPaths", () => {
  test("drops what the workspace's own ignore rules leave out, such as an agent's preview builds", async () => {
    await withFolder(async (dir) => {
      await put(join(dir, ".gitignore"), "node_modules/\n.preview/\n")
      await put(join(dir, "app", "page.tsx"), "export default 1\n")
      await put(join(dir, ".preview", "vision-1", "out", "index.html"), "<p>scratch</p>\n")
      await put(join(dir, "tools", "preview.mjs"), "// kept\n")
      await Bun.$`git init -q`.cwd(dir).quiet()
      const ignored = await Effect.runPromise(ignoredPaths(dir))
      expect([...ignored]).toEqual([".preview"])
      expect(keepInSource(dir, join(dir, ".preview"), "out", ignored)).toBe(false)
      expect(keepInSource(dir, join(dir, "tools", "preview.mjs"), "out", ignored)).toBe(true)
      expect(keepInSource(dir, join(dir, "app", "page.tsx"), "out", ignored)).toBe(true)
    })
  })

  test("is empty for a folder that is not a Git work tree", async () => {
    await withFolder(async (dir) => {
      await put(join(dir, ".gitignore"), ".preview/\n")
      await put(join(dir, ".preview", "a.txt"), "x\n")
      expect((await Effect.runPromise(ignoredPaths(dir))).size).toBe(0)
    })
  })
})

describe("bundleState", () => {
  test("writes every state file, by its path inside .holyagent, into one JSON file", async () => {
    await withFolder(async (dir) => {
      const state = join(dir, "workspace", ".holyagent")
      await put(join(state, "config.json"), '{"a":1}')
      await put(join(state, "intents", "x", "intent.json"), "{}")
      await Effect.runPromise(bundleState(state, join(dir, "source")))
      const bundled = JSON.parse(await readFile(join(dir, "source", HOLYAGENT_STATE_FILE), "utf8"))
      expect(bundled).toEqual({
        files: { "config.json": '{"a":1}', "intents/x/intent.json": "{}" },
      })
    })
  })

  test("writes nothing for a workspace without state", async () => {
    await withFolder(async (dir) => {
      await Effect.runPromise(bundleState(join(dir, ".holyagent"), join(dir, "source")))
      expect(await Bun.file(join(dir, "source", HOLYAGENT_STATE_FILE)).exists()).toBe(false)
    })
  })
})

describe("shortenLongPaths", () => {
  test("renames a file past the limit and the references to it, and leaves short ones", async () => {
    await withFolder(async (dir) => {
      const longName = `${"f".repeat(80)}.p.abc.woff2`
      const media = join(dir, "site", "_next", "static", "media")
      await put(join(media, longName), "font")
      await put(join(dir, "site", "_next", "static", "css", "a.css"), `url(../media/${longName})`)
      await put(join(dir, "site", "index.html"), "<p>short</p>")
      const committedAt = (path: string) =>
        `benchmark/rounds/r/holyagent/${path.slice(dir.length + 1)}`
      await Effect.runPromise(shortenLongPaths(dir, committedAt))
      const names = await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: dir }))
      for (const name of names)
        expect(committedAt(join(dir, name)).length).toBeLessThanOrEqual(MAX_PATH_LENGTH)
      const fonts = names.filter((name) => name.endsWith(".woff2"))
      expect(fonts).toHaveLength(1)
      const css = await readFile(join(dir, "site", "_next", "static", "css", "a.css"), "utf8")
      expect(css).toBe(`url(../media/${fonts[0]?.split("/").at(-1)})`)
      expect(await readFile(join(dir, "site", "index.html"), "utf8")).toBe("<p>short</p>")
    })
  })

  test("fails, naming the path, when the folder alone is past the limit", async () => {
    await withFolder(async (dir) => {
      await put(join(dir, "d".repeat(130), "a.txt"), "x")
      const committedAt = (path: string) => path.slice(dir.length + 1)
      const error = await Effect.runPromise(Effect.flip(shortenLongPaths(dir, committedAt)))
      expect(error.message).toContain("d".repeat(130))
    })
  })
})

describe("detachedArguments", () => {
  test("passes every argument on but --detach", () => {
    expect(detachedArguments(["--round", "r", "--detach", "--repeats", "1"])).toEqual([
      "--round",
      "r",
      "--repeats",
      "1",
    ])
  })
})

/** A valid score file of one judged run. */
const aScores = () => ({
  schemaVersion: 1,
  category: "web",
  rubric: "web-v1",
  evaluator: { kind: "judge", id: "blinded-judge" },
  runs: [
    {
      runId: "holyagent-web-r1",
      visions: [1, 2, 3, 4, 5].map((vision) => ({
        vision,
        criteria: Object.fromEntries(CRITERION_IDS.map((id) => [id, { score: 500, note: "seen" }])),
        elementNotes: [],
      })),
    },
  ],
})

describe("exportRound", () => {
  test("carries the judge's report and its trace, with the frames capped and the recorder's marker files left out", async () => {
    await withFolder(async (dir) => {
      const judge = join(dir, "out", "r", "judge")
      await put(join(judge, "report.md"), "# report\n")
      await put(join(judge, "trace", KIT_FILE), "{}\n")
      await put(join(judge, "trace", "recordings", ".active-x-judge"), "/home/person/trace")
      await put(join(judge, "trace", "recordings", "session-1", "events.jsonl"), "{}\n")
      const row = Math.ceil((1280 * 3) / 4) * 4
      const bitmap = new Uint8Array(54 + row * 800)
      const view = new DataView(bitmap.buffer)
      bitmap.set([0x42, 0x4d])
      view.setUint32(2, bitmap.length, true)
      view.setUint32(10, 54, true)
      view.setUint32(14, 40, true)
      view.setInt32(18, 1280, true)
      view.setInt32(22, 800, true)
      view.setUint16(26, 1, true)
      view.setUint16(28, 24, true)
      for (let at = 54; at < bitmap.length; at += 1)
        bitmap[at] = (at % 256) + Math.floor(Math.random() * 40)
      const frame = await new Bun.Image(bitmap).jpeg({ quality: 80 }).bytes()
      await writeFile(join(judge, "trace", "recordings", "session-1", "0001.jpg"), frame)
      const to = join(dir, "rounds")
      await Effect.runPromise(exportRound(join(dir, "out"), "r", to))
      const copied = join(to, "r", "judge")
      expect(await readFile(join(copied, "report.md"), "utf8")).toBe("# report\n")
      expect((await readdir(join(copied, "trace"))).toSorted()).toEqual([KIT_FILE, "recordings"])
      expect((await readdir(join(copied, "trace", "recordings"))).toSorted()).toEqual(["session-1"])
      expect(frame.length).toBeGreaterThan(MAX_FRAME_BYTES)
      expect(
        Bun.file(join(copied, "trace", "recordings", "session-1", "0001.jpg")).size,
      ).toBeLessThanOrEqual(MAX_FRAME_BYTES)
      // The runner's own copy is not rewritten.
      expect(Bun.file(join(judge, "trace", "recordings", "session-1", "0001.jpg")).size).toBe(
        frame.length,
      )
    })
  })

  test("stamps the judge kit's commit into the committed scores, and leaves the runner's copy alone", async () => {
    await withFolder(async (dir) => {
      const judge = join(dir, "out", "r", "judge")
      const commit = "0123456789abcdef0123456789abcdef01234567"
      const scores = `${JSON.stringify(aScores(), null, 2)}\n`
      await put(join(judge, "scores.json"), scores)
      await put(join(judge, "trace", KIT_FILE), JSON.stringify({ commit, browserUse: "1.0.12" }))
      const to = join(dir, "rounds")
      await Effect.runPromise(exportRound(join(dir, "out"), "r", to))
      expect(
        JSON.parse(await readFile(join(to, "r", "judge", "scores.json"), "utf8")),
      ).toMatchObject({
        judgeKit: { commit },
      })
      expect(await readFile(join(judge, "scores.json"), "utf8")).toBe(scores)
    })
  })

  test("a light copy leaves out the videos and the judge's recordings, and its capture report names none", async () => {
    await withFolder(async (dir) => {
      const run = join(dir, "out", "r", "baseline-web-r1")
      const capture = aCapture("baseline-web-r1", "pass")
      await put(join(run, "manifest.json"), JSON.stringify(aManifest("baseline", { round: "r" })))
      await put(join(run, "capture.json"), JSON.stringify(capture))
      await put(join(run, "captures", "interaction.webm"), "video")
      await put(join(run, "captures", "vision-1-375.png"), "picture")
      const trace = join(dir, "out", "r", "judge", "trace")
      await put(join(trace, KIT_FILE), "{}\n")
      await put(join(trace, "recordings", "session-1", "events.jsonl"), "{}\n")
      const to = join(dir, "rounds")
      await Effect.runPromise(exportRound(join(dir, "out"), "r", to, true))
      const copied = join(to, "r", "baseline")
      expect(await readdir(join(copied, "captures"))).toEqual(["vision-1-375.png"])
      const { video, ...report } = capture
      expect(video).toBe("captures/interaction.webm")
      expect(JSON.parse(await readFile(join(copied, "capture.json"), "utf8"))).toEqual(report)
      expect(await readdir(join(to, "r", "judge", "trace"))).toEqual([KIT_FILE])
      // The runner's own files stay whole.
      expect(await readdir(join(run, "captures"))).toHaveLength(2)
      expect(await readdir(trace)).toHaveLength(2)
    })
  })

  test("keeps the source and the site of a baseline reused from a committed round", async () => {
    await withFolder(async (dir) => {
      const run = join(dir, "out", "r", "baseline-web-r1")
      await put(join(run, "manifest.json"), JSON.stringify(aManifest("baseline", { round: "r" })))
      await put(join(run, "source", "app", "page.tsx"), "export default 1\n")
      await put(join(run, "site", "index.html"), "<p>built</p>\n")
      const to = join(dir, "rounds")
      await Effect.runPromise(exportRound(join(dir, "out"), "r", to, true))
      const copied = join(to, "r", "baseline")
      expect(await readFile(join(copied, "source", "app", "page.tsx"), "utf8")).toBe(
        "export default 1\n",
      )
      expect(await readFile(join(copied, "site", "index.html"), "utf8")).toBe("<p>built</p>\n")
    })
  })

  test("copies scores as they are when the kit recorded no commit", async () => {
    await withFolder(async (dir) => {
      const judge = join(dir, "out", "r", "judge")
      const scores = `${JSON.stringify(aScores(), null, 2)}\n`
      await put(join(judge, "scores.json"), scores)
      await put(join(judge, "trace", KIT_FILE), "{}\n")
      const to = join(dir, "rounds")
      await Effect.runPromise(exportRound(join(dir, "out"), "r", to))
      expect(await readFile(join(to, "r", "judge", "scores.json"), "utf8")).toBe(scores)
    })
  })
})
