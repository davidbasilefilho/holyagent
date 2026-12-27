import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CAPABILITIES } from "../src/native/catalog.ts"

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

const openAssignment = async (
  session: string | undefined,
  objective = "Build the report",
  ownership = "src",
) =>
  String(
    data(
      await holy(
        session,
        "assignment",
        "create",
        "--role-task=Worker.implementation",
        `--objective=${objective}`,
        "--criterion=blocking:behavior:it works",
        `--ownership-path=${ownership}`,
      ),
    )["id"],
  )

/**
 * An Assignment of the session that is Running: dispatched to a specialist, under a new Intent
 * unless `withIntent` is false (the session already has one in use).
 */
const runningAssignment = async (
  session: string | undefined,
  objective = "Build the report",
  ownership = "src",
  withIntent = true,
) => {
  if (withIntent) await openIntent(session)
  const id = await openAssignment(session, objective, ownership)
  data(await holy(session, "assignment", "dispatch", `--id=${id}`))
  return id
}

/** The state folder of the project: where the per-clone reminder files live. */
const reminderFiles = (...parts: Array<string>) =>
  join(project, ".holyagent", "local", "reminders", ...parts)

const APPROVAL = "yes, skip it twice"

describe("the Stop hook reminds only when nothing runs", () => {
  test("an idle session with a Running Assignment is told to check its agent, and nothing else", async () => {
    const work = await runningAssignment("session-a")
    const text = await reminder(idle("session-a"))
    expect(text).toContain(work)
    expect(text).toContain("Build the report")
    expect(text).toContain("holyagent-cli assignment close <id> --outcome interrupted")
    // Nothing is asked of the user, and no command to snooze or park is pushed.
    for (const mandate of ["Settle each item", "never stop", "--user-answer", "snooze", "park"])
      expect({ mandate, found: text?.includes(mandate) }).toEqual({ mandate, found: false })
  })

  test("messages newer than the session's last record are pointed out once", async () => {
    await openIntent("session-a")
    const transcript = join(project, "transcript.jsonl")
    const line = (minutes: number, over: Record<string, unknown>) =>
      JSON.stringify({ timestamp: new Date(Date.now() + minutes * 60_000).toISOString(), ...over })
    const queued = (commandMode: string) => ({
      type: "attachment",
      attachment: { type: "queued_command", commandMode },
    })
    const payload = idle("session-a", { transcript_path: transcript })
    // Recorded since, or sent by the host and not by a person.
    const nothingNew = [
      line(-5, queued("prompt")),
      line(5, queued("task-notification")),
      line(5, { type: "user", promptSource: "system" }),
      line(5, { type: "user", message: { content: "a tool result" } }),
    ]
    await writeFile(transcript, nothingNew.join("\n"))
    expect(await reminder(payload)).toBeUndefined()
    const sent = [line(5, queued("prompt")), line(6, { type: "user", promptSource: "sdk" })]
    await writeFile(transcript, [...nothingNew, ...sent].join("\n"))
    expect(await reminder(payload)).toContain("2 messages came after")
    expect(await reminder(payload)).toBeUndefined()
  })

  test("a background task that still runs keeps the hook silent", async () => {
    await runningAssignment("session-a")
    const task = { id: "t1", type: "shell", status: "running", command: "tail -f log" }
    expect(await reminder(idle("session-a", { background_tasks: [task] }))).toBeUndefined()
    // The same stop with the task gone is reminded, so the silence was the task's.
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("a scheduled wakeup keeps the hook silent", async () => {
    await runningAssignment("session-a")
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
    await runningAssignment("session-a")
    expect(await reminder(idle("session-a", over))).toBeUndefined()
  })

  test("a session that took another session's Assignment up by a recorded change is reminded of it", async () => {
    const work = await runningAssignment("session-a")
    expect(await reminder(idle("session-b"))).toBeUndefined()
    data(await holy("session-b", "assignment", "record", work, "--agent=agent-b"))
    expect(await reminder(idle("session-b"))).toContain(work)
  })

  test("a project with no state folder is silent", async () => {
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })
})

describe("the reminder fires at most once per idle stop and never blocks", () => {
  test("a second stop right after a reminder is silent even if the host says it is no continuation", async () => {
    await runningAssignment("session-a")
    expect(await reminder(idle("session-a"))).toBeDefined()
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })

  test("a later idle stop is reminded again", async () => {
    await runningAssignment("session-a")
    expect(await reminder(idle("session-a"))).toBeDefined()
    await writeFile(reminderFiles("fired", "session-a.json"), JSON.stringify({ at: 1 }))
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("unreadable state is silent and exits 0, so it never blocks the stop", async () => {
    await runningAssignment("session-a")
    const files = await readdir(join(project, ".holyagent", "intents"))
    await writeFile(join(project, ".holyagent", "intents", files[0] ?? "", "intent.json"), "{ nope")
    const result = await stop(idle("session-a"))
    expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
      code: 0,
      stdout: "",
      stderr: "",
    })
  })

  test("a link in place of the per-clone folder is refused, and nothing is written through it", async () => {
    await runningAssignment("session-a")
    const elsewhere = await realpath(await mkdtemp(join(tmpdir(), "holyagent-elsewhere-")))
    try {
      const local = join(project, ".holyagent", "local")
      await rm(local, { recursive: true, force: true })
      await symlink(elsewhere, local, "dir")
      // Every writer of the folder: a command that takes the state lock, and the hook's own marker.
      const created = await holy("session-a", "intent", "create", "--objective=Through the link")
      expect(created.code).not.toBe(0)
      expect(await reminder(idle("session-a"))).toBeUndefined()
      expect(await readdir(elsewhere)).toEqual([])
    } finally {
      await rm(elsewhere, { recursive: true, force: true, maxRetries: 5 })
    }
  })

  test("an unusable payload fails without the exit 2 that blocks a stop", async () => {
    for (const payload of ["not json", "[]", ""]) {
      const result = await stop(payload)
      expect(result.code).toBe(1)
      expect(result.stdout).toBe("")
    }
  })

  test("a session id that is not a safe file name is silent", async () => {
    await runningAssignment("session-a")
    expect(await reminder(idle("../session-a"))).toBeUndefined()
  })
})

describe("snooze", () => {
  test("is refused without the user's answer and records nothing", async () => {
    const intent = await openIntent("session-a")
    const work = await runningAssignment("session-a", undefined, undefined, false)
    for (const [kind, id] of [
      ["intent", intent],
      ["assignment", work],
    ] as const) {
      const missing = await holy("session-a", kind, "snooze", id, "--stops=2")
      expect(missing.code).toBe(2)
      expect(missing.stdout).toContain("--user-answer")
      const blank = await holy("session-a", kind, "snooze", id, "--stops=2", "--user-answer=   ")
      expect(blank.code).toBe(2)
    }
    expect(data(await holy("session-a", "intent", "show", intent))["snooze"]).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("records the user's answer in the Intent's record", async () => {
    const intent = await openIntent("session-a")
    const snoozed = data(
      await holy("session-a", "intent", "snooze", intent, "--stops=2", `--user-answer=${APPROVAL}`),
    )
    expect(snoozed["snooze"]).toMatchObject({ stops: 2, userAnswer: APPROVAL })
    expect(data(await holy("session-a", "intent", "show", intent))["snooze"]).toMatchObject({
      stops: 2,
      userAnswer: APPROVAL,
    })
  })

  test("keeps a Running Assignment out for N idle stops, then it returns", async () => {
    const work = await runningAssignment("session-a")
    const snoozed = data(
      await holy(
        "session-a",
        "assignment",
        "snooze",
        work,
        "--stops=2",
        `--user-answer=${APPROVAL}`,
      ),
    )
    expect(snoozed["snooze"]).toMatchObject({ stops: 2, userAnswer: APPROVAL })
    // Each idle stop counts one down: two silent stops, then the reminder is back.
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toContain(work)
  })
})

describe("park", () => {
  test("is refused without the user's answer or the reason, and records nothing", async () => {
    const intent = await openIntent("session-a")
    expect((await holy("session-a", "intent", "park", "--reason=blocked on legal")).code).toBe(2)
    expect((await holy("session-a", "intent", "park", `--user-answer=${APPROVAL}`)).code).toBe(2)
    expect(data(await holy("session-a", "intent", "show", intent))["parked"]).toBeUndefined()
  })

  test("keeps the Intent's Running Assignments out until resume, and shows in show and list", async () => {
    const intent = await openIntent("session-a")
    const work = await runningAssignment("session-a", undefined, undefined, false)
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
    expect(text).toContain(work)
    expect(data(await holy("session-a", "intent", "show", intent))["parked"]).toBeUndefined()
  })
})

const SERVER = "mcp__claude-code-remote__"

/**
 * The PostToolUse payload of a cloud-session tool call, with the result as the host passes MCP
 * text.
 */
const sessionTool = (
  session: string,
  tool: string,
  input: Record<string, unknown>,
  result: unknown,
) => ({
  session_id: session,
  hook_event_name: "PostToolUse",
  tool_name: `${SERVER}${tool}`,
  tool_input: input,
  tool_response: [
    { type: "text", text: typeof result === "string" ? result : JSON.stringify(result) },
  ],
})

/** Runs the hook that follows child cloud sessions; it never says anything. */
const follow = async (payload: unknown) => {
  const result = await Effect.runPromise(
    run(["hook", "cloud-child"], host({}, JSON.stringify(payload)), "host"),
  )
  expect({ code: result.code, stdout: result.stdout, stderr: result.stderr }).toEqual({
    code: 0,
    stdout: "",
    stderr: "",
  })
}

const createChild = (session: string, child = "session_01ChildA", status = "running") =>
  follow(sessionTool(session, "create_session", { prompt: "do it" }, { session_id: child, status }))

describe("a child cloud session keeps the reminder silent while it works", () => {
  test("from its creation until the session archives it", async () => {
    await runningAssignment("session-a")
    await createChild("session-a")
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-a"))).toBeUndefined()
    await follow(
      sessionTool("session-a", "archive_session", { session_id: "session_01ChildA" }, "ok"),
    )
    expect(await reminder(idle("session-a"))).toBeDefined()
  })

  test("until a check shows it completed or failed, and not for a working or blocked one", async () => {
    await runningAssignment("session-a")
    for (const [bucket, ends] of [
      ["working", false],
      ["blocked", false],
      ["review_ready", false],
      ["completed", true],
      ["failed", true],
    ] as const) {
      await rm(reminderFiles("children"), { recursive: true, force: true })
      await rm(reminderFiles("fired"), { recursive: true, force: true })
      await createChild("session-a")
      await follow(
        sessionTool(
          "session-a",
          "get_session",
          { session_id: "session_01ChildA" },
          { id: "session_01ChildA", status: "idle", status_bucket: bucket },
        ),
      )
      expect((await reminder(idle("session-a"))) !== undefined, bucket).toBe(ends)
    }
  })

  test("holds back only the session that created it", async () => {
    const work = await runningAssignment("session-a")
    await holy("session-b", "assignment", "record", work, "--agent=agent-b")
    await createChild("session-a")
    expect(await reminder(idle("session-a"))).toBeUndefined()
    expect(await reminder(idle("session-b"))).toBeDefined()
  })

  test("stops holding it back after the window, so a child nobody checks cannot silence it for good", async () => {
    await runningAssignment("session-a")
    await createChild("session-a")
    const file = reminderFiles("children", "session-a", "session_01ChildA.json")
    const day = 24 * 60 * 60 * 1000
    await writeFile(file, JSON.stringify({ at: Date.now() - day }))
    expect(await reminder(idle("session-a"))).toBeDefined()
    await writeFile(file, JSON.stringify({ at: Date.now() }))
    await rm(reminderFiles("fired"), { recursive: true, force: true })
    expect(await reminder(idle("session-a"))).toBeUndefined()
  })

  test("records nothing for other tools, other sessions' ids that are unsafe, or a project with no state", async () => {
    await follow({
      session_id: "session-a",
      hook_event_name: "PostToolUse",
      tool_name: `${SERVER}send_message`,
      tool_response: "session_01Other",
    })
    await follow(sessionTool("../escape", "create_session", {}, { session_id: "session_01A" }))
    await follow(sessionTool("session-a", "create_session", {}, { session_id: "session_01A" }))
    await expect(readdir(join(project, ".holyagent"))).rejects.toMatchObject({ code: "ENOENT" })
  })
})

describe("the native catalog", () => {
  test("keeps the reminder controls out of native calls", () => {
    for (const name of ["intent snooze", "assignment snooze", "intent park", "intent resume"])
      expect(CAPABILITIES[name]?.kind, name).toBe("unsupported")
  })
})
