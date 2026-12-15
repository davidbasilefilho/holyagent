import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { readFile, stat } from "node:fs/promises"
import { join } from "node:path"

import type { Context } from "@holyagent/core"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CAPABILITIES } from "../src/native/catalog.ts"
import { HILLCLIMB_STATE_MODE_NOTICE } from "../src/native/hillclimb.ts"
import { cleanup, GIT_ENV, initRepo, scratch, seed, sh } from "./vcs-fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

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
      checks: ["k1"],
    },
  ],
  checks: [{ id: "k1", judges: "the build time", how: "command", command: "bun run build" }],
  levers: ["the bundler options"],
  frozen: [],
  stop: { target: "the build takes under 30 seconds" },
  record: "docs/faster-build",
}

const supported = (name: string) => {
  const capability = CAPABILITIES[name]
  if (capability?.kind !== "supported") throw new Error(`${name} is not a supported native call`)
  return capability
}

const contextIn = async (mode?: string): Promise<Context> => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  if (mode !== undefined) await sh(dir, ["git", "config", "holyagent.stateMode", mode])
  const home = await scratch("holyagent-hillclimb-home-")
  return {
    cwd: dir,
    env: { HOME: home, ...GIT_ENV },
    host: "pi",
    authorize: () => true,
    execution: { host: "pi", ttlMinutes: 55, workflowsAvailable: false },
  }
}

describe("the native hillclimb calls", () => {
  test("classify every hillclimb command: approval stays with the CLI, the rest are tools", () => {
    for (const name of [
      "hillclimb save",
      "hillclimb list",
      "hillclimb show",
      "hillclimb remove",
      "hillclimb start",
    ])
      expect(CAPABILITIES[name]?.kind, name).toBe("supported")
    const approve = CAPABILITIES["hillclimb approve"]
    expect(approve?.kind).toBe("unsupported")
    expect(approve?.kind === "unsupported" ? approve.reason : "").toContain("user's own words")
  })

  test("a native save takes the hillclimb as fields, with the same strictness as the CLI", async () => {
    const schema = supported("hillclimb save").schema
    const accepts = (input: unknown) => {
      try {
        Schema.decodeUnknownSync(schema as never)(input, { onExcessProperty: "error" })
        return true
      } catch {
        return false
      }
    }

    expect(accepts(draft)).toBe(true)
    expect(accepts({ from: "benchmark/hillclimb.md" })).toBe(true)
    expect(accepts({ ...draft, invocation: "manual" })).toBe(false)
    expect(accepts({ ...draft, name: "Faster Build" })).toBe(false)
  })

  test("a native save saves, approves and generates the skill, and carries the notice while the mode is unset", async () => {
    const context = await contextIn()

    const saved = (await Effect.runPromise(
      supported("hillclimb save").run(context, draft),
    )) as Record<string, unknown>

    expect(saved).toMatchObject({
      name: "faster-build",
      state: "approved",
      skillChanged: true,
      read: ".agents/skills/hillclimb-faster-build/SKILL.md",
      notice: HILLCLIMB_STATE_MODE_NOTICE,
    })
    expect(await readFile(join(context.cwd, String(saved["read"])), "utf8")).toContain(
      "name: hillclimb-faster-build",
    )
  })

  test("a native save says nothing about the mode once one is chosen", async () => {
    const context = await contextIn("work")

    const saved = (await Effect.runPromise(
      supported("hillclimb save").run(context, draft),
    )) as Record<string, unknown>

    expect(saved).not.toHaveProperty("notice")
  })

  test("a native list and show read what a save wrote, and remove takes it away", async () => {
    const context = await contextIn("local")
    await Effect.runPromise(supported("hillclimb save").run(context, draft))

    const listed = (await Effect.runPromise(supported("hillclimb list").run(context, {}))) as {
      hillclimbs: Array<{ name: string }>
    }
    const shown = await Effect.runPromise(
      supported("hillclimb show").run(context, { name: "faster-build" }),
    )
    const removed = await Effect.runPromise(
      supported("hillclimb remove").run(context, { name: "faster-build" }),
    )

    expect(listed.hillclimbs.map((item) => item.name)).toEqual(["faster-build"])
    expect(shown).toMatchObject({ name: "faster-build", state: "approved" })
    expect(removed).toMatchObject({ skillChanged: true })
    expect(
      await stat(join(context.cwd, ".agents", "skills", "hillclimb-faster-build")).then(
        () => true,
        () => false,
      ),
    ).toBe(false)
  })
})

describe("the host protocol", () => {
  test("carries the hillclimb commands with the same flags as the agent CLI", async () => {
    const dir = await initRepo()
    await seed(dir, {
      "a.txt": "a\n",
      "definition.md": await readFile(
        join(import.meta.dir, "..", "..", "..", "benchmark", "hillclimb.md"),
        "utf8",
      ),
    })
    await sh(dir, ["git", "config", "holyagent.stateMode", "local"])
    const home = await scratch("holyagent-hillclimb-home-")

    const result = await Effect.runPromise(
      run(
        ["hillclimb", "save", "--from=definition.md"],
        {
          cwd: dir,
          env: { HOME: home, ...GIT_ENV },
          stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        },
        "host",
      ),
    )

    expect(result.code).toBe(0)
    expect(decode(result.stdout)).toMatchObject({
      name: "frontend-benchmark",
      state: "approved",
      read: ".claude/skills/hillclimb-frontend-benchmark/SKILL.md",
    })
  })
})
