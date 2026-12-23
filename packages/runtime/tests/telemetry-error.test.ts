import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $, Glob } from "bun"
import { Effect, Schema } from "effect"

import { ERROR_NAMES, errorName, UNLISTED_ERROR } from "../src/telemetry/errors.ts"
import { MAX_LINE_CHARS } from "../src/telemetry/limits.ts"
import { recordRun, type RunRecord } from "../src/telemetry/record.ts"
import { decodeRecords, RecordFields } from "../src/telemetry/report.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cliBundle } from "./run-cli.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

const BUNDLE = await cliBundle()
const PACKAGES = new URL("../../", import.meta.url).pathname

let root: string
let data: string
let work: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-telemetry-error-"))
  data = join(root, "data")
  work = join(root, "work")
  await mkdir(work, { recursive: true })
})
afterEach(() => rm(root, { recursive: true, force: true }))

/** The text of every run file the recorder wrote, and its records. */
const written = async (): Promise<{
  readonly text: string
  readonly records: ReadonlyArray<RunRecord>
}> => {
  const events = join(data, "telemetry", "events")
  if (!existsSync(events)) return { text: "", records: [] }
  const files = (await readdir(events, { recursive: true })).filter((name) =>
    name.endsWith(".jsonl"),
  )
  const text = (await Promise.all(files.map((name) => readFile(join(events, name), "utf8")))).join(
    "",
  )
  return {
    text,
    records: text
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as RunRecord),
  }
}

const context = (over: Partial<Parameters<typeof recordRun>[0]> = {}) => ({
  command: "intent show",
  durationMs: 3,
  exitCode: 2,
  harness: "claude" as const,
  env: { CLAUDE_PLUGIN_DATA: data },
  script: "/x/scripts/holyagent.js",
  ...over,
})

/**
 * Runs the CLI in a process of its own, whose entry records the run, with the telemetry folder in
 * `data`.
 */
const cli = async (args: ReadonlyArray<string>, stdin = "") => {
  const result =
    await $`${process.execPath} --no-env-file ${BUNDLE} ${args} < ${new Response(stdin)}`
      .cwd(work)
      .env({
        PATH: process.env.PATH ?? "",
        HOME: root,
        USERPROFILE: root,
        CLAUDE_PLUGIN_DATA: data,
        HOLYAGENT_TELEMETRY: "on",
        GIT_CONFIG_GLOBAL: join(root, "no-gitconfig"),
        GIT_CONFIG_NOSYSTEM: "1",
      })
      .quiet()
      .nothrow()
  return { stderr: result.stderr.toString(), code: result.exitCode }
}

describe("the error of a failed run", () => {
  test("a tag of the allow-list is recorded as it is", async () => {
    await Effect.runPromise(recordRun(context({ errorTag: "StaleRevision" })))
    const { records } = await written()
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({ command: "intent show", exit: 2, error: "StaleRevision" })
  })

  test("any other tag is recorded as the placeholder, and its text is never kept", async () => {
    const unknown = [
      "ENOENT: no such file '/home/someone/secret/plan.md'",
      "NotAHolyAgentError",
      "staleRevision",
      "",
    ]
    for (const errorTag of unknown) await Effect.runPromise(recordRun(context({ errorTag })))
    const { text, records } = await written()
    expect(records.map(({ error }) => error)).toEqual(unknown.map(() => UNLISTED_ERROR))
    expect(text).not.toContain("secret")
    expect(text).not.toContain("ENOENT")
  })

  test("a run with no error has no error field", async () => {
    await Effect.runPromise(recordRun(context({ exitCode: 0 })))
    const [record] = (await written()).records
    expect(Object.keys(record ?? {})).not.toContain("error")
  })

  test("a failed CLI run records its error tag and no message, argument or path", async () => {
    const failed = await cli(["assignment", "show", "/home/someone/secret-path"])
    expect(failed.code).toBe(2)
    expect(failed.stderr).toContain("UnknownRecord")
    const { text, records } = await written()
    expect(records).toHaveLength(1)
    expect(records[0]).toMatchObject({
      command: "assignment show",
      exit: 2,
      error: "UnknownRecord",
    })
    expect(text).not.toContain("secret-path")
    expect(text).not.toContain("Unknown assignment")
  })

  test("a failed hook run records its error tag, and a successful one records none", async () => {
    const failed = await cli(["hook", "session-start"], "not json at all /home/someone/secret")
    expect(failed.code).toBe(1)
    const ok = await cli(["hook", "session-start"], "{}")
    expect(ok.code).toBe(0)
    const { text, records } = await written()
    const hooks = records.filter(({ command }) => command === "hook session-start")
    expect(hooks.map(({ exit }) => exit).toSorted((a, b) => a - b)).toEqual([0, 1])
    const failure = hooks.find(({ exit }) => exit === 1)
    const success = hooks.find(({ exit }) => exit === 0)
    expect([...ERROR_NAMES, UNLISTED_ERROR] as ReadonlyArray<string>).toContain(
      failure?.error ?? "",
    )
    expect(success).toBeDefined()
    expect(Object.keys(success ?? {})).not.toContain("error")
    expect(text).not.toContain("secret")
    expect(text).not.toContain("not json")
  })
})

describe("the allow-list of error names", () => {
  test("holds the tag of every tagged error the packages declare, and nothing else but Defect", async () => {
    const declared = new Set<string>(["Defect"])
    for (const pattern of ["{core,runtime}/src/**/*.ts", "integrations/*/src/**/*.ts"])
      for await (const path of new Glob(pattern).scan({ cwd: PACKAGES, absolute: true }))
        for (const [, name] of (await Bun.file(path).text()).matchAll(
          /TaggedError(?:<[^>]*>)?\(\s*"([A-Za-z]+)"/g,
        ))
          declared.add(name ?? "")
    const listed: ReadonlyArray<string> = ERROR_NAMES
    expect(listed.toSorted()).toEqual([...declared].toSorted())
    expect(new Set(ERROR_NAMES).size).toBe(ERROR_NAMES.length)
  })

  test("maps a name to itself and everything else to the placeholder", () => {
    for (const name of ERROR_NAMES) expect(errorName(name)).toBe(name)
    expect(ERROR_NAMES as ReadonlyArray<string>).not.toContain(UNLISTED_ERROR)
    expect(errorName("SchemaError")).toBe(UNLISTED_ERROR)
  })
})

describe("records with and without an error", () => {
  const base = {
    at: "2026-03-01T10:00:00.000Z",
    command: "intent show",
    ms: 4.2,
    exit: 2,
    version: "0.5.1",
    harness: "claude",
    os: "linux",
    machine: "1d0121ef81e2",
  }

  test("a record of this version decodes in the report, with excess properties refused", async () => {
    await Effect.runPromise(recordRun(context({ errorTag: "UnknownRecord" })))
    await Effect.runPromise(recordRun(context({ exitCode: 0 })))
    const { text } = await written()
    const strict = Schema.decodeUnknownSync(RecordFields, { onExcessProperty: "error" })
    for (const line of text.split("\n").filter(Boolean)) {
      expect(() => strict(JSON.parse(line))).not.toThrow()
      expect(line.length).toBeLessThan(MAX_LINE_CHARS)
    }
    expect(decodeRecords(text.split("\n"))).toMatchObject({ skipped: 0, records: [{}, {}] })
  })

  test("older records without the field and newer ones with other fields still count", () => {
    const lines = [
      JSON.stringify({ at: base.at, command: "status", ms: 1, exit: 0, version: "0.4.0" }),
      JSON.stringify({ ...base, error: "UnknownRecord" }),
      JSON.stringify({ ...base, error: "Other", added: "later" }),
    ]
    const { records, skipped } = decodeRecords(lines)
    expect(skipped).toBe(0)
    expect(records.map(({ command }) => command)).toEqual(["status", "intent show", "intent show"])
  })

  test("the longest allowed name keeps a record far below the line limit", () => {
    const longest = ERROR_NAMES.reduce((a, b) => (b.length > a.length ? b : a))
    expect(JSON.stringify({ ...base, error: longest }).length).toBeLessThan(MAX_LINE_CHARS / 8)
  })
})
