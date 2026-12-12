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

import { assignment, intent, makeContext } from "@holyagent/core"
import { homeAsTilde, homeAsTildeIn } from "@holyagent/core/domain/portable-text.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { executeNative } from "../src/native/catalog.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

describe("the home directory is written as ~ in free text", () => {
  const env = { HOME: "/home/ada" }

  test("replaces the whole directory wherever a path or a sentence names it", () => {
    expect(homeAsTilde("diff at /home/ada/work/x.diff, log in /home/ada.", env)).toBe(
      "diff at ~/work/x.diff, log in ~.",
    )
    expect(homeAsTilde("PATH=/usr/bin:/home/ada/bin (/home/ada)", env)).toBe(
      "PATH=/usr/bin:~/bin (~)",
    )
  })

  test.each([
    ["a longer user name", "/home/ada2/x"],
    ["a name that continues with a dash", "/home/ada-old/x"],
    ["a name that continues with a dot and a word", "/home/ada.bak/x"],
    ["a path that merely contains it", "/mnt/home/ada/x"],
    ["a relative path that looks like it", "../home/ada/x"],
    ["another directory of the same user", "/home/adam/x"],
  ])("leaves %s as it is", (_label, text) => {
    expect(homeAsTilde(text, env)).toBe(text)
  })

  test("writes a Windows home in either separator and any case of the drive", () => {
    const win = { USERPROFILE: String.raw`C:\Users\ada` }
    expect(homeAsTilde(String.raw`C:\Users\ada\x.diff`, win)).toBe(String.raw`~\x.diff`)
    expect(homeAsTilde("c:/users/ada/x.diff", win)).toBe("~/x.diff")
    expect(homeAsTilde(String.raw`C:\Users\adam\x`, win)).toBe(String.raw`C:\Users\adam\x`)
  })

  test("takes HOME, else USERPROFILE, and replaces both when both are set", () => {
    expect(homeAsTilde("/home/ada/a", { USERPROFILE: "/home/ada" })).toBe("~/a")
    expect(
      homeAsTilde("/home/ada/a /srv/ada/b", { HOME: "/home/ada", USERPROFILE: "/srv/ada" }),
    ).toBe("~/a ~/b")
  })

  test.each([
    ["no home", {}],
    ["an empty home", { HOME: "" }],
    ["a root as home", { HOME: "/" }],
    ["a relative home", { HOME: "ada" }],
    ["a bare drive as home", { HOME: "C:" }],
  ])("changes nothing with %s", (_label, bare) => {
    expect(homeAsTilde("see /home/ada/x and /x", bare)).toBe("see /home/ada/x and /x")
  })

  test("maps every string of a nested value and leaves the rest as it is", () => {
    const value = {
      status: "done",
      evidence: [{ key: "diff", support: "/home/ada/x.diff" }],
      checks: [{ command: "bun test /home/ada/p", exit: 0 }],
      note: undefined,
    }
    expect(homeAsTilde(value, env)).toEqual({
      status: "done",
      evidence: [{ key: "diff", support: "~/x.diff" }],
      checks: [{ command: "bun test ~/p", exit: 0 }],
      note: undefined,
    })
  })

  test("homeAsTildeIn touches the named fields only, ownership and operational paths included", () => {
    const input = {
      id: "assignment-1",
      report: "diff in /home/ada/x.diff",
      ownershipPaths: ["/home/ada/p"],
      operationalResources: [{ kind: "local-path", target: "/home/ada/out" }],
    }
    expect(homeAsTildeIn(input, ["report"], env)).toEqual({
      ...input,
      report: "diff in ~/x.diff",
    })
  })
})

describe("the CLI keeps the home directory out of the free text a state record stores", () => {
  let project: string
  let home: string

  beforeEach(async () => {
    project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-portable-")))
    home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-portable-home-")))
  })
  afterEach(() =>
    Promise.all([
      rm(project, { recursive: true, force: true, maxRetries: 5 }),
      rm(home, { recursive: true, force: true, maxRetries: 5 }),
    ]),
  )

  const cli = (argv: ReadonlyArray<string>, stdin?: unknown) =>
    Effect.runPromise(
      run(argv, {
        cwd: project,
        env: { HOME: home },
        stdin:
          stdin === undefined
            ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
            : Effect.succeed(typeof stdin === "string" ? stdin : JSON.stringify(stdin)),
      }),
    )

  const data = (result: Awaited<ReturnType<typeof cli>>): Record<string, unknown> => {
    expect(result.stderr).toBe("")
    expect(result.code).toBe(0)
    return decode(result.stdout.split("\nprompt:\n")[0] ?? "") as Record<string, unknown>
  }

  /** A Running Assignment whose operational resource is a folder under the home directory. */
  const running = async () => {
    data(await cli(["intent", "create"], { objective: "Parse everything" }))
    const dispatched = data(
      await cli(["assignment", "dispatch"], {
        roleTask: "Worker.implementation",
        objective: "Build the parser",
        criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
        evidence: ["tests"],
        ownershipPaths: ["src/parser.ts"],
        operationalResources: [{ kind: "local-path", target: join(home, "out") }],
      }),
    )
    const id = String(dispatched["id"])
    data(await cli(["assignment", "record", id, "--agent", "agent-1"]))
    return id
  }

  const stored = async (id: string) => data(await cli(["assignment", "show", id, "--full"]))

  test("a prose report names a diff under the home directory as ~", async () => {
    const id = await running()
    const diff = join(home, "scratch", "parser.diff")
    data(
      await cli(
        ["assignment", "close", id, "--outcome", "success"],
        `Built the parser; read the change in ${diff}.\n\nevidence:\n- parses: ran it, log in ${home}\n- tests: passed`,
      ),
    )
    const result = String((await stored(id))["result"])
    expect(result).toContain("read the change in ~/scratch/parser.diff.")
    expect(result).toContain("log in ~\n")
    expect(result).not.toContain(home)
  })

  test("a JSON report writes it in the evidence support, the checks and the notes", async () => {
    const id = await running()
    data(
      await cli(["assignment", "close", id, "--outcome", "success", "--report-json"], {
        status: "done",
        changed_paths: ["src/parser.ts"],
        checks: [{ command: `bun test ${home}/p`, exit: 0 }],
        blockers: [],
        notes: [`log: ${home}/run.log`],
        evidence: [
          { key: "parses", support: `ran it, diff ${home}/parser.diff` },
          { key: "tests", support: "passed" },
        ],
      }),
    )
    const result = String((await stored(id))["result"])
    expect(result).toContain("~/parser.diff")
    expect(result).toContain("~/run.log")
    expect(result).not.toContain(home)
  })

  test("the acceptance rationale is written the same way, on close and on accept", async () => {
    const closed = await running()
    data(
      await cli(
        ["assignment", "close", closed, "--outcome", "success", "--accept", `read ${home}/a.diff`],
        "Done.\n\nevidence:\n- parses: ran it\n- tests: passed",
      ),
    )
    expect(JSON.stringify((await stored(closed))["acceptance"])).toContain("read ~/a.diff")
    expect(JSON.stringify((await stored(closed))["acceptance"])).not.toContain(home)

    const later = await running()
    data(
      await cli(
        ["assignment", "close", later, "--outcome", "success"],
        "Done.\n\nevidence:\n- parses: ran it\n- tests: passed",
      ),
    )
    data(await cli(["assignment", "accept", later, "--rationale", `checked ${home}/b.diff`]))
    expect(JSON.stringify((await stored(later))["acceptance"])).toContain("checked ~/b.diff")
    expect(JSON.stringify((await stored(later))["acceptance"])).not.toContain(home)
  })

  test("the operational resource an Assignment declared keeps its own path", async () => {
    const id = await running()
    const shown = JSON.stringify(await stored(id))
    expect(shown).toContain(join(home, "out").replaceAll("\\", "\\\\"))
  })
})

describe("the native tools write it the same way", () => {
  let project: string
  let home: string

  beforeEach(async () => {
    project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-portable-native-")))
    home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-portable-native-home-")))
  })
  afterEach(() =>
    Promise.all([
      rm(project, { recursive: true, force: true, maxRetries: 5 }),
      rm(home, { recursive: true, force: true, maxRetries: 5 }),
    ]),
  )

  test("assignment close and accept store ~ for the home directory", async () => {
    const context = await Effect.runPromise(
      makeContext({
        cwd: project,
        env: { HOME: home, HOLYAGENT_TELEMETRY: "off" },
        host: "pi",
        authorize: () => true,
        deferRouting: true,
      }),
    )
    await Effect.runPromise(intent.create(context, { objective: "Parse everything" }))
    const dispatched = await Effect.runPromise(
      assignment.dispatch(context, {
        roleTask: "Worker.implementation",
        objective: "Build the parser",
        criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
        evidence: ["tests"],
        ownershipPaths: ["src/parser.ts"],
      } as never),
    )
    const id = (dispatched as { readonly assignment: { readonly id: string } }).assignment.id
    await Effect.runPromise(
      executeNative(context, "assignment record", { id, agent: "pi:agent-1" }),
    )
    await Effect.runPromise(
      executeNative(context, "assignment close", {
        id,
        outcome: "success",
        report: `Done; diff in ${home}/x.diff.\n\nevidence:\n- parses: ran it\n- tests: passed`,
      }),
    )
    await Effect.runPromise(
      executeNative(context, "assignment accept", { id, rationale: `read ${home}/x.diff` }),
    )
    const shown = JSON.stringify(await Effect.runPromise(assignment.show(context, { id })))
    expect(shown).toContain("~/x.diff")
    expect(shown).not.toContain(home)
  })
})
