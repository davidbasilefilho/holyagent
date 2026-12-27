import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { build } from "../build.ts"
import {
  CODEX_MARKETPLACE,
  CODEX_PUBLIC_MARKETPLACE,
  CODEX_PUBLIC_MARKETPLACE_PATH,
  CODEX_PUBLIC_PLUGINS,
  codexPublicMarketplaceFiles,
} from "../src/assets.ts"

const root = join(import.meta.dir, "../../../..")
const generated = codexPublicMarketplaceFiles()

describe("the build of the published Codex marketplace", () => {
  test("a build removes a stale generated file and leaves the rest of the tree alone", async () => {
    const scratch = await mkdtemp(join(tmpdir(), "holyagent-codex-marketplace-"))
    const stale = join(scratch, CODEX_PUBLIC_PLUGINS, "design/skills/stale/SKILL.md")
    const skill = join(scratch, ".agents/skills/own/SKILL.md")
    try {
      await Bun.write(stale, "old", { createPath: true })
      await Bun.write(skill, "mine", { createPath: true })
      await Bun.write(join(scratch, CODEX_PUBLIC_MARKETPLACE_PATH), "old", { createPath: true })
      const written = await build(scratch)
      expect(written).toEqual(generated.map(({ path }) => path))
      expect(await Bun.file(stale).exists()).toBe(false)
      expect(await Bun.file(skill).text()).toBe("mine")
      for (const { path, content } of generated)
        expect(await Bun.file(join(scratch, path)).text()).toBe(content)
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  })
})

describe("the published Codex marketplace", () => {
  test("lists the four standalone plugins and not the HolyAgent plugin, under a name of its own", async () => {
    const marketplace = (await Bun.file(join(root, CODEX_PUBLIC_MARKETPLACE_PATH)).json()) as {
      name: string
      plugins: ReadonlyArray<{ name: string; source: { source: string; path: string } }>
    }
    expect(marketplace.name).toBe(CODEX_PUBLIC_MARKETPLACE)
    expect(marketplace.name).not.toBe(CODEX_MARKETPLACE)
    expect(marketplace.plugins.map(({ name }) => name)).toEqual([
      "design",
      "iteration",
      "delivery",
      "prompting",
    ])
    for (const { name, source } of marketplace.plugins) {
      // Codex resolves a local source from the repository root and wants it to start with `./`.
      expect(source).toEqual({ source: "local", path: `./${CODEX_PUBLIC_PLUGINS}/${name}` })
      expect(existsSync(join(root, source.path, "plugin.json")), name).toBe(true)
    }
    expect(existsSync(join(root, CODEX_PUBLIC_PLUGINS, "holyagent"))).toBe(false)
  })
})
