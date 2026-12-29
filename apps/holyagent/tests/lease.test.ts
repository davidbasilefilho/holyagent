import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { bloodProgram } from "../../../scripts/blood-program.ts"

// `holyagent-cli lease` in Blood against the one in JavaScript: the same call on the same folder has
// to print the same, end the same and leave the same files. pkg/lease/tests/both.test.ts has the
// jobs that wait, and pkg/runtime/tests/lease-cli.test.ts the signals.
const BUNDLE = await cliBundle("agent")
const FIXED = Date.now() - 10.5 * 60_000

let program: string
let root: string
let line: string
beforeAll(async () => {
  program = await bloodProgram()
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-lease-blood-")))
  line = join(root, `holyagent-lease-${process.getuid?.()}`)
  await mkdir(join(root, "project"), { recursive: true })
  // Says that the JavaScript was asked, and is it.
  await Bun.write(
    join(root, "plugin/scripts/script"),
    `#!/bin/sh\n: > ${root}/asked\nexec ${process.execPath} ${BUNDLE} "$@"\n`,
  )
  await chmod(join(root, "plugin/scripts/script"), 0o755)
  await Bun.write(join(root, "plugin/scripts/version.txt"), "9.9.9\n")
}, 300_000)
afterAll(() => rm(root, { recursive: true, force: true }))

type Files = Readonly<Record<string, unknown>>
interface Call {
  readonly words: ReadonlyArray<string>
  /** The files in the folder of the line before the call; text as it is, other values as JSON. */
  readonly files?: Files
  readonly env?: Readonly<Record<string, string>>
}

const held = (job: object) => `${process.pid}\n${JSON.stringify(job)}`

/** A turn without the switches that are off, which one side leaves out. */
const withoutFalse = (text: string) =>
  JSON.parse(text, (_, value: unknown) => (value === false ? undefined : value)) as unknown

const reset = async (files: Files = {}) => {
  await rm(line, { recursive: true, force: true })
  await rm(join(root, "asked"), { force: true })
  await mkdir(line, { mode: 0o700 })
  for (const [name, value] of Object.entries(files))
    await Bun.write(join(line, name), typeof value === "string" ? value : JSON.stringify(value))
}

const run = async (command: ReadonlyArray<string>, { words, files, env }: Call) => {
  await reset(files)
  const done = await $`${command} lease ${words}`
    .cwd(join(root, "project"))
    .env({
      PATH: process.env["PATH"] ?? "",
      HOME: join(root, "home"),
      TMPDIR: root,
      HOLYAGENT_TELEMETRY: "off",
      ...env,
    })
    .quiet()
    .nothrow()
  const left: Record<string, unknown> = {}
  for (const name of (await readdir(line)).toSorted()) {
    const text = await readFile(join(line, name), "utf8")
    left[name] = /^(?:reserved|order)/.test(name) ? withoutFalse(text) : text
  }
  return {
    code: done.exitCode,
    stdout: done.stdout.toString(),
    stderr: done.stderr.toString(),
    left,
  }
}

/** Times of the call itself, and the figures of the machine, which change between two calls. */
const steady = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (key, item: unknown) => {
      if (typeof item === "number" && ["since", "until", "at"].includes(key))
        return Math.round((item - FIXED) / 10_000)
      if (key !== "stdout" || typeof item !== "string") return item
      const [own = "", machine = ""] = item.split(/(?=^busyCores)/m)
      return own + machine.replaceAll(/\d+(?:\.\d+)?/g, "N")
    }),
  )

const both = async (call: Call) => {
  const script = join(root, "plugin/scripts/script")
  const javascript = await run([script], call)
  const blood = await run([program, "cli", join(root, "data"), script, "--"], call)
  expect(steady(blood)).toEqual(steady(javascript))
  return { ...blood, by: (await Bun.file(join(root, "asked")).exists()) ? "JavaScript" : "Blood" }
}

const JOB = { command: "bun test", folder: "/work/one", since: FIXED, first: false }
/** One of every kind of file, with every field a job can have, and what an unknown version adds. */
const LINE: Files = {
  "heavy-10.lease": held({ ...JOB, command: "tenth" }),
  "heavy-2.lease": held({
    ...JOB,
    measure: true,
    card: true,
    disk: true,
    minutes: 0.5,
    asLastTime: true,
    memory: 1_234_567_890,
    novel: { of: "a later version" },
  }),
  "heavy-3.lease": `${process.pid}\n`,
  "heavy-4.lease": "2147483646\n{}",
  "waiting-1-1.wait": held({ ...JOB, command: 'é, \u009b and "more": [x]', minutes: 90 }),
  "waiting-2-1.wait": held({ ...JOB, first: true, card: true, minutes: 3, memory: 161_061_273 }),
  "waiting-3-1.wait": held({
    ...JOB,
    turn: "00000123",
    minutes: 1e21,
    from: { session: "0a4d55a8d778" },
  }),
  "reserved-0123456e.hold": { ...JOB, command: "", measure: true, until: Date.now() + 3_570_000 },
  "reserved-ffffffff.hold": { ...JOB, command: "", until: FIXED },
  "order.json": { ids: ["1-1", "gone"], said: "this one:\nfirst", at: FIXED },
  "spoken.json": { session: "0a4d55a8d778" },
}

describe("lease status", () => {
  test.each<[string, Files]>([
    ["an empty line", {}],
    ["a line with one of everything", LINE],
    ["rows of one form", { "heavy-0.lease": held(JOB), "heavy-1.lease": held(JOB) }],
    ["an order nobody waits in", { "order.json": { ids: ["gone"], said: "x", at: FIXED } }],
    ["files that say nothing", { "order.json": [], "waiting-1-1.wait": held([]), other: "" }],
  ])("shows %s", async (_, files) => {
    const { code, by } = await both({ words: ["status"], files })
    expect({ code, by }).toEqual({ code: 0, by: "Blood" })
  })
})

describe("lease reserve", () => {
  test.each<[ReadonlyArray<string>, Files]>([
    [[], {}],
    [["--minutes", "0.5", "--measure"], {}],
    [["--minutes=120", "--card", "--first"], LINE],
    [["--cancel"], {}],
  ])("%j", async (words, files) => {
    const env = { CLAUDE_CODE_SESSION_ID: "talk" }
    const { code, by } = await both({ words: ["reserve", ...words], env, files })
    expect({ code, by }).toEqual({ code: 0, by: "Blood" })
  })

  test("again keeps the place, and --cancel gives it back", async () => {
    const { left } = await both({ words: ["reserve"] })
    const [[name, turn] = ["", {}]] = Object.entries(left)
    const files = { [name]: { first: false, ...(turn as object), since: FIXED } }
    const again = await both({ words: ["reserve", "--first"], files })
    expect(again.left[name]).toMatchObject({ since: FIXED, first: true })
    expect(await both({ words: ["reserve", "--cancel"], files })).toMatchObject({
      stdout: "cancelled: true\n",
      left: {},
      by: "Blood",
    })
  })
})

describe("lease order", () => {
  test.each([
    [["2-1", "0123456e", "--said", " the short one: first "]],
    [["--said=--now", "00000123"]],
  ])("%j", async (words) => {
    const { code, by } = await both({ words: ["order", ...words], files: LINE })
    expect({ code, by }).toEqual({ code: 0, by: "Blood" })
  })
})

describe("lease run", () => {
  const says = (script: string) => ["sh", "-c", script]
  test.each([
    [["--", ...says("echo out; echo err >&2; exit 7")]],
    [["--first", "--minutes", "3", ...says("cat; nice")]],
    [["--measure", "--minutes=2.5", "--", ...says('basename "$HOLYAGENT_LEASE_HELD"')]],
    [["--card", "--disk", "--", ...says("env | grep -v ^_= | sort; pwd")]],
    [["--", ...says('echo "$0 $1 ${HOME} $$" | tr -d 0-9; kill -9 $$'), "a b", "--help"]],
    [["true"]],
  ])("%j", async (words) => {
    const { by } = await both({ words: ["run", ...words] })
    expect(by).toBe("Blood")
  })

  test("in the slot of another run takes none", async () => {
    const files = { "heavy-0.lease": held(JOB) }
    const env = { HOLYAGENT_LEASE_HELD: join(line, "heavy-0.lease") }
    const words = ["run", "--", "sh", "-c", `ls ${line}; env | grep ^HOLY`]
    const { stdout, by } = await both({ words, files, env })
    expect(stdout).toStartWith("heavy-0.lease\n")
    expect(by).toBe("Blood")
  })
})

test.each([
  [[]],
  [["--help"]],
  [["run"]],
  [["run", "--help"]],
  [["run", "true", "-h"]],
  [["run", "--fast", "--", "true"]],
  [["run", "--card=yes", "--", "true"]],
  [["run", "--minutes", "0", "true"]],
  [["run", "--minutes", "0x1", "--", "true"]],
  [["run", "--minutes", "1", "--minutes", "2", "true"]],
  [["run", "--", "no-such-program"]],
  [["run", "--", "./project"]],
  [["status", "now"]],
  [["reserve", "--minutes", "121"]],
  [["reserve", "--disk"]],
  [["reserve", "now"]],
  [["order"]],
  [["order", "2-1"]],
  [["order", "2-1", "--said", "--first"]],
  [["order", "nobody", "2-1", "--said", "x"]],
  [["other"]],
])("the JavaScript answers %j", async (words) => {
  const files = { "waiting-2-1.wait": LINE["waiting-2-1.wait"] }
  expect((await both({ words, files })).by).toBe("JavaScript")
})

test("a reader that has gone ends it quietly", async () => {
  await reset()
  const script = join(root, "plugin/scripts/script")
  const codes = []
  for (const command of [[script], [program, "cli", join(root, "data"), script, "--"]]) {
    const words = [...command, "lease", "status"].map((word) => $.escape(word)).join(" ")
    // The pipe has no reader from the start.
    const shell = `{ sleep 0.1; ${words}; echo $? > ${root}/code; } | true`
    await $`sh -c ${shell}`.env({
      PATH: process.env["PATH"] ?? "",
      TMPDIR: root,
      HOLYAGENT_TELEMETRY: "off",
    })
    codes.push(await Bun.file(join(root, "code")).text())
  }
  expect(codes).toEqual(["0\n", "0\n"])
})

test("a folder that cannot be used is the JavaScript's to tell", async () => {
  await reset()
  for (const words of [["status"], ["reserve"], ["run", "--", "true"]]) {
    await rm(line, { recursive: true, force: true })
    await Bun.write(line, "a file")
    const script = join(root, "plugin/scripts/script")
    const answers = []
    for (const command of [[script], [program, "cli", join(root, "data"), script, "--"]])
      answers.push(
        await $`${command} lease ${words}`
          .env({ PATH: process.env["PATH"] ?? "", TMPDIR: root, HOLYAGENT_TELEMETRY: "off" })
          .quiet()
          .nothrow(),
      )
    const [javascript, blood] = answers.map(({ exitCode, stdout }) => [exitCode, stdout.toString()])
    expect(blood).toEqual(javascript as Array<string | number>)
    await rm(line)
  }
})

test("a run is recorded as the JavaScript records it", async () => {
  const machine = JSON.stringify({ id: "0123456789ab", createdAt: "2026-01-01T00:00:00.000Z" })
  await Bun.write(join(root, "home/.holyagent/telemetry/machine.json"), machine)
  await Bun.write(join(root, "data/telemetry/machine.json"), machine)
  const env = { HOLYAGENT_TELEMETRY: "", CLAUDE_PLUGIN_DATA: join(root, "data") }
  const { by } = await both({ words: ["run", "--", "sh", "-c", "exit 7"], env })
  expect(by).toBe("Blood")
  const folder = join(root, "data/telemetry/0123456789ab")
  const [day = ""] = await readdir(folder)
  const lines = (await readFile(join(folder, day), "utf8")).trim().split("\n")
  const [javascript, blood] = lines.map((text) => {
    const { at: _, ms: __, version: ___, ...rest } = JSON.parse(text) as Record<string, unknown>
    return rest
  })
  expect(blood).toEqual(javascript as Record<string, unknown>)
  expect(blood).toMatchObject({ command: "lease run", exit: 7 })
})
