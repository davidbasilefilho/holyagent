import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { addIntentCouncilStep, CouncilStep } from "@holyagent/core/domain/council.ts"
import { readState } from "@holyagent/core/state/store.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { run } from "../src/cli/program.ts"
import { intent, NOW, ok, project } from "./fixtures.ts"

const step = (over: Record<string, unknown> = {}) => ({
  member: "codex",
  role: "review",
  launch: {
    host: "codex",
    provider: "openai",
    model: "gpt-6.3-astra",
    effort: "xhigh",
    profile: "normal",
  },
  startedAt: NOW,
  finishedAt: "2026-01-02T12:05:00.000Z",
  outcome: "accepted",
  result: "No blocking findings.",
  ...over,
})

describe("a council step", () => {
  const decodeStep = (input: unknown) =>
    Schema.decodeUnknownSync(CouncilStep, { onExcessProperty: "error" })(input)

  test("records the member, role, launch, times, outcome and result", () => {
    expect(decodeStep(step())).toEqual(step() as never)
    // A step that is still running has no end yet.
    const { finishedAt: _, ...running } = step({ outcome: "stopped" })
    expect(decodeStep(running)).not.toHaveProperty("finishedAt")
    // An instant step ends when it starts.
    expect(decodeStep(step({ finishedAt: NOW }))).toHaveProperty("finishedAt", NOW)
  })
})

describe("the council list of an Intent", () => {
  test("takes opine steps of an open Intent", () => {
    const added = ok(
      addIntentCouncilStep(
        project([], [intent()]),
        "intent-a",
        step({ role: "opine", result: "Prefer the smaller change." }),
      ),
    )
    expect(added.intent.council?.map(({ role, result }) => [role, result])).toEqual([
      ["opine", "Prefer the smaller change."],
    ])
    expect(added.intents).toEqual([added.intent])
  })
})

describe("the council commands", () => {
  let base: string
  let root: string
  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-council-records-")))
    root = join(base, "project")
    await mkdir(join(root, ".holyagent"), { recursive: true })
    await mkdir(join(base, "home"))
  })
  afterEach(() => rm(base, { recursive: true, force: true }))

  const call = (args: ReadonlyArray<string>, input?: unknown) =>
    Effect.runPromise(
      run(
        args,
        {
          cwd: root,
          env: { HOME: join(base, "home"), HOLYAGENT_HOME: join(base, "home") },
          stdin: Effect.succeed(input === undefined ? "" : JSON.stringify(input)),
        },
        "host",
      ),
    )
  const fields = async (args: ReadonlyArray<string>, input?: unknown) => {
    const result = await call(args, input)
    expect(result.code, result.stderr + result.stdout).toBe(0)
    return decode(result.stdout.split("\nprompt:\n")[0] ?? "") as Record<string, unknown>
  }
  const draft = {
    roleTask: "Reviewer.code",
    objective: "Review fixture",
    criteria: [{ text: "works", blocking: true, dimension: "behavior" }],
  }

  test("the agent CLI takes the step as flags and prints the list it now has", async () => {
    const env = { HOME: join(base, "home"), HOLYAGENT_HOME: join(base, "home") }
    const agent = (args: ReadonlyArray<string>) =>
      Effect.runPromise(run(args, { cwd: root, env, stdin: Effect.succeed("") }, "agent"))
    const created = await agent(["intent", "create", "--objective", "Council fixture"])
    expect(created.code, created.stderr + created.stdout).toBe(0)
    const made = await fields(["assignment", "create"], draft)
    const flags = [
      "--member",
      "codex",
      "--role",
      "review",
      "--provider",
      "openai",
      "--model",
      "gpt-6.3-astra",
      "--effort",
      "xhigh",
      "--started-at",
      NOW,
      "--outcome",
      "rejected",
      "--result",
      "Missed the error path.",
    ]
    const result = await agent(["assignment", "council", String(made.id), ...flags])
    expect(result.code, result.stderr + result.stdout).toBe(0)
    expect(result.stdout).toContain("rejected")
    expect(result.stdout).toContain("Missed the error path.")
    expect(result.stdout).toContain("gpt-6.3-astra")
    const snapshot = await Effect.runPromise(readState(join(root, ".holyagent")))
    expect(snapshot.project.assignments[0]?.council?.[0]).toMatchObject({
      member: "codex",
      launch: { host: "codex", profile: "normal", model: "gpt-6.3-astra" },
    })
    // The Intent takes an opinion the same way, and a flag that is missing or wrong is a usage error.
    const opinion = flags.map((word) => (word === "review" ? "opine" : word))
    expect((await agent(["intent", "council", ...opinion])).code).toBe(0)
    const noModel = await agent(["assignment", "council", String(made.id), ...flags.slice(0, 6)])
    expect(noModel.code).toBe(2)
    expect(noModel.stdout).toContain("Missing --model")
    const asJson = await agent([
      "assignment",
      "council",
      String(made.id),
      "--input",
      JSON.stringify(step()),
    ])
    expect(asJson.code).toBe(2)
  })
})
