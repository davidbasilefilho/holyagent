import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-reminder-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-reminder-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (env: Record<string, string>, stdin?: string) => ({
  cwd: project,
  env: { HOME: home, ...env },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(stdin),
})

/** The agent CLI as the session `session` runs it: Claude Code sets this id in every Bash call. */
const holy = (session: string | undefined, ...argv: Array<string>) =>
  Effect.runPromise(
    run(argv, host(session === undefined ? {} : { CLAUDE_CODE_SESSION_ID: session }), "agent"),
  )

type Result = Awaited<ReturnType<typeof holy>>
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code, result.stdout).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

/** The Stop payload of an idle main thread; override any field, or pass `undefined` to drop one. */
const idle = (session: string, over: Record<string, unknown> = {}) => ({
  session_id: session,
  hook_event_name: "Stop",
  stop_hook_active: false,
  background_tasks: [],
  session_crons: [],
  ...over,
})

/** Runs the Stop hook of the host protocol with a payload on stdin. */
const stop = (payload: unknown) =>
  Effect.runPromise(
    run(
      ["hook", "stop-reminder"],
      host({}, typeof payload === "string" ? payload : JSON.stringify(payload)),
      "host",
    ),
  )

/** What the hook added as context, or undefined for a silent stop. */
const reminder = async (payload: unknown): Promise<string | undefined> => {
  const result = await stop(payload)
  expect(result.code, result.stderr).toBe(0)
  expect(result.stderr).toBe("")
  if (result.stdout === "") return undefined
  const parsed = JSON.parse(result.stdout) as {
    hookSpecificOutput: { hookEventName: string; additionalContext: string }
  }
  expect(parsed.hookSpecificOutput.hookEventName).toBe("Stop")
  return parsed.hookSpecificOutput.additionalContext
}

const openIntent = async (session: string | undefined, objective = "Ship the report") =>
  String(data(await holy(session, "intent", "create", `--objective=${objective}`))["id"])

const openAssignment = async (session: string | undefined, objective = "Build the report") =>
  String(
    data(
      await holy(
        session,
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        `--objective=${objective}`,
        "--criterion=blocking:behavior:it works",
        "--ownership-path=src",
      ),
    )["id"],
  )

/** The state folder of the project: where the per-clone reminder files live. */
const reminderFiles = (...parts: Array<string>) =>
  join(project, ".holyagent", "local", "reminders", ...parts)

const APPROVAL = "yes, skip it twice"

describe("the Stop hook reminds only when nothing runs", () => {
  test("an idle session with its own open Intent and Assignment is reminded of both", async () => {
    const intent = await openIntent("session-a")
    const work = await openAssignment("session-a")
    const text = await reminder(idle("session-a"))
    expect(text).toContain(intent)
    expect(text).toContain("Ship the report")
    expect(text).toContain(work)
    expect(text).toContain("Build the report")
    // The root is told what to do about each item, with the commands and the need for the user.
    expect(text).toContain("holyagent-cli intent snooze")
    expect(text).toContain("holyagent-cli intent park")
    expect(text).toContain("--user-answer")
  })

  test("the goal criteria still lacking accepted support are listed with their Intent", async () => {
    await holy("session-a", "intent", "create", "--objective=Faster", "--criterion=p95 drops")
    const text = await reminder(idle("session-a"))
    expect(text).toContain("goal criteria without accepted support: c1")
  })

  test.each([
    ["a shell task", { id: "t1", type: "shell", status: "running", command: "tail -f log" }],
    ["a subagent", { id: "t2", type: "subagent", status: "running", agent_type: "holyagent:x" }],
    ["a monitor", { id: "t3", type: "monitor", status: "running", server: "s", tool: "t" }],
    ["a workflow", { id: "t4", type: "workflow", status: "running", name: "review" }],
    ["a teammate", { id: "t5", type: "teammate", status: "running" }],
    ["a child cloud session", { id: "t6", type: "cloud session", status: "running" }],
    ["an MCP task", { id: "t7", type: "MCP task", status: "running", server: "s", tool: "t" }],
  ])("%s that still runs keeps the hook silent", async (_name, task) => {
    await openIntent("session-a")
    expect(await reminder(idle("session-a", { background_tasks: [task] }))).toBeUndefined()
    // The same stop with the task gone is reminded, so the silence was the task's.
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("a scheduled wakeup keeps the hook silent", async () => {
    await openIntent("session-a")
    const cron = { id: "c1", schedule: "0 9 * * 1-5", recurring: true, prompt: "check the build" }
    expect(await reminder(idle("session-a", { session_crons: [cron] }))).toBeUndefined()
  })

  test.each([
    ["background_tasks absent", { background_tasks: undefined }],
    ["session_crons absent", { session_crons: undefined }],
    ["both lists absent", { background_tasks: undefined, session_crons: undefined }],
    ["background_tasks not a list", { background_tasks: "none" }],
    ["stop_hook_active absent", { stop_hook_active: undefined }],
    ["a continuation of a stop hook", { stop_hook_active: true }],
    ["another event", { hook_event_name: "SubagentStop" }],
    ["a subagent's stop", { agent_id: "agent-1" }],
  ])("%s keeps the hook silent", async (_name, over) => {
    await openIntent("session-a")
    expect(await reminder(idle("session-a", over))).toBeUndefined()
  })

  test("only the session that opened or used the item is reminded", async () => {
    await openIntent("session-a")
    expect(await reminder(idle("session-b"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("a session that put another session's Intent in use or updated it is reminded of it", async () => {
    const intent = await openIntent("session-a")
    await openIntent("session-a", "Second")
    data(await holy("session-b", "intent", "use", intent))
    expect(await reminder(idle("session-b"))).toContain(intent)
    data(await holy("session-c", "intent", "update", intent, "--assumption=none"))
    expect(await reminder(idle("session-c"))).toContain(intent)
  })

  test("a command outside a session records nothing, so no session is reminded", async () => {
    await openIntent(undefined)
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })

  test("a closed Intent and its settled Assignments are not listed", async () => {
    await openIntent("session-a")
    await openAssignment("session-a")
    data(await holy("session-a", "intent", "close", "--reason=done", "--drop=not needed"))
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })

  test("a project with no state folder is silent", async () => {
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })
})

describe("the reminder fires at most once per idle stop and never blocks", () => {
  test("a continuation of the reminder's own turn gets none", async () => {
    await openIntent("session-a")
    expect(await reminder(idle("session-a"))).toBeDefined()
    expect(await reminder(idle("session-a", { stop_hook_active: true }))).toBeUndefined()
  })

  test("a second stop right after a reminder is silent even if the host says it is no continuation", async () => {
    await openIntent("session-a")
    expect(await reminder(idle("session-a"))).toBeDefined()
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })

  test("a later idle stop is reminded again", async () => {
    await openIntent("session-a")
    expect(await reminder(idle("session-a"))).toBeDefined()
    await writeFile(reminderFiles("fired", "session-a.json"), JSON.stringify({ at: 1 }))
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("another session's reminder does not silence this one", async () => {
    const intent = await openIntent("session-a")
    await holy("session-b", "intent", "use", intent)
    expect(await reminder(idle("session-a"))).toBeDefined()
    expect(await reminder(idle("session-b"))).toBeDefined()
  })

  test("unreadable state is silent and exits 0, so it never blocks the stop", async () => {
    await openIntent("session-a")
    const files = await readdir(join(project, ".holyagent", "intents"))
    await writeFile(join(project, ".holyagent", "intents", files[0] ?? "", "intent.json"), "{ nope")
    const result = await stop(idle("session-a"))
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: "",
      stderr: "",
    })
  })

  test("an unusable payload fails without the exit 2 that blocks a stop", async () => {
    for (const payload of ["not json", "[]", ""]) {
      const result = await stop(payload)
      expect(result.code).toBe(1)
      expect(result.stdout).toBe("")
    }
  })

  test("a session id that is not a safe file name is silent", async () => {
    await openIntent("session-a")
    expect(await reminder(idle("../session-a"))).toBeUndefined()
  })
})

describe("snooze", () => {
  test("is refused without the user's answer and records nothing", async () => {
    const intent = await openIntent("session-a")
    const missing = await holy("session-a", "intent", "snooze", "--stops=2")
    expect(missing.code).toBe(2)
    expect(missing.stdout).toContain("--user-answer")
    const blank = await holy("session-a", "intent", "snooze", "--stops=2", "--user-answer=   ")
    expect(blank.code).toBe(2)
    expect(data(await holy("session-a", "intent", "show", intent))["snooze"]).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("needs a whole number of stops of at least 1", async () => {
    await openIntent("session-a")
    for (const stops of ["0", "-1", "1.5", "two", ""]) {
      const result = await holy(
        "session-a",
        "intent",
        "snooze",
        `--stops=${stops}`,
        "--user-answer=ok",
      )
      expect(result.code, stops).toBe(2)
    }
    const none = await holy("session-a", "intent", "snooze", "--user-answer=ok")
    expect(none.code).toBe(2)
  })

  test("records the user's answer in the Intent and keeps it out for N idle stops, then returns", async () => {
    const intent = await openIntent("session-a")
    const snoozed = data(
      await holy("session-a", "intent", "snooze", intent, "--stops=2", `--user-answer=${APPROVAL}`),
    )
    expect(snoozed["snooze"]).toMatchObject({ stops: 2, userAnswer: APPROVAL })
    expect(data(await holy("session-a", "intent", "show", intent))["snooze"]).toMatchObject({
      stops: 2,
      userAnswer: APPROVAL,
    })
    // Each idle stop counts one down: two silent stops, then the reminder is back.
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toContain(intent)
  })

  test("a stop that is not idle, or ends a reminder's turn, does not count down", async () => {
    const intent = await openIntent("session-a")
    await holy("session-a", "intent", "snooze", intent, "--stops=1", `--user-answer=${APPROVAL}`)
    const busy = { background_tasks: [{ id: "t", type: "shell", status: "running" }] }
    expect(await reminder(idle("session-a", busy))).toBeUndefined()
    expect(await reminder(idle("session-a", { stop_hook_active: true }))).toBeUndefined()
    expect(await reminder(idle("session-a", { background_tasks: undefined }))).toBeUndefined()
    // The one idle stop is still ahead, and it is the one that counts.
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toContain(intent)
  })

  test("a snoozed Assignment is out while its Intent is still listed", async () => {
    const intent = await openIntent("session-a")
    const work = await openAssignment("session-a")
    const snoozed = data(
      await holy(
        "session-a",
        "assignment",
        "snooze",
        work,
        "--stops=1",
        `--user-answer=${APPROVAL}`,
      ),
    )
    expect(snoozed["snooze"]).toMatchObject({ stops: 1, userAnswer: APPROVAL })
    const text = await reminder(idle("session-a"))
    expect(text).toContain(intent)
    expect(text).not.toContain(work)
  })

  test("an Assignment snooze is refused without the answer and for settled work", async () => {
    await openIntent("session-a")
    const work = await openAssignment("session-a")
    expect((await holy("session-a", "assignment", "snooze", work, "--stops=1")).code).toBe(2)
    data(await holy("session-a", "intent", "close", "--reason=done", "--drop=not needed"))
    const closed = await holy(
      "session-a",
      "assignment",
      "snooze",
      work,
      "--stops=1",
      `--user-answer=${APPROVAL}`,
    )
    expect(closed.code).toBe(3)
  })

  test("a new snooze of the same item starts its count again", async () => {
    const intent = await openIntent("session-a")
    await holy("session-a", "intent", "snooze", intent, "--stops=1", `--user-answer=${APPROVAL}`)
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toContain(intent)
    await new Promise((resolve) => setTimeout(resolve, 5))
    await holy("session-a", "intent", "snooze", intent, "--stops=1", `--user-answer=${APPROVAL}`)
    await writeFile(reminderFiles("fired", "session-a.json"), JSON.stringify({ at: 1 }))
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })
})

describe("park", () => {
  test("is refused without the user's answer or the reason, and records nothing", async () => {
    const intent = await openIntent("session-a")
    expect((await holy("session-a", "intent", "park", "--reason=blocked on legal")).code).toBe(2)
    expect((await holy("session-a", "intent", "park", `--user-answer=${APPROVAL}`)).code).toBe(2)
    expect(data(await holy("session-a", "intent", "show", intent))["parked"]).toBeUndefined()
  })

  test("keeps the Intent and its Assignments out until resume, and shows in show and list", async () => {
    const intent = await openIntent("session-a")
    const work = await openAssignment("session-a")
    const parked = data(
      await holy(
        "session-a",
        "intent",
        "park",
        intent,
        "--reason=blocked on legal",
        `--user-answer=${APPROVAL}`,
      ),
    )
    expect(parked["parked"]).toMatchObject({ reason: "blocked on legal", userAnswer: APPROVAL })
    expect(data(await holy("session-a", "intent", "show", intent))["parked"]).toMatchObject({
      reason: "blocked on legal",
    })
    const list = data(await holy("session-a", "intent", "list"))["intents"] as Array<
      Record<string, unknown>
    >
    expect(list.find((row) => row["id"] === intent)?.["parked"]).toBe("blocked on legal")
    // Parked work stays out for any number of idle stops.
    for (let stops = 0; stops < 3; stops += 1)
      expect(await reminder(idle("session-a"))).toBeUndefined()
    data(await holy("session-a", "intent", "resume", intent))
    const text = await reminder(idle("session-a"))
    expect(text).toContain(intent)
    expect(text).toContain(work)
    expect(data(await holy("session-a", "intent", "show", intent))["parked"]).toBeUndefined()
  })

  test("a repeat park, a resume of an Intent that is not parked and a snooze of a parked one are refused", async () => {
    const intent = await openIntent("session-a")
    expect((await holy("session-a", "intent", "resume", intent)).code).toBe(3)
    await holy("session-a", "intent", "park", intent, "--reason=r", `--user-answer=${APPROVAL}`)
    expect(
      (await holy("session-a", "intent", "park", intent, "--reason=r", `--user-answer=${APPROVAL}`))
        .code,
    ).toBe(3)
    expect(
      (
        await holy(
          "session-a",
          "intent",
          "snooze",
          intent,
          "--stops=1",
          `--user-answer=${APPROVAL}`,
        )
      ).code,
    ).toBe(3)
  })

  test("the park is part of the Intent's record, so it survives another session and a handoff", async () => {
    const intent = await openIntent("session-a")
    await holy("session-a", "intent", "park", intent, "--reason=r", `--user-answer=${APPROVAL}`)
    expect(data(await holy("session-z", "intent", "show", intent))["parked"]).toMatchObject({
      userAnswer: APPROVAL,
    })
    const files = await readdir(join(project, ".holyagent", "intents"))
    const record = await Bun.file(
      join(project, ".holyagent", "intents", files[0] ?? "", "intent.json"),
    ).json()
    expect(record.parked).toMatchObject({ reason: "r", userAnswer: APPROVAL })
  })

  test("status and handoff show the park and the snooze, so a parked Intent is not read as active", async () => {
    const intent = await openIntent("session-a")
    const other = await openIntent("session-a", "Second")
    const work = await openAssignment("session-a")
    await holy(
      "session-a",
      "intent",
      "park",
      intent,
      "--reason=blocked on legal",
      `--user-answer=${APPROVAL}`,
    )
    await holy("session-a", "assignment", "snooze", work, "--stops=3", `--user-answer=${APPROVAL}`)
    const status = data(await holy("session-a", "status"))["intents"] as Array<
      Record<string, unknown>
    >
    expect(status.find((row) => row["id"] === intent)?.["parked"]).toBe("blocked on legal")
    expect(status.find((row) => row["id"] === other)?.["parked"]).toBeUndefined()
    const handoff = data(await holy("session-a", "handoff"))["intents"] as Array<
      Record<string, unknown>
    >
    expect(handoff.find((row) => row["id"] === intent)?.["parked"]).toMatchObject({
      reason: "blocked on legal",
      userAnswer: APPROVAL,
    })
    expect(handoff.find((row) => row["id"] === other)?.["parked"]).toBeUndefined()
    const assignments = handoff.flatMap(
      (row) => row["assignments"] as Array<Record<string, unknown>>,
    )
    expect(assignments.find((row) => row["id"] === work)?.["snooze"]).toMatchObject({ stops: 3 })
  })

  test("closing a parked Intent drops the park with it", async () => {
    const intent = await openIntent("session-a")
    await holy("session-a", "intent", "park", intent, "--reason=r", `--user-answer=${APPROVAL}`)
    data(await holy("session-a", "intent", "close", "--reason=done"))
    const closed = data(await holy("session-a", "intent", "show", intent))
    expect(closed["state"]).toBe("Closed")
    expect(closed["parked"]).toBeUndefined()
  })
})
