import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { lstat, mkdtemp, readlink, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { version } from "../../../../package.json" with { type: "json" }
import { toPosix } from "../../../runtime/src/domain/paths.ts"
import { SKILL_CATEGORIES } from "../../../runtime/src/instructions/skills.ts"
import { build } from "../build.ts"
import {
  CODEX_MARKETPLACE,
  CODEX_PUBLIC_MARKETPLACE,
  CODEX_PUBLIC_MARKETPLACE_PATH,
  CODEX_PUBLIC_PATHS,
  CODEX_PUBLIC_PLUGINS,
  codexMarketplaceFiles,
  codexPublicMarketplaceFiles,
} from "../src/assets.ts"

const root = join(import.meta.dir, "../../../..")
const generated = codexPublicMarketplaceFiles()

const text = (path: string) => Bun.file(join(root, path)).text()
const json = async (path: string) => JSON.parse(await text(path)) as Record<string, unknown>

/** The paths of every file below a folder of the repository, relative to the repository. */
const filesBelow = async (path: string): Promise<ReadonlyArray<string>> =>
  (await Array.fromAsync(new Bun.Glob("**/*").scan({ cwd: join(root, path), dot: true })))
    .map((file) => toPosix(join(path, file)))
    .toSorted()

/** The generated files below `prefix`, keyed by their path from it. */
const below = (files: ReadonlyArray<{ path: string; content: string }>, prefix: string) =>
  new Map(
    files.flatMap(({ path, content }) =>
      path.startsWith(prefix) ? [[path.slice(prefix.length), content] as const] : [],
    ),
  )

describe("the published Codex marketplace is in step with its generator", () => {
  test("every committed file equals the generator's output, byte for byte", async () => {
    for (const { path, content } of generated)
      expect({ path, text: await text(path) }).toEqual({ path, text: content })
  })

  test("the generated paths hold no file the generator does not make", async () => {
    const dist = `${CODEX_PUBLIC_PLUGINS}/`
    expect(await filesBelow(CODEX_PUBLIC_PLUGINS)).toEqual(
      generated
        .map(({ path }) => path)
        .filter((path) => path.startsWith(dist))
        .toSorted(),
    )
    expect(await filesBelow(".agents/plugins")).toEqual([CODEX_PUBLIC_MARKETPLACE_PATH])
  })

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

  test("the commit hook stages exactly the generated paths", async () => {
    const step =
      (await text("hk.pkl")).split('["generated"]')[1]?.split('["codex-skills"]')[0] ?? ""
    for (const path of CODEX_PUBLIC_PATHS) expect(step).toContain(`"${path}"`)
  })
})

describe("the published Codex marketplace", () => {
  test("lists the four standalone plugins and not the HolyAgent plugin, under a name of its own", async () => {
    const marketplace = (await json(CODEX_PUBLIC_MARKETPLACE_PATH)) as {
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
      expect(await filesBelow(`${CODEX_PUBLIC_PLUGINS}/${name}`)).toContain(
        `${CODEX_PUBLIC_PLUGINS}/${name}/plugin.json`,
      )
    }
    expect(existsSync(join(root, CODEX_PUBLIC_PLUGINS, "holyagent"))).toBe(false)
  })

  test("ships the files of the local marketplace's standalone plugins, as one generator makes them", () => {
    const local = below(codexMarketplaceFiles(), "plugins/")
    for (const key of local.keys()) if (key.startsWith("holyagent/")) local.delete(key)
    const published = below(generated, `${CODEX_PUBLIC_PLUGINS}/`)
    // The portable manifest is the one file the local marketplace lacks.
    for (const key of published.keys()) if (/^[^/]+\/plugin\.json$/.test(key)) published.delete(key)
    expect(published).toEqual(local)
    expect([...published.keys()].some((key) => key.endsWith("/SKILL.md"))).toBe(true)
  })

  test("declares each plugin in the portable manifest and the overlay with one identity", async () => {
    for (const { name, description } of SKILL_CATEGORIES) {
      const folder = `${CODEX_PUBLIC_PLUGINS}/${name}`
      const portable = await json(`${folder}/plugin.json`)
      expect(portable).toMatchObject({
        $schema: "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
        name,
        version,
        description,
      })
      expect(await json(`${folder}/.codex-plugin/plugin.json`)).toMatchObject({
        name,
        version,
        description,
        skills: "./skills/",
      })
    }
  })
})

describe("the published marketplace leaves this repository's own skills alone", () => {
  test("no generated path is or contains .agents/skills, which stays the link to .claude/skills", async () => {
    for (const path of CODEX_PUBLIC_PATHS) {
      expect(path).not.toBe(".agents")
      expect(path.startsWith(".agents/skills")).toBe(false)
    }
    expect((await lstat(join(root, ".agents/skills"))).isSymbolicLink()).toBe(true)
    expect(await readlink(join(root, ".agents/skills"))).toBe("../.claude/skills")
  })
})
