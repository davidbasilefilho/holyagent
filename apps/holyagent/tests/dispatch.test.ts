import { expect, test } from "bun:test"

import { RoleTask } from "../../../pkg/core/src/domain/route.ts"
import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { both, call, type Call, FIRST, handed, inProjects, root } from "./calls.ts"

// What to start next and how: the agent, the model, the place in T3 Code, the brief and what is
// printed. pkg/route/tests holds the choice of a place against the TypeScript for far more plans.
inProjects(await cliBundle("agent"))

const AMPLE = { HOLYAGENT_WRITER_BUDGET: "99" }
const THREAD = {
  T3CODE_THREAD_ID: "t1",
  CLAUDE_CODE_ENTRYPOINT: "t3-code",
  T3_ACP_MCP_ENDPOINT: "x",
}

const draft = (role: string, more = "") =>
  `--role-task ${role} --objective 'Do it' --criterion blocking:behavior:works --criterion 'advisory:tests:it is tested' --evidence log ${
    role.startsWith("Worker.") ? `--ownership-path src/${role} ` : ""
  }${more}`

/** A plugin with rules, and each host set up in the home folder. */
const setUp = (): NonNullable<Call["files"]> => ({
  "../plugin/agents/holyagent.md": "root",
  ...Object.fromEntries(
    ["light", "default", "heavy"].flatMap((tier) =>
      ["reader", "writer", "visual", "inspector"].flatMap((kind) => [
        [
          `../home/.codex/agents/holyagent-${tier}-${kind}.toml`,
          `name = "x"\nmodel = "model-of-${tier}"\nmodel_reasoning_effort = "high"\n`,
        ],
        [
          `../home/.t3/userdata/providers/antigravity/${"a".repeat(64)}/config/plugins/holyagent/agents/holyagent-${tier}-${kind}.md`,
          "agent",
        ],
      ]),
    ),
  ),
  [AGY_PLUGIN]: '{"version":"0.6.5"}',
})

const AGY_PLUGIN = `../home/.t3/userdata/providers/antigravity/${"a".repeat(64)}/config/plugins/holyagent/plugin.json`

const plugin = () => ({ CLAUDE_PLUGIN_ROOT: `${root}/plugin` })

/**
 * T3 Code with these providers on, by what is used of each: a share of a weekly and of a five-hour
 * limit.
 */
const t3 = (used: Readonly<Record<string, readonly [week: number, hours: number]>>, age = 0) => {
  const now = Date.now()
  const at = (hours: number) => new Date(now + hours * 3_600_000).toISOString()
  return {
    "../home/.t3/userdata/settings.json": JSON.stringify({
      providerInstances: Object.fromEntries(
        ["claudeAgent", "codex", "antigravity", "grok"].map((id) => [
          id,
          { driver: id, enabled: id in used },
        ]),
      ),
    }),
    ...Object.fromEntries(
      Object.entries(used).map(([id, [week, hours]]) => [
        `../home/.t3/caches/${id}.json`,
        JSON.stringify({
          usageLimits: {
            checkedAt: at(-age),
            windows: [
              { label: "Weekly", usedPercent: week, resetsAt: at(100.1), kind: "weekly" },
              { label: "5h limit", usedPercent: hours, resetsAt: at(2.6), windowDurationMins: 300 },
            ],
          },
        }),
      ]),
    ),
  }
}

test("starts a specialist of every role, by a draft and by its id", async () => {
  const env = { ...plugin(), ...AMPLE }
  const told = await both(
    [
      { ...FIRST, files: setUp() },
      ...RoleTask.literals.map((role) => call(`assignment dispatch ${draft(role)}`, { env })),
      call(
        `assignment dispatch ${draft("Worker.implementation", "--decides 'which layout'").replace("src/Worker.implementation", "src/Worker.implementation-decides")}`,
        { env },
      ),
      call(`assignment dispatch ${draft("Reviewer.code", "--decides 'what to focus on'")}`, {
        env,
      }),
      call(`assignment create ${draft("Reviewer.code")}`, { as: "one" }),
      call("plan", { env }),
      call("assignment dispatch --id $one", { env }),
      call("assignment brief $one", { env }),
      call("plan", { env }),
    ],
    "local",
  )
  expect(told.told.at(-3)?.stdout).toContain("prompt")
})

test("a time aim is in the brief with the time it is read, and beside the time taken at the end", async () => {
  const env = { ...plugin(), ...AMPLE }
  const { told } = await both(
    [
      { ...FIRST, files: { ...setUp(), "report.md": "Done." } },
      call(`assignment dispatch ${draft("Explorer.trace", "--minutes 20")}`, { env, as: "one" }),
      call("assignment brief $one", { env }),
      call("assignment record $one --agent a1", { env, handed: "either" }),
      call("assignment close $one --outcome success --report-file report.md", {
        env,
        handed: "either",
      }),
      handed(`assignment dispatch ${draft("Explorer.trace", "--minutes 0")}`, { env }),
    ],
    "local",
  )
  expect(told[2]?.stdout).toMatch(/Time aim: about 20 minutes\.[^]*\nIt is now <now>\.\n$/)
  expect(told[4]?.stdout).toContain('took: "0 min, aim 20 min"')
  expect(told[5]?.stdout).toContain("--minutes expects a positive whole number")
})

test("a dispatch without minutes takes its aim from finished work of the same role task", async () => {
  const env = { ...plugin(), ...AMPLE }
  const start = Date.parse("2026-01-02T00:00:00Z")
  const at = (minutes: number) => new Date(start + minutes * 60_000).toISOString()
  const ran = { model: "opus", effort: "low" }
  const past = {
    ".holyagent/intents/past-000000001-aaaa/intent.json": `${JSON.stringify({ id: "intent-000000001-aaaa", slug: "past", objective: "Past", requirements: [], revision: 1, state: "Closed", closeReason: "done", createdAt: at(0) }, null, 2)}\n`,
  }
  /** One of an Intent that is closed, which began `day` days in. */
  const done = (
    day: number,
    took: number,
    { roleTask = "Explorer.trace", ...more }: Readonly<Record<string, unknown>> = {},
  ) => {
    const id = `assignment-00000000${day.toString(36)}-aaaa`
    const row = {
      id,
      intentId: "intent-000000001-aaaa",
      intentRevision: 1,
      roleTask,
      slug: "x",
      objective: "x",
      state: "Succeeded",
      scope: [],
      constraints: [],
      criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
      evidence: [],
      ownershipPaths: [],
      dependencies: [],
      independentFrom: [],
      specialist: { ...ran, startedAt: at(day * 1440), finishedAt: at(day * 1440 + took) },
      result: "done",
      createdAt: at(day * 1440),
      ...more,
    }
    return {
      [`.holyagent/intents/past-000000001-aaaa/assignments/${String(roleTask).toLowerCase().replace(".", "-")}-x-${id.slice(11)}.json`]: `${JSON.stringify(row, null, 2)}\n`,
    }
  }
  const dispatch = (role: string, more = "") => `assignment dispatch ${draft(role, more)}`
  const direct = { specialist: { ...ran, direct: true, startedAt: at(0), finishedAt: at(1) } }
  const { told } = await both(
    [
      { ...FIRST, files: setUp() },
      call(dispatch("Explorer.trace"), {
        env,
        files: {
          ...past,
          ...done(1, 10),
          ...done(2, 12),
          ...done(3, 900),
          ...done(4, 3),
          ...done(5, 1, { state: "Failed" }),
          ...done(6, 1, direct),
        },
      }),
      call(dispatch("Explorer.trace"), { env, as: "one", files: done(7, 11.2) }),
      call("assignment brief $one"),
      call(dispatch("Explorer.map"), { env }),
      call(dispatch("Explorer.trace", "--minutes 3"), { env }),
      call(`assignment create ${draft("Explorer.trace")}`, { as: "two" }),
      call("assignment dispatch --id $two", { env }),
      // Only the last 20 count.
      call(dispatch("Explorer.trace"), {
        env,
        files: Object.assign({}, ...Array.from({ length: 20 }, (_, i) => done(8 + i, 40))),
      }),
      // A writer the machine has no room for is kept without the aim, which its start takes anew.
      call(dispatch("Worker.operations"), { env }),
      call(dispatch("Worker.debugging"), {
        env: { ...env, HOLYAGENT_WRITER_BUDGET: "1" },
        files: Object.assign(
          {},
          ...Array.from({ length: 5 }, (_, i) =>
            done(28 + i, 0.1, { roleTask: "Worker.debugging", ownershipPaths: ["src"] }),
          ),
        ),
        as: "three",
      }),
      call("assignment show $three --full"),
      call("assignment dispatch --id $three", { env }),
    ],
    "local",
  )
  expect(told[1]?.stdout).not.toContain("aim:")
  expect(told[2]?.stdout).toContain(
    'aim: "14 min, as the last 5 finished Explorer.trace took about 11 min"',
  )
  expect(told[3]?.stdout).toContain("Time aim: about 14 minutes.")
  expect(told[4]?.stdout).not.toContain("aim:")
  expect(told[5]?.stdout).toContain("3 min, as the Assignment says")
  expect(told[7]?.stdout).toContain("14 min, as the last 5")
  expect(told[8]?.stdout).toContain("50 min, as the last 20")
  expect(told[11]?.stdout).not.toContain("Time aim")
  expect(told[12]?.stdout).toContain(
    "1 min, as the last 5 finished Worker.debugging took about 1 min",
  )
})

test("the report that a thread of agy left in its transcript", async () => {
  const env = { ...plugin(), ...AMPLE, ...THREAD }
  const at = new Date(Date.now() + 60_000).toISOString()
  const line = (type: string, content: string) =>
    `${JSON.stringify({ type, content, created_at: at })}\n`
  const account = `../home/.t3/userdata/providers/antigravity/${"a".repeat(64)}`
  const { told } = await both(
    [
      { ...FIRST, files: { ...setUp(), ...t3({ antigravity: [3, 1] }) } },
      call(`assignment dispatch ${draft("Worker.implementation", "--provider agy")}`, {
        env,
        as: "one",
      }),
      call("assignment record $one --agent thread:delegated-task:7", { env, handed: "either" }),
      handed("assignment close $one --outcome success --from-agent", { env }),
      call("assignment close $one --outcome success --from-agent --accept 'It works'", {
        env,
        files: {
          [`${account}/antigravity-acp/brain/x/.system_generated/logs/transcript.jsonl`]:
            line("USER_INPUT", "Role: Worker.implementation (x). Assignment: $one.\nGo.") +
            line(
              "PLANNER_RESPONSE",
              "Done.\n\nevidence:\nworks: ran it\nit is tested: here\nlog: a.log",
            ),
        },
      }),
      call("assignment show $one --full"),
    ],
    "local",
  )
  expect(told.at(-1)?.stdout).toContain("ran it")
})

test("in a thread of T3 Code, by the room of each plan", async () => {
  const env = { ...plugin(), ...AMPLE, ...THREAD }
  const dispatch = (role: string, more = "") =>
    call(`assignment dispatch ${draft(role, more)}`, { env })
  const { told } = await both(
    [
      {
        ...FIRST,
        files: {
          ...setUp(),
          ...t3({ claudeAgent: [40, 10], codex: [10, 5], antigravity: [3, 1] }),
        },
      },
      dispatch("Worker.implementation"),
      dispatch("Explorer.map"),
      dispatch("Reviewer.code", "--provider codex"),
      dispatch("Reviewer.security", "--provider agy"),
      dispatch("Worker.visual", "--provider claude"),
      {
        ...handed("assignment dispatch"),
        words: [...dispatch("Explorer.map").words.slice(0, 2), "--provider", "nobody"],
        env,
      },
      call("plan", { env }),
      // Used up, ahead of its pace, and read too long ago.
      {
        ...dispatch("Worker.debugging"),
        files: t3({ claudeAgent: [98, 97], codex: [70, 90], antigravity: [55, 2] }),
      },
      { ...dispatch("Explorer.lookup"), files: t3({ claudeAgent: [98, 97], codex: [85, 20] }) },
      { ...dispatch("Worker.integration"), files: t3({ claudeAgent: [99, 99], codex: [99, 99] }) },
      { ...dispatch("Reviewer.testing"), files: t3({ claudeAgent: [98, 1], grok: [5, 5] }, 2) },
      { ...dispatch("Reviewer.audit"), files: t3({ claudeAgent: [98, 1], grok: [5, 5] }) },
      {
        ...dispatch("Worker.mechanical"),
        files: {
          ...t3({ claudeAgent: [20, 10], codex: [50, 40] }),
          "../home/.holyagent/config.json": JSON.stringify({
            t3: { plans: { claude: 100, codex: 20 } },
          }),
        },
      },
      // The hook of an earlier plugin gives no brief; a prerelease of the first one that does counts.
      {
        ...dispatch("Explorer.map", "--provider agy"),
        files: { [AGY_PLUGIN]: '{"version":"0.6.4"}' },
      },
      {
        ...dispatch("Explorer.lookup", "--provider agy"),
        files: { [AGY_PLUGIN]: '{"version":"0.6.5-dev.1"}' },
      },
      // How much heavy work thinks on Claude is the person's to set.
      {
        ...dispatch("Reviewer.security", "--provider claude"),
        files: { "../home/.holyagent/config.json": '{"claude":{"heavyEffort":"low"}}' },
      },
    ],
    "local",
  )
  const promptOf = (index: number) => {
    const out = told[index]?.stdout ?? ""
    const line = /^prompt: (.+)$/m.exec(out)?.[1] ?? ""
    return line.startsWith('"') ? (JSON.parse(line) as string) : line
  }
  expect(told.at(-1)?.stdout).toContain("effort: low")
  // agy (with plugin) and claude get the one-line prompt; codex and unknown providers keep the longer one.
  expect(promptOf(1)).toMatch(
    /^Role: Worker\.mechanical \(holyagent-light-writer\)\. Assignment: assignment-/,
  )
  expect(promptOf(1).split("\n")).toHaveLength(1)
  expect(promptOf(4)).toMatch(
    /^Role: Reviewer\.security \(holyagent-heavy-reader\)\. Assignment: assignment-/,
  )
  expect(promptOf(4).split("\n")).toHaveLength(1)
  expect(promptOf(5)).toMatch(
    /^Role: Worker\.visual \(holyagent:default-visual\)\. Assignment: assignment-/,
  )
  expect(promptOf(5).split("\n")).toHaveLength(1)
  expect(promptOf(3).split("\n").length).toBeGreaterThan(1)
  expect(promptOf(3)).toContain("developer_instructions")
  // Index 11 has stale readings so Claude wins (one line); index 12 picks grok (no HolyAgent hook).
  expect(promptOf(11).split("\n")).toHaveLength(1)
  expect(promptOf(12).split("\n").length).toBeGreaterThan(1)
  expect(promptOf(12)).toContain("The records of this Assignment are in")
  expect(promptOf(12)).toContain("Unless a hook already gave you")
  expect(promptOf(14)).toContain("holyagent-cli assignment brief")
  expect(promptOf(15).split("\n")).toHaveLength(1)
})

test("the brief has all that the Assignment and its Intent say", async () => {
  const env = plugin()
  const told = await both(
    [
      call(
        "intent create --objective 'Search is fast' --requirement 'keep the API' --criterion '[metric|p95 -10%|p95 -20%] p95 of /search' --criterion 'no errors'",
        { files: setUp(), handed: "either" },
      ),
      call(
        `assignment dispatch ${draft("Reviewer.visual", "--scope 'the page' --scope more --constraint 'no \"new\" tools' --serves c1,c2")}`,
        { env, as: "one" },
      ),
      call("assignment brief $one"),
      call(
        `assignment dispatch ${draft("Worker.implementation").replace("src/Worker.implementation", ".")}`,
        { env },
      ),
      handed("assignment brief assignment-nobody"),
      handed("assignment dispatch"),
      handed("assignment dispatch --id $one --role-task Explorer.map"),
      handed(`assignment dispatch ${draft("Explorer.map")} --screen`),
      handed(`assignment dispatch ${draft("Explorer.map")} --provider codex`),
      handed(`assignment dispatch ${draft("Explorer.map")}`, {
        env: { HOLYAGENT_ROUTING_PROFILE: "x" },
      }),
      handed(`assignment dispatch ${draft("Explorer.map")} --work-tree nowhere`),
      handed("plan --all"),
    ],
    "local",
  )
  expect(told.told[2]?.stdout).toContain("then try for p95 -20%")
})

test("a full machine keeps a writer Ready, and several start in one call", async () => {
  const env = { HOLYAGENT_WRITER_BUDGET: "1" }
  const writer = (path: string, as: string) =>
    call(
      `assignment create --role-task Worker.implementation --objective x --criterion blocking:tests:y --ownership-path ${path}`,
      { as },
    )
  await both(
    [
      FIRST,
      writer("a", "one"),
      writer("b", "two"),
      writer("a/b", "three"),
      call("plan"),
      call("assignment dispatch --id $one --id $two --id $three --id $one", { env }),
      call("assignment dispatch --id $two", { env }),
      call(
        "assignment dispatch --role-task Worker.debugging --objective x --criterion blocking:tests:y --ownership-path c",
        { env },
      ),
      call("assignment list"),
      handed("assignment dispatch --id $one --id assignment-nobody", { env }),
      call("assignment dispatch --id $one --id $one", { env }),
    ],
    "branch",
  )
})

test("the next work goes to a workflow where one can run", async () => {
  const one = (role: string, as: string, more = "") =>
    call(`assignment create ${draft(role, more)}`, { as })
  await both(
    [
      FIRST,
      call("plan"),
      one("Worker.implementation", "one"),
      call("plan"),
      one("Reviewer.code", "two", "--independent-from $one"),
      call("plan"),
      one("Worker.debugging", "three", "--dependency $one"),
      one("Explorer.map", "four"),
      call("plan"),
      call("plan", { env: { HOLYAGENT_WORKFLOWS: "0" } }),
      handed("plan", { env: { HOLYAGENT_WORKFLOWS: "2" } }),
      call("plan", { files: { ".claude/settings.json": '{"disableWorkflows":true}' } }),
      call("plan", { files: { ".claude/settings.json": '{"enableWorkflows":true}' } }),
      handed("plan", {
        files: { "../home/.holyagent/config.json": '{"council":{"enable":true}}' },
      }),
    ],
    "local",
  )
})
