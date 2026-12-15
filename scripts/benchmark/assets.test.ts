import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  BENCHMARK_DIRECTORY,
  ensureFrontendDesign,
  ensureHolyAgent,
  hashDirectory,
  hashText,
  loadPrompt,
  PINNED_HASHES,
  PROMPT_VERSION,
  REPOSITORY_ROOT,
  starterDirectory,
  STARTER_VERSION,
} from "./assets.ts"
import { prepareWorkspace } from "./workspace.ts"

const scratch = async (use: (dir: string) => Promise<void>) => {
  const dir = await mkdtemp(join(tmpdir(), "benchmark-assets-"))
  try {
    await use(dir)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

describe("the versioned inputs", () => {
  test("the prompt and the starter still hash to what their version pinned", async () => {
    const prompt = await Effect.runPromise(loadPrompt(PROMPT_VERSION))
    expect(prompt.hash).toBe(PINNED_HASHES[PROMPT_VERSION] ?? "")
    const starter = await Effect.runPromise(hashDirectory(starterDirectory(STARTER_VERSION)))
    expect(starter).toBe(PINNED_HASHES[STARTER_VERSION] ?? "")
  })

  test("the prompt asks for five distinct visions and tells the session to work alone", async () => {
    const { text } = await Effect.runPromise(loadPrompt(PROMPT_VERSION))
    expect(text).toMatch(/five distinct design visions/i)
    expect(text).toMatch(/without asking questions/i)
  })

  test("a hash changes with any file but not with what an install or a build makes", async () => {
    await scratch(async (dir) => {
      await mkdir(join(dir, "src"), { recursive: true })
      await writeFile(join(dir, "src", "a.ts"), "one")
      const before = await Effect.runPromise(hashDirectory(dir))
      await mkdir(join(dir, "node_modules", "x"), { recursive: true })
      await writeFile(join(dir, "node_modules", "x", "i.js"), "x")
      await mkdir(join(dir, "dist"), { recursive: true })
      await writeFile(join(dir, "dist", "o.js"), "x")
      expect(await Effect.runPromise(hashDirectory(dir))).toBe(before)
      await writeFile(join(dir, "src", "a.ts"), "two")
      expect(await Effect.runPromise(hashDirectory(dir))).not.toBe(before)
    })
  })

  test("line endings do not change a text's hash", () => {
    expect(hashText("a\r\nb\n")).toBe(hashText("a\nb\n"))
  })
})

describe("the baseline's skill", () => {
  const download = (calls: Array<string>) => (url: string) =>
    Effect.sync(() => {
      calls.push(url)
      return url.endsWith("SKILL.md") ? "---\nname: frontend-design\n---\nText\n" : "License\n"
    })

  test("is saved as a plugin folder once and reused, with the hash of its text", async () => {
    await scratch(async (assets) => {
      const calls: Array<string> = []
      const first = await Effect.runPromise(ensureFrontendDesign(assets, download(calls)))
      expect(calls).toHaveLength(2)
      expect(first.hash).toBe(hashText("---\nname: frontend-design\n---\nText\n"))
      const plugin = JSON.parse(
        await readFile(join(first.dir, ".claude-plugin", "plugin.json"), "utf8"),
      ) as {
        name: string
      }
      expect(plugin.name).toBe("frontend-design")
      const second = await Effect.runPromise(ensureFrontendDesign(assets, download(calls)))
      expect(calls).toHaveLength(2)
      expect(second).toEqual(first)
    })
  })
})

describe("HolyAgent at a named commit", () => {
  test("is extracted from the commit, not the working tree, and reused", async () => {
    await scratch(async (assets) => {
      const first = await Effect.runPromise(ensureHolyAgent(REPOSITORY_ROOT, "HEAD", assets))
      expect(first.commit).toMatch(/^[0-9a-f]{40}$/)
      expect(first.pluginDir).toContain(first.commit)
      expect(first.version).toMatch(/^\d+\.\d+\.\d+/)
      const plugin = JSON.parse(
        await readFile(join(first.pluginDir, ".claude-plugin", "plugin.json"), "utf8"),
      ) as { name: string }
      expect(plugin.name).toBe("holyagent")
      const again = await Effect.runPromise(ensureHolyAgent(REPOSITORY_ROOT, first.commit, assets))
      expect(again).toEqual(first)
    })
  })

  test("a ref that is not a commit is refused", async () => {
    await scratch(async (assets) => {
      const error = await Effect.runPromise(
        Effect.flip(ensureHolyAgent(REPOSITORY_ROOT, "no-such-ref-anywhere", assets)),
      )
      expect(error._tag).toBe("AssetFailed")
    })
  })
})

describe("the fresh workspace", () => {
  test("is a copy of the starter in its own git repository with one commit, without generated folders", async () => {
    await scratch(async (dir) => {
      const starter = join(dir, "starter")
      await cp(join(BENCHMARK_DIRECTORY, "fixtures", "app"), starter, { recursive: true })
      await mkdir(join(starter, "node_modules", "left-over"), { recursive: true })
      await mkdir(join(starter, "dist"), { recursive: true })
      const workspace = join(dir, "run", "workspace")
      await Effect.runPromise(prepareWorkspace(starter, workspace, join(dir, "cache")))
      expect(await Bun.file(join(workspace, "package.json")).exists()).toBe(true)
      expect(await Bun.file(join(workspace, "node_modules", "left-over")).exists()).toBe(false)
      const log = await Bun.$`git log --format=%s`.cwd(workspace).quiet().text()
      expect(log.trim()).toBe("Tide web starter")
      const status = await Bun.$`git status --porcelain`.cwd(workspace).quiet().text()
      expect(status.trim()).toBe("")
    })
  })

  test("refuses a folder that is not there to copy from", async () => {
    await scratch(async (dir) => {
      const error = await Effect.runPromise(
        Effect.flip(
          prepareWorkspace(join(dir, "missing"), join(dir, "workspace"), join(dir, "cache")),
        ),
      )
      expect(error._tag).toBe("WorkspaceFailed")
    })
  })
})
