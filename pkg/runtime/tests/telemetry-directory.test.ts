import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { existsSync, symlinkSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { LOCAL_TELEMETRY_FOLDER, localTelemetryFolder } from "../src/telemetry/folder.ts"
import { loadRecords } from "../src/telemetry/load.ts"
import { recordRun, type RunRecord } from "../src/telemetry/record.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

const MAIN = new URL("../src/cli/main.ts", import.meta.url).pathname

let root: string
/** The account: a home with the plugin's data folder and a telemetry repository that has a remote. */
let home: string
let account: string
/** The folder a run works in, with the telemetry folder of its own that opts it in. */
let workspace: string
let local: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-telemetry-directory-"))
  home = join(root, "home")
  account = join(home, ".claude", "plugins", "data", "holyagent-marketplace")
  workspace = join(root, "run", "workspace")
  local = join(workspace, LOCAL_TELEMETRY_FOLDER)
  await mkdir(join(account, "telemetry", ".git"), { recursive: true })
  await mkdir(local, { recursive: true })
  await mkdir(join(workspace, "src", "app"), { recursive: true })
})
afterEach(() => rm(root, { recursive: true, force: true }))

/** The environment of a benchmark session: the maintainer's home and data folder, as inherited. */
const sessionEnv = () => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_PLUGIN_DATA: account,
  CLAUDE_PROJECT_DIR: workspace,
})

const context = (over: Partial<Parameters<typeof recordRun>[0]> = {}) => ({
  command: "hook session-start",
  durationMs: 12.34,
  exitCode: 0,
  harness: "claude" as const,
  env: sessionEnv(),
  cwd: workspace,
  script: "/x/scripts/holyagent.js",
  ...over,
})

/** Every file below a folder, relative to it. */
const files = async (folder: string) =>
  existsSync(folder) ? (await readdir(folder, { recursive: true })).toSorted() : []

/** The records the recorder wrote below a telemetry folder. */
const records = async (folder: string): Promise<ReadonlyArray<RunRecord>> => {
  if (!existsSync(folder)) return []
  const names = (await Array.fromAsync(new Bun.Glob("**/*.jsonl").scan({ cwd: folder }))).toSorted()
  const text = await Promise.all(names.map((name) => readFile(join(folder, name), "utf8")))
  return text
    .join("")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as RunRecord)
}

describe("the telemetry folder of a directory", () => {
  test("is found from the project folder when the working directory has none", () => {
    expect(localTelemetryFolder(join(root, "elsewhere"), { CLAUDE_PROJECT_DIR: workspace })).toBe(
      local,
    )
    expect(
      localTelemetryFolder(join(root, "elsewhere"), { CLAUDE_PROJECT_DIR: "relative" }),
    ).toBeUndefined()
  })

  test("is not a link a repository could point elsewhere", async () => {
    const elsewhere = join(root, "elsewhere")
    await mkdir(elsewhere, { recursive: true })
    await rm(local, { recursive: true })
    symlinkSync(elsewhere, local)
    expect(localTelemetryFolder(workspace, {})).toBeUndefined()
  })
})

describe("a run that a directory keeps to itself", () => {
  test("records into the directory, in the layout the report reads, and loads back", async () => {
    await Effect.runPromise(recordRun(context()))
    await Effect.runPromise(
      recordRun(
        context({
          command: "intent show",
          exitCode: 2,
          errorTag: "InvalidDraft",
          cwd: join(workspace, "src", "app"),
        }),
      ),
    )
    const written = await records(local)
    expect(written.map(({ command, exit }) => ({ command, exit }))).toEqual([
      { command: "hook session-start", exit: 0 },
      { command: "intent show", exit: 2 },
    ])
    expect(written[1]).toMatchObject({ error: "InvalidDraft", harness: "claude" })
    expect(Object.keys(written[0] ?? {}).toSorted()).toEqual(
      ["at", "command", "exit", "harness", "machine", "ms", "os", "version"].toSorted(),
    )
    const loaded = await Effect.runPromise(loadRecords(local))
    expect(loaded.skipped).toBe(0)
    expect(loaded.records.map(({ command, error }) => ({ command, error }))).toEqual([
      { command: "hook session-start", error: undefined },
      { command: "intent show", error: "InvalidDraft" },
    ])
  })

  test("never writes the account's folder, machine id or a remote, nor starts a background job", async () => {
    // The account has a remote and the sync turned on: a run of the account would sync from here.
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { enable: true, autosync: true } }),
    )
    await writeFile(join(account, "telemetry", ".git", "config"), '[remote "origin"]\n')
    const before = await readFile(join(home, ".holyagent", "config.json"), "utf8")
    for (const command of ["hook session-start", "hook stop-reminder", "intent show"])
      await Effect.runPromise(
        recordRun(context({ command, env: { ...sessionEnv(), CLAUDE_CODE_REMOTE: "true" } })),
      )
    expect((await records(local)).length).toBe(3)
    expect(await files(join(account, "telemetry"))).toEqual([".git", ".git/config"])
    expect(await files(join(home, ".holyagent"))).toEqual(["config.json"])
    expect(await readFile(join(home, ".holyagent", "config.json"), "utf8")).toBe(before)
    // The directory's own folder holds records and its own machine id, and nothing that syncs.
    const own = await files(local)
    expect(own).toContain("machine.json")
    expect(
      own.some((name) => name === ".git" || /synced|sent|adopting|registering|push/.test(name)),
    ).toBe(false)
  })

  test("records nothing for a person who turned recording off, whichever way", async () => {
    const config = join(home, ".holyagent", "config.json")
    const marker = join(account, "telemetry", "off")
    await mkdir(join(home, ".holyagent"), { recursive: true })
    for (const settings of [
      { telemetry: { enable: false } },
      { telemetry: { enable: true }, claude: { telemetry: { enable: false } } },
    ]) {
      await writeFile(config, JSON.stringify(settings))
      await Effect.runPromise(recordRun(context()))
    }
    await rm(config)
    await Effect.runPromise(
      recordRun(context({ env: { ...sessionEnv(), HOLYAGENT_TELEMETRY: "off" } })),
    )
    await writeFile(marker, "")
    await Effect.runPromise(recordRun(context()))
    expect(await files(local)).toEqual([])
    await rm(marker)
    await Effect.runPromise(recordRun(context()))
    expect((await records(local)).length).toBe(1)
    expect(await files(join(account, "telemetry"))).toEqual([".git"])
  })

  test("a CLI run from inside the directory records there, with the account's variables set", async () => {
    const result = await $`${process.execPath} --no-env-file ${MAIN} intent show`
      .cwd(join(workspace, "src"))
      .env({
        PATH: process.env.PATH ?? "",
        HOME: home,
        USERPROFILE: home,
        CLAUDE_PLUGIN_DATA: account,
        GIT_CONFIG_GLOBAL: join(root, "no-gitconfig"),
        GIT_CONFIG_NOSYSTEM: "1",
      })
      .quiet()
      .nothrow()
    expect(result.exitCode).not.toBeUndefined()
    const written = await records(local)
    expect(written.map(({ command }) => command)).toEqual(["intent show"])
    expect(await files(join(account, "telemetry"))).toEqual([".git"])
    expect(existsSync(join(home, ".holyagent"))).toBe(false)
  })
})
