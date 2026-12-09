import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createEventBus, type ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { Effect } from "effect"

import { StdinMissing } from "../../../runtime/src/cli/errors.ts"
import { run } from "../../../runtime/src/cli/program.ts"
import { piPackageSource } from "../../../runtime/src/config/pi-packages.ts"
import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import {
  createWorkTracker,
  REMINDER_MESSAGE,
  registerReminder,
  type ReminderOptions,
} from "../src/extension.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-pi-reminder-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-pi-reminder-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

/** The agent CLI as the Pi session `session` runs it: Pi's bash tool sets `PI_SESSION_ID`. */
const holy = (session: string, ...argv: Array<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: project,
        env: { HOME: home, HOLYAGENT_HOST: "pi", PI_SESSION_ID: session },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )

const openIntent = async (session: string, objective = "Ship the report") => {
  const result = await holy(session, "intent", "create", `--objective=${objective}`)
  expect(result.code, result.stdout).toBe(0)
  const id = /^id: (intent-\S+)$/m.exec(result.stdout)?.[1]
  expect(id).toBeDefined()
  return id ?? ""
}

/** An Intent of the session with one Assignment dispatched and so Running: work in flight. */
const runningWork = async (session: string, objective = "Ship the report") => {
  const intent = await openIntent(session, objective)
  const created = await holy(
    session,
    "assignment",
    "create",
    "--role-task=Worker.implementation",
    "--objective=Build the report",
    "--criterion=blocking:behavior:it works",
    "--ownership-path=src",
  )
  expect(created.code, created.stdout).toBe(0)
  const work = /^id: (assignment-\S+)$/m.exec(created.stdout)?.[1] ?? ""
  expect(work).not.toBe("")
  const dispatched = await holy(session, "assignment", "dispatch", `--id=${work}`)
  expect(dispatched.code, dispatched.stdout).toBe(0)
  return { intent, work }
}

type Handler = (event: unknown, ctx: unknown) => unknown

/** A session of the extension with the Pi parts it uses; `state` is what the fake host reports. */
const session = (
  options: Partial<ReminderOptions> & {
    readonly id?: string
    readonly bus?: unknown
    readonly tools?: unknown
  } = {},
) => {
  const handlers = new Map<string, Array<Handler>>()
  const sent: Array<{ message: Record<string, unknown>; options: unknown }> = []
  const bus = "bus" in options ? options.bus : createEventBus()
  const env: Record<string, string | undefined> = { HOME: home, HOLYAGENT_HOST: "pi" }
  const pi = {
    events: bus,
    getAllTools: () => {
      if (options.tools instanceof Error) throw options.tools
      return options.tools ?? []
    },
    on: (event: string, handler: Handler) => {
      handlers.set(event, [...(handlers.get(event) ?? []), handler])
      return () => undefined
    },
    sendMessage: (message: Record<string, unknown>, sendOptions: unknown) => {
      sent.push({ message, options: sendOptions })
    },
  } as unknown as ExtensionAPI
  registerReminder(pi, {
    env,
    isChild: options.isChild ?? (() => false),
    off: options.off ?? (() => false),
  })
  const state = { idle: true, pending: false, id: options.id ?? "pi-session-a" }
  const ctx = {
    cwd: project,
    isIdle: () => state.idle,
    hasPendingMessages: () => state.pending,
    sessionManager: { getSessionId: () => state.id },
  }
  const fire = async (event: string, payload: unknown = {}) => {
    for (const handler of handlers.get(event) ?? []) await handler(payload, ctx)
  }
  return {
    env,
    sent,
    state,
    fire,
    settle: (aborted = false) => fire("agent_settled", { type: "agent_settled", aborted }),
    bus: bus as ReturnType<typeof createEventBus>,
  }
}

describe("the Pi reminder", () => {
  test("a settled root with its own Running Assignment gets one reminder that starts a turn", async () => {
    const { work } = await runningWork("pi-session-a")
    const pi = session()
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
    expect(pi.sent[0]?.message).toMatchObject({ customType: REMINDER_MESSAGE, display: true })
    expect(String(pi.sent[0]?.message["content"])).toContain(work)
    expect(pi.sent[0]?.options).toEqual({ triggerTurn: true })
  })

  test("an open Intent with nothing Running gets no reminder", async () => {
    await openIntent("pi-session-a")
    const pi = session()
    await pi.settle()
    expect(pi.sent).toHaveLength(0)
  })

  test("a running subagent keeps it silent until the subagent completes", async () => {
    await runningWork("pi-session-a")
    const pi = session()
    pi.bus.emit("subagents:started", { id: "agent-1" })
    await pi.settle()
    expect(pi.sent).toHaveLength(0)
    pi.bus.emit("subagents:completed", { id: "agent-1" })
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
  })

  test("a failed subagent no longer counts as running", async () => {
    await runningWork("pi-session-a")
    const pi = session()
    pi.bus.emit("subagents:created", { id: "agent-1" })
    pi.bus.emit("subagents:failed", { id: "agent-1" })
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
  })

  test("a workflow has no completion event, so it keeps the session silent", async () => {
    await runningWork("pi-session-a")
    const pi = session()
    await pi.fire("tool_call", { toolName: "SubagentWorkflow", input: {} })
    await pi.settle()
    expect(pi.sent).toHaveLength(0)
  })

  test("when Pi cannot tell what runs (no bus, a subscription that fails, a disposed package, an Agent tool from another package, an unreadable tool list) it is silent", async () => {
    await runningWork("pi-session-a")
    const foreignAgent = { name: "Agent", sourceInfo: { origin: "package", source: "npm:other" } }
    for (const options of [
      { bus: undefined },
      { bus: { on: () => 1 } },
      { tools: [foreignAgent] },
      { tools: new Error("tools are not available yet") },
    ]) {
      const pi = session(options)
      await pi.settle()
      expect(pi.sent).toHaveLength(0)
    }
    const disposed = session()
    disposed.bus.emit("subagents:disposed", {})
    await disposed.settle()
    expect(disposed.sent).toHaveLength(0)
  })

  test("an Agent tool from the pinned subagent package, or none, leaves the events trusted", async () => {
    await runningWork("pi-session-a")
    const pinned = {
      name: "Agent",
      sourceInfo: { origin: "package", source: piPackageSource("@tintinweb/pi-subagents") },
    }
    const withPinned = session({ tools: [pinned] })
    await withPinned.settle()
    expect(withPinned.sent).toHaveLength(1)
  })

  test("a run that is not idle, has queued messages or was aborted gets none", async () => {
    await runningWork("pi-session-a")
    const pi = session()
    pi.state.idle = false
    await pi.settle()
    pi.state.idle = true
    pi.state.pending = true
    await pi.settle()
    pi.state.pending = false
    await pi.settle(true)
    expect(pi.sent).toHaveLength(0)
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
  })

  test("a specialist session, or one with HolyAgent off, gets none", async () => {
    await runningWork("pi-session-a")
    for (const options of [{ isChild: () => true }, { off: () => true }]) {
      const pi = session(options)
      await pi.settle()
      expect(pi.sent).toHaveLength(0)
    }
  })

  test("only the session that opened the item is reminded", async () => {
    await runningWork("pi-session-a")
    const other = session({ id: "pi-session-b" })
    await other.settle()
    expect(other.sent).toHaveLength(0)
  })

  test("the turn the reminder starts gets none; the next input from the user allows one", async () => {
    await runningWork("pi-session-a")
    const pi = session()
    await pi.settle()
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
    await pi.fire("input", { type: "input", text: "hi", source: "extension" })
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
    await pi.fire("input", { type: "input", text: "hi", source: "interactive" })
    await pi.settle()
    expect(pi.sent).toHaveLength(2)
  })

  test("a snooze counts down one per settled idle run and ends", async () => {
    const { work } = await runningWork("pi-session-a")
    const snoozed = await holy(
      "pi-session-a",
      "assignment",
      "snooze",
      work,
      "--stops=2",
      "--user-answer=skip it twice",
    )
    expect(snoozed.code, snoozed.stdout).toBe(0)
    const pi = session()
    await pi.settle()
    await pi.settle()
    expect(pi.sent).toHaveLength(0)
    await pi.settle()
    expect(pi.sent).toHaveLength(1)
  })

  test("a parked Intent's Running Assignments are never reminded of", async () => {
    const { intent } = await runningWork("pi-session-a")
    const parked = await holy(
      "pi-session-a",
      "intent",
      "park",
      intent,
      "--reason=waiting on legal",
      "--user-answer=leave it",
    )
    expect(parked.code, parked.stdout).toBe(0)
    const pi = session()
    await pi.settle()
    await pi.settle()
    expect(pi.sent).toHaveLength(0)
  })

  test("a failing state read is no reminder and no error", async () => {
    const pi = session()
    await expect(pi.settle()).resolves.toBeUndefined()
    expect(pi.sent).toHaveLength(0)
  })
})

describe("the work tracker", () => {
  test("is idle only after every started agent ended", () => {
    const bus = createEventBus()
    const tracker = createWorkTracker(bus)
    expect(tracker.idle()).toBe(true)
    bus.emit("subagents:started", { id: "a" })
    bus.emit("subagents:started", { id: "b" })
    bus.emit("subagents:completed", { id: "a" })
    expect(tracker.idle()).toBe(false)
    bus.emit("subagents:failed", { id: "b" })
    expect(tracker.idle()).toBe(true)
  })

  test("stops listening once disposed and then cannot tell", () => {
    const bus = createEventBus()
    const tracker = createWorkTracker(bus)
    tracker.dispose()
    expect(tracker.idle()).toBe(false)
  })
})
