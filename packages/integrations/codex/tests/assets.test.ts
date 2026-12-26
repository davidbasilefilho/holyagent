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
import {
  OWNED_SKILLS,
  SKILL_CATEGORIES,
  skillCategories,
  skillFiles,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { CODEX_T3_WORDS, t3Rules } from "../../../runtime/src/instructions/t3-code.ts"
import { codexSpecialistInstructions } from "../../../runtime/src/setup/codex/instructions.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import {
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  CODEX_ROOT_ONLY_MODEL,
  CODEX_ROOT_TEXT,
  codexMarketplaceFiles,
  codexRoleFiles,
} from "../src/assets.ts"
import { checkEditKeys, codexInstructionFiles } from "../src/instructions.ts"
import { CODEX_STARTUP_MARKETPLACE, codexStartupConfig, stageCodexStartup } from "../src/startup.ts"

test("the local marketplace ships the family skills as native skills, not startup rules", async () => {
  const files = new Map(codexMarketplaceFiles().map(({ path, content }) => [path, content]))
  const plugin = "plugins/holyagent"
  const builder = "packages/runtime/scripts/codex-repository-skills.ts"
  const canonical = await Effect.runPromise(
    skillFiles("gpt-6.2", (path) => generatedNote(builder, path)),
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
})

/** The words of the controls the other hosts have and Codex lacks, which no Codex text may offer. */
const OTHER_HOST_CONTROLS =
  /Workflow|subagent_workflow|SendMessage|Agent tool|holyagent_|codemode|\bFFF\b|\bPi\b|\bT3\b|SessionStart|Stop reminder|PreToolUse|HOLYAGENT_PI_ROOT|wait_for_agents|get_subagent_result|TaskCreate|TodoWrite|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\bagent\(|\bpipeline\(|first-pass|agent-device|reviewer without a shell|Without a shell, review/

test("the root text offers no control only another host has", () => {
  // T3 Code runs Codex too, and the profile holds the T3 rules with the condition in the text.
  const t3 = t3Rules(CODEX_T3_WORDS)
  expect(CODEX_ROOT_TEXT.split(t3)).toHaveLength(2)
  expect(t3).toContain("Follow this section only in a T3 Code thread")
  expect(CODEX_ROOT_TEXT.replace(t3, "")).not.toMatch(OTHER_HOST_CONTROLS)
})

test("an edit table that names a file or agent no longer in the sources fails the build", () => {
  expect(() =>
    checkEditKeys({ "dispatch.md": [] }, ["dispatch.md", "search.md"], "root files"),
  ).not.toThrow()
  expect(() =>
    checkEditKeys({ "gone.md": [], "dispatch.md": [] }, ["dispatch.md"], "root files"),
  ).toThrow("the edits name root files that no longer exist (gone.md)")
})

test("the native role files carry each role's model and text, and no control only another host has", async () => {
  const files = codexRoleFiles()
  expect(files.map(({ path }) => path)).toEqual(
    ROUTES.map(({ agent }) => `agents/holyagent-${agent}.toml`),
  )
  expect(new Set(files.map(({ path }) => path)).size).toBe(ROUTES.length)
  const parsed = files.map(({ content }) => Bun.TOML.parse(content) as Record<string, string>)
  for (const [index, config] of parsed.entries()) {
    const role = ROUTES[index]!
    const instructions = config.developer_instructions ?? ""
    expect(config.name).toBe(`holyagent-${role.agent}`)
    expect(config.model).toBe(CODEX_ROUTES[role.roleTask].model)
    expect(config.model_reasoning_effort).toMatch(/^(medium|high|xhigh)$/)
    expect(config.description?.length).toBeGreaterThan(0)
    expect(instructions, role.agent).toBe(codexSpecialistInstructions(role.agent))
    expect(instructions.startsWith(`You are the holyagent ${role.agent} specialist.`)).toBe(true)
    expect(instructions, role.agent).not.toMatch(OTHER_HOST_CONTROLS)
    expect(Object.keys(config).sort()).toEqual([
      "description",
      "developer_instructions",
      "model",
      "model_reasoning_effort",
      "name",
    ])
  }
})

test("every read-only role's developer_instructions says it inspects and reports without editing project files", () => {
  // A Codex profile restricts no tool, so the role's own text is the only thing that keeps a read-only
  // role from editing the tree it shares with a running writer.
  const rule = "Inspect and report without editing project files;"
  const instructions = new Map(
    codexRoleFiles().map(({ path, content }) => [
      path,
      (Bun.TOML.parse(content) as Record<string, string>).developer_instructions ?? "",
    ]),
  )
  const readOnly = ROUTES.filter(({ mutability }) => mutability === "ReadOnly")
  expect(readOnly.length).toBeGreaterThan(0)
  for (const { agent, independence } of readOnly) {
    const text = instructions.get(`agents/holyagent-${agent}.toml`) ?? ""
    expect(
      text.startsWith(
        `You are the holyagent ${agent} specialist. Independence: ${independence}. ${rule}`,
      ),
      agent,
    ).toBe(true)
  }
  // A writer edits inside its ownership paths, so the rule is not its.
  for (const { agent } of ROUTES.filter(({ mutability }) => mutability !== "ReadOnly"))
    expect(instructions.get(`agents/holyagent-${agent}.toml`), agent).not.toContain(rule)
})

test("every role's text is a file of the generated folder, and nothing else is generated there", async () => {
  const files = await codexInstructionFiles()
  expect(files.map(({ path }) => path).sort()).toEqual(
    ["root.md", ...ROUTES.map(({ agent }) => `${agent}.md`)].sort(),
  )
  const folder = join(import.meta.dir, "../../../runtime/src/setup/codex/instructions")
  const onDisk = [...new Bun.Glob("*").scanSync({ cwd: folder, onlyFiles: true })].sort()
  expect(onDisk).toEqual(files.map(({ path }) => path).sort())
  for (const { path, content } of files)
    expect(await Bun.file(join(folder, path)).text(), path).toBe(content)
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

// The 0.172.0 catalog is 650 KB and is not in the repository; point this variable at it to run the test.
const rootOnlyCatalog = Bun.env.HOLYAGENT_TEST_CODEX_ROOT_ONLY_CATALOG

test.skipIf(rootOnlyCatalog === undefined)(
  "the V1 profile's model is listed by the verified Codex 0.172.0 catalog it stages, which GPT-6.3 Astra is not",
  async () => {
    if (rootOnlyCatalog === undefined) throw new Error("Expected the Codex 0.172.0 catalog")
    const scratch = await mkdtemp(join(tmpdir(), "holyagent-codex-v1-model-"))
    try {
      const profile = await Effect.runPromise(stageCodexStartup(scratch, rootOnlyCatalog))
      const config = Bun.TOML.parse(await Bun.file(join(profile, "config.toml")).text()) as {
        model: string
      }
      const staged = JSON.parse(await Bun.file(join(profile, "root-only-models.json")).text()) as {
        models: ReadonlyArray<{ slug: string }>
      }
      const listed = staged.models.map(({ slug }) => slug)
      expect(listed).toContain(config.model)
      expect(config.model).toBe(CODEX_ROOT_ONLY_MODEL)
      expect(listed).not.toContain(CODEX_ROUTES.root.model)
    } finally {
      await rm(scratch, { recursive: true, force: true })
    }
  },
)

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

// Codex renews its copy of a plugin from a local marketplace only when the plugin's version differs.
test("every plugin of the local marketplace carries the version of the installed package", () => {
  const build = "9.9.9-dev.2026-12-24.19-20-46.gabcdef0"
  const manifests = codexMarketplaceFiles(build).filter(({ path }) =>
    path.endsWith("/.codex-plugin/plugin.json"),
  )
  expect(manifests).toHaveLength(1 + SKILL_CATEGORIES.length)
  for (const { content } of manifests) expect(JSON.parse(content).version).toBe(build)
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
  // Nothing of HolyAgent comes along: no root text, agents or CLI in a standalone plugin.
  for (const path of files.keys())
    if (SKILL_CATEGORIES.some(({ name }) => path.startsWith(`plugins/${name}/`)))
      expect(path).toMatch(
        /^plugins\/[^/]+\/(?:\.codex-plugin\/plugin\.json|skills\/[^/]+\/(?:SKILL\.md|references\/[^/]+\.md))$/,
      )
})
