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
  SPECIALIST_SKILL_TIMING,
  standaloneSkillFiles,
} from "../../../runtime/src/instructions/skills.ts"
import { CODEX_T3_WORDS, t3Rules } from "../../../runtime/src/instructions/t3-code.ts"
import { PI_ROOT_PROMPTS } from "../../../runtime/src/pi/root-prompt.ts"
import { codexSpecialistInstructions } from "../../../runtime/src/setup/codex/instructions.ts"
import { HILLCLIMB_REFERENCES } from "../../../runtime/tests/fixtures.ts"
import { agentFiles } from "../../pi/src/agents.ts"
import { codexFamily } from "../../pi/src/families.ts"
import {
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  CODEX_PROJECT_DOC_BYTES,
  CODEX_ROOT_ONLY_EFFORT,
  CODEX_ROOT_ONLY_MODEL,
  CODEX_ROOT_TEXT,
  CODEX_SETUP_SKILL,
  codexMarketplaceFiles,
  codexRoleFiles,
} from "../src/assets.ts"
import {
  CODEX_FAMILY,
  CODEX_SPECIALIST_LEAD,
  checkEditKeys,
  codexInstructionFiles,
  codexRootText,
  codexSpecialistTexts,
} from "../src/instructions.ts"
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
  expect(files.has(`${plugin}/skills/holyagent-workflow/SKILL.md`)).toBe(false)
  const devServer = files.get(`${plugin}/skills/dev-server/SKILL.md`)
  expect(devServer).toContain("## Visual work")
  expect(devServer).toContain("## Target record")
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
})

/** The words of the controls the other hosts have and Codex lacks, which no Codex text may offer. */
const OTHER_HOST_CONTROLS =
  /Workflow|subagent_workflow|SendMessage|Agent tool|holyagent_|codemode|\bFFF\b|\bPi\b|\bT3\b|SessionStart|Stop reminder|PreToolUse|HOLYAGENT_PI_ROOT|wait_for_agents|get_subagent_result|TaskCreate|TodoWrite|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\bagent\(|\bpipeline\(|first-pass|agent-device|reviewer without a shell|Without a shell, review/

const headings = (text: string): ReadonlyArray<string> =>
  text.split("\n").filter((line) => /^#{1,4} /.test(line))

const bytes = (text: string): number => new TextEncoder().encode(text).length

test("the root text is the GPT-6.2 root Pi gives, worded for Codex, and the profile's AGENTS.md", async () => {
  // The generated file is the generator's current output: a change to a family file that was not rebuilt fails here.
  expect(CODEX_ROOT_TEXT).toBe(codexRootText())
  expect(CODEX_ROOT_TEXT.startsWith(CODEX_SPECIALIST_LEAD)).toBe(true)
  const scratch = await mkdtemp(join(tmpdir(), "holyagent-codex-agents-md-"))
  try {
    const profile = await Effect.runPromise(stageCodexStartup(scratch))
    expect(await Bun.file(join(profile, "AGENTS.md")).text()).toBe(CODEX_ROOT_TEXT)
  } finally {
    await rm(scratch, { recursive: true, force: true })
  }
  // Same sections as Pi's GPT-6.2 root, in its order; only the sections that name a Pi control differ.
  const pi = headings(PI_ROOT_PROMPTS["gpt-6.2"])
  // The visual rules ship once, in the on-demand `dev-server` skill; the root keeps a short
  // `## Visual work` that says which work is visual and loads that skill.
  const dropped = new Set(["## Native tools", "### The screen capability"])
  expect(headings(CODEX_ROOT_TEXT)).toEqual([
    ...pi.filter((heading) => !dropped.has(heading)),
    "## In T3 Code",
  ])
  const skills = await Effect.runPromise(skillFiles("gpt-6.2", () => ""))
  const skill = (name: string) => skills.find(({ path }) => path === `${name}/SKILL.md`)?.content
  expect(skill("dev-server")).toContain("## Visual work")
  // A bounded fix to what renders still reaches the skill that holds the visual rules.
  expect(CODEX_ROOT_TEXT).toContain(
    "a bounded fix included. Before changing or judging it, load the HolyAgent `dev-server` skill",
  )
  expect(CODEX_ROOT_TEXT).toContain("repair rules of the HolyAgent `dev-server` skill")
  // The option rules moved to the asking-questions skill, which Codex receives unedited, so they
  // stay host-neutral; the root's own question rule names `request_user_input` (tested below).
  expect(skill("asking-questions")).toContain(
    "Give it as choices where the question tool takes them.",
  )
  // Evidence arbitration moved to the orchestration skill; the root points to it.
  expect(skill("orchestration")).toContain("## Evidence arbitration")
  expect(skill("orchestration")).toContain(
    "names the work to be independent from (`independentFrom`)",
  )
  expect(CODEX_ROOT_TEXT).toMatch(/`orchestration` skill[^.]*evidence arbitration/)
  for (const rule of [
    "## Version control",
    "## Asking",
    "Recheck head, approvals, checks and protections before merging",
  ])
    expect(CODEX_ROOT_TEXT, rule).toContain(rule)
  expect(CODEX_ROOT_TEXT).not.toContain("Your final pass decides visual acceptance")
  expect(CODEX_ROOT_TEXT).toContain("At the start of a session, run `holyagent-cli status`")
  expect(CODEX_ROOT_TEXT).not.toContain("Use `AGENTS.md` as the canonical file")
  // T3 Code runs Codex too, and the profile holds the T3 rules with the condition in the text.
  const t3 = t3Rules(CODEX_T3_WORDS)
  expect(CODEX_ROOT_TEXT.split(t3)).toHaveLength(2)
  expect(t3).toContain("Follow this section only in a T3 Code thread")
  expect(CODEX_ROOT_TEXT.replace(t3, "")).not.toMatch(OTHER_HOST_CONTROLS)
})

test("the root text names the Codex controls as Codex 0.172.0 has them, for V1 and V2", () => {
  const text = CODEX_ROOT_TEXT.replace(/\s+/g, " ")
  for (const control of [
    // Launching: both versions, with the history left out (V2 forks the whole history by default).
    "Launch each specialist with `spawn_agent`",
    'pass `fork_turns: "none"` where the call takes `fork_turns` (it defaults to `all`) and leave `fork_context` out',
    // Steering and waiting: V1 `send_input` and V2 `followup_task`; `wait_agent` in both.
    "Steer a running specialist with `send_input` or `followup_task`",
    "call `wait_agent` for the running specialists, with a timeout of minutes where it takes `timeout_ms`",
    // Closing: only V1 has `close_agent`; V2 has `interrupt_agent`.
    "Honor cancellation or loss of authorization promptly with `close_agent` or `interrupt_agent`, whichever the session lists",
    "Where the session lists `close_agent`, a finished specialist stays open and counts toward the limit on concurrent agents until it is closed",
    "shut the specialist down with `close_agent`",
    // Questions: `request_user_input` is listed in Plan mode; Default mode asks in plain text.
    "through `request_user_input` when the session lists it, recommended option first",
    "ask one concise question in plain text, as the last thing in the message",
    "no multiple-choice list",
  ])
    expect(text, control).toContain(control)
  // No version is pinned, since the model cannot tell V1 from V2, and no text calls a plain question a defect.
  expect(text).not.toMatch(/0\.172|timeout_ms: \d|\bV1\b|\bV2\b/)
  expect(text).not.toMatch(/question tool|question control|a question in prose is a defect/)
  // Codex's lead covers every thread of the profile that is not the user-facing root.
  expect(CODEX_SPECIALIST_LEAD).toContain("not the user-facing root thread")
})

test("the root text loads skills proactively and routes multi-step work to hillclimb", () => {
  expect(CODEX_ROOT_TEXT).toContain("without waiting for the user to name it")
  expect(CODEX_ROOT_TEXT).toContain("name it in that specialist's brief")
  expect(CODEX_ROOT_TEXT).toContain("judged against a baseline over several trials")
  expect(CODEX_ROOT_TEXT).toContain("load `hillclimb` when the work is judged against a baseline")
  expect(CODEX_ROOT_TEXT).toContain("a single change and check and a single question stay direct")
  // A specialist loads a skill itself, by the same timing rule the other hosts give it.
  expect(codexSpecialistInstructions("worker-implementation")).toContain(SPECIALIST_SKILL_TIMING)
})

test("the root text does not outgrow the Pi GPT-6.2 root it mirrors", () => {
  // Codex 0.172.0 warns at session start above project_doc_max_bytes (32 KiB) and cuts nothing from
  // the profile's own AGENTS.md, so the text may exceed it; it may not outgrow the Pi root it
  // mirrors by more than the T3 Code rules, which Pi does not carry. The heading test above holds
  // its structure, so no lower bound is needed here.
  expect(CODEX_PROJECT_DOC_BYTES).toBe(32 * 1024)
  expect(bytes(CODEX_ROOT_TEXT) - bytes(t3Rules(CODEX_T3_WORDS))).toBeLessThanOrEqual(
    bytes(PI_ROOT_PROMPTS["gpt-6.2"]) + 2,
  )
})

test("an edit table that names a file or agent no longer in the sources fails the build", () => {
  expect(() =>
    checkEditKeys({ "dispatch.md": [] }, ["dispatch.md", "search.md"], "root files"),
  ).not.toThrow()
  expect(() =>
    checkEditKeys({ "gone.md": [], "dispatch.md": [] }, ["dispatch.md"], "root files"),
  ).toThrow("the edits name root files that no longer exist (gone.md)")
})

test("the native role files carry the specialist text the Pi specialist of the same role gets", async () => {
  const files = codexRoleFiles()
  expect(files.map(({ path }) => path)).toEqual(
    ROUTES.map(({ agent }) => `agents/holyagent-${agent}.toml`),
  )
  expect(new Set(files.map(({ path }) => path)).size).toBe(ROUTES.length)
  const fresh = await codexSpecialistTexts()
  const pi = await agentFiles("gpt-6.2")
  const parsed = files.map(({ content }) => Bun.TOML.parse(content) as Record<string, string>)
  for (const [index, config] of parsed.entries()) {
    const role = ROUTES[index]!
    const instructions = config.developer_instructions ?? ""
    expect(config.name).toBe(`holyagent-${role.agent}`)
    expect(config.model).toBe(CODEX_ROUTES[role.roleTask].model)
    expect(config.model_reasoning_effort).toMatch(/^(medium|high|xhigh)$/)
    expect(config.description?.length).toBeGreaterThan(0)
    // The generated file is the generator's current output.
    expect(instructions, role.agent).toBe(fresh.get(role.agent)?.trim() ?? "missing")
    expect(instructions, role.agent).toBe(codexSpecialistInstructions(role.agent))
    expect(instructions.startsWith(`You are the holyagent ${role.agent} specialist.`)).toBe(true)
    // The sections of the Pi specialist of the same role, with the same conditional ones.
    const piFile = pi.find(({ path }) => path.endsWith(`/agents/${role.agent}.md`))
    const piBody = (piFile?.content ?? "").replace(/^---\n[\s\S]*?\n---\n/, "")
    expect(headings(instructions), role.agent).toEqual(headings(piBody))
    expect(bytes(instructions), role.agent).toBeLessThanOrEqual(bytes(piBody))
    // The method of a role is a reference of the `methods` skill, not text of the role.
    expect(instructions).not.toContain("## Library documentation")
    expect(instructions).toContain("## Leave state changes to the root")
    expect(instructions).toContain("Respond tersely")
    expect(instructions).not.toContain("## Judging on evidence")
    expect(instructions, role.agent).not.toMatch(OTHER_HOST_CONTROLS)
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
  expect(profile("worker-implementation")?.model_reasoning_effort).toBe("xhigh")
  expect(profile("reviewer-security")?.model_reasoning_effort).toBe("xhigh")
  expect(profile("worker-visual")?.model_reasoning_effort).toBe("xhigh")
  expect(profile("worker-implementation")?.developer_instructions).toContain(
    "Name failed, skipped and unknown checks and why",
  )
  expect(profile("worker-implementation")?.developer_instructions).toContain(
    "Load the relevant HolyAgent skill from your skill list",
  )
  // The method of each role is a reference of the `methods` skill, which the profile names.
  const methods = new Map(
    (await Effect.runPromise(skillFiles("gpt-6.2", () => ""))).map(({ path, content }) => [
      path,
      content,
    ]),
  )
  const reference = (name: string) => methods.get(`methods/references/${name}.md`)
  for (const name of ["reviewer-security", "librarian-lookup", "reviewer-visual"])
    expect(profile(name)?.developer_instructions).toContain("`methods`")
  expect(reference("security-review")).toContain("Treat each finding as a claim to verify")
  expect(reference("library-documentation")).toContain("unauthenticated lookup")
  expect(reference("visual")).toContain("read-only capture and inspection tools")
  expect(reference("visual")).toContain("Report missing or unviewable evidence as Unknown")
})

test("Codex roles keep their shell, and the method references they reach make no promise Codex cannot keep", async () => {
  const instructions = (agent: string) => codexSpecialistInstructions(agent)
  for (const { agent } of ROUTES)
    expect(instructions(agent), agent).not.toContain("you have no shell")
  expect(instructions("reviewer-visual")).not.toContain("You have no shell")
  const files = await Effect.runPromise(skillFiles("gpt-6.2", () => ""))
  const references = new Map(
    files
      .filter(({ path }) => path.startsWith("methods/references/"))
      .map(({ path, content }) => [path, content]),
  )
  expect(references.size).toBeGreaterThan(0)
  for (const [path, content] of references)
    expect({ path, shell: /\bno shell\b/i.test(content) }).toEqual({ path, shell: false })
  const reference = (name: string) => references.get(`methods/references/${name}.md`)
  // The web tools of the host, or a read-only request through the shell where it has no fetch tool.
  expect(reference("research")).toContain("the host's search tool")
  expect(reference("research")).toContain("a read-only `curl` request")
  // The first-pass prompt exists only where a launcher puts it; the review runs on the range without it.
  expect(reference("code-review")).toContain("otherwise review that range directly")
  expect(reference("security-review")).toContain(
    "Read the diff of the range from the file the Assignment names",
  )
  expect(instructions("worker-implementation")).toContain(
    "Search through the shell with `rg` and `fd`",
  )
})

test("the root and the heavy tier run GPT-6.3 Astra, the light and default tiers keep their models, and the root reads the family that fits Astra", () => {
  // The heavy tier is the root and the eight engineering and review roles; the light tier is the six
  // light roles, which stay on Sol; the default tier is the two visual roles on Sol and the two
  // writing roles on Terra.
  const heavy = [
    "Explorer.trace",
    "Worker.implementation",
    "Worker.integration",
    "Worker.debugging",
    "Reviewer.code",
    "Reviewer.testing",
    "Reviewer.audit",
    "Reviewer.security",
  ] as const
  const light = [
    "Explorer.map",
    "Explorer.lookup",
    "Librarian.lookup",
    "Worker.mechanical",
    "Worker.operations",
    "Worker.validation",
  ] as const
  const visual = ["Worker.visual", "Reviewer.visual"] as const
  const writing = ["Librarian.research", "Reviewer.artifact"] as const
  const profile = new Map(
    codexRoleFiles().map(({ path, content }) => [
      path,
      Bun.TOML.parse(content) as Record<string, string>,
    ]),
  )
  const role = (roleTask: (typeof ROUTES)[number]["roleTask"]) => {
    const { agent } = ROUTES.find((route) => route.roleTask === roleTask)!
    return profile.get(`agents/holyagent-${agent}.toml`)
  }
  // The root-only V1 mode is the one profile that writes a root model: Sol, which its verified
  // catalog lists, while the root route is Astra.
  expect(CODEX_ROOT_ONLY_MODEL).toBe("gpt-6.2-sol")
  expect(CODEX_ROOT_ONLY_EFFORT).toBe("xhigh")
  expect(CODEX_ROUTES.root).toEqual({ model: "gpt-6.3-astra", thinking: "xhigh" })
  for (const key of heavy) {
    expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.3-astra", thinking: "xhigh" })
    expect(role(key)).toMatchObject({ model: "gpt-6.3-astra", model_reasoning_effort: "xhigh" })
  }
  for (const key of light) {
    expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.2-sol", thinking: "medium" })
    expect(role(key)).toMatchObject({ model: "gpt-6.2-sol", model_reasoning_effort: "medium" })
  }
  for (const key of visual) {
    expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.2-sol", thinking: "xhigh" })
    expect(role(key)).toMatchObject({ model: "gpt-6.2-sol", model_reasoning_effort: "xhigh" })
  }
  for (const key of writing) {
    expect(CODEX_ROUTES[key], key).toEqual({ model: "gpt-6.1-terra", thinking: "xhigh" })
    expect(role(key)).toMatchObject({ model: "gpt-6.1-terra", model_reasoning_effort: "xhigh" })
  }
  // Every role is in one tier, so none runs a model by accident.
  expect([...heavy, ...light, ...visual, ...writing].toSorted()).toEqual(
    ROUTES.map(({ roleTask }) => roleTask).toSorted(),
  )
  // The family the Codex root reads is the one Pi gives the model the root runs on.
  expect(codexFamily(CODEX_ROOT_ONLY_MODEL)).toBe(CODEX_FAMILY)
  expect(codexFamily(CODEX_ROUTES.root.model)).toBe(CODEX_FAMILY)
  for (const { roleTask } of ROUTES)
    if (CODEX_ROUTES[roleTask].model !== "gpt-6.1-terra")
      expect(codexFamily(CODEX_ROUTES[roleTask].model), roleTask).toBe(CODEX_FAMILY)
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
  expect(shipped("delivery")).toEqual(["babysit", "version-control"])
  expect(shipped("prompting")).toEqual(["instruction-writing"])
})

test("the HolyAgent plugin ships a setup skill that previews and applies the Codex setup and undoes it through the off switch", () => {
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
  expect(skill).toContain("run `holyagent settings set codex.enable false` when the user asks")
  expect(skill).toContain("--codex-home")
  // A standalone plugin and the earlier one-plugin layout carry no setup skill.
  expect([...files.keys()].filter((path) => path.endsWith("/setup/SKILL.md"))).toEqual([
    "plugins/holyagent/skills/setup/SKILL.md",
  ])
})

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
