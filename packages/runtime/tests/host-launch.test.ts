import { afterEach, beforeEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { launchOfAssignment, Specialist } from "@holyagent/core/domain/assignment.ts"
import { bindSpecialist, SpecialistEntry } from "@holyagent/core/domain/specialists.ts"
import { LaunchNote } from "@holyagent/core/state/launches.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { codexRoleFiles } from "../src/setup/codex/assets.ts"
import { assignment, running } from "./fixtures.ts"

if (process.platform === "win32") setDefaultTimeout(60_000)

let project: string
let home: string
beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-host-launch-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-host-launch-home-")))
})
afterEach(() =>
  Promise.all(
    [project, home].map((path) => rm(path, { recursive: true, force: true, maxRetries: 5 })),
  ),
)

type Host = "claude" | "pi" | "codex"

/** Runs one command under a host and decodes what it printed, without the launch prompt. */
const cli = async (host: Host, argv: ReadonlyArray<string>, stdin?: unknown) => {
  const result = await Effect.runPromise(
    run(argv, {
      cwd: project,
      env: { HOME: home, HOLYAGENT_HOST: host },
      stdin:
        stdin === undefined
          ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
          : Effect.succeed(JSON.stringify(stdin)),
    }),
  )
  expect(result.stderr).toBe("")
  return decode(`${result.stdout.split("\nprompt:\n")[0]}\n`) as Record<string, unknown>
}

/** Dispatches a writer under a host and records its launch by hand; gives the Assignment's id. */
const recorded = async (host: Host, agent: string, ...flags: ReadonlyArray<string>) => {
  await cli(host, ["intent", "create"], { objective: "Parse everything" })
  const dispatched = await cli(host, ["assignment", "dispatch"], {
    roleTask: "Worker.implementation",
    objective: "Build the parser",
    criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
    ownershipPaths: ["src/parser.ts"],
  })
  const id = String(dispatched.id)
  await cli(host, ["assignment", "record", id, "--agent", agent, ...flags])
  return id
}

/** The launch as every command that prints one gives it. */
const printed = async (host: Host, id: string) => {
  const rows = async (key: string, ...argv: ReadonlyArray<string>) =>
    ((await cli(host, argv))[key] as ReadonlyArray<{ launch: unknown }>)[0]?.launch
  return {
    show: await rows("assignments", "assignment", "show", id),
    full: (await cli(host, ["assignment", "show", id, "--full"])).launch,
    list: await rows("assignments", "assignment", "list"),
    status: await rows("running", "status"),
    reconcile: await rows("running", "reconcile"),
  }
}

const everywhere = (launch: string, full: unknown) => ({
  show: launch,
  full,
  list: launch,
  status: launch,
  reconcile: launch,
})

const CODEX_AGENT = "019a7c3e-1111-7222-8333-444455556666"

/** Writes the agent profiles setup installs in the Codex home, changed by `edit`. */
const installProfiles = (edit: (content: string) => string = (content) => content) =>
  Promise.all(
    codexRoleFiles().map(({ path, content }) =>
      Bun.write(join(home, ".codex", path), edit(content)),
    ),
  )

describe("a launch on Pi or Codex is printed with that host's model and effort", () => {
  test("Pi: the route of the role, with the effort the launch passed", async () => {
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { provider: "openai-codex" } }),
    )
    const id = await recorded("pi", "pi:abc123", "--type", "default-writer")
    const ran = { model: "openai-codex/gpt-6.3-astra", effort: "xhigh" }
    expect(await printed("pi", id)).toEqual(
      everywhere(`default-writer ${ran.model} ${ran.effort}`, {
        tier: "default",
        kind: "writer",
        host: "pi",
        ...ran,
      }),
    )
    await cli("pi", ["assignment", "record", id, "--agent", "pi:other", "--effort", "medium"])
    expect((await printed("pi", id)).show).toBe(`${ran.model} medium`)
  })

  test("Codex: what the installed profile pins, edited or not", async () => {
    await installProfiles()
    const id = await recorded("codex", CODEX_AGENT, "--type", "holyagent-default-writer")
    expect(await printed("codex", id)).toEqual(
      everywhere("default-writer gpt-6.3-astra xhigh", {
        tier: "default",
        kind: "writer",
        host: "codex",
        model: "gpt-6.3-astra",
        effort: "xhigh",
      }),
    )
    await installProfiles((content) => content.replace('"gpt-6.3-astra"', '"gpt-6.1-terra"'))
    await cli("codex", ["assignment", "record", id, "--agent", "another-agent"])
    expect((await printed("codex", id)).show).toBe("gpt-6.1-terra xhigh")
  })

  test("Codex: a home set up before the base agents launches and records its old role profile", async () => {
    await Bun.write(
      join(home, ".codex", "agents", "holyagent-worker-implementation.toml"),
      'name = "holyagent-worker-implementation"\nmodel = "gpt-6.1-terra"\nmodel_reasoning_effort = "high"\n',
    )
    await cli("codex", ["intent", "create"], { objective: "Parse" })
    const dispatched = await cli("codex", ["assignment", "dispatch"], {
      roleTask: "Worker.implementation",
      objective: "Build the parser",
      criteria: [{ text: "parses", blocking: true, dimension: "behavior" }],
      ownershipPaths: ["src/parser.ts"],
    })
    expect(dispatched["agent"]).toBe("holyagent-worker-implementation")
    expect(dispatched["note"]).toContain("holyagent setup codex")
    const id = String(dispatched["id"])
    await cli("codex", [
      "assignment",
      "record",
      id,
      "--agent",
      CODEX_AGENT,
      "--type",
      "holyagent-worker-implementation",
    ])
    expect((await printed("codex", id)).full).toMatchObject({
      host: "codex",
      model: "gpt-6.1-terra",
      effort: "high",
    })
    // Once setup has written the base agents, they are what a dispatch names.
    await installProfiles()
    const next = await cli("codex", ["assignment", "dispatch"], {
      roleTask: "Reviewer.code",
      objective: "Review the parser",
      criteria: [{ text: "sound", blocking: true, dimension: "behavior" }],
    })
    expect(next["agent"]).toBe("holyagent-default-reader")
    expect(next).not.toHaveProperty("note")
  })

  test("a model nothing states is unknown, not the Claude tier's", async () => {
    // With pi.enable false the dispatch names no model and the specialist takes the session's.
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { enable: false } }),
    )
    const unknown = (host: Host) =>
      everywhere("default-writer unknown", {
        tier: "default",
        kind: "writer",
        host,
        model: "unknown",
        effort: "unknown",
      })
    const pi = await recorded("pi", "pi:abc123", "--type", "default-writer")
    expect(await printed("pi", pi)).toEqual(unknown("pi"))
    await rm(join(project, ".holyagent"), { recursive: true, force: true })
    // No profile is installed in this Codex home.
    const codex = await recorded("codex", CODEX_AGENT, "--type", "holyagent-default-writer")
    expect(await printed("codex", codex)).toEqual(unknown("codex"))
  })

  test("Claude Code: the tier's alias and effort, with no host", async () => {
    const id = await recorded("claude", "agent-1", "--type", "holyagent:heavy-writer")
    expect(await printed("claude", id)).toEqual(
      everywhere("heavy-writer opus medium", {
        tier: "heavy",
        kind: "writer",
        model: "opus",
        effort: "medium",
      }),
    )
  })
})

describe("records from before the host was kept", () => {
  const old = (agentId: string) => ({
    agentId,
    model: "opus",
    effort: "low",
    tier: "default",
    kind: "writer",
    startedAt: "2026-12-01T10:00:00.000Z",
  })
  const read = <S extends Schema.Decoder<unknown>>(schema: S, value: unknown) =>
    Schema.decodeUnknownSync(schema, { onExcessProperty: "error" })(value)

  test.each([
    ["a1b2c3d4e5f60718", "default-writer opus low"],
    ["workflow:run-1/assignment-1", "default-writer opus low"],
    ["pi:abc123", "default-writer unknown"],
    ["pi-workflow:run-1/assignment-1", "default-writer unknown"],
    [CODEX_AGENT, "default-writer unknown"],
  ])("the launch of %s decodes unchanged and shows as %s", (agentId, shown) => {
    const specialist = read(Specialist, old(agentId))
    expect(specialist).toEqual(old(agentId) as typeof specialist)
    expect(launchOfAssignment({ ...running(), specialist })).toBe(shown)
  })

  test("a Claude alias is still required where no host is named", () => {
    const { model: _model, ...bare } = old("agent-1")
    expect(() => read(Specialist, bare)).toThrow("Claude model alias")
    expect(() => read(Specialist, { ...bare, model: "gpt-6.3-astra" })).toThrow()
    expect(() =>
      read(LaunchNote, {
        assignmentId: "assignment-0mxjo9ar4-jdvl",
        agentId: "agent-1",
        model: "gpt-6.3-astra",
        effort: "low",
      }),
    ).toThrow()
  })

  test("a running Pi agent registered with the Claude alias is recorded again with its own model", () => {
    const entry = read(SpecialistEntry, {
      agentId: "pi:abc123",
      roleTask: "Worker.implementation",
      model: "opus",
      effort: "low",
      assignments: [],
      related: [],
      paths: [],
      running: true,
    })
    const ran = { host: "pi", model: "openai-codex/gpt-6.3-astra", effort: "xhigh" } as const
    const target = assignment({ roleTask: "Worker.implementation" })
    const registry = Effect.runSync(
      bindSpecialist([{ ...entry, assignments: [target.id] }], target, {
        agentId: "pi:abc123",
        ...ran,
      }),
    )
    expect(registry[0]).toMatchObject(ran)
  })
})
