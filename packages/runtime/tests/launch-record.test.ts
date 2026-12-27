import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { assignment, intent, makeContext } from "@holyagent/core"
import { launchOfAssignment } from "@holyagent/core/domain/assignment.ts"
import { agentTypeName, launchProfile } from "@holyagent/core/domain/launch.ts"
import { routeFor } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { recordedLaunch } from "../src/cli/agent-launch.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { TELEMETRY_OFF } from "./fixtures.ts"

describe("what a launch ran as", () => {
  const writer = routeFor("Worker.implementation")

  test("a launch that passed no effort ran at its tier's own, and its tier is not read from its model", () => {
    const ran = (type: string, roleTask: "Worker.implementation" | "Explorer.lookup") =>
      launchProfile(routeFor(roleTask), { type, host: "claude" })
    expect(ran("default-writer", "Worker.implementation")).toEqual({
      tier: "default",
      kind: "writer",
      model: "opus",
      effort: "low",
    })
    expect(ran("holyagent:heavy-writer", "Worker.implementation")).toEqual({
      tier: "heavy",
      kind: "writer",
      model: "opus",
      effort: "medium",
    })
    expect(ran("holyagent:light-reader", "Explorer.lookup")).toEqual({
      tier: "light",
      kind: "reader",
      model: "sonnet",
      effort: "low",
    })
  })

  test("a role-named agent is the route's tier and kind, at the tier's effort", () => {
    expect(launchProfile(writer, { type: "worker-implementation", host: "claude" })).toEqual({
      tier: "default",
      kind: "writer",
      model: "opus",
      effort: "low",
    })
    // On Pi the name gives the tier and kind only: the tier's model is Claude Code's.
    expect(launchProfile(writer, { type: "worker-implementation", host: "pi" })).toEqual({
      tier: "default",
      kind: "writer",
      host: "pi",
    })
    expect(launchProfile(routeFor("Explorer.map"), { type: "explorer-map" })).toMatchObject({
      tier: "light",
      kind: "reader",
      model: "sonnet",
    })
  })

  test("a known specialist keeps what it ran as", () => {
    const known = {
      agentId: "agent-1",
      roleTask: "Worker.implementation",
      model: "opus",
      effort: "high",
      tier: "heavy",
      assignments: [],
      related: [],
      paths: [],
      running: false,
    } as const
    expect(launchProfile(writer, {}, known)).toEqual({
      tier: "heavy",
      kind: "writer",
      model: "opus",
      effort: "high",
    })
    expect(launchProfile(writer, { type: "default-writer" }, known)).toMatchObject({
      tier: "default",
    })
  })

  test("the prefix of the host is not part of the agent type: Claude Code's namespace or Codex's profile name", () => {
    expect(agentTypeName("holyagent:heavy-writer")).toBe("heavy-writer")
    expect(agentTypeName("holyagent-worker-implementation", "codex")).toBe("worker-implementation")
    expect(agentTypeName("heavy-writer")).toBe("heavy-writer")
    // A Codex profile name is no agent another host launches, so it keeps its prefix there.
    expect(agentTypeName("holyagent-default-writer", "claude")).toBe("holyagent-default-writer")
    expect(agentTypeName("holyagent-default-writer")).toBe("holyagent-default-writer")
    expect(agentTypeName("worker-implementation")).toBe("worker-implementation")
  })
})

let folder: string
let home: string
beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-launch-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-launch-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const env = () => ({ HOME: home, ...TELEMETRY_OFF })

const context = () =>
  Effect.runPromise(
    makeContext({
      cwd: folder,
      env: env(),
      host: "claude",
      authorize: () => true,
      deferRouting: true,
    }),
  )

type Context = Awaited<ReturnType<typeof context>>

/** Dispatches a reviewer (no ownership paths, never held back by the budget). */
const dispatched = (ctx: Context, over: Record<string, unknown> = {}) =>
  Effect.runPromise(
    assignment.dispatch(ctx, {
      roleTask: "Reviewer.code",
      objective: "Check the parser",
      criteria: [{ text: "reviewed", blocking: true, dimension: "behavior" }],
      ...over,
    } as never),
  )

/** The hook's recording of a launch of a dispatched Assignment, as Claude reports the call. */
const launched = (
  prompt: string,
  type: string,
  effort: unknown,
  agentId: string,
  host: "claude" | undefined = "claude",
) =>
  Effect.runPromise(
    recordedLaunch({
      prompt,
      type,
      effort,
      ...(host === undefined ? {} : { host }),
      agentId,
      cwd: folder,
      env: env(),
    }),
  )

const shown = (ctx: Context, id: string) => Effect.runPromise(assignment.show(ctx, { id }))

describe("the launch hook records what the launch ran as", () => {
  test("a heavy launch with a passed effort is recorded as opus at that effort", async () => {
    const ctx = await context()
    await Effect.runPromise(intent.create(ctx, { objective: "Ship it" }))
    const started = await dispatched(ctx)

    const note = await launched(started.prompt, "holyagent:heavy-reader", "xhigh", "agent-heavy")

    expect(note).toStartWith(`holyagent: recorded agent agent-heavy for ${started.assignment.id}.`)
    const found = await shown(ctx, started.assignment.id)
    expect(found.specialist).toMatchObject({
      agentId: "agent-heavy",
      model: "opus",
      effort: "xhigh",
      tier: "heavy",
      kind: "reader",
    })
    expect(launchOfAssignment(found)).toBe("heavy-reader opus xhigh")
  })

  test("an agent of another kind than the Assignment's is refused and nothing is recorded", async () => {
    const ctx = await context()
    await Effect.runPromise(intent.create(ctx, { objective: "Ship it" }))
    const started = await dispatched(ctx)

    const note = await launched(started.prompt, "holyagent:heavy-writer", "high", "agent-wrong")

    expect(note).toContain("AgentMismatch")
    expect((await shown(ctx, started.assignment.id)).specialist?.agentId).toBeUndefined()
  })

  test("a record by hand names the agent type and effort, or keeps the base agent unknown", async () => {
    const ctx = await context()
    await Effect.runPromise(intent.create(ctx, { objective: "Ship it" }))
    const first = await dispatched(ctx)
    const second = await dispatched(ctx, { objective: "Check the lexer" })

    await Effect.runPromise(
      assignment.record(ctx, {
        id: first.assignment.id,
        agent: "agent-hand",
        type: "holyagent:heavy-reader",
        effort: "low",
      }),
    )
    await Effect.runPromise(
      assignment.record(ctx, { id: second.assignment.id, agent: "agent-bare" }),
    )

    const byHand = await shown(ctx, first.assignment.id)
    expect(byHand.specialist).toMatchObject({ model: "opus", effort: "low", tier: "heavy" })
    const bare = await shown(ctx, second.assignment.id)
    expect(bare.specialist?.tier).toBeUndefined()
    expect(launchOfAssignment(bare)).toBe("unknown")
  })
})

/** The agent CLI in the test project, as the root runs it. */
const holy = (...argv: Array<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: folder,
        env: env(),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )

describe("a launch above the tier dispatch printed", () => {
  // Reviewer.code is dispatched as a default-tier agent.
  const recordedLine = (id: string, agent: string) =>
    `holyagent: recorded agent ${agent} for ${id}.`

  test("with no reason recorded, the hook tells the root and the record keeps both tiers", async () => {
    const ctx = await context()
    await Effect.runPromise(intent.create(ctx, { objective: "Ship it" }))
    const started = await dispatched(ctx)
    const { id } = started.assignment

    const note = await launched(started.prompt, "holyagent:heavy-reader", "high", "agent-heavy")

    expect(note).toStartWith(recordedLine(id, "agent-heavy"))
    expect(note).toContain("heavy tier")
    expect(note).toContain("default")
    expect(note).toContain(`assignment raise ${id} --reason`)
    expect((await shown(ctx, id)).specialist).toMatchObject({
      agentId: "agent-heavy",
      tier: "heavy",
      dispatchedTier: "default",
    })
  })

  test("with the reason recorded before the launch, the hook only records the agent", async () => {
    const ctx = await context()
    await Effect.runPromise(intent.create(ctx, { objective: "Ship it" }))
    const started = await dispatched(ctx)
    const { id } = started.assignment

    const raised = await holy("assignment", "raise", id, "--reason=a review where a miss is costly")
    const both = await holy(
      "assignment",
      "raise",
      id,
      id,
      "--reason=a review where a miss is costly",
    )
    expect(both.code, both.stdout + both.stderr).toBe(0)
    expect(raised.code, raised.stdout + raised.stderr).toBe(0)
    const note = await launched(started.prompt, "holyagent:heavy-reader", "high", "agent-heavy")

    expect(note).toBe(recordedLine(id, "agent-heavy"))
    expect((await shown(ctx, id)).specialist).toMatchObject({
      tier: "heavy",
      dispatchedTier: "default",
      raiseReason: "a review where a miss is costly",
    })
  })
})
