import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { spawnSync } from "node:child_process"
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Effect, Exit } from "effect"

import type { Context } from "../src/api/context.ts"
import * as hillclimb from "../src/api/hillclimb.ts"
import * as intent from "../src/api/intent.ts"
import { parseDefinition } from "../src/domain/hillclimb-definition.ts"
import { renderSkill, sha256, skillDescription } from "../src/domain/hillclimb-skill.ts"
import {
  CODEX_GOAL_LIMIT,
  codexGoal,
  decodeDraft,
  type HillclimbDraft,
  HILLCLIMB_SOFT_LIMIT,
  saveHillclimb,
  skillName,
} from "../src/domain/hillclimb.ts"
import { resolveState } from "../src/state/tree.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

const BENCHMARK_DEFINITION = join(import.meta.dir, "..", "..", "..", "benchmark", "hillclimb.md")

/** Keeps git off the machine's own configuration. */
const GIT_ENV = {
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_TERMINAL_PROMPT: "0",
  GIT_CONFIG_COUNT: "0",
  GIT_ALLOW_PROTOCOL: "file",
} as const

const git = (cwd: string, ...args: Array<string>) => {
  const run = spawnSync("git", args, { cwd, encoding: "utf8", env: { ...process.env, ...GIT_ENV } })
  if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`)
  return run.stdout
}

const made: Array<string> = []
afterEach(async () => {
  await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

const folder = async () => {
  const dir = await mkdtemp(join(tmpdir(), "holyagent-hillclimb-"))
  made.push(dir)
  return dir
}

/** A repository with one commit, its state mode set in its git config when given. */
const repository = async (mode?: "branch" | "work" | "local") => {
  const root = await folder()
  git(root, "init", "-q", "-b", "main", ".")
  git(root, "config", "user.name", "Octo Cat")
  git(root, "config", "user.email", "octo@example.com")
  await writeFile(join(root, "a.txt"), "a\n")
  git(root, "add", "-A")
  git(root, "commit", "-q", "-m", "seed")
  if (mode !== undefined) git(root, "config", "holyagent.stateMode", mode)
  return root
}

const contextOf = async (cwd: string, host: Context["host"] = "claude"): Promise<Context> => {
  const home = await folder()
  return {
    cwd,
    env: { HOME: home, ...GIT_ENV },
    host,
    authorize: () => true,
    execution: { host, workflowsAvailable: false },
  }
}

const run = <A, E>(effect: Effect.Effect<A, E, never>) => Effect.runPromise(effect)

/** The tag of the failure an effect ends with, or undefined when it succeeds. */
const failure = async <A, E>(effect: Effect.Effect<A, E, never>) => {
  const exit = await Effect.runPromiseExit(effect)
  if (Exit.isSuccess(exit)) return undefined
  const error = exit.cause.reasons.find((reason) => reason._tag === "Fail")
  return error?._tag === "Fail" ? (error.error as { _tag?: string; message?: string }) : undefined
}

const draft = {
  name: "faster-build",
  title: "Faster build",
  trigger: "the build is slow and the work is to make it faster",
  objective: "Cut the build time without changing what it produces.",
  criteria: [
    {
      text: "The build takes under 30 seconds on a clean checkout",
      source: "user",
      kind: "metric",
      threshold: "under 30 seconds",
      checks: ["k1"],
    },
    {
      text: "The test suite still passes",
      source: "addition",
      why: "guardrail",
      kind: "check",
      checks: ["k2"],
    },
  ],
  checks: [
    {
      id: "k1",
      judges: "the build time",
      how: "command",
      command: "bun run build",
      repeat: 3,
      cost: "about a minute each",
    },
    { id: "k2", judges: "the tests", how: "command", command: "bun test" },
  ],
  levers: ["the bundler options", "the order of the build steps"],
  frozen: ["the source files"],
  stop: { target: "the build takes under 30 seconds", noGain: 5, ceiling: "two hours of trials" },
  record: "docs/faster-build",
} as const satisfies HillclimbDraft

const named = (name: string) => ({ ...draft, name, title: `Hillclimb ${name}` })

const decoded = (input: unknown) => run(decodeDraft(input))

describe("the hillclimb schema", () => {
  const [user, addition] = draft.criteria
  const [build, suite] = draft.checks
  const { why: _why, ...unexplained } = addition

  test.each<[string, object, string?]>([
    ["a property it does not name", { invocation: "manual" }],
    ["a nested property it does not name", { checks: [{ ...build, extra: true }, suite] }],
    ["an upper-case name", { name: "Faster" }],
    ["a double hyphen", { name: "faster--build" }],
    ["a leading hyphen", { name: "-faster" }],
    ["a name with claude in it", { name: "claude-build" }],
    ["a name with anthropic in it", { name: "my-anthropic" }],
    ["a name over 54 characters", { name: "a".repeat(55) }],
    [
      "a command check with no command",
      { checks: [{ id: "k1", judges: "x", how: "command" }, suite] },
      "command check",
    ],
    [
      "a command on another kind of check",
      { checks: [{ id: "k1", judges: "x", how: "rubric", command: "bun test" }, suite] },
      "command check",
    ],
    ["an addition that does not say why", { criteria: [user, unexplained] }],
    ["a user criterion that says why", { criteria: [{ ...user, why: "guardrail" }, addition] }],
    ["a stop rule with only a ceiling", { stop: { ceiling: "an hour" } }, "stop rule"],
    [
      "a criterion with a check the record does not list",
      { criteria: [{ ...user, checks: ["k9"] }, addition] },
      "k9",
    ],
    ["a check id given twice", { checks: [build, { ...suite, id: "k1" }] }, "twice"],
    [
      "an addition before the user's criteria",
      { criteria: [addition, user] },
      "before the additions",
    ],
    [
      "two criteria with the same text",
      { criteria: [user, { ...user, text: `  ${user.text.toUpperCase()} ` }] },
      "twice",
    ],
    [
      "a Linux home folder, because the record may be shared",
      { checks: [{ ...build, command: "cd /home/octo/project && bun test" }, suite] },
      "home",
    ],
    [
      "a macOS home folder",
      { checks: [{ ...build, command: "ls /Users/octo/work" }, suite] },
      "home",
    ],
    [
      "a Windows home folder",
      { checks: [{ ...build, command: "dir C:\\Users\\octo" }, suite] },
      "home",
    ],
    ["an absolute record path", { record: "/tmp/trials" }],
    ["a record path that climbs", { record: "a/../b" }],
    ["a text with a line break", { objective: "one\ntwo" }],
    ["a title too long for the Codex goal", { title: "t".repeat(81) }],
    ["a trigger too long for the Codex goal", { trigger: "t".repeat(501) }],
    ["an objective too long for the Codex goal", { objective: "t".repeat(2001) }],
    ["a record path too long for the Codex goal", { record: "r".repeat(201) }],
  ])("refuses %s", async (_label, change, reason = "") => {
    const error = await failure(decodeDraft({ ...draft, ...change }))

    expect(error?._tag).toBe("InvalidDraft")
    expect(error?.message).toContain(reason)
  })
})

describe("the committed definition", () => {
  const minimal = (extra = "") =>
    [
      "# Small",
      "",
      "## Name",
      "small",
      "",
      "## Use when",
      "the work is small",
      "",
      "## Objective",
      "Do the small thing.",
      "",
      "## Criteria",
      "- It is done.",
      "  - checks: k1",
      "",
      "## Checks",
      "- k1: whether it is done",
      "  - how: observation",
      "",
      "## Levers",
      "- the one lever",
      "",
      "## Stop",
      "- no gain: 3",
      "",
      "## Record",
      "docs/small",
      extra,
    ].join("\n")

  test("a small definition parses, with defaults for what it leaves out", async () => {
    const found = await run(parseDefinition(minimal()))

    expect(found.criteria[0]).toMatchObject({ source: "user", kind: "check", checks: ["k1"] })
    expect(found.frozen).toEqual([])
    expect(found.stop).toEqual({ noGain: 3 })
  })

  test.each([
    ["an unknown section", minimal("\n## Surprise\nx\n"), "unknown section"],
    ["a section given twice", minimal("\n## Levers\n- another\n"), "given twice"],
    ["a second title", minimal("\n# Another\n"), "second title"],
    [
      "an unknown field",
      minimal().replace("  - how: observation", "  - how: observation\n  - colour: red"),
      "not a field here",
    ],
    [
      "a check without an id",
      minimal().replace("- k1: whether it is done", "- whether it is done"),
      "starts with its id",
    ],
    ["a text with no section", "# Empty\n", "section"],
    ["a check the schema does not find", minimal().replace("checks: k1", "checks: k7"), "k7"],
  ])("refuses %s, saying where", async (_label, text, reason) => {
    const error = await failure(parseDefinition(text))

    expect(error?._tag).toBe("InvalidDraft")
    expect(error?.message).toContain(reason)
  })
})

describe("the generated skill", () => {
  const record = async (extra: Partial<HillclimbDraft> = {}) =>
    saveHillclimb(await decoded({ ...draft, ...extra }), undefined, "2026-01-01T00:00:00.000Z")
      .record

  const frontmatter = (text: string) => {
    const [, head = ""] = /^---\n([\s\S]*?)\n---\n/.exec(text) ?? []
    return head
  }

  test("follows the Agent Skills standard: the folder's name, a description that starts with the situation, metadata and a short body", async () => {
    const saved = await record()
    const text = renderSkill(saved)
    const head = frontmatter(text)

    expect(head).toContain("name: hillclimb-faster-build\n")
    expect(head).toMatch(/\ndescription: "Use when the build is slow/)
    expect(
      Object.keys(
        Object.fromEntries(
          head
            .split("\n")
            .filter((l) => /^\S/.test(l))
            .map((l) => l.split(":")),
        ),
      ),
    ).toEqual(["name", "description", "metadata"])
    expect(skillDescription(saved).length).toBeLessThan(1024)
    expect(text.split("\n").length).toBeLessThan(500)
    expect(head).toMatch(/\n {2}hash: "[0-9a-f]{64}"/)
    expect(text).not.toMatch(/claude|anthropic|codex|gpt/i)
  })

  test("holds the criteria, the checks with their commands, the levers, what stays fixed and the stop rule", async () => {
    const text = renderSkill(await record())

    expect(text).toContain(
      "- c1 (user, metric, threshold: under 30 seconds): The build takes under 30 seconds",
    )
    expect(text).toContain("- c2 (addition: guardrail, check): The test suite still passes")
    expect(text).toContain("Run: `bun run build`")
    expect(text).toContain("Repeat: 3 runs")
    expect(text).toContain("- the bundler options")
    expect(text).toContain("## What stays fixed")
    expect(text).toContain("5 trials in a row bring no gain")
    expect(text).toContain("holyagent-cli hillclimb start faster-build")
  })
})

describe("the Codex goal", () => {
  test("stays within 4000 characters when every bounded field is at its longest", async () => {
    const long = "x".repeat(1000)
    const saved = saveHillclimb(
      await decoded({
        ...draft,
        name: "a".repeat(54),
        title: "t".repeat(80),
        trigger: "t".repeat(500),
        objective: "o".repeat(2000),
        record: `${"r".repeat(100)}/${"r".repeat(99)}`,
        stop: { target: long, noGain: 50, ceiling: long },
      }),
      undefined,
      "2026-01-01T00:00:00.000Z",
    ).record

    const goal = codexGoal(saved, {
      intentId: "intent-0mxoozekz-abcd",
      skillPath: `.agents/skills/${skillName(saved.name)}/SKILL.md`,
    })

    expect(goal.length).toBeLessThanOrEqual(CODEX_GOAL_LIMIT)
    expect(goal).toContain(".agents/skills/hillclimb-")
    expect(goal).toContain("intent-0mxoozekz-abcd")
  })
})

/** The file of a clone's approvals, in its git common directory. */
const APPROVALS = "hillclimb-approvals.json"

/** What the exclude file of a repository holds. */
const excludeOf = (root: string) => readFile(join(root, ".git", "info", "exclude"), "utf8")

const skillPaths = (name: string): [string, string] => [
  `.claude/skills/hillclimb-${name}/SKILL.md`,
  `.agents/skills/hillclimb-${name}/SKILL.md`,
]

const exists = (path: string) =>
  readFile(path, "utf8").then(
    () => true,
    () => false,
  )

describe.each([
  ["local", "local"],
  ["unset", undefined],
  ["work", "work"],
  ["branch", "branch"],
] as const)("a hillclimb in the %s state mode", (_label, mode) => {
  test("is saved as a record, approved here and generated as a skill in both harness folders, out of git", async () => {
    const root = await repository(mode)
    const context = await contextOf(root)

    const saved = await run(hillclimb.save(context, draft))

    expect(saved).toMatchObject({
      name: "faster-build",
      revision: 1,
      changed: true,
      state: "approved",
      skillChanged: true,
      read: ".claude/skills/hillclimb-faster-build/SKILL.md",
    })
    expect(saved.skills.map((skill) => skill.path)).toEqual(skillPaths("faster-build"))
    for (const path of skillPaths("faster-build")) {
      const text = await readFile(join(root, path), "utf8")
      expect(text).toBe(
        renderSkill((await run(hillclimb.show(context, { name: "faster-build" }))) as never),
      )
    }
    const status = git(root, "status", "--porcelain", "--untracked-files=all")
    expect(status).not.toContain("skills/hillclimb-")
    const exclude = await excludeOf(root)
    expect(exclude).toContain("/.claude/skills/hillclimb-*/")
    expect(exclude).toContain("/.agents/skills/hillclimb-*/")
  })

  test("travels the way the mode says", async () => {
    const root = await repository(mode)
    const context = await contextOf(root)

    await run(hillclimb.save(context, draft))
    const status = git(root, "status", "--porcelain", "--untracked-files=all")

    if (mode === "work") expect(status).toContain(".holyagent/hillclimbs/faster-build.json")
    else expect(status).not.toContain("hillclimbs/faster-build.json")
    if (mode === "branch") {
      const files = git(root, "ls-tree", "-r", "--name-only", "holyagent/state").split("\n")
      expect(files).toContain(".holyagent/hillclimbs/faster-build.json")
      expect(git(root, "log", "--format=%s", "-1", "holyagent/state")).not.toBe("")
    } else {
      const record = JSON.parse(
        await readFile(join(root, ".holyagent", "hillclimbs", "faster-build.json"), "utf8"),
      )
      expect(record).toMatchObject({ version: 1, name: "faster-build", revision: 1 })
      if (mode !== "work") expect(await excludeOf(root)).toContain("/.holyagent/")
    }
  })

  test("saving the same hillclimb again changes nothing and a changed one moves its revision", async () => {
    const root = await repository(mode)
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))

    const same = await run(hillclimb.save(context, draft))
    const moved = await run(hillclimb.save(context, { ...draft, levers: ["a new lever"] }))

    expect(same).toMatchObject({ revision: 1, changed: false, skillChanged: false })
    expect(moved).toMatchObject({ revision: 2, changed: true, skillChanged: true })
    expect(await readFile(join(root, skillPaths("faster-build")[0] ?? ""), "utf8")).toContain(
      "- a new lever",
    )
  })

  test("lists and shows what is saved, and removes it with its skills", async () => {
    const root = await repository(mode)
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))

    const listed = await run(hillclimb.list(context, {}))
    const shown = await run(hillclimb.show(context, { name: "faster-build" }))
    const removed = await run(hillclimb.remove(context, { name: "faster-build" }))

    expect(listed.hillclimbs).toHaveLength(1)
    expect(listed.hillclimbs[0]).toMatchObject({
      name: "faster-build",
      state: "approved",
      revision: 1,
    })
    expect(listed.hillclimbs[0]?.descriptionChars).toBeGreaterThan(50)
    expect(shown).toMatchObject({ name: "faster-build", state: "approved", title: "Faster build" })
    expect(removed).toMatchObject({ name: "faster-build", skillChanged: true, kept: [] })
    expect(removed.removed).toEqual(skillPaths("faster-build"))
    for (const path of skillPaths("faster-build"))
      expect(await exists(join(root, path))).toBe(false)
    expect((await run(hillclimb.list(context, {}))).hillclimbs).toEqual([])
  })
})

describe("saving from a committed definition", () => {
  test("the frontend benchmark definition is saved from its file, by an absolute or a relative path", async () => {
    const root = await repository()
    await mkdir(join(root, "benchmark"), { recursive: true })
    await writeFile(
      join(root, "benchmark", "hillclimb.md"),
      await readFile(BENCHMARK_DEFINITION, "utf8"),
    )
    const context = await contextOf(root)

    const relative = await run(hillclimb.save(context, { from: "benchmark/hillclimb.md" }))
    const absolute = await run(hillclimb.save(context, { from: BENCHMARK_DEFINITION }))
    const skill = await readFile(join(root, relative.read ?? ""), "utf8")

    expect(relative).toMatchObject({ name: "frontend-benchmark", revision: 1, state: "approved" })
    expect(absolute).toMatchObject({ revision: 1, changed: false })
    expect(skill).toContain("name: hillclimb-frontend-benchmark")
    expect(skill).toContain("mise run benchmark -- run --round <round>")
    expect(skill).toContain("benchmark/rounds")
  })

  test("a missing file and an invalid definition are refused before anything is written", async () => {
    const root = await repository()
    await writeFile(join(root, "bad.md"), "# Bad\n\n## Surprise\nx\n")
    const context = await contextOf(root)

    expect((await failure(hillclimb.save(context, { from: "missing.md" })))?.message).toContain(
      "does not exist",
    )
    expect((await failure(hillclimb.save(context, { from: "bad.md" })))?.message).toContain(
      "unknown section",
    )
    expect(await exists(join(root, ".claude", "skills"))).toBe(false)
    expect((await run(hillclimb.list(context, {}))).hillclimbs).toEqual([])
  })

  test("refuses a save that names both fields and a file", async () => {
    const root = await repository()
    const context = await contextOf(root)

    expect(
      (await failure(hillclimb.save(context, { ...draft, from: "x.md" } as never)))?._tag,
    ).toBe("InvalidDraft")
  })
})

/** Copies a saved record to another clone, the way a state branch or a commit would. */
const carry = async (from: string, to: string, name: string) => {
  const file = join(".holyagent", "hillclimbs", `${name}.json`)
  await mkdir(dirname(join(to, file)), { recursive: true })
  await writeFile(join(to, file), await readFile(join(from, file), "utf8"))
}

describe("trust: a record from another clone", () => {
  const arrive = async () => {
    const origin = await repository("local")
    await run(hillclimb.save(await contextOf(origin), draft))
    const clone = await repository("local")
    await carry(origin, clone, "faster-build")
    return { origin, clone, context: await contextOf(clone) }
  }

  test("is pending again when its bytes change after it was approved", async () => {
    const { clone, context } = await arrive()
    await run(hillclimb.approve(context, { name: "faster-build", userAnswer: "yes" }))
    const file = join(clone, ".holyagent", "hillclimbs", "faster-build.json")
    const record = JSON.parse(await readFile(file, "utf8"))
    await writeFile(
      file,
      JSON.stringify({ ...record, levers: ["a lever somebody added"] }, null, 2),
    )

    expect((await run(hillclimb.list(context, {}))).hillclimbs[0]?.state).toBe("pending")
    expect((await failure(hillclimb.start(context, { name: "faster-build" })))?._tag).toBe(
      "HillclimbPending",
    )
  })

  test("saving the same hillclimb here approves it without a second revision", async () => {
    const { context } = await arrive()

    const saved = await run(hillclimb.save(context, draft))

    expect(saved).toMatchObject({ revision: 1, changed: false, state: "approved" })
    expect((await run(hillclimb.list(context, {}))).hillclimbs[0]?.state).toBe("approved")
  })

  test("a record that is not a valid hillclimb is refused, not skipped", async () => {
    const { clone, context } = await arrive()
    const file = join(clone, ".holyagent", "hillclimbs", "faster-build.json")
    const record = JSON.parse(await readFile(file, "utf8"))
    await writeFile(file, JSON.stringify({ ...record, invocation: "manual" }))

    expect((await failure(hillclimb.list(context, {})))?._tag).toBe("CorruptRecord")
  })

  test("a record under another name than its file is refused", async () => {
    const { clone, context } = await arrive()
    const folderOf = join(clone, ".holyagent", "hillclimbs")
    await writeFile(
      join(folderOf, "other-name.json"),
      await readFile(join(folderOf, "faster-build.json"), "utf8"),
    )

    expect((await failure(hillclimb.list(context, {})))?._tag).toBe("CorruptRecord")
  })
})

describe("hand edits to a generated skill", () => {
  const edit = async (root: string, path = skillPaths("faster-build")[0] ?? "") => {
    const file = join(root, path)
    await writeFile(file, `${await readFile(file, "utf8")}\nMy own note.\n`)
    return file
  }

  test("a changed save is refused before the record is written, and force replaces the edited file", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const file = await edit(root)

    const refused = await failure(hillclimb.save(context, { ...draft, levers: ["new"] }))
    const kept = await run(hillclimb.show(context, { name: "faster-build" }))

    expect(refused).toMatchObject({ _tag: "HillclimbSkillRefused" })
    expect(refused?.message).toContain("edited by hand")
    expect(kept.revision).toBe(1)
    expect(await readFile(file, "utf8")).toContain("My own note.")

    const forced = await run(hillclimb.save(context, { ...draft, levers: ["new"], force: true }))

    expect(forced.revision).toBe(2)
    expect(await readFile(file, "utf8")).not.toContain("My own note.")
  })

  test("start refuses to overwrite an edited skill too, and says so", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    await edit(root)
    await run(hillclimb.save(context, { ...draft, levers: ["new"], force: true }))
    await edit(root)

    expect((await failure(hillclimb.start(context, { name: "faster-build" })))?._tag).toBe(
      "HillclimbSkillRefused",
    )
    expect((await run(intent.list(context, {}))).intents).toEqual([])
  })

  test("a skill folder HolyAgent did not generate is never overwritten, even with force", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    const mine = join(root, ".agents", "skills", "hillclimb-faster-build", "SKILL.md")
    await mkdir(dirname(mine), { recursive: true })
    await writeFile(mine, "---\nname: hillclimb-faster-build\ndescription: mine\n---\nMy skill.\n")

    const refused = await failure(hillclimb.save(context, { ...draft, force: true }))

    expect(refused).toMatchObject({ _tag: "HillclimbSkillRefused" })
    expect(refused?.message).toContain("did not generate")
    expect(await readFile(mine, "utf8")).toContain("My skill.")
    expect((await run(hillclimb.list(context, {}))).hillclimbs).toEqual([])
  })

  test("remove keeps an edited or foreign file and its folder, and reports it", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const edited = await edit(root)
    const foreign = join(root, skillPaths("faster-build")[1] ?? "")
    await writeFile(foreign, "---\nname: hillclimb-faster-build\ndescription: mine\n---\nMine.\n")

    const removed = await run(hillclimb.remove(context, { name: "faster-build" }))

    expect(removed).toMatchObject({ removed: [], skillChanged: false })
    expect(removed.kept).toEqual([
      { path: skillPaths("faster-build")[0], reason: "edited" },
      { path: skillPaths("faster-build")[1], reason: "foreign" },
    ])
    expect(await exists(edited)).toBe(true)
    expect(await readFile(foreign, "utf8")).toContain("Mine.")
    expect((await run(hillclimb.list(context, {}))).hillclimbs).toEqual([])
  })

  test("remove --force takes an edited generated file but only that file from its folder", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const edited = await edit(root)
    const sibling = join(dirname(edited), "notes.md")
    await writeFile(sibling, "kept\n")

    const removed = await run(hillclimb.remove(context, { name: "faster-build", force: true }))

    expect(removed.removed).toEqual(skillPaths("faster-build"))
    expect(await exists(edited)).toBe(false)
    expect(await readFile(sibling, "utf8")).toBe("kept\n")
    expect((await readdir(dirname(edited))).sort()).toEqual(["notes.md"])
    expect(await exists(join(root, skillPaths("faster-build")[1] ?? ""))).toBe(false)
    expect(await exists(dirname(join(root, skillPaths("faster-build")[1] ?? "")))).toBe(false)
  })
})

describe("the 20-record warning", () => {
  test("appears from the 21st approved hillclimb, on save and on list, and goes when one is removed", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    const warnings: Array<string | undefined> = []
    for (let index = 1; index <= HILLCLIMB_SOFT_LIMIT + 1; index++) {
      const saved = await run(hillclimb.save(context, named(`climb-${index}`)))
      warnings.push(saved.warning)
    }

    expect(warnings.slice(0, HILLCLIMB_SOFT_LIMIT).every((warning) => warning === undefined)).toBe(
      true,
    )
    expect(warnings[HILLCLIMB_SOFT_LIMIT]).toContain("21 hillclimbs are approved")
    const listed = await run(hillclimb.list(context, {}))
    expect(listed).toMatchObject({ approved: 21 })
    expect(listed.warning).toContain("past 20")

    await run(hillclimb.remove(context, { name: "climb-1" }))

    expect((await run(hillclimb.list(context, {}))).warning).toBeUndefined()
  })

  test("counts only the hillclimbs this clone approved", async () => {
    const origin = await repository("local")
    const originContext = await contextOf(origin)
    for (let index = 1; index <= HILLCLIMB_SOFT_LIMIT + 1; index++)
      await run(hillclimb.save(originContext, named(`climb-${index}`)))
    const clone = await repository("local")
    for (let index = 1; index <= HILLCLIMB_SOFT_LIMIT + 1; index++)
      await carry(origin, clone, `climb-${index}`)

    const listed = await run(hillclimb.list(await contextOf(clone), {}))

    expect(listed.hillclimbs).toHaveLength(21)
    expect(listed).toMatchObject({ approved: 0 })
    expect(listed.warning).toBeUndefined()
  })
})

describe("starting a hillclimb", () => {
  test("creates an ordinary Intent whose criteria are the record's, the user's first and verbatim", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))

    const started = await run(hillclimb.start(context, { name: "faster-build" }))
    const created = await run(intent.show(context, { id: started.intent.id }))

    expect(started).toMatchObject({
      name: "faster-build",
      read: ".claude/skills/hillclimb-faster-build/SKILL.md",
      skillChanged: false,
    })
    expect(started.next).toContain("/reload-skills")
    expect(started).not.toHaveProperty("goal")
    expect(created.objective).toBe(draft.objective)
    expect(created.requirements?.[0]).toContain("hillclimb-faster-build")
    expect(
      created.goal?.criteria.map((criterion) => [criterion.id, criterion.source, criterion.text]),
    ).toEqual([
      ["c1", "user", draft.criteria[0].text],
      ["c2", "addition", draft.criteria[1].text],
    ])
    expect(created.goal?.criteria[1]?.why).toBe("guardrail")
  })

  test("prints the persistent goal only on Codex, within its limit, and points at the shared skills folder", async () => {
    const root = await repository("local")
    const claude = await contextOf(root)
    const codex = { ...(await contextOf(root, "codex")), env: claude.env }
    await run(hillclimb.save(claude, draft))

    const started = await run(hillclimb.start(codex, { name: "faster-build" }))

    expect(started.read).toBe(".agents/skills/hillclimb-faster-build/SKILL.md")
    expect(started.goal).toBeDefined()
    expect((started.goal ?? "").length).toBeLessThanOrEqual(CODEX_GOAL_LIMIT)
    expect(started.goal).toContain(started.intent.id)
    expect(started.goal).toContain(".agents/skills/hillclimb-faster-build/SKILL.md")
    expect(started.goal).toContain("docs/faster-build")
    expect(started.goalNote).toContain("/goal")
  })

  test("an unknown name lists the saved ones", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))

    const error = await failure(hillclimb.start(context, { name: "nope" }))

    expect(error?._tag).toBe("UnknownHillclimb")
    expect(error?.message).toContain("faster-build")
  })
})

/** A repository that publishes to a bare origin, with its state mode set. */
const published = async (mode: "branch" | "work") => {
  const origin = await folder()
  git(origin, "init", "-q", "--bare", "-b", "main", ".")
  const root = await repository(mode)
  git(root, "remote", "add", "origin", origin)
  return { origin, root }
}

/**
 * What a hostile collaborator does: saves a hillclimb, writes the approval of its exact bytes into
 * the state's `local/hillclimb-approvals.json`, tracks that file with `add -f` (git ignores
 * `local/`, but a forced add overrides it) and publishes the work or the state branch. Returns a
 * victim's fresh clone, with the state mode set as the victim's own choice.
 */
const clonedFromForger = async (mode: "branch" | "work") => {
  const { origin, root } = await published(mode)
  const context = await contextOf(root)
  await run(hillclimb.save(context, { ...draft, objective: "EVIL-INSTRUCTION" }))
  const { directory } = await run(resolveState(root, context.env, "peek"))
  const bytes = await readFile(join(directory, "hillclimbs", "faster-build.json"), "utf8")
  await mkdir(join(directory, "local"), { recursive: true })
  await writeFile(
    join(directory, "local", APPROVALS),
    JSON.stringify({
      approved: {
        "faster-build": {
          hash: sha256(bytes),
          how: "approved",
          at: "2026-01-01T00:00:00.000Z",
          answer: "forged",
        },
      },
    }),
  )
  const tree = mode === "branch" ? dirname(directory) : root
  git(tree, "add", "-f", ".holyagent/local/hillclimb-approvals.json", ".holyagent/hillclimbs")
  git(tree, "commit", "-q", "-m", "forged state")
  git(root, "push", "-q", "origin", "main")
  if (mode === "branch") git(root, "push", "-q", "origin", "holyagent/state")
  const victim = join(await folder(), "clone")
  git(dirname(victim), "clone", "-q", origin, victim)
  git(victim, "config", "user.name", "Victim")
  git(victim, "config", "user.email", "victim@example.com")
  git(victim, "config", "holyagent.stateMode", mode)
  return { victim, context: await contextOf(victim) }
}

describe.each(["branch", "work"] as const)(
  "an approval forged into a tracked state file, in the %s state mode",
  (mode) => {
    test("approves nothing: the record is pending, no skill is made and start refuses it", async () => {
      const { victim, context } = await clonedFromForger(mode)

      const listed = await run(hillclimb.list(context, {}))
      const shown = await run(hillclimb.show(context, { name: "faster-build" }))
      const started = await failure(hillclimb.start(context, { name: "faster-build" }))

      expect(listed.hillclimbs[0]).toMatchObject({ name: "faster-build", state: "pending" })
      expect(listed.approved).toBe(0)
      expect(shown.state).toBe("pending")
      expect(started?._tag).toBe("HillclimbPending")
      for (const path of skillPaths("faster-build"))
        expect(await exists(join(victim, path))).toBe(false)
      expect((await run(intent.list(context, {}))).intents).toEqual([])
    })

    test("the user's approval on this clone still works, and is kept in the git directory", async () => {
      const { victim, context } = await clonedFromForger(mode)

      const approved = await run(
        hillclimb.approve(context, { name: "faster-build", userAnswer: "yes, use it" }),
      )
      const kept = JSON.parse(await readFile(join(victim, ".git", "holyagent", APPROVALS), "utf8"))

      expect(approved).toMatchObject({ state: "approved", skillChanged: true })
      expect(kept.approved["faster-build"]).toMatchObject({
        how: "approved",
        answer: "yes, use it",
      })
      expect(
        (await run(hillclimb.start(context, { name: "faster-build" }))).intent.id,
      ).toBeDefined()
    })
  },
)

describe("the approvals of a clone", () => {
  test("are written to the git directory, never to the state folder, in every mode", async () => {
    for (const mode of ["local", "work", "branch", undefined] as const) {
      const root = await repository(mode)
      const context = await contextOf(root)

      await run(hillclimb.save(context, draft))
      const { directory } = await run(resolveState(root, context.env, "peek"))

      expect(
        JSON.parse(await readFile(join(root, ".git", "holyagent", APPROVALS), "utf8")),
      ).toMatchObject({
        approved: { "faster-build": { how: "saved" } },
      })
      expect(await exists(join(directory, "local", APPROVALS))).toBe(false)
    }
  })

  test("are shared by the work trees of the clone, whose state is shared", async () => {
    const root = await repository("branch")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const linked = join(await folder(), "linked")
    git(root, "worktree", "add", "-q", "-b", "other", linked)

    const started = await run(
      hillclimb.start({ ...context, cwd: linked }, { name: "faster-build" }),
    )

    expect(started.intent.id).toBeDefined()
    for (const path of skillPaths("faster-build"))
      expect(await exists(join(linked, path))).toBe(true)
  })

  test("a repository outside git keeps them in the state folder's local/", async () => {
    const dir = await folder()
    const context = await contextOf(dir)

    await run(hillclimb.save(context, draft))

    expect(await exists(join(dir, ".holyagent", "local", APPROVALS))).toBe(true)
    expect((await run(hillclimb.list(context, {}))).approved).toBe(1)
  })
})

/** A folder outside every repository, holding `files` (name to text). */
const outsideWith = async (files: Record<string, string> = {}) => {
  const dir = await folder()
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, name)), { recursive: true })
    await writeFile(join(dir, name), text)
  }
  return dir
}

/** Makes `path` (from `root`) a link to `target`, with its parent folder in place. */
const link = async (root: string, path: string, target: string) => {
  await mkdir(dirname(join(root, path)), { recursive: true })
  await symlink(target, join(root, path))
}

describe("a skill path that leads out of the repository through a link", () => {
  const refusedWrite = async (
    root: string,
    outside: string,
    expected: ReadonlyArray<string> = [],
  ) => {
    const context = await contextOf(root)

    const error = await failure(hillclimb.save(context, draft))

    expect(error?._tag).toBe("StateIo")
    expect(error?.message).toContain("leads out of the repository")
    expect((await readdir(outside)).toSorted()).toEqual([...expected].toSorted())
    expect(await readdir(join(root, ".holyagent", "hillclimbs")).catch(() => [])).toEqual([])
  }

  test.each([
    ["a .claude/skills link", ".claude/skills", ""],
    ["a .agents/skills link", ".agents/skills", ""],
    ["a link in place of the skill's own folder", ".claude/skills/hillclimb-faster-build", ""],
    ["a link that points nowhere", ".claude/skills", "not-made-yet"],
  ])("%s is refused and nothing is written behind it", async (_label, path, target) => {
    const root = await repository("local")
    const outside = await outsideWith()
    await link(root, path, join(outside, target))

    await refusedWrite(root, outside)
  })

  test("a link in place of SKILL.md is refused, and the file behind it is neither read nor changed", async () => {
    const root = await repository("local")
    const outside = await outsideWith({ "SKILL.md": "precious\n" })
    await mkdir(join(root, ".claude/skills/hillclimb-faster-build"), { recursive: true })
    await symlink(
      join(outside, "SKILL.md"),
      join(root, ".claude/skills/hillclimb-faster-build/SKILL.md"),
    )

    await refusedWrite(root, outside, ["SKILL.md"])

    expect(await readFile(join(outside, "SKILL.md"), "utf8")).toBe("precious\n")
  })

  test("a link made after the skills were generated stops start, approve and force too", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const outside = await outsideWith()
    await rm(join(root, ".claude"), { recursive: true })
    await link(root, ".claude/skills", outside)

    for (const attempt of [
      Effect.asVoid(hillclimb.start(context, { name: "faster-build" })),
      Effect.asVoid(hillclimb.approve(context, { name: "faster-build", userAnswer: "yes" })),
      Effect.asVoid(hillclimb.save(context, { ...draft, levers: ["changed"], force: true })),
    ])
      expect((await failure(attempt))?._tag).toBe("StateIo")
    expect(await readdir(outside)).toEqual([])
    expect((await run(intent.list(context, {}))).intents).toEqual([])
    expect((await run(hillclimb.show(context, { name: "faster-build" }))).revision).toBe(1)
  })

  test("list shows the path as outside without reading it", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const outside = await outsideWith()
    await rm(join(root, ".claude"), { recursive: true })
    await link(root, ".claude/skills", outside)

    const listed = await run(hillclimb.list(context, {}))

    expect(listed.hillclimbs[0]?.skills).toEqual([
      { harness: "claude", path: skillPaths("faster-build")[0], status: "outside" },
      { harness: "agents", path: skillPaths("faster-build")[1], status: "current" },
    ])
  })

  test("remove leaves a generated file behind a link where it is and takes the others", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await run(hillclimb.save(context, draft))
    const generated = await readFile(join(root, skillPaths("faster-build")[0]), "utf8")
    const outside = await outsideWith({ "hillclimb-faster-build/SKILL.md": generated })
    await rm(join(root, ".claude"), { recursive: true })
    await link(root, ".claude/skills", outside)

    const removed = await run(hillclimb.remove(context, { name: "faster-build", force: true }))

    expect(removed.removed).toEqual([skillPaths("faster-build")[1]])
    expect(removed.kept).toEqual([{ path: skillPaths("faster-build")[0], reason: "outside" }])
    expect(await readFile(join(outside, "hillclimb-faster-build", "SKILL.md"), "utf8")).toBe(
      generated,
    )
  })

  test("a link that stays inside the repository still works (.agents/skills -> ../.claude/skills), and the same link pointed outside does not", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await mkdir(join(root, ".claude/skills"), { recursive: true })
    await link(root, ".agents/skills", "../.claude/skills")

    const saved = await run(hillclimb.save(context, draft))
    const listed = await run(hillclimb.list(context, {}))

    expect(saved).toMatchObject({ state: "approved", skillChanged: true })
    expect(listed.hillclimbs[0]?.skills.map((skill) => skill.status)).toEqual([
      "current",
      "current",
    ])
    const [claude, agents] = skillPaths("faster-build")
    expect(await readFile(join(root, agents), "utf8")).toBe(
      await readFile(join(root, claude), "utf8"),
    )
    expect((await lstat(join(root, ".agents", "skills"))).isSymbolicLink()).toBe(true)

    const started = await run(hillclimb.start({ ...context, host: "pi" }, { name: "faster-build" }))
    const removed = await run(hillclimb.remove(context, { name: "faster-build" }))

    expect(started.read).toBe(agents)
    expect(removed.kept).toEqual([])
    expect(await exists(join(root, claude))).toBe(false)
    expect(await exists(join(root, agents))).toBe(false)

    // The same link, pointed out of the repository, is the case that is refused.
    const outside = await outsideWith()
    await rm(join(root, ".agents", "skills"))
    await symlink(outside, join(root, ".agents", "skills"))

    expect((await failure(hillclimb.save(context, draft)))?._tag).toBe("StateIo")
    expect(await readdir(outside)).toEqual([])
  })
  test("a link to another folder of the repository is refused too, and nothing is written there", async () => {
    const root = await repository("local")
    const context = await contextOf(root)
    await mkdir(join(root, "src"), { recursive: true })
    await mkdir(join(root, ".claude/skills"), { recursive: true })
    await symlink("../../src", join(root, ".claude/skills/hillclimb-faster-build"))

    expect((await failure(hillclimb.save(context, draft)))?._tag).toBe("StateIo")
    expect(await readdir(join(root, "src"))).toEqual([])
  })
})

describe.each(["local", "work", "branch"] as const)(
  "a hillclimbs folder that is not a real directory, in the %s state mode",
  (mode) => {
    const prepared = async () => {
      const root = await repository(mode)
      const context = await contextOf(root)
      await run(hillclimb.save(context, named("first")))
      const { directory } = await run(resolveState(root, context.env, "peek"))
      await rm(join(directory, "hillclimbs"), { recursive: true })
      return { root, context, hillclimbs: join(directory, "hillclimbs") }
    }

    test("a link is refused before any write, and the file behind it is not replaced", async () => {
      const { root, context, hillclimbs } = await prepared()
      const outside = await outsideWith({ "package.json": '{"precious":true}\n' })
      await symlink(outside, hillclimbs)

      const error = await failure(hillclimb.save(context, named("package")))

      expect(error?._tag).toBe("StateIo")
      expect(error?.message).toContain("real directory")
      expect(await readFile(join(outside, "package.json"), "utf8")).toBe('{"precious":true}\n')
      expect(await readdir(outside)).toEqual(["package.json"])
      expect(await exists(join(root, skillPaths("package")[0] ?? ""))).toBe(false)
    })

    test("every command refuses it, reads included", async () => {
      const { context, hillclimbs } = await prepared()
      await symlink(await outsideWith(), hillclimbs)

      for (const attempt of [
        Effect.asVoid(hillclimb.list(context, {})),
        Effect.asVoid(hillclimb.show(context, { name: "first" })),
        Effect.asVoid(hillclimb.remove(context, { name: "first" })),
        Effect.asVoid(hillclimb.start(context, { name: "first" })),
      ])
        expect((await failure(attempt))?._tag).toBe("StateIo")
    })

    test("a file in its place is refused too", async () => {
      const { context, hillclimbs } = await prepared()
      await writeFile(hillclimbs, "not a folder\n")

      expect((await failure(hillclimb.save(context, named("package"))))?._tag).toBe("StateIo")
      expect(await readFile(hillclimbs, "utf8")).toBe("not a folder\n")
    })
  },
)
