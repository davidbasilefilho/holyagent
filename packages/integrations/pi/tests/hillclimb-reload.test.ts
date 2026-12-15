import { describe, expect, test } from "bun:test"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import {
  RELOAD_SKILLS_COMMAND,
  registerSkillReload,
  type SkillReloadOptions,
  skillsChanged,
  type ToolResultLike,
} from "../src/hillclimb-reload.ts"

type Handler = (event: unknown) => unknown

/** The Pi parts the handoff uses, with what it sent and registered recorded. */
const session = (options: Partial<SkillReloadOptions> = {}) => {
  const handlers = new Map<string, Array<Handler>>()
  const sent: Array<{ text: string; options: unknown }> = []
  const commands = new Map<string, { handler: (args: string, ctx: unknown) => Promise<void> }>()
  const pi = {
    on: (event: string, handler: Handler) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
      return () => undefined
    },
    sendUserMessage: (text: string, sendOptions: unknown) => {
      sent.push({ text, options: sendOptions })
    },
    registerCommand: (
      name: string,
      command: { handler: (args: string, ctx: unknown) => Promise<void> },
    ) => {
      commands.set(name, command)
    },
  } as unknown as ExtensionAPI
  registerSkillReload(pi, { isChild: () => false, off: () => false, ...options })
  const fire = (event: string, payload: unknown = {}) => {
    for (const handler of handlers.get(event) ?? []) handler(payload)
  }
  return {
    sent,
    commands,
    result: (event: ToolResultLike) => fire("tool_result", { type: "tool_result", ...event }),
    settle: (aborted = false) => fire("agent_settled", { type: "agent_settled", aborted }),
    start: () => fire("session_start", { reason: "startup" }),
  }
}

const shell = (command: string, output: string, isError = false): ToolResultLike => ({
  toolName: "bash",
  input: { command },
  content: [{ type: "text", text: output }],
  isError,
})

const changed =
  "name: faster-build\nstate: approved\nskillChanged: true\nread: .agents/skills/x/SKILL.md"
const unchanged = "name: faster-build\nstate: approved\nskillChanged: false"

describe("which tool results change the skill list", () => {
  test.each([
    ["holyagent-cli hillclimb save --from benchmark/hillclimb.md"],
    ["cd packages && holyagent-cli hillclimb start frontend-benchmark"],
    ["holyagent-cli hillclimb approve ui --user-answer yes"],
    ["holyagent-cli hillclimb remove ui"],
  ])("%s, when it wrote a skill", (command) => {
    expect(skillsChanged(shell(command, changed))).toBe(true)
  })

  test("a hillclimb command that left the skills as they were changes nothing", () => {
    expect(skillsChanged(shell("holyagent-cli hillclimb save --from x.md", unchanged))).toBe(false)
  })

  test("a failed call, another command and a read-only hillclimb command change nothing", () => {
    expect(skillsChanged(shell("holyagent-cli hillclimb save --from x.md", changed, true))).toBe(
      false,
    )
    expect(skillsChanged(shell("holyagent-cli intent create --objective=x", changed))).toBe(false)
    expect(skillsChanged(shell("holyagent-cli hillclimb list", changed))).toBe(false)
    expect(skillsChanged(shell("echo holyagent-cli hillclimb-save", changed))).toBe(false)
    expect(
      skillsChanged({ toolName: "read", input: { path: "a" }, content: [], isError: false }),
    ).toBe(false)
  })

  test("a native hillclimb tool says so in its result", () => {
    const native = (data: unknown, isError = false): ToolResultLike => ({
      toolName: "holyagent_hillclimb_save",
      input: {},
      content: [{ type: "text", text: "name: x" }],
      details: { ok: true, data },
      isError,
    })

    expect(skillsChanged(native({ skillChanged: true }))).toBe(true)
    expect(skillsChanged(native({ skillChanged: false }))).toBe(false)
    expect(skillsChanged(native({}))).toBe(false)
    expect(skillsChanged(native({ skillChanged: true }, true))).toBe(false)
    expect(
      skillsChanged({ ...native({ skillChanged: true }), toolName: "holyagent_hillclimb_list" }),
    ).toBe(false)
  })
})

describe("the Pi reload handoff", () => {
  test("a skill written during a turn is reloaded once, when the turn settles", () => {
    const pi = session()

    pi.result(shell("holyagent-cli hillclimb save --from d.md", changed))
    expect(pi.sent).toEqual([])
    pi.settle()

    expect(pi.sent).toEqual([
      { text: `/${RELOAD_SKILLS_COMMAND}`, options: { expandPromptTemplates: true } },
    ])
    pi.settle()
    expect(pi.sent).toHaveLength(1)
  })

  test("several skill writes in one turn ask for one reload", () => {
    const pi = session()

    pi.result(shell("holyagent-cli hillclimb save --from a.md", changed))
    pi.result(shell("holyagent-cli hillclimb start a", changed))
    pi.settle()

    expect(pi.sent).toHaveLength(1)
  })

  test("a turn that wrote no skill sends nothing", () => {
    const pi = session()

    pi.result(shell("holyagent-cli hillclimb start a", unchanged))
    pi.result(shell("bun test", "pass"))
    pi.settle()

    expect(pi.sent).toEqual([])
  })

  test("an aborted run keeps the request for the next settle", () => {
    const pi = session()

    pi.result(shell("holyagent-cli hillclimb save --from d.md", changed))
    pi.settle(true)
    expect(pi.sent).toEqual([])
    pi.settle()

    expect(pi.sent).toHaveLength(1)
  })

  test("a new session forgets a request left over from the one before", () => {
    const pi = session()

    pi.result(shell("holyagent-cli hillclimb save --from d.md", changed))
    pi.start()
    pi.settle()

    expect(pi.sent).toEqual([])
  })

  test("a specialist the package launched, or a session with HolyAgent off, is never reloaded", () => {
    for (const options of [{ isChild: () => true }, { off: () => true }]) {
      const pi = session(options)

      pi.result(shell("holyagent-cli hillclimb save --from d.md", changed))
      pi.settle()

      expect(pi.sent).toEqual([])
    }
  })

  test("registers the command the handoff sends, which reloads Pi", async () => {
    const pi = session()
    let reloads = 0

    await pi.commands.get(RELOAD_SKILLS_COMMAND)?.handler("", {
      reload: () => {
        reloads += 1
        return Promise.resolve()
      },
    })

    expect(pi.commands.has(RELOAD_SKILLS_COMMAND)).toBe(true)
    expect(reloads).toBe(1)
  })
})
