import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { makeContext } from "@holyagent/core"
import { Intent } from "@holyagent/core/domain/intent.ts"
import { decode } from "@toon-format/toon"
import { Effect, Schema } from "effect"

import { compareShip, Ship } from "../../core/src/domain/ship.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { executeNative } from "../src/native/catalog.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

const decodeIntent = Schema.decodeUnknownSync(Intent, { onExcessProperty: "error" })

describe("the ship timing of an Intent", () => {
  const old = {
    id: "intent-a",
    slug: "ship-it",
    objective: "Ship it",
    requirements: ["first"],
    revision: 1,
    state: "Open",
    createdAt: "2026-01-01T00:00:00.000Z",
  }

  test("a record without it decodes and has none, and each of the three timings decodes", () => {
    expect(decodeIntent(old).ship).toBeUndefined()
    for (const ship of ["0.5.1", "10.0.0", "future", "whenever"])
      expect(decodeIntent({ ...old, ship }).ship).toBe(ship)
  })

  test("refuses anything that is not a release version, future or whenever", () => {
    for (const ship of [
      "",
      "soon",
      "0.5",
      "v0.5.1",
      "0.5.1-dev.1",
      "01.2.3",
      "Future",
      " future",
      5,
    ])
      expect(() => decodeIntent({ ...old, ship })).toThrow()
    expect(() => Schema.decodeUnknownSync(Ship)("next")).toThrow(/release version/)
  })

  test("orders specific releases by version, then future, then whenever, then none", () => {
    const shuffled = [undefined, "whenever", "0.10.0", "future", "0.9.1", "1.0.0", "0.9.0"] as const
    expect(shuffled.toSorted(compareShip)).toEqual([
      "0.9.0",
      "0.9.1",
      "0.10.0",
      "1.0.0",
      "future",
      "whenever",
      undefined,
    ])
  })
})

let folder: string
let home: string

beforeEach(async () => {
  folder = await realpath(await mkdtemp(join(tmpdir(), "holyagent-ship-cli-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-ship-home-")))
})
afterEach(() =>
  Promise.all([
    rm(folder, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (stdin?: string) => ({
  cwd: folder,
  env: { HOME: home },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(stdin),
})
const agent = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))

type Result = Awaited<ReturnType<typeof agent>>
/** The parts of the agent CLI's output that the tests read. */
interface Output {
  readonly intents: ReadonlyArray<{ readonly ship?: string }>
  readonly [key: string]: unknown
}
const data = (result: Result): Output => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  const at = result.stdout.indexOf("\nprompt:\n")
  return decode(at === -1 ? result.stdout : result.stdout.slice(0, at + 1)) as Output
}
const said = (result: Result) => `${result.stderr}${result.stdout}`

const create = async (...extra: Array<string>) =>
  String(data(await agent("intent", "create", "--objective=Ship the parser", ...extra))["id"])

const requireShip = async (value: boolean) => {
  await mkdir(join(folder, ".holyagent"), { recursive: true })
  await writeFile(
    join(folder, ".holyagent", "config.json"),
    JSON.stringify({ intents: { requireShip: value } }),
  )
}

describe("ship timing through the CLI", () => {
  test("--ship at create, --ship to change and --clear-ship to remove, none moving the revision", async () => {
    const id = await create("--ship=0.5.2")
    expect(data(await agent("intent", "show", id))).toMatchObject({ ship: "0.5.2", revision: 1 })

    expect(data(await agent("intent", "update", id, "--ship=future"))).toMatchObject({
      changed: ["ship"],
      revision: 1,
    })
    expect(data(await agent("intent", "show", id))["ship"]).toBe("future")

    expect(data(await agent("intent", "update", id, "--clear-ship"))).toMatchObject({
      changed: ["ship"],
      revision: 1,
    })
    expect(data(await agent("intent", "show", id))["ship"]).toBeUndefined()
  })

  test("refuses an invalid value, and --ship with --clear-ship", async () => {
    const bad = await agent("intent", "create", "--objective=x", "--ship=soon")
    expect(bad.code).not.toBe(0)
    expect(said(bad)).toContain("whenever")
    const id = await create()
    expect((await agent("intent", "update", id, "--ship=0.5")).code).not.toBe(0)
    const both = await agent("intent", "update", id, "--ship=future", "--clear-ship")
    expect(both.code).not.toBe(0)
    expect(said(both)).toContain("--clear-ship")
  })

  test("intent show, intent list and status show it, earliest release first", async () => {
    const none = await create()
    const later = await create("--ship=0.6.0")
    const soon = await create("--ship=0.5.2")
    expect(data(await agent("intent", "show", soon))["ship"]).toBe("0.5.2")
    const listed = data(await agent("intent", "list"))["intents"] as Array<Record<string, unknown>>
    expect(listed.find((row) => row["id"] === later)?.["ship"]).toBe("0.6.0")
    expect(listed.find((row) => row["id"] === none)).not.toHaveProperty("ship")
    const status = data(await agent("status"))["intents"] as Array<Record<string, unknown>>
    expect(status.map((row) => row["id"])).toEqual([soon, later, none])
    expect(status.map((row) => row["ship"])).toEqual(["0.5.2", "0.6.0", undefined])
  })
})

describe("requiring a ship timing", () => {
  test("with the setting on, create without --ship is refused and names the accepted values", async () => {
    await requireShip(true)
    const refusedCreate = await agent("intent", "create", "--objective=Ship the parser")
    expect(refusedCreate.code).not.toBe(0)
    expect(refusedCreate.stdout).toContain("ShipRequired")
    expect(said(refusedCreate)).toMatch(/release version.*future.*whenever/)
    expect(data(await agent("intent", "list"))["intents"] ?? []).toEqual([])

    const id = await create("--ship=future")
    expect(data(await agent("intent", "show", id))["ship"]).toBe("future")
  })

  test("with the setting on, clearing it is refused and status marks an Intent without it", async () => {
    const legacy = await create()
    const planned = await create("--ship=0.5.2")
    const before = data(await agent("status"))["intents"] as Array<Record<string, unknown>>
    expect(before.find((row) => row["id"] === legacy)).not.toHaveProperty("ship")

    await requireShip(true)
    const cleared = await agent("intent", "update", planned, "--clear-ship")
    expect(cleared.code).not.toBe(0)
    expect(cleared.stdout).toContain("ShipRequired")
    expect(data(await agent("intent", "show", planned))["ship"]).toBe("0.5.2")

    const status = data(await agent("status"))["intents"] as Array<Record<string, unknown>>
    expect(status.find((row) => row["id"] === legacy)?.["ship"]).toContain("missing")
    expect(status.find((row) => row["id"] === planned)?.["ship"]).toBe("0.5.2")
  })

  test("with the setting off, nothing is required or marked, and an update leaves a legacy Intent alone", async () => {
    await requireShip(false)
    const id = await create()
    expect(data(await agent("intent", "update", id, "--status=next"))).toMatchObject({
      revision: 1,
    })
    expect(data(await agent("status"))["intents"][0]).not.toHaveProperty("ship")
  })
  test("a config that does not decode never blocks Intent work, and requires nothing", async () => {
    await mkdir(join(folder, ".holyagent"), { recursive: true })
    await writeFile(
      join(folder, ".holyagent", "config.json"),
      JSON.stringify({ intents: { requireShip: true }, unsupportedOldSetting: true }),
    )
    const id = await create()
    data(await agent("intent", "update", id, "--ship=0.5.2"))
    expect(data(await agent("intent", "show", id))["ship"]).toBe("0.5.2")
    data(await agent("intent", "update", id, "--clear-ship"))
    expect(data(await agent("intent", "show", id))).not.toHaveProperty("ship")
  })
})

describe("the session-start context", () => {
  const sessionStart = async () => {
    const result = await Effect.runPromise(
      run(
        ["hook", "session-start"],
        {
          cwd: folder,
          env: { HOME: home, HOLYAGENT_TELEMETRY: "off" },
          stdin: Effect.succeed(
            JSON.stringify({
              session_id: "ship-session-1",
              hook_event_name: "SessionStart",
              source: "startup",
              agent_type: "holyagent",
            }),
          ),
        },
        "host",
      ),
    )
    expect(result.code).toBe(0)
    return String(
      (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
        .hookSpecificOutput.additionalContext,
    )
  }

  test("shows each open Intent's ship timing, in the status and in the lines of other sessions", async () => {
    const planned = await create("--ship=0.5.2")
    await create()
    const context = await sessionStart()
    expect(context).toContain("0.5.2")
    expect(context).toMatch(new RegExp(`- ${planned}: last activity \\S+, ship 0\\.5\\.2`))
    expect(context).not.toContain("required by intents.requireShip")
  })

  test("marks the Intents that lack it when the project requires one", async () => {
    const legacy = await create()
    await create("--ship=future")
    await requireShip(true)
    const context = await sessionStart()
    expect(context).toContain("missing (required by intents.requireShip)")
    expect(context).toMatch(new RegExp(`- ${legacy}: last activity \\S+, ship missing`))
  })
})

describe("the native tools", () => {
  const native = async (command: string, input: unknown) => {
    const context = await Effect.runPromise(
      makeContext({
        cwd: folder,
        env: { HOME: home, HOLYAGENT_TELEMETRY: "off" },
        host: "pi",
        authorize: () => true,
        deferRouting: true,
      }),
    )
    return Effect.runPromise(executeNative(context, command, input))
  }

  test("create and update set, change and clear the ship timing, and status shows it", async () => {
    const created = (await native("intent create", {
      objective: "Ship the parser",
      ship: "0.5.2",
    })) as { id: string; ship: string }
    expect(created.ship).toBe("0.5.2")
    const moved = (await native("intent update", { ship: "whenever" })) as Record<string, unknown>
    expect(moved).toMatchObject({ ship: "whenever", revision: 1 })
    expect((await native("status", {})) as Record<string, unknown>).toMatchObject({
      intents: [{ id: created.id, ship: "whenever" }],
    })
    const cleared = (await native("intent update", { ship: null })) as Record<string, unknown>
    expect(cleared).not.toHaveProperty("ship")
    await expect(native("intent update", { ship: "soon" })).rejects.toThrow()
  })

  test("with the setting on, create without ship fails with ShipRequired", async () => {
    await requireShip(true)
    const failure = await native("intent create", { objective: "Ship the parser" }).then(
      () => undefined,
      (error: unknown) => error as { _tag: string; message: string },
    )
    expect(failure?._tag).toBe("ShipRequired")
    expect(failure?.message).toMatch(/release version.*future.*whenever/)
  })
})
