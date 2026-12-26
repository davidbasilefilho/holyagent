import { describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  HOLYAGENT_PLUGIN_PATH,
  BENCHMARK_DIRECTORY,
  buildIdentity,
  ensureFrontendDesign,
  ensureHolyAgent,
  hashDirectory,
  hashText,
  headCommit,
  loadPrompt,
  PINNED_HASHES,
  REPOSITORY_ROOT,
} from "./assets.ts"
import { GROUPS } from "./scores.ts"
import { web } from "./types/web/spec.ts"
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
  test("the earlier judge prompts still hash to their pins and embed the rubric they ran on", async () => {
    const [web6, web5, web4, web3, web2, web1] = web.earlierRubrics
    for (const [version, rubric] of [
      ["judge-web-v8", web6],
      ["judge-web-v7", web5],
      ["judge-web-v6", web5],
      ["judge-web-v5", web4],
      ["judge-web-v4", web3],
      ["judge-web-v3", web2],
      ["judge-web-v2", web1],
      ["judge-web-v1", web1],
    ] as const) {
      const prompt = await Effect.runPromise(loadPrompt(version))
      expect(prompt.hash).toBe(PINNED_HASHES[version] ?? "")
      expect(prompt.text).toContain(rubric?.render(GROUPS) ?? "missing")
    }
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
      // The plugin as extracted hashes the same again; only the ref asked for differs.
      expect(again).toEqual({ ...first, ref: first.commit })
      expect(first.ref).toBe("HEAD")
      expect(first.pluginHash).toMatch(/^[0-9a-f]{64}$/)
      expect(first.released).toBe(false)
    })
  })

  test("is identified by its version, commit, ref, channel, source and plugin hash", () => {
    const build = {
      pluginDir: "/x",
      version: "0.5.1",
      commit: "a".repeat(40),
      ref: "dev",
      pluginHash: "b".repeat(64),
      released: true,
    }
    expect(buildIdentity(build)).toEqual({
      version: "0.5.1",
      commit: "a".repeat(40),
      ref: "dev",
      channel: "release",
      source: "packages/integrations/claude/dist/holyagent",
      pluginHash: "b".repeat(64),
    })
    expect(buildIdentity({ ...build, version: "0.5.1-dev.20261215.1200.gabcdef1" }).channel).toBe(
      "development",
    )
    expect(buildIdentity({ ...build, released: false }).channel).toBe("development")
  })

  test("a commit whose manifest names the version itself, as they did before 0.5.1, is read too", async () => {
    await scratch(async (repository) => {
      const plugin = join(repository, HOLYAGENT_PLUGIN_PATH, ".claude-plugin")
      await mkdir(plugin, { recursive: true })
      await writeFile(join(plugin, "plugin.json"), '{"name":"holyagent","version":"0.5.0"}')
      await Bun.$`git init -q && git add -A && git -c user.name=T -c user.email=t@example.com commit -q -m old`
        .cwd(repository)
        .quiet()
      const old = await Effect.runPromise(
        ensureHolyAgent(repository, "HEAD", join(repository, "assets")),
      )
      expect(old.version).toBe("0.5.0")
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
      const starter = join(dir, "web")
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
      const identity = await Bun.$`git config --local user.name`.cwd(workspace).quiet().text()
      expect(identity.trim()).toBe("benchmark")
    })
  })
})

describe("headCommit", () => {
  test("gives the full commit a repository has checked out, and fails for a folder that is no repository", async () => {
    expect(await Effect.runPromise(headCommit(REPOSITORY_ROOT))).toMatch(/^[0-9a-f]{40}$/)
    await scratch(async (dir) => {
      const failed = await Effect.runPromise(Effect.flip(headCommit(dir)))
      expect(failed._tag).toBe("AssetFailed")
    })
  })
})
