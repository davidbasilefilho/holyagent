import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, readdir, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { $ } from "bun"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let main: string
let other: string
let home: string
let linked: string
let writers: string

beforeEach(async () => {
  writers = "8"
  const base = async (prefix: string) => realpath(await mkdtemp(join(tmpdir(), prefix)))
  main = await base("holyagent-wt-main-")
  other = await base("holyagent-wt-other-")
  home = await base("holyagent-wt-home-")
  linked = join(await base("holyagent-wt-linked-"), "feature")
  await $`git init -q -b main`.cwd(main).quiet()
  await $`git config holyagent.stateMode branch`.cwd(main).quiet()
  await $`git -c user.name=Octo -c user.email=octo@example.com commit -q --allow-empty -m seed`
    .cwd(main)
    .quiet()
  await $`git worktree add -q -b feature ${linked}`.cwd(main).quiet()
  linked = await realpath(linked)
})
afterEach(() =>
  Promise.all(
    [main, other, home, join(linked, "..")].map((path) =>
      rm(path, { recursive: true, force: true, maxRetries: 5 }),
    ),
  ),
)

const host = (stdin?: unknown) => ({
  cwd: main,
  env: { HOME: home, HOLYAGENT_WRITER_BUDGET: writers },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(typeof stdin === "string" ? stdin : JSON.stringify(stdin)),
})
/** The JSON protocol (`holyagent`), run from the main checkout. */
const cli = (argv: ReadonlyArray<string>, stdin?: unknown) =>
  Effect.runPromise(run(argv, host(stdin), "host"))
/** The flag-only agent CLI (`holyagent-cli`), run from the main checkout. */
const agent = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))

type Result = Awaited<ReturnType<typeof cli>>
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf("\nprompt:\n")
  return decode(at === -1 ? result.stdout : result.stdout.slice(0, at + 1)) as Record<
    string,
    unknown
  >
}
const promptOf = (result: Result) => result.stdout.slice(result.stdout.indexOf("\nprompt:\n") + 9)
const briefOf = (result: Result) =>
  Bun.file(/at (\S+\.md) with/.exec(promptOf(result))?.[1] ?? "").text()

const writer = (over: Record<string, unknown> = {}) => ({
  roleTask: "Worker.implementation",
  objective: "Build the parser",
  criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
  ownershipPaths: ["src/parser.ts"],
  ...over,
})

const createIntent = async () => {
  data(await cli(["intent", "create"], { objective: "Parse everything" }))
}

describe("the work tree of a dispatch", () => {
  test("a dispatch names the work tree it was given, in its output, brief and ownership paths", async () => {
    await createIntent()
    const result = await cli(["assignment", "dispatch"], writer({ workTree: linked }))
    expect(data(result)).toMatchObject({ workTree: `${linked} (branch feature)` })
    const brief = await briefOf(result)
    expect(brief).toContain(`Work tree: ${linked} (branch feature).`)
    expect(brief).toContain(
      `Ownership paths (write only here):\n- ${join(linked, "src/parser.ts")}`,
    )
    expect(brief).not.toContain(main)
    // The brief file and the state stay with the checkout the command ran in.
    expect(/at (\S+\.md) with/.exec(promptOf(result))?.[1]).toContain(join(main, ".git"))
  })

  test("the flag works for a dispatch by id, on both command lines, and a relative path counts from the command's folder", async () => {
    await createIntent()
    const one = String(data(await cli(["assignment", "create"], writer())).id)
    const byId = await cli(["assignment", "dispatch", "--work-tree", linked], { id: one })
    expect(data(byId)).toMatchObject({ id: one, workTree: `${linked} (branch feature)` })

    const two = await agent(
      "assignment",
      "dispatch",
      "--role-task=Worker.implementation",
      "--objective=Build the lexer",
      "--criterion=blocking:behavior:lexes",
      "--ownership-path=src/lexer.ts",
      `--work-tree=${linked}`,
    )
    expect(data(two)).toMatchObject({ workTree: `${linked} (branch feature)` })

    const three = String(
      data(await cli(["assignment", "create"], writer({ ownershipPaths: ["src/c.ts"] }))).id,
    )
    const relative = join("..", "..", "..", linked.slice(1))
    const viaAgent = await agent(
      "assignment",
      "dispatch",
      `--id=${three}`,
      `--work-tree=${relative}`,
    )
    expect(data(viaAgent)).toMatchObject({ workTree: `${linked} (branch feature)` })
  })

  test("a dispatch again by id keeps the work tree that was asked for", async () => {
    await createIntent()
    const again = async (id: string) => {
      const result = await cli(["assignment", "dispatch"], { id })
      expect(data(result)).toMatchObject({ id, workTree: `${linked} (branch feature)` })
      expect(await briefOf(result)).toContain(`Work tree: ${linked} (branch feature).`)
    }
    // A launch that failed.
    const failed = String(
      data(await cli(["assignment", "dispatch"], writer({ workTree: linked }))).id,
    )
    data(await cli(["assignment", "record", failed, "--failed"]))
    await again(failed)
    // A draft kept Ready because the machine had no room for it.
    writers = "1"
    const refused = await cli(
      ["assignment", "dispatch"],
      writer({ ownershipPaths: ["src/lexer.ts"], workTree: linked }),
    )
    const kept = /(assignment-\S+) stays Ready/.exec(refused.stderr)?.[1] ?? ""
    writers = "8"
    await again(kept)
  })

  test("without the parameter the brief names the checkout the command ran in", async () => {
    await createIntent()
    const result = await cli(["assignment", "dispatch"], writer())
    expect(data(result)).toMatchObject({ workTree: `${main} (branch main)` })
    expect(await briefOf(result)).toContain(`Work tree: ${main} (branch main).`)
  })

  test("a Running writer blocks an overlapping writer in its own work tree only", async () => {
    await createIntent()
    data(await cli(["assignment", "dispatch"], writer({ workTree: linked })))
    const blocked = await cli(["assignment", "dispatch"], writer({ workTree: linked }))
    expect(blocked.code).toBe(3)
    const elsewhere = await cli(["assignment", "dispatch"], writer())
    expect(data(elsewhere)).toMatchObject({ state: "Running", workTree: `${main} (branch main)` })
  })

  test("a folder that is not the top of a work tree is refused with the ones that are", async () => {
    await createIntent()
    for (const workTree of [other, join(main, ".git"), join(linked, "src"), join(other, "gone")]) {
      const refused = await cli(["assignment", "dispatch"], writer({ workTree }))
      expect(refused.code).toBe(2)
      expect(refused.stderr).toContain("InvalidDraft")
      expect(refused.stderr).toContain(`Work tree ${workTree}`)
    }
    const listed = await cli(["assignment", "dispatch"], writer({ workTree: other }))
    expect(listed.stderr).toContain(`those of this repository are ${main}, ${linked}`)
    const both = await cli(
      ["assignment", "dispatch", "--work-tree", other],
      writer({ workTree: linked }),
    )
    expect(both.code).toBe(2)
    expect(both.stderr).toContain("name different work trees")
  })

  test("work in another repository belongs to the same Intent, and its state stays here", async () => {
    await createIntent()
    await $`git init -q -b trunk`.cwd(other).quiet()
    const launched = data(await cli(["assignment", "dispatch"], writer({ workTree: other })))
    expect(launched).toMatchObject({ state: "Running", workTree: `${other} (branch trunk)` })
    expect(data(await cli(["status"]))).toMatchObject({ running: [{ id: launched["id"] }] })
    expect(await readdir(other)).toEqual([".git"])
  })

  test("an absolute ownership path is refused with a hint that names the work-tree flag", async () => {
    await createIntent()
    const refused = await cli(
      ["assignment", "dispatch"],
      writer({ ownershipPaths: [join(linked, "src/parser.ts")] }),
    )
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("--work-tree <path>")
  })
})

describe("the work tree of a start", () => {
  test("a start in another work tree conflicts there, not in the checkout the command ran in", async () => {
    await createIntent()
    const first = String(data(await cli(["assignment", "create"], writer())).id)
    const second = String(data(await cli(["assignment", "create"], writer())).id)
    const third = String(data(await cli(["assignment", "create"], writer())).id)
    expect(data(await cli(["assignment", "start", first, "--work-tree", linked]))).toMatchObject({
      state: "Running",
    })
    const blocked = await cli(["assignment", "start", second, "--work-tree", linked])
    expect(blocked.code).toBe(3)
    expect(data(await cli(["assignment", "start", third]))).toMatchObject({ state: "Running" })
  })

  test("a start refuses a folder that is not the top of a work tree", async () => {
    await createIntent()
    const id = String(data(await cli(["assignment", "create"], writer())).id)
    const refused = await cli(["assignment", "start", id, "--work-tree", other])
    expect(refused.code).toBe(2)
    expect(refused.stderr).toContain("is not the top folder of a git work tree")
    expect(data(await cli(["assignment", "show", id]))).toMatchObject({
      assignments: [{ id, state: "Ready" }],
    })
  })
})
