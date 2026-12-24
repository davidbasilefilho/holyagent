import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { RoleTask } from "@holyagent/core/domain/route.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { suggestCommands } from "../src/cli/suggest.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-names-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-names-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (stdin?: unknown) => ({
  cwd: project,
  env: { HOME: home },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(typeof stdin === "string" ? stdin : JSON.stringify(stdin)),
})
/** The JSON protocol (`holyagent`). */
const cli = (argv: ReadonlyArray<string>, stdin?: unknown) =>
  Effect.runPromise(run(argv, host(stdin), "host"))
/** The flag-only agent CLI (`holyagent-cli`). */
const agent = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))

type Result = Awaited<ReturnType<typeof cli>>
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

const draft = (over: Record<string, unknown> = {}) => ({
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  ownershipPaths: ["src/parser.ts"],
  ...over,
})

const stored = async (id: string) =>
  data(await cli(["assignment", "show", id, "--full"])) as { task: string; criteria: unknown }

describe("role names and dimensions in any case", () => {
  test("a role task in any case is stored in its own spelling", async () => {
    data(await cli(["intent", "create"], { objective: "Parse everything" }))
    for (const roleTask of [
      "worker.implementation",
      "WORKER.IMPLEMENTATION",
      " Worker.Implementation ",
    ]) {
      const made = data(await cli(["assignment", "create"], draft({ roleTask })))
      expect(await stored(String(made.id))).toMatchObject({ task: "Worker.implementation" })
    }
  })

  test("a dimension in any case is stored in its own spelling, in a draft, flags and an edit", async () => {
    data(await cli(["intent", "create"], { objective: "Parse everything" }))
    const made = data(
      await cli(
        ["assignment", "create"],
        draft({ criteria: [{ text: "parses", blocking: true, dimension: "Repo-Standards" }] }),
      ),
    )
    const id = String(made.id)
    expect(await stored(id)).toMatchObject({ criteria: [{ dimension: "repo-standards" }] })

    const flagged = data(
      await agent(
        "assignment",
        "create",
        "--role-task=reviewer.CODE",
        "--objective=Review it",
        "--criterion=Blocking:Behavior:sound",
      ),
    )
    expect(await stored(String(flagged.id))).toMatchObject({
      task: "Reviewer.code",
      criteria: [{ blocking: true, dimension: "behavior" }],
    })

    data(await agent("assignment", "update", id, "--add-criterion=advisory:STYLE:reads well"))
    expect(await stored(id)).toMatchObject({
      criteria: [{ dimension: "repo-standards" }, { blocking: false, dimension: "style" }],
    })
  })

  test("an unknown role or dimension is refused with every valid spelling", async () => {
    data(await cli(["intent", "create"], { objective: "Parse everything" }))
    const role = await cli(["assignment", "create"], draft({ roleTask: "Worker.implementaton" }))
    expect(role.code).toBe(2)
    for (const name of RoleTask.literals) expect(role.stderr).toContain(name)
    expect(role.stderr).not.toContain("choices)")
    expect(role.stderr).toContain("Worker.implementaton")

    const dimension = await cli(
      ["assignment", "create"],
      draft({ criteria: [{ text: "x", blocking: true, dimension: "quality" }] }),
    )
    expect(dimension.code).toBe(2)
    for (const name of ["behavior", "regressions", "tests", "scope", "style", "repo-standards"])
      expect(dimension.stderr).toContain(name)
  })
})

describe("a command that does not exist", () => {
  const unknown = async (argv: ReadonlyArray<string>, surface: "host" | "agent") => {
    const result = await Effect.runPromise(run(argv, host(), surface))
    expect(result.code).toBe(2)
    return `${result.stderr}${result.stdout}`
  }

  test("a group word before a top-level command suggests the command", async () => {
    expect(await unknown(["assignment", "plan"], "host")).toContain(
      "Did you mean `holyagent plan`?",
    )
    expect(await unknown(["assignment", "status"], "agent")).toContain(
      "Did you mean `holyagent-cli status`",
    )
  })

  test("a misspelled group or subcommand suggests the real one and keeps the help hint", async () => {
    const group = await unknown(["assignmnt", "list"], "host")
    expect(group).toContain("Did you mean `holyagent assignment list`?")
    const sub = await unknown(["assignment", "lst"], "agent")
    expect(sub).toContain("Did you mean `holyagent-cli assignment list`")
    expect(sub).toContain("Run `holyagent-cli assignment --help` for its commands.")
  })

  test("a word near nothing gets no suggestion", async () => {
    const stderr = await unknown(["bad-command"], "host")
    expect(stderr).toContain("Unknown command bad-command")
    expect(stderr).not.toContain("Did you mean")
  })

  test("version prints the version like --version", async () => {
    const flag = await Effect.runPromise(run(["--version"], host(), "agent"))
    const word = await Effect.runPromise(run(["version"], host(), "agent"))
    expect(word).toEqual(flag)
    expect(decode(word.stdout)).toMatchObject({ version: expect.stringMatching(/^\d+\.\d+\.\d+/) })
    const plain = await Effect.runPromise(run(["version"], host(), "host"))
    expect(plain).toEqual(await Effect.runPromise(run(["--version"], host(), "host")))
  })
})

describe("suggestCommands", () => {
  const paths = [
    ["plan"],
    ["status"],
    ["assignment", "list"],
    ["assignment", "show"],
    ["intent", "show"],
  ]

  test("orders a spelled-out command before near misses and stops at three", () => {
    expect(suggestCommands(["assignment", "plan"], paths)).toEqual(["plan"])
    expect(suggestCommands(["assignmnt", "show"], paths)).toEqual(["assignment show"])
    expect(suggestCommands(["intnt"], paths)).toEqual(["intent"])
  })

  test("a flag ends the typed command, and unrelated words suggest nothing", () => {
    expect(suggestCommands(["plan", "--help"], paths)).toEqual([])
    expect(suggestCommands(["zzz", "qqq"], paths)).toEqual([])
    expect(suggestCommands([], paths)).toEqual([])
  })
})

describe("a name that changed", () => {
  // Each old command line, and the name its error gives.
  const CHANGED: ReadonlyArray<readonly [ReadonlyArray<string>, string]> = [
    [["assignment", "edit", "assignment-a"], "`assignment edit` is now `assignment update`"],
    [["settings", "set", "vcs.agentText", "true", "--project"], "--project is now --scope project"],
    [["settings", "unset", "vcs.agentText", "--project"], "--project is now --scope project"],
    [["state", "mode", "local", "--clone"], "--clone is now --scope clone"],
    [["state", "branch", "team/state", "--clone"], "--clone is now --scope clone"],
    [["intent", "drop", "--user-request", "catch up"], "--user-request is now --user-answer"],
    [["intent", "close", "--reason", "done", "--drop", "moved"], "--drop is now --cancel <reason>"],
  ]

  test.each(CHANGED)("%p is refused with the new name", async (argv, now) => {
    for (const surface of ["agent", "host"] as const) {
      const result = await Effect.runPromise(run(argv, host(), surface))
      expect(result.code).toBe(2)
      expect(`${result.stdout}${result.stderr}`).toContain(now)
    }
  })

  test("a scope that does not exist is refused with the ones that do", async () => {
    const result = await cli(["state", "mode", "local", "--scope", "project"])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain("Invalid value for --scope: project")
    expect(result.stderr).toContain("[--scope user|clone]")
  })
})
