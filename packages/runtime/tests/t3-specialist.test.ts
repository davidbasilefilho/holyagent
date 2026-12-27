import { afterEach, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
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
afterEach(() => rm(folder, { recursive: true, force: true, maxRetries: 5 }))

const REPORT = "result: read it\nevidence:\nIt is found: src/a.ts line 1"

/** A project with an Intent, a root thread of T3 Code on Claude Code, and the thread it opens. */
const threads = async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-t3-specialist-")))
  const child = `thread:delegated-task:command%3Amcp%3A${crypto.randomUUID()}%3Adelegate-task`
  const plugin = { CLAUDE_PLUGIN_ROOT: "/plugin", PLUGIN_ROOT: join(folder, "plugin") }
  const base = { HOME: folder, HOLYAGENT_TELEMETRY: "off", ...plugin }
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
    const draft = ["--role-task", "Explorer.lookup", "--objective", "Find it"]
    const criterion = ["--criterion", "blocking:behavior:It is found"]
    const printed = await cli("assignment", "dispatch", ...draft, ...criterion, ...more)
    return decode(printed) as { id: string; target: object; prompt: string }
  }
  return {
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
  expect(
    await launched(prompt, {
      model: "claude-sonnet-5-6",
      options: [{ id: "effort", value: "medium" }],
    }),
  ).toContain(`for ${id}`)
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
  expect(first).not.toContain("## In T3 Code")
  for (const tool of ["Agent", "mcp__t3-code__delegate_task", "AskUserQuestion", "Edit"])
    expect(await use(tool), tool).toContain('"permissionDecision":"deny"')
  expect(await use("Bash")).toBe("")
  // A compaction drops the first message, so the thread is told again.
  expect(await claude("session-start", { source: "compact" })).toContain("light-reader.md")

  const stop = (last_assistant_message: string) =>
    claude("stop-reminder", { hook_event_name: "Stop", last_assistant_message })
  await stop(REPORT)
  await stop("You are welcome.")
  await cli("assignment", "close", id, "--outcome=success", "--accept=It is there", "--from-agent")
  expect(await cli("assignment", "show", id, "--full")).toContain("src/a.ts line 1")
}, 60_000)

test("a thread opened with a request of its own works as a root in T3 Code", async () => {
  const { claude } = await threads()
  const session_id = crypto.randomUUID()
  const ask = (prompt: string) =>
    claude("root-rules", { session_id, hook_event_name: "UserPromptSubmit", prompt })
  expect(await ask(received("Rename the button."))).toContain("## In T3 Code")
  expect(await ask("And its test.")).toBe("")
  const use = { hook_event_name: "PreToolUse", tool_name: "Agent" }
  expect(await claude("root-rules", use)).toBe("")
}, 60_000)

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
  await agy("agy-stop", { transcriptPath })
  await cli("assignment", "close", id, "--outcome=success", "--accept=It is there", "--from-agent")
  expect(await cli("assignment", "show", id, "--full")).toContain("src/a.ts line 1")
}, 60_000)
