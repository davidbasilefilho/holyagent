import { describe, expect, test } from "bun:test"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import {
  BENCHMARK_DIRECTORY,
  HOLYAGENT_PLUGIN_PATH,
  hashDirectory,
  loadPrompt,
  PINNED_HASHES,
  REPOSITORY_ROOT,
  starterDirectory,
} from "../assets.ts"
import { BRIEFS_MARKER } from "../briefs.ts"
import { GATES, VISION_COUNT } from "../schema.ts"
import { GROUPS } from "../scores.ts"
import { typeSpec, typeSpecs } from "./registry.ts"
import { PLACEHOLDER_TEXT } from "./tui/frames.ts"

describe("the type registry", () => {
  test("the earlier web prompts and starter stay loadable and hash to what their version pinned", async () => {
    const web = typeSpec("web")
    for (const version of ["tide-v1", "tide-v2"]) {
      const prompt = await Effect.runPromise(loadPrompt(version))
      expect(prompt.hash).toBe(web.pinnedHashes[version] ?? "")
    }
    // The earlier starters stay in folders of their own, since the current one is `starters/web`.
    expect(starterDirectory("web-v1")).toBe(join(BENCHMARK_DIRECTORY, "starters", "web-v1"))
    expect(starterDirectory("web-v2")).toBe(join(BENCHMARK_DIRECTORY, "starters", "web-v2"))
    expect(starterDirectory("web-v3")).toBe(join(BENCHMARK_DIRECTORY, "starters", "web"))
    for (const version of ["web-v1", "web-v2"]) {
      const hash = await Effect.runPromise(hashDirectory(starterDirectory(version)))
      expect(hash).toBe(web.pinnedHashes[version] ?? "")
    }
    expect(web.pinnedHashes["web-v1"]).not.toBe(web.pinnedHashes["web-v2"])
  })

  test("tide-v4 names every gate of the web capture in its Done list, the axe check and why it matters included", async () => {
    const { text } = await Effect.runPromise(loadPrompt(typeSpec("web").promptVersion))
    const done = text.slice(text.indexOf("## Done"))
    // One phrase for each gate id, so a gate added to the capture fails here until the prompt names it.
    const phrases: Record<(typeof GATES)[number], string> = {
      build: "`bun run build`",
      typecheck: "`bun run typecheck`",
      lint: "`bun run lint`",
      console: "browser console stays clean",
      axe: "no serious or critical violation on any vision at 375, 768 and 1280 px",
      visions: "look different from each other at 1280 px",
    }
    expect(Object.keys(phrases)).toEqual([...GATES])
    for (const phrase of Object.values(phrases)) expect(done).toContain(phrase)
    expect(done).toContain("`bun run check:a11y`")
    expect(done).toContain("label")
  })

  for (const spec of typeSpecs())
    describe(`the ${spec.id} type`, () => {
      test("its prompt, starter and judge prompt hash to what its version pinned, and the judge prompt embeds its rubric", async () => {
        const prompt = await Effect.runPromise(loadPrompt(spec.promptVersion))
        expect(prompt.hash).toBe(spec.pinnedHashes[spec.promptVersion] ?? "")
        const starter = await Effect.runPromise(
          hashDirectory(starterDirectory(spec.starterVersion)),
        )
        expect(starter).toBe(spec.pinnedHashes[spec.starterVersion] ?? "")
        const judge = await Effect.runPromise(loadPrompt(spec.judgePromptVersion))
        expect(judge.hash).toBe(spec.pinnedHashes[spec.judgePromptVersion] ?? "")
        expect(judge.text).toContain(spec.rubric.render(GROUPS))
        expect(judge.text).toContain(`"category": "${spec.id}"`)
        expect(judge.text).toContain(`"rubric": "${spec.rubric.version}"`)
        for (const [version, hash] of Object.entries(spec.pinnedHashes))
          expect(PINNED_HASHES[version]).toBe(hash)
      })

      test("the versions earlier rounds ran stay pinned, load and carry no briefs", async () => {
        const earlier = [spec.promptVersion, `judge-${spec.id}-v1`].map((version) =>
          version.replace(/-v\d+$/, "-v1"),
        )
        for (const version of earlier) {
          const prompt = await Effect.runPromise(loadPrompt(version))
          expect(prompt.hash).toBe(spec.pinnedHashes[version] ?? "")
          expect(prompt.text).not.toContain(BRIEFS_MARKER)
        }
      })

      test("the judge prompts of earlier rounds stay pinned, and judge-v2 still embeds the rubric that scores each criterion", async () => {
        const suffixes = spec.id === "web" ? ["v1", "v2"] : ["v1", "v2", "v3"]
        for (const version of suffixes.map((suffix) => `judge-${spec.id}-${suffix}`)) {
          const prompt = await Effect.runPromise(loadPrompt(version))
          expect(prompt.hash).toBe(spec.pinnedHashes[version] ?? "")
        }
        // Web's v2 rubric scores by group, since judge-web-v3 ran on it; assets.test.ts holds its prompt.
        expect(spec.earlierRubrics.map((rubric) => rubric.version)).toEqual(
          spec.id === "web"
            ? ["web-v6", "web-v5", "web-v4", "web-v3", "web-v2", "web-v1"]
            : [`${spec.id}-v1`],
        )
        const earlier = await Effect.runPromise(loadPrompt(`judge-${spec.id}-v2`))
        for (const { criteria } of spec.earlierRubrics)
          for (const { anchors } of criteria)
            expect(Object.keys(anchors)).toEqual(["0", "500", "1000"])
        for (const rubric of spec.earlierRubrics.filter(({ scoredBy }) => scoredBy === "criterion"))
          expect(earlier.text).toContain(rubric.render(GROUPS))
      })

      test("its HolyAgent skill is one the built plugin ships", async () => {
        const skills = await readdir(join(REPOSITORY_ROOT, HOLYAGENT_PLUGIN_PATH, "skills"))
        expect(skills).toContain(spec.holyagentSkill.replace(/^holyagent:/, ""))
      })
    })
})

describe("the terminal starter", () => {
  const starter = join(BENCHMARK_DIRECTORY, "starters", "tui")

  test("has a placeholder module for each of the five visions", async () => {
    for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
      const text = await Bun.file(
        join(starter, "src", "vision", String(vision), "index.tsx"),
      ).text()
      expect(text).toContain("export default function Vision")
      expect(text).toContain("Placeholder")
    }
    expect(await Bun.file(join(starter, "src", "placeholder.tsx")).text()).toContain(
      PLACEHOLDER_TEXT,
    )
  })
})

describe("the desktop starter", () => {
  const starter = join(BENCHMARK_DIRECTORY, "starters", "desktop")
  const read = (path: string) => Bun.file(join(starter, path)).text()

  test("opens its window with context isolation, a sandbox, no Node.js integration and a preload bridge", async () => {
    const security: unknown = await import(join(starter, "src", "main", "security.ts"))
    expect(security).toMatchObject({
      SECURE_WEB_PREFERENCES: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        nodeIntegrationInWorker: false,
        nodeIntegrationInSubFrames: false,
        webSecurity: true,
        allowRunningInsecureContent: false,
        webviewTag: false,
      },
    })
    // The window takes those and adds only its preload script, so nothing overrides them.
    const window = await read(join("src", "main", "window.ts"))
    expect(window).toMatch(
      /webPreferences:\s*\{\s*\.\.\.SECURE_WEB_PREFERENCES,\s*preload:\s*join\(app\.getAppPath\(\), "dist\/preload\/index\.cjs"\),?\s*\}/,
    )
    // The preload script gives the page one typed object and no Electron API.
    const preload = await read(join("src", "preload", "index.ts"))
    expect(preload).toContain('contextBridge.exposeInMainWorld("tide", api)')
    expect(preload).toContain("const api: TideApi")
    expect(preload).not.toMatch(/exposeInMainWorld\([^)]*ipcRenderer\)/)
    // The main process refuses new windows, navigation and permissions.
    const main = await read(join("src", "main", "index.ts"))
    expect(main).toContain('action: "deny"')
    expect(main).toContain("will-navigate")
    expect(main).toContain("setPermissionRequestHandler")
  })

  test("the page has a strict content security policy", async () => {
    const html = await read("index.html")
    const policy = /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/.exec(html)?.[1] ?? ""
    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("script-src 'self'")
    expect(policy).toContain("object-src 'none'")
    for (const directive of policy.split(";").map((part) => part.trim()))
      if (directive.startsWith("script-src") || directive.startsWith("default-src"))
        expect(directive).not.toMatch(/unsafe-(?:inline|eval)|https?:|\*/)
  })

  test("has a placeholder module for each of the five visions and a typed bridge", async () => {
    for (let vision = 1; vision <= VISION_COUNT; vision += 1) {
      const text = await read(join("src", "renderer", "vision", String(vision), "index.tsx"))
      expect(text).toContain("export default function Vision")
      expect(text).toContain("Placeholder")
    }
    expect(await read(join("src", "renderer", "placeholder.tsx"))).toContain(
      "data-starter-placeholder",
    )
    expect(await read(join("src", "shared", "contract.ts"))).toContain("export interface TideApi")
  })
})
