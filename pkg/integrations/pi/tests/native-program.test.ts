import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readFile, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import {
  createAgentSessionFromServices,
  createAgentSessionServices,
  SessionManager,
} from "@earendil-works/pi-coding-agent"
import { $ } from "bun"

import { type Mode, stateFolder } from "../../../../apps/holyagent/tests/state.ts"
import { CLIMB, filesIn, steady } from "../../../../apps/holyagent/tests/steady.ts"
import { bloodProgram } from "../../../../scripts/blood-program.ts"
import { PiProvider } from "../../../core/src/config/schema.ts"
import { isWriter, RoleTask } from "../../../core/src/domain/route.ts"
import { NATIVE, nativeApproval, programFile } from "../../claude/src/aot.ts"
import { bundleExtension } from "../src/generate.ts"
import { NATIVE_ROOT_FLAG, registerNativeTools } from "../src/native-tools.ts"

// Pi's tools with the program written in Blood against the same tools without one: equal calls of
// the real tools on equal projects have to say the same and leave the same files and commits.
const DATE = "2026-01-02T03:04:05Z"
const CANCELLED = "Cancelled; a state update may have completed. Reconcile state before retrying."
const MODES = ["local", "work", "branch"] as const

let program: string
beforeAll(async () => {
  program = await bloodProgram()
}, 300_000)

let root: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-pi-program-")))
})
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

const environment = () => ({
  PATH: process.env["PATH"] ?? "",
  HOME: join(root, "home"),
  TMPDIR: root,
  HOLYAGENT_TELEMETRY: "off",
  // As many writers as a case needs, whatever the machine has room for.
  HOLYAGENT_WRITER_BUDGET: "99",
  PI_SESSION_ID: "s1",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_DATE: DATE,
  GIT_COMMITTER_DATE: DATE,
})
const project = () => join(root, "project")
const git = (...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(project()).env(environment()).quiet()

const make = async (mode?: Mode) => {
  await rm(root, { recursive: true, force: true })
  await mkdir(join(root, "home"), { recursive: true })
  await mkdir(join(project(), "src"), { recursive: true })
  await Bun.write(
    join(root, "home/.gitconfig"),
    "[user]\n\tname = Octo\n\temail = octo@example.com\n[init]\n\tdefaultBranch = main\n",
  )
  await Bun.write(join(project(), "climb.md"), CLIMB)
  await git("init", "-q")
  await git("commit", "-q", "--allow-empty", "-m", "x")
  if (mode !== undefined) await git("config", "holyagent.stateMode", mode)
}

/** A program that stands in for the one in Blood. */
const script = async (text: string) => {
  const path = join(root, "program")
  await Bun.write(path, `#!/bin/sh\n${text}\n`)
  await chmod(path, 0o755)
  return path
}

/** The native tools of a real Pi session, called by the name of their command. */
const session = async (path?: string) => {
  let revoke = () => {}
  const services = await createAgentSessionServices({
    cwd: project(),
    agentDir: join(root, "agent"),
    extensionFlagValues: new Map([[NATIVE_ROOT_FLAG, true]]),
    resourceLoaderOptions: {
      noSkills: true,
      noPromptTemplates: true,
      noThemes: true,
      noContextFiles: true,
      extensionFactories: [
        {
          name: "native",
          factory: (pi) => {
            const native = registerNativeTools(pi, {
              env: environment(),
              isRoot: () => true,
              program: () => path,
            })
            revoke = () => native.setEnabled(false)
            pi.on("session_start", () => native.setEnabled(true))
          },
        },
      ],
    },
  })
  const { session: opened } = await createAgentSessionFromServices({
    services,
    sessionManager: SessionManager.inMemory(project()),
  })
  await opened.bindExtensions({ onError: () => {} })
  return {
    revoke: () => revoke(),
    [Symbol.dispose]: () => opened.dispose(),
    run: async (command: string, input: unknown, signal?: AbortSignal) => {
      const tool = opened.getToolDefinition(`holyagent_${command.replaceAll(" ", "_")}`)
      if (tool === undefined) throw new Error(`no tool for ${command}`)
      const result = await tool.execute("call", input as never, signal, undefined, {
        cwd: project(),
      } as never)
      const block = result.content[0]
      return {
        text: block?.type === "text" ? block.text : "",
        details: result.details as { readonly ok: boolean; readonly data?: unknown },
        isError: (result as { readonly isError?: boolean }).isError,
      }
    },
  }
}

type Tools = Awaited<ReturnType<typeof session>>

interface Call {
  readonly command: string
  /** `$name` stands for the id that the call with this `as` made. */
  readonly input: unknown
  readonly as?: string
  /** Whether the program leaves it to the TypeScript; `either` where the mode decides. */
  readonly left?: boolean | "either"
  /** What the person's config says of Pi from this call on. */
  readonly config?: unknown
}
const call = (command: string, input: unknown = {}, more: Partial<Call> = {}): Call => ({
  command,
  input,
  ...more,
})
const left = (command: string, input: unknown = {}, more: Partial<Call> = {}) =>
  call(command, input, { ...more, left: true })

/** Makes the calls in a new project, by the program or without one, and tells all that came of it. */
const play = async (calls: ReadonlyArray<Call>, mode: Mode, withProgram: boolean) => {
  await make(mode)
  const log = join(root, "answers")
  const path = withProgram
    ? await script(
        `answer=$(${program} "$@") || exit\ncase $answer in '{"unknown"'*) echo left ;; *) echo done ;; esac >> ${log}\nprintf '%s\\n' "$answer"`,
      )
    : undefined
  using tools = await session(path)
  const names = new Map<string, string>()
  const ids: Array<string> = []
  const told: Array<unknown> = []
  for (const each of calls) {
    if (each.config !== undefined)
      await Bun.write(
        join(root, "home/.holyagent/config.json"),
        JSON.stringify({ pi: each.config }),
      )
    const input: unknown = JSON.parse(
      JSON.stringify(each.input).replaceAll(
        /\$([a-z]\w*)/g,
        (_, name: string) => names.get(name) ?? name,
      ),
    )
    const { text, details, isError } = await tools.run(each.command, input)
    const data = details.data as
      | { readonly id?: string; readonly assignment?: { readonly id: string } }
      | undefined
    const id = data?.id ?? data?.assignment?.id
    if (data?.assignment !== undefined && each.as === undefined) ids.push(data.assignment.id)
    if (each.as !== undefined && id !== undefined) {
      names.set(each.as, id)
      ids.push(id)
    }
    // The order of the fields is no part of a result, and a stack no part of an error's words.
    told.push({
      command: each.command,
      input: each.input,
      isError,
      said: details.ok ? { ok: true, data: details.data } : text.split("\n    at ")[0],
    })
  }
  const answers = await readFile(log, "utf8").catch(() => "")
  const state = (await git("log", "--format=%an %B", "--name-status", "holyagent/state").nothrow())
    .text()
    .split("\n")
    .toSorted()
  return {
    by: answers.trim().split("\n"),
    result: steady(
      {
        told,
        records: await filesIn(stateFolder(root, mode)),
        briefs: await filesIn(join(project(), ".git/holyagent/briefs")),
        skills: await filesIn(join(project(), ".agents")),
        approvals: await filesIn(join(project(), ".git/holyagent")).then(
          (files) => files["hillclimb-approvals.json"],
        ),
        settings: (await git("config", "--local", "--list")).text(),
        status: (await git("status", "--porcelain")).text(),
        state,
      },
      ids,
    ),
  }
}

const both = async (calls: ReadonlyArray<Call>, mode: Mode) => {
  const typescript = await play(calls, mode, false)
  const blood = await play(calls, mode, true)
  expect(blood.result).toEqual(typescript.result)
  // One the schema refuses is asked of nobody.
  expect(calls.map(({ command }, i) => [command, blood.by[i]])).toEqual(
    calls.map(({ command, left = false }, i) => [
      command,
      left === "either" ? blood.by[i] : left ? "left" : "done",
    ]),
  )
}

const REPORT = "All of it works.\n\nevidence:\n1: ran it\ndiff-file: a.diff\nc1: measured\n"
const FIRST = call(
  "intent create",
  { objective: "Be first", criteria: [{ text: "it is fast" }] },
  { as: "first", left: "either" },
)
const FAST = {
  name: "fast-search",
  title: "Fast search",
  trigger: "the search is slow",
  objective: "Make the search fast",
  criteria: [{ text: "p95 falls", source: "user", kind: "metric", checks: ["k1"] }],
  checks: [{ id: "k1", judges: "the time", how: "command", command: "bun bench" }],
  levers: ["the index"],
  frozen: [],
  stop: { noGain: 3 },
  record: "bench/search.md",
}

describe.each(MODES)("in the mode %s", (mode) => {
  test("the tools for Intents say and write the same", () =>
    both(
      [
        FIRST,
        call(
          "intent create",
          {
            objective: "Search  is\n fast in ~/work",
            requirements: ["one", "two"],
            ship: "0.9.0",
            criteria: [{ text: "p95", kind: "metric", target: "-10%", stretch: "-20%" }],
            additions: [{ text: "it holds", why: "guardrail" }],
            assumptions: ["a cache"],
          },
          { as: "fast" },
        ),
        call("intent list"),
        call("intent use", { id: "$first" }),
        call("intent show"),
        call("intent show", { id: "$fast" }),
        call("intent update", {
          id: "$fast",
          ship: null,
          status: "going",
          editRequirements: { add: ["three"], remove: [1, "two"] },
          material: true,
          removeCriteria: ["c2"],
        }),
        left("intent update", { ship: null, revision: 3 }),
        left("intent update", { editCriteria: [{ id: "c1", text: "other words" }] }),
        call("intent baseline", { summary: "80 ms", evidence: "bench.txt" }),
        left("intent baseline", { summary: "again", evidence: "again" }),
        left("intent show", { id: "intent-nobody" }),
        call("status"),
        call("reconcile"),
        call("state mode"),
        call("state branch"),
        call("intent close", { reason: "done here" }),
        call("intent reopen", { id: "$first" }),
        call("plan"),
      ],
      mode,
    ))

  test("the tools for Assignments say and write the same", () => {
    const plan = {
      roleTask: "Worker.implementation",
      ownershipPaths: ["src"],
      criteria: ["blocking:behavior:works"],
    }
    return both(
      [
        FIRST,
        call(
          "assignment create",
          {
            ...plan,
            objective: "Write it",
            role: "writer for the search",
            evidence: ["diff-file"],
            serves: ["c1"],
          },
          { as: "one" },
        ),
        call(
          "assignment create",
          { ...plan, objective: "Write more", dependencies: ["$one"], followUpOf: "$one" },
          { as: "two" },
        ),
        call(
          "assignment create",
          {
            roleTask: "Reviewer.code",
            objective: "Review it",
            criteria: [{ text: "reads well", blocking: false, dimension: "style" }],
          },
          { as: "review" },
        ),
        call("assignment update", {
          id: "$two",
          followUpOf: null,
          scope: { add: ["src/a.txt"] },
          criteria: { replace: [{ at: 1, with: "advisory:tests:is tested" }] },
        }),
        left("assignment update", { id: "$two", followUpOf: null, slug: "x" }),
        call("assignment list"),
        call("assignment list", { all: true, kind: "reader" }),
        left("assignment start", { id: "$two" }),
        call("assignment start", { id: "$one" }),
        call("reconcile"),
        call("status"),
        left("assignment close", { id: "$one", outcome: "success", accept: "fine", report: "x" }),
        left("assignment close", { id: "$one", outcome: "success", fromAgent: true }),
        call("assignment close", {
          id: "$one",
          outcome: "success",
          accept: "It works",
          report: REPORT,
        }),
        call("assignment start", { id: "$two" }),
        call("intent update", { material: true, requirements: ["one more"] }),
        call("assignment accept", { id: "$one", rationale: "it holds", carryForward: true }),
        call("assignment show", { id: "$one" }),
        left("assignment show", { id: "assignment-nobody" }),
        left("assignment record", { id: "$two", agent: "pi:1" }),
        call("intent close", { reason: "done", cancel: "not needed" }),
        call("assignment list", { all: true }),
      ],
      mode,
    )
  })

  test("the tools for hillclimbs say and write the same", () =>
    both(
      [
        FIRST,
        call("hillclimb save", FAST),
        call("hillclimb save", { ...FAST, force: true }),
        call("hillclimb save", { ...FAST, title: "Faster search" }),
        left("hillclimb save", { from: "nowhere.md" }),
        call("hillclimb save", { from: "climb.md" }),
        call("hillclimb list"),
        call("hillclimb show", { name: "fast-search" }),
        call("hillclimb start", { name: "fast-search" }),
        call("intent list"),
        call("hillclimb remove", { name: "fast-search" }),
        left("hillclimb start", { name: "fast-search" }),
      ],
      mode,
    ))
})

test("the tools that plan and dispatch say and write the same for every role", () => {
  const draft = (roleTask: RoleTask, more: object = {}) => ({
    roleTask,
    objective: "Do it",
    criteria: ["blocking:behavior:works", "advisory:tests:is tested"],
    evidence: ["log"],
    ...(isWriter(roleTask) ? { ownershipPaths: [`src/${roleTask}`] } : {}),
    ...more,
  })
  return both(
    [
      FIRST,
      call("assignment create", draft("Explorer.map"), { as: "one" }),
      call("assignment create", draft("Worker.visual", { serves: ["c1"] }), { as: "two" }),
      call("plan"),
      call("assignment dispatch", { id: "$one" }),
      call("assignment dispatch", { id: "$two", workTree: "." }),
      call("plan"),
      ...PiProvider.literals.flatMap((provider) =>
        [undefined, "fast"].flatMap((profile) =>
          RoleTask.literals.map((role, i) =>
            call(
              "assignment dispatch",
              draft(
                role,
                isWriter(role) ? { ownershipPaths: [`${provider}/${profile}/${role}`] } : {},
              ),
              i === 0 ? { config: { providers: [provider], profile } } : {},
            ),
          ),
        ),
      ),
      call("assignment dispatch", draft("Reviewer.code"), { config: { enable: false } }),
      call("assignment dispatch", draft("Reviewer.audit"), {
        config: { providers: ["zai", "minimax"] },
      }),
      left("assignment dispatch", draft("Explorer.map"), {
        config: { routes: { "Explorer.map": { thinking: "high" } } },
      }),
      left("assignment dispatch", { id: "$one" }, { config: {} }),
      left("assignment dispatch", draft("Explorer.map", { provider: "codex" })),
      call("reconcile"),
    ],
    "local",
  )
  // Every role of every provider, twice: about 26 s on a runner of GitHub.
}, 120_000)

/** Asks for an Intent once by a tool, and tells the answer and the Intents that are there then. */
const create = async (tools: Tools, signal?: AbortSignal) => {
  const { text, isError } = await tools.run("intent create", { objective: "Once" }, signal)
  const files = Object.keys(await filesIn(stateFolder(root)))
  return { text, isError, intents: files.filter((name) => name.endsWith("intent.json")).length }
}

test("an input the schema refuses never reaches the program", async () => {
  await make("local")
  const path = await script(`: > ${root}/asked`)
  const answers = []
  for (const each of [path, undefined]) {
    using tools = await session(each)
    answers.push((await tools.run("intent create", { objective: " ", more: 1 })).text)
  }
  expect(answers[0]).toBe(answers[1] ?? "")
  expect(await Bun.file(join(root, "asked")).exists()).toBe(false)
})

test("what the program does not know or cannot start for is done once, here", async () => {
  for (const [i, path] of [
    () => script(`cat > /dev/null; echo '{"unknown":true}'`),
    () => Promise.resolve(join(root, "nothing")),
  ].entries()) {
    await make("local")
    using tools = await session(await path())
    expect([i, (await create(tools)).intents]).toEqual([i, 1])
  }
})

test("a program that ends without an answer is not asked again, nor is the work done here", async () => {
  await make("local")
  using tools = await session(await script("exit 7"))
  const { text, isError, intents } = await create(tools)
  expect({ isError, intents }).toEqual({ isError: true, intents: 0 })
  expect(text).toContain("a state update may have completed")
})

test("a failure of the program after a step has the name and the words it has here", async () => {
  await make("local")
  using tools = await session(
    await script(
      `echo '{"failed":{"tag":"StateIo","message":"State I/O failed for x: no","hint":"","code":4}}'`,
    ),
  )
  const { text, intents } = await create(tools)
  expect(text).toStartWith("StateIo: State I/O failed for x: no")
  expect(intents).toBe(0)
})

test("a cancelled call and a revoked grant end the program", async () => {
  for (const end of ["cancel", "revoke"]) {
    await make("local")
    // The first one makes the place of the records ready, which is not for the program.
    using before = await session()
    await create(before)
    // Writes first, as one that is cut off after its work.
    const path = await script(
      `${program} "$@" > /dev/null\necho $$ > ${root}/pid.new\nmv ${root}/pid.new ${root}/pid\nexec sleep 60`,
    )
    using tools = await session(path)
    const controller = new AbortController()
    const asked = create(tools, controller.signal)
    while (!(await Bun.file(join(root, "pid")).exists())) await Bun.sleep(5)
    if (end === "cancel") controller.abort()
    else tools.revoke()
    expect(await asked).toEqual({ text: CANCELLED, isError: true, intents: 2 })
    const pid = Number(await readFile(join(root, "pid"), "utf8"))
    expect(() => process.kill(pid, 0)).toThrow()
  }
}, 20_000)

test("the built extension finds the checked program of its own build, unless it is off", async () => {
  const text = await bundleExtension(join(import.meta.dir, "../src/program.ts"), "program.ts", {
    AOT_ID: '"1.0.0-abc"',
  })
  await Bun.write(join(root, "found.mjs"), text)
  const { readyProgram } = (await import(join(root, "found.mjs"))) as {
    readyProgram: (env: Readonly<Record<string, string>>) => string | undefined
  }
  const env = { HOME: root }
  const path = programFile(
    join(root, ".claude/plugins/data/holyagent-holyagent/aot"),
    "1.0.0-abc",
    NATIVE,
  )
  await Bun.write(path, "x")
  expect(readyProgram(env)).toBeUndefined()
  await Bun.write(nativeApproval(path), " ")
  expect(readyProgram(env)).toBe(path)
  expect(readyProgram({ ...env, HOLYAGENT_AOT: "Off" })).toBeUndefined()
  expect(readyProgram({ HOME: root, CLAUDE_CONFIG_DIR: join(root, "other") })).toBeUndefined()
})
