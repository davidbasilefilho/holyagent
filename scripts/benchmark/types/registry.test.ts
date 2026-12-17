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
import { CRITERION_IDS } from "../rubrics/web-v1.ts"
import { GATE_LABELS, GATES, VISION_COUNT } from "../schema.ts"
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
  test("lists web and tui once each, web first and the default, and only web has the web report", () => {
    expect(TYPES).toEqual(["web", "tui"])
    expect(new Set(TYPES).size).toBe(TYPES.length)
    expect(DEFAULT_TYPE).toBe("web")
    expect(TYPED_TYPES).toEqual(["tui"])
    expect(isTypeId("tui")).toBe(true)
    expect(isTypeId("desktop")).toBe(false)
    expect(RUBRICS).toEqual(["web-v1", "tui-v1"])
  })

  test("the web spec keeps the versions and gates rounds 1 to 3 ran with", () => {
    const web = typeSpec("web")
    expect([web.promptVersion, web.starterVersion, web.judgePromptVersion]).toEqual([
      "tide-v1",
      "web-v1",
      "judge-web-v1",
    ])
    expect(web.gates.map((gate) => gate.id)).toEqual([...GATES])
    expect(web.gates.map((gate) => gate.label)).toEqual(GATES.map((gate) => GATE_LABELS[gate]))
    expect(web.sizes.map((size) => size.width)).toEqual([375, 768, 1280])
    expect(web.holyagentSkill).toBe("holyagent:web-design")
  })

  test("the terminal spec runs tide-tui-v1 on the tui-v1 starter and loads holyagent:tui-design", () => {
    const tui = typeSpec("tui")
    expect(tui.promptVersion).toBe("tide-tui-v1")
    expect(tui.starterVersion).toBe("tui-v1")
    expect(tui.rubric.version).toBe("tui-v1")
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
        expect(judge.text).toContain(spec.rubric.render())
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
