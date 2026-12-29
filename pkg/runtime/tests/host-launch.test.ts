import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { codexRoleFiles } from "../src/setup/codex/assets.ts"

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
    decides: "how to structure the parser",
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
      decides: "how to structure the parser",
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
})
