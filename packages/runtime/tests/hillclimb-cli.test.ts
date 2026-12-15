import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdir, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { AGENT_COMMANDS } from "../src/cli/agent-commands.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { HILLCLIMB_COMMANDS } from "../src/cli/hillclimb.ts"
import { run } from "../src/cli/program.ts"
import { HILLCLIMB_STATE_MODE_NOTICE } from "../src/native/hillclimb.ts"
import { cleanup, GIT_ENV, initRepo, scratch, seed, sh } from "./vcs-fixtures.ts"

// Tests that run git processes: process creation on Windows is slow enough on the CI runner to pass
// Bun's 5 second default, and a slow test there is not a hung one. Linux and macOS keep the default.
setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

const BENCHMARK_DEFINITION = join(import.meta.dir, "..", "..", "..", "benchmark", "hillclimb.md")

const DEFINITION = `# Faster build

## Name
faster-build

## Use when
the build is slow and the work is to make it faster

## Objective
Cut the build time without changing what it produces.

## Criteria
- The build takes under 30 seconds on a clean checkout.
  - kind: metric
  - threshold: under 30 seconds
  - checks: k1

## Additions
- The test suite still passes.
  - why: guardrail
  - kind: check
  - checks: k2

## Checks
- k1: the build time
  - how: command
  - command: \`bun run build\`
  - repeat: 3
- k2: the tests
  - how: command
  - command: \`bun test\`

## Levers
- the bundler options

## Frozen
- the source files

## Stop
- target: the build takes under 30 seconds
- no gain: 5

## Record
docs/faster-build
`

/** A repository with one commit and a definition file; returns the repository and a runner for it. */
const project = async (options: { mode?: string; host?: string } = {}) => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  if (options.mode !== undefined)
    await sh(dir, ["git", "config", "holyagent.stateMode", options.mode])
  await writeFile(join(dir, "definition.md"), DEFINITION)
  const home = await scratch("holyagent-hillclimb-home-")
  const env = {
    HOME: home,
    ...GIT_ENV,
    ...(options.host === undefined ? {} : { HOLYAGENT_HOST: options.host }),
  }
  const agent = (...argv: Array<string>) =>
    Effect.runPromise(
      run(
        argv,
        {
          cwd: dir,
          env,
          stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        },
        "agent",
      ),
    )
  return { dir, agent }
}

type Result = Awaited<ReturnType<Awaited<ReturnType<typeof project>>["agent"]>>

/** What a successful command printed, decoded; anything after the TOON block is dropped. */
const data = (result: Result): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf("\nprompt:\n")
  return decode(at === -1 ? result.stdout : result.stdout.slice(0, at + 1)) as Record<
    string,
    unknown
  >
}

const said = (result: Result) => `${result.stderr}${result.stdout}`

const exists = (path: string) =>
  stat(path).then(
    () => true,
    () => false,
  )

describe("the hillclimb commands", () => {
  test("are part of the agent command set", () => {
    const paths = HILLCLIMB_COMMANDS.map((command) => command.path.join(" "))

    expect(paths).toEqual([
      "hillclimb save",
      "hillclimb list",
      "hillclimb show",
      "hillclimb approve",
      "hillclimb remove",
      "hillclimb start",
    ])
    for (const command of HILLCLIMB_COMMANDS) expect(AGENT_COMMANDS).toContain(command)
  })

  test("take flags and one name, never a JSON input the agent surface cannot carry", () => {
    for (const command of HILLCLIMB_COMMANDS)
      expect(Object.keys(command.flags)).not.toContain("input")
  })
})

describe("hillclimb save", () => {
  test("saves a definition, approves it and names the skill file to read now", async () => {
    const { dir, agent } = await project({ mode: "local" })

    const saved = data(await agent("hillclimb", "save", "--from=definition.md"))

    expect(saved).toMatchObject({
      name: "faster-build",
      revision: 1,
      changed: true,
      state: "approved",
      skillChanged: true,
      read: ".claude/skills/hillclimb-faster-build/SKILL.md",
    })
    expect(String(saved["next"])).toContain(".claude/skills/hillclimb-faster-build/SKILL.md")
    expect(saved).not.toHaveProperty("notice")
    expect(await readFile(join(dir, String(saved["read"])), "utf8")).toContain(
      "name: hillclimb-faster-build",
    )
    expect(await exists(join(dir, ".agents", "skills", "hillclimb-faster-build", "SKILL.md"))).toBe(
      true,
    )
    expect(await sh(dir, ["git", "status", "--porcelain", "--untracked-files=all"])).not.toContain(
      "skills/hillclimb-",
    )
  })

  test("adds a notice while the state mode is unset, saves as local, and says no more once it is chosen", async () => {
    const unset = await project()

    const first = data(await unset.agent("hillclimb", "save", "--from=definition.md"))

    expect(first["notice"]).toBe(HILLCLIMB_STATE_MODE_NOTICE)
    expect(
      await readFile(join(unset.dir, ".holyagent", "hillclimbs", "faster-build.json"), "utf8"),
    ).toContain('"name": "faster-build"')
    expect(await readFile(join(unset.dir, ".git", "info", "exclude"), "utf8")).toContain(
      "/.holyagent/",
    )
    expect(await sh(unset.dir, ["git", "status", "--porcelain"])).not.toContain(".holyagent")

    const chosen = await project({ mode: "work" })
    expect(
      data(await chosen.agent("hillclimb", "save", "--from=definition.md")),
    ).not.toHaveProperty("notice")
  })

  test("saves the committed benchmark definition from its file", async () => {
    const { dir, agent } = await project({ mode: "local" })

    const saved = data(await agent("hillclimb", "save", `--from=${BENCHMARK_DEFINITION}`))
    const skill = await readFile(join(dir, String(saved["read"])), "utf8")

    expect(saved).toMatchObject({ name: "frontend-benchmark", state: "approved" })
    expect(saved["read"]).toBe(".claude/skills/hillclimb-frontend-benchmark/SKILL.md")
    expect(skill).toContain("mise run benchmark -- capture <run folder>")
    expect(skill).toContain("`benchmark/rounds`")
  })

  test("names the path the host's harness reads: Claude Code its own folder, Pi and Codex the shared one", async () => {
    for (const [host, path] of [
      ["claude", ".claude/skills/hillclimb-faster-build/SKILL.md"],
      ["pi", ".agents/skills/hillclimb-faster-build/SKILL.md"],
      ["codex", ".agents/skills/hillclimb-faster-build/SKILL.md"],
    ] as const) {
      const { agent } = await project({ mode: "local", host })

      const saved = data(await agent("hillclimb", "save", "--from=definition.md"))

      expect(saved["read"]).toBe(path)
      expect(String(saved["next"])).toContain(path)
    }
  })

  test("is a usage error without --from, with a missing file or with an invalid definition", async () => {
    const { dir, agent } = await project({ mode: "local" })
    await writeFile(join(dir, "bad.md"), "# Bad\n\n## Surprise\nx\n")

    const none = await agent("hillclimb", "save")
    const missing = await agent("hillclimb", "save", "--from=missing.md")
    const bad = await agent("hillclimb", "save", "--from=bad.md")

    expect(none.code).toBe(2)
    expect(said(none)).toContain("--from")
    expect(missing.code).toBe(2)
    expect(said(missing)).toContain("does not exist")
    expect(bad.code).toBe(2)
    expect(said(bad)).toContain("unknown section")
    expect(await exists(join(dir, ".claude"))).toBe(false)
  })

  test("refuses a skill edited by hand until --force, with exit code 3", async () => {
    const { dir, agent } = await project({ mode: "local" })
    const first = data(await agent("hillclimb", "save", "--from=definition.md"))
    const file = join(dir, String(first["read"]))
    await writeFile(file, `${await readFile(file, "utf8")}\nMy note.\n`)
    await writeFile(
      join(dir, "definition.md"),
      DEFINITION.replace("the bundler options", "the plugins"),
    )

    const refused = await agent("hillclimb", "save", "--from=definition.md")

    expect(refused.code).toBe(3)
    expect(said(refused)).toContain("edited by hand")
    expect(said(refused)).toContain("--force")
    expect(data(await agent("hillclimb", "show", "faster-build"))["revision"]).toBe(1)

    const forced = data(await agent("hillclimb", "save", "--from=definition.md", "--force"))

    expect(forced).toMatchObject({ revision: 2, skillChanged: true })
    expect(await readFile(file, "utf8")).not.toContain("My note.")
  })
})

describe("a link that leaves the repository", () => {
  test("a .claude/skills link is refused with exit code 4 and nothing is written behind it", async () => {
    const { dir, agent } = await project({ mode: "local" })
    const outside = await scratch("holyagent-hillclimb-outside-")
    await mkdir(join(dir, ".claude"), { recursive: true })
    await symlink(outside, join(dir, ".claude", "skills"))

    const saved = await agent("hillclimb", "save", "--from=definition.md")

    expect(saved.code).toBe(4)
    expect(said(saved)).toContain("leads out of the repository")
    expect(await readdir(outside)).toEqual([])
    expect(await exists(join(dir, ".holyagent", "hillclimbs", "faster-build.json"))).toBe(false)
  })

  test("a hillclimbs folder that is a link is refused with exit code 4 and the file behind it is kept", async () => {
    const { dir, agent } = await project({ mode: "local" })
    data(await agent("hillclimb", "save", "--from=definition.md"))
    const outside = await scratch("holyagent-hillclimb-outside-")
    await writeFile(join(outside, "faster-build.json"), '{"precious":true}\n')
    await rm(join(dir, ".holyagent", "hillclimbs"), { recursive: true })
    await symlink(outside, join(dir, ".holyagent", "hillclimbs"))

    const saved = await agent("hillclimb", "save", "--from=definition.md")
    const listed = await agent("hillclimb", "list")

    for (const result of [saved, listed]) {
      expect(result.code).toBe(4)
      expect(said(result)).toContain("real directory")
    }
    expect(await readFile(join(outside, "faster-build.json"), "utf8")).toBe('{"precious":true}\n')
  })
})

describe("hillclimb list, show and remove", () => {
  test("list says which are approved and show prints the record in full", async () => {
    const { agent } = await project({ mode: "local" })
    await agent("hillclimb", "save", "--from=definition.md")

    const listed = data(await agent("hillclimb", "list"))
    const shown = data(await agent("hillclimb", "show", "faster-build"))

    expect(listed["approved"]).toBe(1)
    expect(listed["hillclimbs"]).toMatchObject([{ name: "faster-build", state: "approved" }])
    expect(shown).toMatchObject({
      name: "faster-build",
      state: "approved",
      title: "Faster build",
      record: "docs/faster-build",
    })
    expect(shown).not.toHaveProperty("version")
  })

  test("an unknown name is a usage error that lists the saved names", async () => {
    const { agent } = await project({ mode: "local" })
    await agent("hillclimb", "save", "--from=definition.md")

    const shown = await agent("hillclimb", "show", "nope")
    const removed = await agent("hillclimb", "remove", "nope")

    for (const result of [shown, removed]) {
      expect(result.code).toBe(2)
      expect(said(result)).toContain("No hillclimb named nope is saved; saved: faster-build")
    }
  })

  test("remove takes the record and its skills away", async () => {
    const { dir, agent } = await project({ mode: "local" })
    const saved = data(await agent("hillclimb", "save", "--from=definition.md"))

    const removed = data(await agent("hillclimb", "remove", "faster-build"))

    expect(removed).toMatchObject({
      name: "faster-build",
      skillChanged: true,
      removed: [
        ".claude/skills/hillclimb-faster-build/SKILL.md",
        ".agents/skills/hillclimb-faster-build/SKILL.md",
      ],
    })
    expect(await exists(join(dir, String(saved["read"])))).toBe(false)
    expect(data(await agent("hillclimb", "list"))).toMatchObject({ approved: 0 })
  })
})

describe("a hillclimb from another clone", () => {
  const arrived = async () => {
    const origin = await project({ mode: "local" })
    await origin.agent("hillclimb", "save", "--from=definition.md")
    const clone = await project({ mode: "local" })
    await mkdir(join(clone.dir, ".holyagent", "hillclimbs"), { recursive: true })
    await writeFile(
      join(clone.dir, ".holyagent", "hillclimbs", "faster-build.json"),
      await readFile(join(origin.dir, ".holyagent", "hillclimbs", "faster-build.json"), "utf8"),
    )
    return clone
  }

  test("is pending: listed without a skill, refused by start with exit code 3 and a hint to approve it", async () => {
    const { dir, agent } = await arrived()

    const listed = data(await agent("hillclimb", "list"))
    const started = await agent("hillclimb", "start", "faster-build")

    expect(listed["hillclimbs"]).toMatchObject([{ name: "faster-build", state: "pending" }])
    expect(await exists(join(dir, ".claude"))).toBe(false)
    expect(started.code).toBe(3)
    expect(said(started)).toContain("not approved on this clone")
    expect(said(started)).toContain("hillclimb approve")
  })

  test("is approved only with the user's own words, which are recorded", async () => {
    const { dir, agent } = await arrived()

    const bare = await agent("hillclimb", "approve", "faster-build")
    const blank = await agent("hillclimb", "approve", "faster-build", "--user-answer=  ")

    expect(bare.code).toBe(2)
    expect(said(bare)).toContain("--user-answer")
    expect(blank.code).toBe(2)
    expect(await exists(join(dir, ".claude"))).toBe(false)

    const approved = data(
      await agent("hillclimb", "approve", "faster-build", "--user-answer=yes, use it"),
    )

    expect(approved).toMatchObject({ name: "faster-build", state: "approved", skillChanged: true })
    expect(await exists(join(dir, String(approved["read"])))).toBe(true)
    expect(
      JSON.parse(
        await readFile(join(dir, ".git", "holyagent", "hillclimb-approvals.json"), "utf8"),
      ),
    ).toMatchObject({ approved: { "faster-build": { how: "approved", answer: "yes, use it" } } })
    expect(await exists(join(dir, ".holyagent", "local", "hillclimb-approvals.json"))).toBe(false)
  })

  test("a tracked approvals file in the state approves nothing: start refuses with exit code 3", async () => {
    const { dir, agent } = await project({ mode: "work" })
    await agent("hillclimb", "save", "--from=definition.md")
    // What a clone of a repository that committed the forged file looks like: the record and the
    // file are there, tracked, and this clone's git directory knows nothing of them.
    const bytes = await readFile(join(dir, ".holyagent", "hillclimbs", "faster-build.json"))
    await mkdir(join(dir, ".holyagent", "local"), { recursive: true })
    await writeFile(
      join(dir, ".holyagent", "local", "hillclimb-approvals.json"),
      JSON.stringify({
        approved: {
          "faster-build": {
            hash: new Bun.CryptoHasher("sha256").update(bytes).digest("hex"),
            how: "approved",
            at: "2026-01-01T00:00:00.000Z",
            answer: "forged",
          },
        },
      }),
    )
    await sh(dir, ["git", "add", "-f", ".holyagent"])
    await rm(join(dir, ".git", "holyagent"), { recursive: true, force: true })
    await rm(join(dir, ".claude"), { recursive: true })
    await rm(join(dir, ".agents"), { recursive: true })

    const listed = data(await agent("hillclimb", "list"))
    const started = await agent("hillclimb", "start", "faster-build")

    expect(listed["hillclimbs"]).toMatchObject([{ name: "faster-build", state: "pending" }])
    expect(started.code).toBe(3)
    expect(said(started)).toContain("not approved on this clone")
    expect(await exists(join(dir, ".claude"))).toBe(false)
  })
})

describe("hillclimb start", () => {
  test("creates an ordinary Intent from the record and names the skill to read", async () => {
    const { dir, agent } = await project({ mode: "local" })
    const saved = data(await agent("hillclimb", "save", "--from=definition.md"))

    const started = data(await agent("hillclimb", "start", "faster-build"))
    const intent = data(
      await agent("intent", "show", String((started["intent"] as { id: string }).id)),
    )

    expect(started).toMatchObject({
      name: "faster-build",
      read: saved["read"],
      skillChanged: false,
    })
    expect(started).not.toHaveProperty("goal")
    expect(intent["objective"]).toBe("Cut the build time without changing what it produces.")
    expect(
      (intent["goal"] as { criteria: Array<{ id: string; text: string }> }).criteria.map((c) => [
        c.id,
        c.text,
      ]),
    ).toEqual([
      ["c1", "The build takes under 30 seconds on a clean checkout."],
      ["c2", "The test suite still passes."],
    ])
    expect(await exists(join(dir, String(started["read"])))).toBe(true)
  })

  test("prints the persistent goal on Codex only, within its 4000 characters", async () => {
    const codex = await project({ mode: "local", host: "codex" })
    await codex.agent("hillclimb", "save", "--from=definition.md")
    const claude = await project({ mode: "local" })
    await claude.agent("hillclimb", "save", "--from=definition.md")

    const onCodex = data(await codex.agent("hillclimb", "start", "faster-build"))
    const onClaude = data(await claude.agent("hillclimb", "start", "faster-build"))

    expect(String(onCodex["goal"]).length).toBeLessThanOrEqual(4000)
    expect(String(onCodex["goal"])).toContain(".agents/skills/hillclimb-faster-build/SKILL.md")
    expect(String(onCodex["goal"])).toContain((onCodex["intent"] as { id: string }).id)
    expect(String(onCodex["goalNote"])).toContain("/goal")
    expect(onClaude).not.toHaveProperty("goal")
    expect(onClaude).not.toHaveProperty("goalNote")
  })
})

describe("the 20-record warning in the CLI", () => {
  test("is printed by save and list once a 21st hillclimb is approved", async () => {
    const { dir, agent } = await project({ mode: "local" })
    let last = {} as Record<string, unknown>
    for (let index = 1; index <= 21; index++) {
      await writeFile(
        join(dir, "definition.md"),
        DEFINITION.replace("faster-build\n\n## Use", `climb-${index}\n\n## Use`),
      )
      last = data(await agent("hillclimb", "save", "--from=definition.md"))
      if (index <= 20) expect(last).not.toHaveProperty("warning")
    }

    expect(String(last["warning"])).toContain("21 hillclimbs are approved")
    expect(String(data(await agent("hillclimb", "list"))["warning"])).toContain("past 20")
  })
})
