import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  spyOn,
  test,
} from "bun:test"
import * as nodeFs from "node:fs"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, truncate, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { MAX_FILE_BYTES } from "../src/telemetry/limits.ts"
import {
  claudeMachineId,
  ensureMachineId,
  MACHINE_FILE,
  sharedMachineFile,
} from "../src/telemetry/machine.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cliBundle, runCli } from "./run-cli.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

const BUNDLE = await cliBundle()

let root: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-machine-"))
})
afterEach(() => rm(root, { recursive: true, force: true }))

// Three telemetry folders and the shared id file of one machine whose home is `root`, laid out as
// the harnesses do (see `telemetryFolder` and `sharedMachineFile`).
const claudeData = () => join(root, "claude-data")
const piAgent = () => join(root, "pi-agent")
const codexHome = () => join(root, "codex-home")
const folders = () => ({
  claude: join(claudeData(), "telemetry"),
  pi: join(piAgent(), "holyagent", "telemetry"),
  codex: join(codexHome(), "holyagent", "telemetry"),
})
const sharedFile = () => join(root, ".holyagent", "telemetry", MACHINE_FILE)

const OLD = "aaaaaaaaaaaa"
const NEW = "bbbbbbbbbbbb"
const DAY = "2026-01-01.jsonl"

const writeId = async (file: string, id: string) => {
  await mkdir(join(file, ".."), { recursive: true })
  await writeFile(file, JSON.stringify({ id, createdAt: "2026-01-01T00:00:00.000Z" }))
}
const idIn = async (file: string) => (JSON.parse(await readFile(file, "utf8")) as { id: string }).id
const runs = async (folder: string, id: string, file = DAY) =>
  readFile(join(folder, id, file), "utf8")
const writeRuns = async (folder: string, id: string, text: string, file = DAY) => {
  await mkdir(join(folder, id), { recursive: true })
  await writeFile(join(folder, id, file), text)
}
const ensure = (folder: string, shared: string = sharedFile()) =>
  Effect.runPromise(ensureMachineId(folder, shared))

describe("the id file every harness of a machine agrees on", () => {
  test("is the user-level telemetry folder beside the user config, and none without a home", () => {
    expect(sharedMachineFile({ HOME: "/home/a" })).toBe(
      join("/home/a", ".holyagent", "telemetry", MACHINE_FILE),
    )
    expect(sharedMachineFile({ USERPROFILE: "C:\\Users\\a" })).toContain(
      join(".holyagent", "telemetry", MACHINE_FILE),
    )
    expect(sharedMachineFile({ HOME: "/home/a", HOLYAGENT_HOME: "/elsewhere" })).toBe(
      join("/elsewhere", ".holyagent", "telemetry", MACHINE_FILE),
    )
    expect(sharedMachineFile({})).toBeUndefined()
    expect(sharedMachineFile({ HOME: "" })).toBeUndefined()
  })

  test("replaces a harness's separate id, and every run file it wrote moves under the shared one", async () => {
    const { claude, pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    await writeRuns(pi, OLD, "one\ntwo\n", "2026-01-01.jsonl")
    // Where a version before 0.5.3 wrote.
    await writeRuns(join(pi, "events"), OLD, "three\n", "2026-01-02.jsonl")
    await writeRuns(pi, OLD, `${JSON.stringify({ id: OLD, name: "pi box" })}\n`, "meta.json")
    // A harness that already used the shared id has nothing to move.
    await writeId(join(claude, MACHINE_FILE), NEW)

    expect(await ensure(pi)).toBe(NEW)
    expect(await ensure(claude)).toBe(NEW)
    expect(await idIn(join(pi, MACHINE_FILE))).toBe(NEW)
    expect(await runs(pi, NEW, "2026-01-01.jsonl")).toBe("one\ntwo\n")
    expect(await runs(pi, NEW, "2026-01-02.jsonl")).toBe("three\n")
    expect([existsSync(join(pi, OLD)), existsSync(join(pi, "events", OLD))]).toEqual([false, false])
    // The old meta.json is not carried over: the sync writes the shared id's.
    expect(existsSync(join(pi, NEW, "meta.json"))).toBe(false)
  })

  test("joins a day that both ids hold without losing a line of either", async () => {
    const { pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    await writeRuns(pi, OLD, "from the old id\n")
    await writeRuns(pi, NEW, "from the shared id\n")
    await ensure(pi)
    expect(await runs(pi, NEW)).toBe("from the shared id\nfrom the old id\n")
    expect(existsSync(join(pi, OLD))).toBe(false)
  })

  test("is put back from the other copy when one is damaged, and made new only when both are", async () => {
    const { claude } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(claude, MACHINE_FILE), NEW)
    await writeRuns(claude, NEW, "kept\n")

    await writeFile(join(claude, MACHINE_FILE), "{not json")
    expect(await ensure(claude)).toBe(NEW)
    expect(await idIn(join(claude, MACHINE_FILE))).toBe(NEW)

    await writeFile(sharedFile(), "{not json")
    expect(await ensure(claude)).toBe(NEW)
    expect(await idIn(sharedFile())).toBe(NEW)

    await writeFile(sharedFile(), "{not json")
    await writeFile(join(claude, MACHINE_FILE), "{not json")
    const fresh = await ensure(claude)
    expect(fresh).toMatch(/^[0-9a-f]{12}$/)
    expect(fresh).not.toBe(NEW)
    expect(await idIn(sharedFile())).toBe(fresh)
    expect(await idIn(join(claude, MACHINE_FILE))).toBe(fresh)
    expect(await runs(claude, NEW)).toBe("kept\n")
  })

  test("is not used without a home, and a shared file that cannot be written leaves each folder its own id", async () => {
    const { claude, pi } = folders()
    await writeId(join(claude, MACHINE_FILE), OLD)
    expect(await Effect.runPromise(ensureMachineId(claude))).toBe(OLD)
    expect(existsSync(sharedFile())).toBe(false)
    // A file where the shared folder should be: the shared id cannot be made.
    await writeFile(join(root, "blocked"), "")
    const blocked = join(root, "blocked", MACHINE_FILE)
    expect(await ensure(claude, blocked)).toBe(OLD)
    const alone = await ensure(pi, blocked)
    expect(alone).toMatch(/^[0-9a-f]{12}$/)
    expect(await idIn(join(pi, MACHINE_FILE))).toBe(alone)
  })
})

describe("Claude Code, Pi and Codex on one machine", () => {
  type Harness = "claude" | "pi" | "codex"
  const environmentOf = (harness: Harness): Record<string, string> => ({
    PATH: process.env.PATH ?? "",
    HOME: root,
    USERPROFILE: root,
    CLAUDE_PLUGIN_DATA: claudeData(),
    PI_CODING_AGENT_DIR: piAgent(),
    CODEX_HOME: codexHome(),
    HOLYAGENT_TELEMETRY: "on",
    ...(harness === "claude" ? {} : { HOLYAGENT_HOST: harness }),
  })
  /** Runs the CLI as one harness on this machine would. */
  const cli = (harness: Harness, args: ReadonlyArray<string> = ["telemetry"]) =>
    runCli(args, { cwd: root, env: environmentOf(harness) })

  const recordsOf = async (folder: string) => {
    const files = (
      await Array.fromAsync(new Bun.Glob("**/*.jsonl").scan({ cwd: folder }))
    ).toSorted()
    return (await Promise.all(files.map((name) => readFile(join(folder, name), "utf8"))))
      .flatMap((text) => text.split("\n").filter(Boolean))
      .map((line) => JSON.parse(line) as { machine: string; harness: string; command: string })
  }

  test("record under one machine id, also when they start at the same moment", async () => {
    // Processes of their own, since they race.
    await Promise.all(
      (["claude", "pi", "codex"] as const).map((harness) =>
        $`${process.execPath} --no-env-file ${BUNDLE} telemetry`
          .cwd(root)
          .env(environmentOf(harness))
          .quiet(),
      ),
    )
    for (const harness of ["claude", "pi", "codex"] as const) await cli(harness)
    const all = folders()
    const id = await idIn(sharedFile())
    expect(id).toMatch(/^[0-9a-f]{12}$/)
    for (const [harness, folder] of Object.entries(all)) {
      expect(await idIn(join(folder, MACHINE_FILE))).toBe(id)
      expect((await readdir(folder)).toSorted()).toEqual([id, MACHINE_FILE].toSorted())
      const records = await recordsOf(folder)
      expect(records.length).toBeGreaterThanOrEqual(2)
      for (const record of records) expect([record.machine, record.harness]).toEqual([id, harness])
    }
  })

  test("Pi running first after an upgrade makes the shared id from Claude Code's, which keeps its id and its records", async () => {
    const { claude, pi } = folders()
    // Both folders have an id of their own from earlier versions, and no shared file yet.
    await writeId(join(claude, MACHINE_FILE), OLD)
    await writeRuns(claude, OLD, "claude run\n")
    await writeId(join(pi, MACHINE_FILE), NEW)
    await writeRuns(pi, NEW, "pi run\n")

    await cli("pi")
    expect(await idIn(sharedFile())).toBe(OLD)
    await cli("claude")

    // Claude Code's id, its folder and so its branch on a remote are unchanged.
    expect(await idIn(join(claude, MACHINE_FILE))).toBe(OLD)
    expect(await readdir(claude)).not.toContain(NEW)
    expect(await runs(claude, OLD)).toContain("claude run\n")
    // Pi's records move under it.
    expect(await idIn(join(pi, MACHINE_FILE))).toBe(OLD)
    expect(await readdir(pi)).not.toContain(NEW)
    expect(await runs(pi, OLD)).toContain("pi run\n")
  })
})

describe("the id Pi and Codex make the shared id from", () => {
  const piEnv = (extra: Record<string, string> = {}) => ({
    HOME: root,
    HOLYAGENT_HOST: "pi",
    PI_CODING_AGENT_DIR: piAgent(),
    ...extra,
  })

  test("is Claude Code's, found in its plugin data folder, or by name below the plugin data of its config folder", async () => {
    const { claude } = folders()
    await writeId(join(claude, MACHINE_FILE), OLD)
    expect(
      await Effect.runPromise(claudeMachineId(piEnv({ CLAUDE_PLUGIN_DATA: claudeData() }))),
    ).toBe(OLD)

    // No variable names it: the host's own folder name, `<plugin>-<marketplace>`, is found, and a
    // folder that is not HolyAgent's is not.
    const plugins = join(root, ".claude", "plugins", "data")
    await writeId(join(plugins, "other-plugin-market", "telemetry", MACHINE_FILE), NEW)
    expect(await Effect.runPromise(claudeMachineId(piEnv()))).toBeUndefined()
    await writeId(join(plugins, "holyagent-holyagent-market", "telemetry", MACHINE_FILE), OLD)
    expect(await Effect.runPromise(claudeMachineId(piEnv()))).toBe(OLD)
    // A config folder the host moved is followed.
    await writeId(join(root, "cfg", "plugins", "data", "holyagent", "telemetry", MACHINE_FILE), NEW)
    expect(
      await Effect.runPromise(claudeMachineId(piEnv({ CLAUDE_CONFIG_DIR: join(root, "cfg") }))),
    ).toBe(NEW)
  })

  test("is the id of the Claude Code folder that holds the history when two folders hold different ids", async () => {
    // The default folder (a checkout run without the plugin) comes first in the search but has
    // only an id; the installed plugin's folder has the repository and the run files.
    const plugins = join(root, ".claude", "plugins", "data")
    await writeId(join(plugins, "holyagent", "telemetry", MACHINE_FILE), NEW)
    const installed = join(plugins, "holyagent-holyagent-market", "telemetry")
    await writeId(join(installed, MACHINE_FILE), OLD)
    await writeRuns(installed, OLD, "claude run\n")
    expect(await Effect.runPromise(claudeMachineId(piEnv()))).toBe(OLD)
    // With no history in either, the first folder found stands, as before.
    await rm(join(installed, OLD), { recursive: true })
    expect(await Effect.runPromise(claudeMachineId(piEnv()))).toBe(NEW)
  })

  test("a join whose old file cannot be deleted is not appended again on the next run", async () => {
    const { pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    await writeRuns(pi, OLD, "from the old id\n")
    await writeRuns(pi, NEW, "from the shared id\n")
    // Deleting the file that was just joined fails, as it can on Windows while another process
    // holds it open.
    const real = nodeFs.rmSync
    const remove = spyOn(nodeFs, "rmSync").mockImplementation(((
      path: nodeFs.PathLike,
      options?: nodeFs.RmOptions,
    ) => {
      const name = String(path)
      if (name === join(pi, OLD, DAY) || name.endsWith(".moving"))
        throw Object.assign(new Error("EBUSY: resource busy or locked"), { code: "EBUSY" })
      return real(path, options)
    }) as typeof nodeFs.rmSync)
    try {
      await ensure(pi)
      await ensure(pi)
      await ensure(pi)
    } finally {
      remove.mockRestore()
    }
    expect(await runs(pi, NEW)).toBe("from the shared id\nfrom the old id\n")
  })

  test("a move that was cut short is finished under the new id, and a day too large to join stays", async () => {
    const { pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    await writeRuns(pi, join("events", OLD), "taken\n", `${DAY}.moving-0-ab`)
    await writeRuns(pi, NEW, "already there\n")
    const large = "2026-01-02.jsonl"
    for (const id of [OLD, NEW])
      await writeFile(join(pi, id === OLD ? join("events", OLD) : NEW, large), `${id}\n`)
    await truncate(join(pi, "events", OLD, large), MAX_FILE_BYTES)
    await ensure(pi)
    expect(await runs(pi, NEW)).toBe("already there\ntaken\n")
    expect(await readdir(join(pi, "events", OLD))).toEqual([large])
    expect(await readFile(join(pi, NEW, large), "utf8")).toBe(`${NEW}\n`)
  })

  test("a day that another process is moving is left to it, and looked at again by a later run", async () => {
    const { pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    const taken = `${DAY}.moving-${Date.now()}-ab`
    await writeRuns(pi, OLD, "taken\n", taken)
    await writeRuns(pi, OLD, "since\n")
    await ensure(pi)
    expect(await runs(pi, NEW)).toBe("since\n")
    expect(await readdir(join(pi, OLD))).toEqual([taken])
    expect(await idIn(join(pi, MACHINE_FILE))).toBe(OLD)
  })

  test("a join that cannot append puts the old file back where it was", async () => {
    const { pi } = folders()
    await writeId(sharedFile(), NEW)
    await writeId(join(pi, MACHINE_FILE), OLD)
    await writeRuns(pi, OLD, "from the old id\n")
    // A directory where the shared id's run file should be: nothing can be appended to it. It holds
    // a file, because an empty one has no size on some file systems (btrfs).
    await writeRuns(pi, join(NEW, DAY), "")
    await ensure(pi)
    expect(await runs(pi, OLD)).toBe("from the old id\n")
    expect((await readdir(pi)).filter((name) => name === "events")).toEqual([])
    // The copy is still the old id's, so the next run tries again.
    expect(await idIn(join(pi, MACHINE_FILE))).toBe(OLD)
  })
})
