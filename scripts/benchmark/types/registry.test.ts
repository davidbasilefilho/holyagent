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
import { BRIEFS_MARKER, loadBriefSet } from "../briefs.ts"
import { CRITERION_IDS } from "../rubrics/web-v1.ts"
import { GATE_LABELS, GATES, VISION_COUNT } from "../schema.ts"
import { GROUPS } from "../scores.ts"
import { captureFor } from "./captures.ts"
import {
  DEFAULT_TYPE,
  isTypeId,
  RUBRICS,
  TYPED_TYPES,
  TYPES,
  typeSpec,
  typeSpecs,
} from "./registry.ts"
import { PLACEHOLDER_TEXT } from "./tui/frames.ts"

describe("the type registry", () => {
  test("lists web, tui and desktop once each, web first and the default, and only web has the web report", () => {
    expect(TYPES).toEqual(["web", "tui", "desktop"])
    expect(new Set(TYPES).size).toBe(TYPES.length)
    expect(DEFAULT_TYPE).toBe("web")
    expect(TYPED_TYPES).toEqual(["tui", "desktop"])
    expect(isTypeId("tui")).toBe(true)
    expect(isTypeId("desktop")).toBe(true)
    expect(isTypeId("mobile")).toBe(false)
    expect(RUBRICS).toEqual([
      "web-v7",
      "web-v6",
      "web-v5",
      "web-v4",
      "web-v3",
      "web-v2",
      "web-v1",
      "tui-v2",
      "tui-v1",
      "desktop-v2",
      "desktop-v1",
    ])
  })

  test("the web spec runs tide-v3 on the web-v3 starter and gates rounds 1 to 3 ran with", () => {
    const web = typeSpec("web")
    expect([web.promptVersion, web.starterVersion, web.judgePromptVersion]).toEqual([
      "tide-v3",
      "web-v3",
      "judge-web-v9",
    ])
    expect(web.briefsVersion).toBe("visions-v3")
    expect(web.gates.map((gate) => gate.id)).toEqual([...GATES])
    expect(web.gates.map((gate) => gate.label)).toEqual(GATES.map((gate) => GATE_LABELS[gate]))
    expect(web.sizes.map((size) => size.width)).toEqual([375, 768, 1280])
    expect(web.holyagentSkill).toBe("holyagent:web-design")
  })

  test("the terminal spec runs tide-tui-v2 on the tui-v1 starter and loads holyagent:tui-design", () => {
    const tui = typeSpec("tui")
    expect(tui.promptVersion).toBe("tide-tui-v2")
    expect(tui.briefsVersion).toBe("visions-v3")
    expect(tui.starterVersion).toBe("tui-v1")
    expect(tui.judgePromptVersion).toBe("judge-tui-v4")
    expect(tui.rubric.version).toBe("tui-v2")
    expect(tui.holyagentSkill).toBe("holyagent:tui-design")
    expect(tui.baselineSkill).toBe("frontend-design:frontend-design")
    expect(tui.sandboxHosts).toEqual([])
    expect(tui.gates.map((gate) => gate.id)).toEqual([
      "build",
      "typecheck",
      "lint",
      "runtime",
      "frames",
      "visions",
    ])
    expect(tui.sizes.map((size) => `${size.width}x${size.height}`)).toEqual([
      "80x24",
      "120x40",
      "160x50",
    ])
  })

  test("the desktop spec runs tide-desktop-v2 on the desktop-v1 starter and loads holyagent:desktop-design", () => {
    const desktop = typeSpec("desktop")
    expect(desktop.promptVersion).toBe("tide-desktop-v2")
    expect(desktop.briefsVersion).toBe("visions-v3")
    expect(desktop.starterVersion).toBe("desktop-v1")
    expect(desktop.judgePromptVersion).toBe("judge-desktop-v4")
    expect(desktop.rubric.version).toBe("desktop-v2")
    expect(desktop.holyagentSkill).toBe("holyagent:desktop-design")
    expect(desktop.baselineSkill).toBe("frontend-design:frontend-design")
    expect(desktop.sandboxHosts).toEqual([])
    expect(desktop.gates.map((gate) => gate.id)).toEqual([
      "build",
      "typecheck",
      "lint",
      "runtime",
      "frames",
      "visions",
    ])
    expect(desktop.sizes.map((size) => `${size.width}x${size.height}`)).toEqual([
      "800x600",
      "1280x800",
      "1680x1050",
    ])
    expect(desktop.output).toEqual({ directory: "dist", site: false })
  })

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

  test("tide-v3 names every gate of the web capture in its Done list, the axe check and why it matters included", async () => {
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

      test("its prompt asks for five distinct visions and tells the session to work alone", async () => {
        const { text } = await Effect.runPromise(loadPrompt(spec.promptVersion))
        expect(text).toMatch(/five distinct (?:terminal )?design visions/i)
        expect(text).toMatch(/without asking questions/i)
      })

      test("its prompt and judge prompt carry the briefs: vision N follows brief N, and the judge checks each vision against its brief", async () => {
        const prompt = await Effect.runPromise(loadPrompt(spec.promptVersion))
        const judge = await Effect.runPromise(loadPrompt(spec.judgePromptVersion))
        for (const text of [prompt.text, judge.text])
          expect(text.split(BRIEFS_MARKER)).toHaveLength(2)
        expect(prompt.text).toMatch(/vision N follows brief N/i)
        expect(prompt.text).toMatch(/complete/i)
        expect(prompt.text).toMatch(/distinct/i)
        expect(judge.text).toMatch(/against its brief/i)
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
        for (const rubric of spec.earlierRubrics.filter(({ scoredBy }) => scoredBy === "criterion"))
          expect(earlier.text).toContain(rubric.render(GROUPS))
      })

      test("its judge prompt asks for notes written directly, with no score figure, and for claims tied to what was observed", async () => {
        const { text } = await Effect.runPromise(loadPrompt(spec.judgePromptVersion))
        expect(text).toContain("judge/notes.md")
        expect(text).toMatch(/directly with your file-writing tool/)
        expect(text).toMatch(/no script that generates or rewrites their text/)
        expect(text).toMatch(/notes hold no mean, total or other score figure/)
        expect(text).toMatch(/each claim tied to/)
        expect(text).toContain("`Corrections` list")
        expect(text).not.toContain("Every number in the report is computed")
      })

      test("its judge prompt asks for one score and one line of evidence for each of the five groups, not for each criterion", async () => {
        expect(spec.rubric.scoredBy).toBe("group")
        const { text } = await Effect.runPromise(loadPrompt(spec.judgePromptVersion))
        expect(text).toContain("on the five groups of the rubric")
        expect(text).toMatch(/Give each group one integer in steps of 50/)
        expect(text).toMatch(/one line of evidence/i)
        expect(text).not.toContain("15 criteria per vision")
        for (const group of GROUPS)
          expect(text, group.id).toContain(
            `### ${group.id} (${group.label}): ${group.criteria.length} criteria`,
          )
        const example = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(text)?.[1] ?? "null") as {
          rubric: string
          runs: [{ visions: [Record<string, unknown>] }]
        }
        expect(example.rubric).toBe(spec.rubric.version)
        expect(Object.keys(example.runs[0].visions[0] ?? {})).toEqual([
          "vision",
          "groups",
          "elementNotes",
        ])
      })

      test("its brief set is committed, pinned by hash and decodes to five briefs", async () => {
        const briefs = await Effect.runPromise(loadBriefSet(spec.briefsVersion))
        expect(briefs.set.briefs).toHaveLength(VISION_COUNT)
        expect(briefs.hash).toMatch(/^[0-9a-f]{64}$/)
      })

      test("its rubric scores the 15 shared criterion ids in order, each with three anchors", () => {
        expect(spec.rubric.criteria.map((criterion) => criterion.id)).toEqual([...CRITERION_IDS])
        for (const criterion of spec.rubric.criteria)
          expect(Object.keys(criterion.anchors).toSorted()).toEqual(["0", "1000", "500"])
      })

      test("its HolyAgent skill is one the built plugin ships", async () => {
        const skills = await readdir(join(REPOSITORY_ROOT, HOLYAGENT_PLUGIN_PATH, "skills"))
        expect(skills).toContain(spec.holyagentSkill.replace(/^holyagent:/, ""))
      })

      test("its capture module loads and exports a capture function", async () => {
        const module: unknown = await import(`./${spec.id}/capture.ts`)
        expect(module).toMatchObject({ capture: expect.any(Function) })
        expect(isTypeId(spec.id)).toBe(true)
        if (isTypeId(spec.id)) expect(captureFor(spec.id)).toBeFunction()
      })
    })
})

describe("the terminal starter", () => {
  const starter = join(BENCHMARK_DIRECTORY, "starters", "tui")

  test("has its own lockfile, the OpenTUI and Solid dependencies, the gate scripts and the Solid preload", async () => {
    const manifest = (await Bun.file(join(starter, "package.json")).json()) as {
      scripts: Record<string, string>
      dependencies: Record<string, string>
    }
    expect(Object.keys(manifest.scripts)).toEqual(
      expect.arrayContaining(["build", "typecheck", "lint", "start"]),
    )
    expect(Object.keys(manifest.dependencies).toSorted()).toEqual([
      "@opentui/core",
      "@opentui/solid",
      "solid-js",
    ])
    expect(await Bun.file(join(starter, "bun.lock")).exists()).toBe(true)
    expect(await Bun.file(join(starter, "bunfig.toml")).text()).toContain("@opentui/solid/preload")
  })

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

  test("has its own lockfile, Electron, React with the compiler, Base UI, Tabler Icons and the gate scripts", async () => {
    const manifest = (await Bun.file(join(starter, "package.json")).json()) as {
      main: string
      scripts: Record<string, string>
      dependencies: Record<string, string>
      devDependencies: Record<string, string>
      trustedDependencies: Array<string>
    }
    expect(Object.keys(manifest.scripts)).toEqual(
      expect.arrayContaining(["build", "typecheck", "lint", "start", "postinstall"]),
    )
    expect(Object.keys(manifest.dependencies).toSorted()).toEqual([
      "@base-ui/react",
      "@tabler/icons-react",
      "react",
      "react-dom",
    ])
    expect(Object.keys(manifest.devDependencies)).toEqual(
      expect.arrayContaining([
        "electron",
        "babel-plugin-react-compiler",
        "oxlint",
        "oxfmt",
        "tsrs",
      ]),
    )
    // Electron downloads its binary on first use; the install step fetches it, outside the session.
    expect(manifest.trustedDependencies).toEqual(["electron"])
    expect(manifest.scripts["postinstall"]).toBe("install-electron")
    expect(manifest.main).toBe("dist/main/index.cjs")
    expect(await Bun.file(join(starter, "bun.lock")).exists()).toBe(true)
    expect(await read("vite.config.ts")).toContain("reactCompilerPreset")
  })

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
