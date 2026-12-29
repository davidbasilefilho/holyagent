import { afterEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { cliBundle } from "./run-cli.ts"

// The hooks of `agy` read the process's own standard input, so they run in one.
const agent = await cliBundle("agent")

let folder: string
afterEach(async () => {
  for (const path of [folder, `${folder}-bin`])
    await rm(path, { recursive: true, force: true, maxRetries: 5 })
})

const REPORT = "result: read it\nevidence:\nIt is found: src/a.ts line 1"

/** A project with an Intent, a root thread of T3 Code on Claude Code, and the thread it opens. */
const threads = async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-t3-specialist-")))
  const child = `thread:delegated-task:command%3Amcp%3A${crypto.randomUUID()}%3Adelegate-task`
  const plugin = { CLAUDE_PLUGIN_ROOT: "/plugin", PLUGIN_ROOT: join(folder, "plugin") }
  const base = {
    HOME: folder,
    PATH: `${folder}-bin:${process.env["PATH"]}`,
    HOLYAGENT_TELEMETRY: "off",
    ...plugin,
  }
  const root = { ...base, CLAUDE_CODE_ENTRYPOINT: "t3-code", T3CODE_THREAD_ID: "thread:root" }
  const call = async (
    surface: "agent" | "host",
    env: Record<string, string>,
    argv: ReadonlyArray<string>,
    payload: unknown = {},
  ) => {
    const stdin = Effect.succeed(JSON.stringify(payload))
    const result = await Effect.runPromise(run(argv, { cwd: folder, env, stdin }, surface))
    expect(result.stderr).toBe("")
    return result.stdout
  }
  const cli = (...argv: ReadonlyArray<string>) => call("agent", root, argv)
  await cli("intent", "create", "--objective", "Find everything")
  const dispatch = async (...more: ReadonlyArray<string>) => {
    const role = more.includes("--role-task") ? [] : ["--role-task", "Explorer.lookup"]
    const draft = [...role, "--objective", "Find it"]
    const criterion = ["--criterion", "blocking:behavior:It is found"]
    const printed = await cli("assignment", "dispatch", ...draft, ...criterion, ...more)
    return decode(printed) as {
      id: string
      target: object
      prompt: string
      provider?: string
      why?: string
      providers?: ReadonlyArray<{
        name: string
        left: string
        pace?: string
        takes?: string
        limits?: string
      }>
    }
  }
  return {
    base,
    call,
    cli,
    dispatch,
    /** What Claude Code's hook says once `delegate_task` returned. */
    launched: (task: string, result: object) =>
      call("host", root, ["hook", "agent-launch"], {
        tool_name: "mcp__t3-code__delegate_task",
        tool_input: { task },
        tool_response: JSON.stringify({ childThreadId: child, ...result }),
      }),
    /** A hook of the opened thread, on Claude Code. */
    claude: (name: string, payload: object) =>
      call("host", { ...root, T3CODE_THREAD_ID: child }, ["hook", name], {
        session_id: crypto.randomUUID(),
        agent_type: "holyagent:holyagent",
        ...payload,
      }),
    /** A hook of the opened thread, on `agy`. */
    agy: (name: string, payload: object) =>
      $`${process.execPath} ${agent} hook ${name} < ${Buffer.from(
        JSON.stringify({ conversationId: "a", rootConversationId: "a", cwd: folder, ...payload }),
      )}`
        .cwd(folder)
        .env({
          ...base,
          TMPDIR: tmpdir(),
          T3CODE_THREAD_ID: child,
          T3_ACP_MCP_ENDPOINT: "http://127.0.0.1:1",
        })
        .text(),
  }
}

/** The task as T3 Code hands it to the thread. */
const received = (task: string) =>
  `[T3 Code: the agent in T3 thread "thread:root" sent this message, not the user.]\n\n${task}`

test("a dispatched Claude Code thread works as its specialist and its last message closes the Assignment", async () => {
  const { cli, dispatch, launched, claude } = await threads()
  const { id, target, prompt } = await dispatch()
  expect(target).toEqual({ model: "claude-sonnet-5-6", options: { effort: "low" } })
  // A T3 Code specialist on a provider with HolyAgent hooks gets only the role line.
  expect(prompt.split("\n")).toHaveLength(1)
  expect(prompt).toBe(`Role: Explorer.lookup (holyagent:light-reader). Assignment: ${id}.`)
  expect(
    await launched(prompt, {
      model: "claude-sonnet-5-6",
      options: [{ id: "effort", value: "medium" }],
    }),
  ).toBe("")
  expect(decode(await cli("assignment", "show", id, "--full"))).toMatchObject({
    launch: { model: "sonnet", effort: "medium", tier: "light" },
  })

  expect(await claude("session-start", { source: "startup" })).toBe("")
  const use = (tool_name: string) =>
    claude("root-rules", { hook_event_name: "PreToolUse", tool_name })
  expect(await use("Agent")).toBe("")
  const first = await claude("root-rules", {
    hook_event_name: "UserPromptSubmit",
    prompt: received(prompt),
  })
  expect(first).toContain("/plugin/agents/light-reader.md")
  expect(first).toContain(`Role: Explorer.lookup (holyagent:light-reader). Assignment: ${id}.`)
  expect(first).toContain("Objective: Find it")
  // Same folder as the Assignment's work tree: no Work tree line.
  expect(first).not.toContain("Work tree:")
  expect(first).not.toContain("# T3 Code")
  // Must not overwrite the richer effort that agent-launch recorded.
  expect(decode(await cli("assignment", "show", id, "--full"))).toMatchObject({
    launch: { model: "sonnet", effort: "medium", tier: "light" },
  })
  for (const tool of ["Agent", "mcp__t3-code__delegate_task", "AskUserQuestion", "Edit"])
    expect(await use(tool), tool).toContain('"permissionDecision":"deny"')
  expect(await use("Bash")).toBe("")
  // A compaction drops the first message, so the thread is told the rules and brief again.
  const compacted = await claude("session-start", { source: "compact" })
  expect(compacted).toContain("light-reader.md")
  expect(compacted).toContain("Objective: Find it")
  expect(compacted).not.toContain("Work tree:")

  const stop = (last_assistant_message: string) =>
    claude("stop-reminder", { hook_event_name: "Stop", last_assistant_message })
  await stop(REPORT)
  await stop("You are welcome.")
  await cli("assignment", "close", id, "--outcome=success", "--accept=It is there", "--from-agent")
  expect(await cli("assignment", "show", id, "--full")).toContain("src/a.ts line 1")
}, 60_000)

test("a Claude Code specialist thread starting in another project gets the brief with Work tree and records itself", async () => {
  const { base, call, cli, dispatch } = await threads()
  const other = await realpath(await mkdtemp(join(tmpdir(), "holyagent-t3-other-")))
  const child = `thread:delegated-task:command%3Amcp%3A${crypto.randomUUID()}%3Adelegate-task`
  try {
    const { id, prompt } = await dispatch()
    expect(prompt).toBe(`Role: Explorer.lookup (holyagent:light-reader). Assignment: ${id}.`)
    const childEnv = {
      ...base,
      CLAUDE_CODE_ENTRYPOINT: "t3-code",
      T3CODE_THREAD_ID: child,
    }
    const hook = (name: string, payload: object) =>
      call("host", childEnv, ["hook", name], {
        session_id: crypto.randomUUID(),
        agent_type: "holyagent:holyagent",
        cwd: other,
        ...payload,
      })
    // No agent-launch ran: UserPromptSubmit delivers the brief with Work tree and records the thread.
    const first = await hook("root-rules", {
      hook_event_name: "UserPromptSubmit",
      prompt: received(prompt),
    })
    expect(first).toContain("Objective: Find it")
    expect(first).toContain(`Work tree: ${folder} — stay in it and use absolute paths.`)
    expect(decode(await cli("assignment", "show", id, "--full"))).toMatchObject({
      agent: child,
      launch: { model: "sonnet", effort: "low", tier: "light" },
    })
    // Resume from that other project delivers the brief with Work tree again.
    const resumed = await hook("session-start", { source: "resume" })
    expect(resumed).toContain("Objective: Find it")
    expect(resumed).toContain(`Work tree: ${folder} — stay in it and use absolute paths.`)
  } finally {
    await rm(other, { recursive: true, force: true, maxRetries: 5 })
  }
}, 60_000)

test("an agy specialist with the plugin gets a one-line prompt, receives the brief from another project, and records itself", async () => {
  const { cli, dispatch, agy } = await threads()
  const other = await realpath(await mkdtemp(join(tmpdir(), "holyagent-t3-agy-other-")))
  try {
    await turned({ antigravity: true, codex: false })
    const agents = `.t3/userdata/providers/antigravity/${"a".repeat(64)}/config/plugins/holyagent/agents`
    await Bun.write(join(folder, agents, "holyagent-light-reader.md"), "rules")
    await Bun.write(join(folder, agents, "../plugin.json"), '{"version":"0.6.5"}')
    await Bun.write(
      join(folder, "plugin/agents/holyagent-light-reader.md"),
      "---\nname: x\n---\n\n# Reader",
    )
    const { id, prompt } = await dispatch("--provider", "agy")
    expect(prompt.split("\n")).toHaveLength(1)
    expect(prompt).toBe(`Role: Explorer.lookup (holyagent-light-reader). Assignment: ${id}.`)
    const lastUserInput = `<user_request>\n${received(prompt)}\n</user_request>`
    // From another project: receives the brief with the Work tree line.
    const start = await agy("agy-session-start", { cwd: other, lastUserInput })
    expect(start).toContain("# Reader")
    expect(start).toContain("Objective: Find it")
    expect(start).toContain(`Work tree: ${folder} — stay in it and use absolute paths.`)
    // Thread recorded itself without agent-launch.
    expect(decode(await cli("assignment", "show", id, "--full"))).toMatchObject({
      launch: { host: "agy", tier: "light", kind: "reader" },
    })
    // From the Assignment's work tree (e.g., on resume): omits Work tree line.
    const same = await agy("agy-session-start", { cwd: folder })
    expect(same).toContain("Objective: Find it")
    expect(same).not.toContain("Work tree:")
  } finally {
    await rm(other, { recursive: true, force: true, maxRetries: 5 })
  }
}, 60_000)

test("providers without a HolyAgent hook keep the longer prompt", async () => {
  const { dispatch } = await threads()
  await mkdir(`${folder}-bin`, { recursive: true })
  await writeFile(
    `${folder}-bin/pi`,
    "#!/bin/sh\nprintf 'provider model\\nzai glm-5.3-flash\\n'\n",
    { mode: 0o755 },
  )
  await turned({ codex: true, pi: true })
  const codex = await dispatch("--provider", "codex")
  expect(codex.prompt.split("\n").length).toBeGreaterThan(1)
  expect(codex.prompt).toContain("The records of this Assignment are in")
  expect(codex.prompt).toContain("developer_instructions")
  // Pi has no HolyAgent hook in T3 Code.
  const pi = await dispatch("--provider", "pi/zai")
  expect(pi.prompt.split("\n").length).toBeGreaterThan(1)
  expect(pi.prompt).toContain("The records of this Assignment are in")
  expect(pi.prompt).toContain("Unless a hook already gave you")
}, 60_000)

test("a thread opened with a request of its own works as a root in T3 Code", async () => {
  const { claude } = await threads()
  const session_id = crypto.randomUUID()
  const ask = (prompt: string) =>
    claude("root-rules", { session_id, hook_event_name: "UserPromptSubmit", prompt })
  expect(await ask(received("Rename the button."))).toContain("# T3 Code")
  expect(await ask("And its test.")).toBe("")
  const use = { hook_event_name: "PreToolUse", tool_name: "Agent" }
  expect(await claude("root-rules", use)).toBe("")
}, 60_000)

test("the status of a Codex thread holds the rules for T3 Code, and a terminal's does not", async () => {
  const { base, call } = await threads()
  const codex = { ...base, HOLYAGENT_HOST: "codex" }
  const rules = async (env: Record<string, string>) =>
    (decode(await call("agent", env, ["status"])) as { rules?: string }).rules
  expect(await rules({ ...codex, T3CODE_THREAD_ID: "thread:root" })).toStartWith("# T3 Code")
  expect(await rules(codex)).toBeUndefined()
})

test("an Assignment dispatched to another provider runs as its specialist on agy", async () => {
  const { cli, dispatch, launched, agy } = await threads()
  const { id, target, prompt } = await dispatch("--provider", "agy")
  expect(target).toMatchObject({ driverKind: "antigravity", model: "gemini-helium" })
  expect(prompt).toContain(`holyagent-cli assignment brief ${id}`)
  await launched(prompt, { model: "gemini-helium" })
  expect(decode(await cli("assignment", "show", id, "--full"))).toMatchObject({
    launch: { host: "agy", model: "gemini-helium", tier: "light" },
  })

  await Bun.write(join(folder, "plugin/agents/holyagent.md"), "---\nname: x\n---\n\n# Root")
  await Bun.write(
    join(folder, "plugin/agents/holyagent-light-reader.md"),
    "---\nname: x\n---\n\n# Reader",
  )
  const lastUserInput = `<user_request>\n${received(prompt)}\n</user_request>\n\nMore`
  const start = await agy("agy-session-start", { lastUserInput })
  expect(start).toContain("# Reader")
  expect(start).not.toContain("# Root")
  const use = (name: string, args = {}) => agy("agy-tool-gate", { toolCall: { name, args } })
  expect(await use("invoke_subagent")).toContain('"deny"')
  expect(await use("mcp_t3-code_tool_call", { name: "delegate_task" })).toContain('"deny"')
  expect((await use("mcp_t3-code_tool_call", { name: "html_render" })).trim()).toBe("{}")

  const transcriptPath = join(folder, "transcript.jsonl")
  const steps = [
    { type: "PLANNER_RESPONSE", content: "Looking.", tool_calls: [{ name: "read_file" }] },
    { type: "PLANNER_RESPONSE", content: REPORT },
  ]
  await Bun.write(transcriptPath, steps.map((step) => JSON.stringify(step)).join("\n"))
  // The thread starts in its own project, which need not be the one of the Assignment.
  await agy("agy-stop", { transcriptPath, cwd: tmpdir() })
  await cli("assignment", "close", id, "--outcome=success", "--accept=It is there", "--from-agent")
  expect(await cli("assignment", "show", id, "--full")).toContain("src/a.ts line 1")
}, 60_000)

test("the report of an agy thread without HolyAgent's hooks is read from its transcript", async () => {
  const { cli, dispatch, launched } = await threads()
  const { id, prompt } = await dispatch("--provider", "agy")
  await launched(prompt, { model: "gemini-helium" })
  const brain = join(folder, ".t3/userdata/providers/antigravity", "a".repeat(64))
  const write = (conversation: string, file: string, steps: ReadonlyArray<object>) =>
    Bun.write(
      join(brain, "antigravity-acp/brain", conversation, ".system_generated/logs", file),
      steps.map((step, step_index) => JSON.stringify({ step_index, ...step })).join("\n"),
    )
  const opened = (task: string, ms = 0) => ({
    type: "USER_INPUT",
    content: `<USER_REQUEST>\n${received(task)}\n</USER_REQUEST>`,
    created_at: new Date(Date.now() + ms).toISOString(),
  })
  const said = (content: string, more: object = {}) => ({
    type: "PLANNER_RESPONSE",
    content,
    ...more,
  })
  const close = () =>
    cli("assignment", "close", id, "--outcome=success", "--accept=It is there", "--from-agent")

  // Neither an earlier run of the Assignment nor another one's thread is this thread.
  await write("earlier", "transcript.jsonl", [opened(prompt, -3_600_000), said(REPORT)])
  const other = prompt.replaceAll(id, "assignment-other")
  await write("other", "transcript.jsonl", [opened(other), said(REPORT)])
  const looking = said("Looking.", { tool_calls: [{ name: "read_file" }] })
  await write("own", "transcript.jsonl", [opened(prompt), said("I start."), looking])
  expect(await close()).toContain("--from-agent cannot read the report")

  const long = REPORT.replace("result: read it", `result: ${"read it ".repeat(2000)}`)
  const cut = said("result: read it <truncated 16000 bytes>", { truncated_fields: ["content"] })
  await write("own", "transcript.jsonl", [opened(prompt), looking, cut])
  await write("own", "transcript_full.jsonl", [opened(prompt), looking, said(long)])
  await close()
  expect(await cli("assignment", "show", id, "--full")).toContain("src/a.ts line 1")
}, 60_000)

/** T3 Code's cache of one provider with the given windows. */
const cachedWindows = async (
  driver: string,
  windows: ReadonlyArray<Record<string, unknown>>,
  more: object = {},
) => {
  await mkdir(join(folder, ".t3/caches"), { recursive: true })
  await Bun.write(
    join(folder, ".t3/caches", `${driver}.json`),
    JSON.stringify({
      auth: { status: "authenticated", email: "someone@example.com" },
      usageLimits: {
        checkedAt: new Date(Date.now() - 60_000).toISOString(),
        windows,
      },
      ...more,
    }),
  )
}

/** T3 Code's cache of one provider, with the percentage used of its weekly plan. */
const cached = (driver: string, used: number, more: object = {}) => {
  const hour = 3_600_000
  const at = (ms: number) => new Date(Date.now() + ms).toISOString()
  const weekly = { id: "w", kind: "weekly", label: "Weekly", usedPercent: used }
  return cachedWindows(
    driver,
    [
      { ...weekly, resetsAt: at(48 * hour) },
      // A limit of other models, and one that has started again since.
      { ...weekly, label: "Fable", usedPercent: 100, resetsAt: at(hour) },
      { ...weekly, label: "Session", usedPercent: 100, resetsAt: at(-1000) },
    ],
    more,
  )
}

/** The switches in T3 Code's settings; it has Claude and Codex on when they say nothing. */
const turned = (providers: Readonly<Record<string, boolean>>) => {
  const instances = Object.entries(providers).map(([driver, enabled]) => [
    driver,
    { driver, enabled },
  ])
  return Bun.write(
    join(folder, ".t3/userdata/settings.json"),
    JSON.stringify({ providerInstances: Object.fromEntries(instances) }),
  )
}

// The `pi` that lists its models here is a shell script.
const posix = test
posix(
  "a dispatch goes to a provider that is on, by what its role needs and what is left",
  async () => {
    const { dispatch } = await threads()
    const listed = "provider model\nzai glm-5.4\nzai glm-5.3-flash"
    await mkdir(`${folder}-bin`)
    await writeFile(`${folder}-bin/pi`, `#!/bin/sh\nprintf '${listed}\n'\n`, { mode: 0o755 })
    const left = ({ providers = [] }: Awaited<ReturnType<typeof dispatch>>) =>
      Object.fromEntries(providers.map((row) => [row.name, row.left]))
    await cached("claudeAgent", 70)
    await cached("antigravity", 40)
    await cached("pi", 20)
    await cached("codex", 0)
    await cached("cursor", 0)
    await turned({ antigravity: true, pi: true, codex: false })

    // `agy` is offered once HolyAgent is set up in the folder T3 Code runs it on.
    expect(left(await dispatch())).toEqual({ claude: "30%", "pi/zai": "80%" })
    const agents = `.t3/userdata/providers/antigravity/${"a".repeat(64)}/config/plugins/holyagent/agents`
    for (const agent of ["light-reader", "default-reader"])
      await Bun.write(join(folder, agents, `holyagent-${agent}.md`), "rules")

    const small = await dispatch()
    expect(left(small)).toEqual({ claude: "30%", agy: "60%", "pi/zai": "80%" })
    expect(JSON.stringify(small)).not.toContain("example.com")
    expect(small).toMatchObject({
      provider: "pi/zai",
      target: { driverKind: "pi", model: "zai/glm-5.3-flash" },
    })
    expect(small.prompt).toContain("/plugin/agents/light-reader.md")

    const judged = ["--role-task", "Reviewer.code"]
    expect((await dispatch(...judged)).provider).toBe("claude")
    await cached("claudeAgent", 85)
    expect((await dispatch(...judged)).provider).toBe("pi/zai")
    // What the user names wins.
    const asked = await dispatch(...judged, "--provider", "claude")
    expect(asked).toMatchObject({ provider: "claude", target: { model: "claude-opus-5-6" } })
    expect(asked.prompt.split("\n")).toHaveLength(1)

    await cached("pi", 20, { usageLimits: { checkedAt: "2026-01-01T00:00:00.000Z", windows: [] } })
    await cached("antigravity", 40, { usageLimits: "moved" })
    expect(left(await dispatch())).toEqual({
      claude: "15%",
      agy: "unknown",
      "pi/zai": "unknown",
    })
  },
)

test("dispatch weighs use against reset for small and judged work", async () => {
  const { dispatch } = await threads()
  const min = 60_000
  const at = (ms: number) => new Date(Date.now() + ms).toISOString()
  const agents = `.t3/userdata/providers/antigravity/${"a".repeat(64)}/config/plugins/holyagent/agents`
  for (const agent of ["light-reader", "default-reader"])
    await Bun.write(join(folder, agents, `holyagent-${agent}.md`), "rules")
  await turned({ antigravity: true, codex: false })

  // Claude has more left (64% vs 60%), but is 16 points ahead of its weekly pace while
  // Antigravity is 8 points behind pace and its session limit resets within half an hour.
  const weekMins = 7 * 24 * 60
  const sessionMins = 5 * 60
  await cachedWindows("claudeAgent", [
    {
      id: "seven_day",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 36,
      resetsAt: at(0.8 * weekMins * min),
    },
  ])
  await cachedWindows("antigravity", [
    {
      id: "gemini-5h",
      kind: "session",
      label: "Session",
      windowDurationMins: sessionMins,
      usedPercent: 40,
      resetsAt: at(25 * min),
    },
    {
      id: "gemini-weekly",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 36,
      resetsAt: at(0.56 * weekMins * min),
    },
    // An unstarted window without resetsAt must not hide the known pace.
    {
      id: "3p-5h",
      kind: "session",
      label: "Claude and GPT session",
      windowDurationMins: sessionMins,
      usedPercent: 0,
    },
  ])

  const small = await dispatch()
  expect(small.provider).toBe("agy")
  expect(small.providers?.find((row) => row.name === "claude")?.pace).toBe("16% ahead")
  expect(small.providers?.find((row) => row.name === "agy")?.pace).toBe("8% spare")

  const judged = ["--role-task", "Reviewer.code"]
  expect((await dispatch(...judged)).provider).toBe("agy")
  // An explicit choice still wins.
  expect((await dispatch(...judged, "--provider", "claude")).provider).toBe("claude")

  // 40% of a plan a fifth of the size is too little to finish judged work there.
  await cachedWindows("antigravity", [{ id: "g", label: "Weekly", usedPercent: 60 }])
  expect((await dispatch(...judged)).provider).toBe("agy")
  const config = join(folder, ".holyagent/config.json")
  await Bun.write(config, JSON.stringify({ t3: { plans: { claude: 100, agy: 20 } } }))
  expect((await dispatch(...judged)).provider).toBe("claude")
  // Claude Code says which plan it has, so its price can be left out.
  await Bun.write(config, JSON.stringify({ t3: { plans: { agy: 20 } } }))
  const status = JSON.stringify({ subscriptionType: "max", planTier: "max_5x" })
  await mkdir(`${folder}-bin`, { recursive: true })
  await writeFile(`${folder}-bin/claude`, `#!/bin/sh\necho '${status}'\n`, { mode: 0o755 })
  expect((await dispatch(...judged)).provider).toBe("claude")
  await rm(config)

  // A limit apart for other models of the same provider is a place of its own, with its own room.
  const week = { kind: "weekly", windowDurationMins: weekMins, resetsAt: at(0.5 * weekMins * min) }
  await cachedWindows("antigravity", [
    { ...week, id: "gemini-weekly", label: "Weekly", usedPercent: 97 },
    { ...week, id: "3p-weekly", label: "Claude and GPT weekly", usedPercent: 10 },
  ])
  const apart = await dispatch(...judged)
  expect(apart).toMatchObject({ provider: "agy/claude", target: { model: "claude-opus-5-5" } })
  expect(apart.providers?.map(({ name, left }) => [name, left])).toEqual([
    ["claude", "64%"],
    ["agy", "3%"],
    ["agy/claude", "90%"],
  ])

  // Both plans running out early: judged work goes to the one least ahead of pace.
  await cachedWindows("claudeAgent", [
    {
      id: "seven_day",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 55,
      resetsAt: at(0.8 * weekMins * min),
    },
  ])
  await cachedWindows("antigravity", [
    {
      id: "gemini-weekly",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 40,
      resetsAt: at(0.8 * weekMins * min),
    },
  ])
  expect((await dispatch(...judged)).provider).toBe("agy")

  // The limit of hours counts before the weekly one: it would stop the work half done.
  await cachedWindows("antigravity", [
    {
      id: "gemini-5h",
      kind: "session",
      label: "Session",
      windowDurationMins: sessionMins,
      usedPercent: 40,
      resetsAt: at(0.8 * sessionMins * min),
    },
  ])
  expect((await dispatch()).provider).toBe("claude")
  expect((await dispatch(...judged)).provider).toBe("claude")

  // A nearly spent limit resetting in minutes still guards against hitting it before reset.
  await cachedWindows("antigravity", [
    {
      id: "gemini-5h",
      kind: "session",
      label: "Session",
      windowDurationMins: sessionMins,
      usedPercent: 97,
      resetsAt: at(10 * min),
    },
    {
      id: "gemini-weekly",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 10,
      resetsAt: at(0.5 * weekMins * min),
    },
  ])
  const blocked = await dispatch()
  expect(blocked.provider).toBe("claude")
  expect(blocked.providers?.find((row) => row.name === "agy")?.takes).toBe(
    "nothing until it resets",
  )

  // A limit under 20% left resetting soon takes small work only, so it stays off judged work.
  await cachedWindows("antigravity", [
    {
      id: "gemini-5h",
      kind: "session",
      label: "Session",
      windowDurationMins: sessionMins,
      usedPercent: 90,
      resetsAt: at(10 * min),
    },
    {
      id: "gemini-weekly",
      kind: "weekly",
      label: "Weekly",
      windowDurationMins: weekMins,
      usedPercent: 10,
      resetsAt: at(0.5 * weekMins * min),
    },
  ])
  const near = await dispatch(...judged)
  expect(near.provider).toBe("claude")
  expect(near.providers?.find((row) => row.name === "agy")?.takes).toBe("small work only")
  expect((await dispatch()).provider).toBe("claude")

  // When period and reset are unknown, pace prints as unknown and left still guides the choice.
  await cachedWindows("claudeAgent", [{ label: "Plan", usedPercent: 65 }])
  await cachedWindows("antigravity", [{ label: "Plan", usedPercent: 20 }])
  const unknown = await dispatch()
  expect(unknown.provider).toBe("agy")
  expect(unknown.providers?.find((row) => row.name === "claude")?.pace).toBe("unknown")
  expect(unknown.providers?.find((row) => row.name === "agy")?.pace).toBe("unknown")
  expect((await dispatch(...judged)).provider).toBe("agy")
})
