import { expect, test } from "bun:test"
import { mkdir, mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { version } from "../../../../package.json" with { type: "json" }
import { ROUTES } from "../../../core/src/domain/route.ts"
import { CODEX_ROUTES } from "../../../core/src/pi/codex/routes.ts"
import { generatedNote } from "../../../runtime/src/instructions/generated.ts"
import { usesLibraryDocumentation } from "../../../runtime/src/instructions/library-documentation.ts"
import {
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillCategories,
  skillFiles,
  SPECIALIST_SKILL_TIMING,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import {
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  CODEX_SETUP_SKILL,
  CODEX_STARTUP_NOTE,
  codexMarketplaceFiles,
  codexRoleFiles,
} from "../src/assets.ts"
import { CODEX_STARTUP_MARKETPLACE, codexStartupConfig, stageCodexStartup } from "../src/startup.ts"

test("the local marketplace ships the family skills as native skills, not startup rules", async () => {
  const files = new Map(codexMarketplaceFiles().map(({ path, content }) => [path, content]))
  const plugin = "plugins/holyagent"
  const builder = "packages/runtime/scripts/codex-repository-skills.ts"
  const canonical = await Effect.runPromise(
    skillFiles("gpt-6.2", (path) => generatedNote(builder, path), undefined, { host: "codex" }),
  )
  const note = (path: string) => generatedNote(builder, path)
  const standalone = await Effect.runPromise(standaloneSkillFiles("gpt-6.2", note))
  expect(files.size).toBe(3 + canonical.length + SKILL_CATEGORIES.length + standalone.length)
  const paths = canonical.map(({ path }) => path).sort()
  const names = paths.flatMap((path) => /^([^/]+)\/SKILL\.md$/.exec(path)?.[1] ?? [])
  expect(names).toEqual(OWNED_SKILLS.map(({ name }) => name).sort())
  expect(JSON.parse(files.get(".agents/plugins/marketplace.json") ?? "")).toMatchObject({
    name: CODEX_MARKETPLACE,
    plugins: [
      { name: "holyagent", source: { source: "local", path: `./${plugin}` } },
      ...SKILL_CATEGORIES.map(({ name }) => ({
        name,
        source: { source: "local", path: `./plugins/${name}` },
        policy: { installation: "AVAILABLE" },
      })),
    ],
  })
  expect(JSON.parse(files.get(`${plugin}/.codex-plugin/plugin.json`) ?? "")).toMatchObject({
    name: "holyagent",
    version,
    skills: "./skills/",
  })
  expect(files.has(`${plugin}/skills/holyagent-workflow/SKILL.md`)).toBe(false)
  const devServer = files.get(`${plugin}/skills/dev-server/SKILL.md`)
  expect(devServer).toContain("## Visual work")
  expect(devServer).toContain("## Shared render target")
  expect(devServer).not.toMatch(/openai-codex\/|AskUserQuestion|wait_agent/)
  const scratch = await mkdtemp(join(tmpdir(), "holyagent-codex-catalog-"))
  try {
    const profile = await Effect.runPromise(stageCodexStartup(scratch))
    const installed = join(profile, CODEX_STARTUP_MARKETPLACE, plugin, "skills")
    const staged = [...new Bun.Glob("**/*").scanSync({ cwd: installed, onlyFiles: true })]
      .map((path) => path.replaceAll("\\", "/"))
      .sort()
    expect(staged).toEqual([...paths, "setup/SKILL.md"].sort())
    for (const { path, content } of canonical) {
      expect(files.get(`${plugin}/skills/${path}`), path).toBe(content)
      expect(await Bun.file(join(installed, path)).text(), path).toBe(content)
    }
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
  expect(CODEX_STARTUP_NOTE).not.toContain("Use `AGENTS.md` as the canonical file")
  expect(CODEX_STARTUP_NOTE).toContain("## Evidence arbitration")
  expect(CODEX_STARTUP_NOTE).toContain("timeout_ms: 1200000")
  expect(CODEX_STARTUP_NOTE).toContain("keep each review independent of the work it reviews")
  expect(CODEX_STARTUP_NOTE).toContain("stop work whose authorization was withdrawn")
  expect(CODEX_STARTUP_NOTE).not.toContain("holyagent-workflow")
  expect(CODEX_STARTUP_NOTE).not.toContain("## Visual work")
})

test("the startup note loads skills proactively and routes multi-step work to hillclimb", () => {
  expect(CODEX_STARTUP_NOTE).toContain("without waiting for the user to name it")
  expect(CODEX_STARTUP_NOTE).toContain(SPECIALIST_SKILL_TIMING)
  expect(CODEX_STARTUP_NOTE).toContain("name it in a specialist's brief")
  expect(CODEX_STARTUP_NOTE).toContain("load the HolyAgent hillclimb skill and orchestrate it")
  expect(CODEX_STARTUP_NOTE).toContain("judged against a baseline over several trials")
  expect(CODEX_STARTUP_NOTE).toContain("with the user criterion as stated")
  expect(CODEX_STARTUP_NOTE).toContain(
    "in the Intent's goal when one is in use (the user's criteria verbatim, complements as marked additions, `intent baseline` before the first trial, `--serves` ids on Assignments; see the intent help)",
  )
  expect(CODEX_STARTUP_NOTE).toContain(
    "act directly on ordinary building, fixing, writing or research, a one-off edit, a quick fix, a single change and check or a single question",
  )
})

test("the native role files project the shared catalog and preserve host settings", () => {
  const files = codexRoleFiles()
  expect(files.map(({ path }) => path)).toEqual(
    ROUTES.map(({ agent }) => `agents/holyagent-${agent}.toml`),
  )
  expect(new Set(files.map(({ path }) => path)).size).toBe(ROUTES.length)
  const parsed = files.map(({ content }) => Bun.TOML.parse(content) as Record<string, string>)
  for (const [index, config] of parsed.entries()) {
    const role = ROUTES[index]!
    expect(config.name).toBe(`holyagent-${role.agent}`)
    expect(config.model).toBe(CODEX_ROUTES[role.roleTask].model)
    expect(config.model_reasoning_effort).toMatch(/^(medium|high|xhigh)$/)
    expect(config.developer_instructions).toContain(config.description ?? "")
    expect(config.developer_instructions).toContain(
      "Keep Unknown or skipped checks distinct from Passed",
    )
    expect(config.developer_instructions?.includes("## Library documentation")).toBe(
      usesLibraryDocumentation(role.roleTask),
    )
    expect(config.developer_instructions?.includes("read-only capture and inspection tools")).toBe(
      role.roleTask === "Reviewer.visual",
    )
    expect(config.developer_instructions).not.toContain("## Judging on evidence")
    expect(Object.keys(config).sort()).toEqual([
      "description",
      "developer_instructions",
      "model",
      "model_reasoning_effort",
      "name",
    ])
  }
  const profile = (name: string) => parsed.find((config) => config.name === `holyagent-${name}`)
  expect(profile("explorer-lookup")?.model_reasoning_effort).toBe("medium")
  expect(profile("worker-implementation")?.model_reasoning_effort).toBe("medium")
  expect(profile("reviewer-security")?.model_reasoning_effort).toBe("medium")
  expect(profile("worker-visual")?.model_reasoning_effort).toBe("xhigh")
  expect(profile("reviewer-security")?.developer_instructions).toContain("Review independently")
  expect(profile("librarian-lookup")?.developer_instructions).toContain("unauthenticated lookup")
  expect(profile("reviewer-visual")?.developer_instructions).toContain(
    "unviewable evidence as Unknown",
  )
  expect(profile("reviewer-visual")?.developer_instructions).not.toContain("You have no shell")
})

const codex = Bun.env.HOLYAGENT_TEST_CODEX

test("new staged profiles leave native model, delegation and features to Codex", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "holyagent-codex-stage-"))
  try {
    await Bun.write(join(scratch, "config.toml"), "# original profile\n")
    const profile = await Effect.runPromise(stageCodexStartup(scratch))
    expect(profile).not.toBe(scratch)
    expect(await Bun.file(join(scratch, "config.toml")).text()).toBe("# original profile\n")
    const config = await Bun.file(join(profile, "config.toml")).text()
    expect(config).toBe(codexStartupConfig())
    expect(Bun.TOML.parse(config)).toEqual({})
    expect(await Bun.file(join(profile, "agents", "holyagent-reviewer-code.toml")).exists()).toBe(
      true,
    )
    expect(await Bun.file(join(profile, "auth.json")).exists()).toBe(false)
    await expect(Effect.runPromise(stageCodexStartup("relative"))).rejects.toThrow()
    await expect(Effect.runPromise(stageCodexStartup(scratch, "relative.json"))).rejects.toThrow()
    const changed = join(scratch, "changed.json")
    await Bun.write(changed, '{"models":[{"slug":"gpt-6.2-sol","multi_agent_version":"v2"}]}')
    expect(await Effect.runPromise(Effect.flip(stageCodexStartup(scratch, changed)))).toMatchObject(
      {
        detail: "Expected the unmodified Codex 0.172.0 catalog",
      },
    )
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
})

test("the optional V1 profile exposes the root namespace and withholds V2 native tools", () => {
  expect(Bun.TOML.parse(codexStartupConfig("/staging/root-only-models.json"))).toEqual({
    model: "gpt-6.2-sol",
    model_reasoning_effort: "xhigh",
    model_catalog_json: "/staging/root-only-models.json",
    agents: { enabled: true, max_depth: 1 },
    features: {
      default_mode_request_user_input: true,
      context_management: true,
      multi_agent_v2: { enabled: false, disable_native_tools: true },
      code_mode: { direct_only_tool_namespaces: ["multi_agent_v1"] },
    },
  })
})

test.skipIf(codex === undefined)(
  "native Codex loads the packaged skills without forcing delegation in a staged profile",
  async () => {
    if (codex === undefined)
      throw new Error("Set HOLYAGENT_TEST_CODEX to the installed Codex executable")
    const scratch = await mkdtemp(join(tmpdir(), "holyagent-native-codex-"))
    try {
      const home = join(scratch, "home")
      const codexHome = await Effect.runPromise(stageCodexStartup(scratch))
      const cwd = join(scratch, "project")
      const marketplace = join(codexHome, CODEX_STARTUP_MARKETPLACE)
      await mkdir(home)
      await mkdir(cwd)
      const run = async (...args: string[]): Promise<string> => {
        const result = await $`${codex} ${args}`
          .cwd(cwd)
          .env({
            HOME: home,
            CODEX_HOME: codexHome,
            PATH: Bun.env.PATH,
            TERM: "dumb",
            HTTP_PROXY: "http://127.0.0.1:1",
            HTTPS_PROXY: "http://127.0.0.1:1",
            ALL_PROXY: "http://127.0.0.1:1",
          })
          .quiet()
          .nothrow()
        expect(result.exitCode, result.stderr.toString()).toBe(0)
        return result.text()
      }
      expect(await run("--version")).toContain("codex-cli 0.172.0")
      expect(
        JSON.parse(await run("plugin", "marketplace", "add", marketplace, "--json")),
      ).toMatchObject({
        marketplaceName: CODEX_MARKETPLACE,
      })
      expect(JSON.parse(await run("plugin", "add", CODEX_PLUGIN, "--json"))).toMatchObject({
        pluginId: CODEX_PLUGIN,
        version,
      })
      const prompt = JSON.stringify(
        JSON.parse(await run("debug", "prompt-input", "Check the scope")),
      )
      expect(prompt).toContain("holyagent:babysit")
      expect(prompt).not.toContain("holyagent:holyagent-workflow")
      expect(prompt).toContain("holyagent:hillclimb")
      expect(prompt).toContain("holyagent:instruction-writing")
      expect(prompt).not.toContain("Use `AGENTS.md` as the canonical file")
      const features = await run("features", "list")
      expect(features).toMatch(/^default_mode_request_user_input[ \t]+[^\r\n]+[ \t]+false$/m)
      expect(features).toMatch(/^context_management[ \t]+[^\r\n]+[ \t]+false$/m)
      expect(features).toMatch(/^multi_agent_v2[ \t]+[^\r\n]+[ \t]+false$/m)
      expect(await Bun.file(join(codexHome, "auth.json")).exists()).toBe(false)
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  },
  60_000,
)

test("the local marketplace lists the HolyAgent plugin and the four thematic plugins with their descriptions", () => {
  const files = new Map(codexMarketplaceFiles().map(({ path, content }) => [path, content]))
  const listed = (
    JSON.parse(files.get(".agents/plugins/marketplace.json") ?? "") as {
      plugins: ReadonlyArray<{ name: string }>
    }
  ).plugins.map(({ name }) => name)
  expect(listed).toEqual(["holyagent", "design", "iteration", "delivery", "prompting"])
  for (const { name, description } of SKILL_CATEGORIES)
    expect(JSON.parse(files.get(`plugins/${name}/.codex-plugin/plugin.json`) ?? "")).toMatchObject({
      name,
      description,
    })
  const shipped = (name: string) =>
    [...files.keys()]
      .flatMap(
        (path) => new RegExp(`^plugins/${name}/skills/([^/]+)/SKILL\\.md$`).exec(path)?.[1] ?? [],
      )
      .sort()
  expect(shipped("design")).toEqual(
    ["dev-server", "desktop-design", "mobile-design", "tui-design", "web-design"].sort(),
  )
  expect(shipped("iteration")).toEqual(["hillclimb"])
  expect(shipped("delivery")).toEqual(["babysit", "user-busy"])
  expect(shipped("prompting")).toEqual(["instruction-writing"])
})

test("the HolyAgent plugin ships a setup skill that previews and applies the Codex setup and has no undo command", () => {
  const files = new Map(codexMarketplaceFiles().map(({ path, content }) => [path, content]))
  const skill = files.get("plugins/holyagent/skills/setup/SKILL.md") ?? ""
  expect(skill).toBe(CODEX_SETUP_SKILL.content)
  const frontmatter = /^---\nname: setup\ndescription: (.+)\n---\n/.exec(skill)
  expect(frontmatter).not.toBeNull()
  const description = frontmatter?.[1] ?? ""
  expect(description).toContain("finish, repair or review HolyAgent's Codex setup")
  expect(description).toContain("undo HolyAgent's Codex settings")
  // The skill ships inside the HolyAgent plugin, so it cannot load when that plugin is missing.
  expect(description).not.toContain("does not show the HolyAgent plugin")
  expect(description).toContain("`holyagent setup codex`")
  expect(skill).toContain("holyagent setup codex --non-interactive --dry-run")
  expect(skill).toContain("setup has no undo command for Codex")
  expect(skill).toContain("--codex-home")
  // A standalone plugin and the earlier one-plugin layout carry no setup skill.
  expect([...files.keys()].filter((path) => path.endsWith("/setup/SKILL.md"))).toEqual([
    "plugins/holyagent/skills/setup/SKILL.md",
  ])
})

test("the local marketplace lists a standalone plugin for each category beside the HolyAgent plugin", async () => {
  const files = new Map(codexMarketplaceFiles().map(({ path, content }) => [path, content]))
  const categories = await Effect.runPromise(skillCategories())
  const standalone = await Effect.runPromise(
    standaloneSkillFiles("gpt-6.2", (path) =>
      generatedNote("packages/runtime/scripts/codex-repository-skills.ts", path),
    ),
  )
  for (const { name, description, skills } of categories) {
    expect(JSON.parse(files.get(`plugins/${name}/.codex-plugin/plugin.json`) ?? "")).toMatchObject({
      name,
      version,
      description,
      skills: "./skills/",
    })
    const shipped = [...files.keys()]
      .filter((path) => path.startsWith(`plugins/${name}/skills/`))
      .map((path) => path.slice(`plugins/${name}/skills/`.length))
      .sort()
    expect(shipped).toEqual(
      skills
        .flatMap((skill) => [
          `${skill}/SKILL.md`,
          ...(skill === "hillclimb"
            ? HILLCLIMB_REFERENCES.map((reference) => `${skill}/references/${reference}.md`)
            : []),
        ])
        .sort(),
    )
    for (const { path, content } of standalone)
      if (skills.includes(path.split("/")[0] ?? ""))
        expect(files.get(`plugins/${name}/skills/${path}`), path).toBe(content)
  }
  // Nothing of HolyAgent comes along: no startup note, agents or CLI in a standalone plugin.
  for (const path of files.keys())
    if (SKILL_CATEGORIES.some(({ name }) => path.startsWith(`plugins/${name}/`)))
      expect(path).toMatch(
        /^plugins\/[^/]+\/(?:\.codex-plugin\/plugin\.json|skills\/[^/]+\/(?:SKILL\.md|references\/[^/]+\.md))$/,
      )
})
