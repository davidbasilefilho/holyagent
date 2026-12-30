import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, utimes } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { type Subprocess, spawnProcess } from "../../core/src/platform/process.ts"
import { cliBundle } from "../../runtime/tests/run-cli.ts"

// Jobs of the package and of the JavaScript version in one folder: each has to see and respect the
// other, in both directions.
const root = join(import.meta.dir, "..")
const CLI = await cliBundle("agent")

type Side = "Blood" | "JavaScript"
const PAIRS: ReadonlyArray<readonly [Side, Side]> = [
  ["Blood", "JavaScript"],
  ["JavaScript", "Blood"],
]

/** What a job says of itself, as `lease run` takes it. */
interface Request {
  readonly first?: boolean
  readonly measure?: boolean
  readonly card?: boolean
  readonly disk?: boolean
  readonly uses?: string
  readonly minutes?: number
}

let built: string
let trial: string
beforeAll(async () => {
  built = await realpath(await mkdtemp(join(tmpdir(), "holyagent-lease-trial-")))
  // A workspace of its own, as a library with a program would need the rights of the program.
  const sources = [...new Bun.Glob("*.blood").scanSync(root)]
  for (const name of sources.filter((name) => !name.endsWith("_tests.blood")))
    await cp(join(root, name), join(built, "work/lease", name))
  await cp(join(root, "tests/trial"), join(built, "work/trial"), { recursive: true })
  await Bun.write(
    join(built, "work/workspace.blood"),
    'Workspace { members: ["lease", "trial"] }\n',
  )
  const blood = (await $`bunx --no-install mise which blood`.cwd(root).text()).trim()
  trial = join(built, "trial")
  await $`${blood} build lease_trial.main -o ${trial}`
    .cwd(join(built, "work"))
    .env({ ...process.env, BLOOD_CPU: "generic", BLOOD_DB: join(built, "store") })
    .quiet()
}, 300_000)
afterAll(() => rm(built, { recursive: true, force: true }))

let base: string
let line: string
let started: Array<Subprocess>
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-lease-both-")))
  line = join(base, `holyagent-lease-${process.getuid?.()}`)
  started = []
})
afterEach(async () => {
  for (const job of started) job.kill("SIGTERM")
  await Promise.all(started.map((job) => job.exited))
  await rm(base, { recursive: true, force: true, maxRetries: 5 })
})

const environment = (slots: number | undefined, extra: Record<string, string> = {}) => ({
  // Without the folder of the user's systemd there is no ceiling, whose group is the machine's.
  PATH: process.env.PATH ?? "",
  HOME: base,
  TMPDIR: base,
  HOLYAGENT_TELEMETRY: "off",
  ...(slots === undefined ? {} : { TRIAL_SLOTS: String(slots) }),
  ...extra,
})

const folderOf = async (name: string) => {
  const folder = join(base, "work", name)
  await mkdir(folder, { recursive: true })
  return folder
}

const spawn = (words: ReadonlyArray<string>, cwd: string, env: Record<string, string>) => {
  const job = spawnProcess({
    cmd: words,
    cwd,
    env: { ...env, PWD: cwd },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  started.push(job)
  return { job, said: new Response(job.stderr).text(), printed: new Response(job.stdout).text() }
}

const text = (path: string) => readFile(path, "utf8").catch(() => "")

/** Waits until something holds, and fails when it does not come in time. */
const until = async (what: string, holds: () => Promise<boolean>, ms = 20_000) => {
  const end = Date.now() + ms
  while (!(await holds())) {
    if (Date.now() > end) throw new Error(`not in time: ${what}`)
    await Bun.sleep(20)
  }
}

/** A job that notes its start under `name` and runs until it is told to end. */
const start = async (
  side: Side,
  name: string,
  request: Request = {},
  options: {
    readonly slots?: number
    readonly folder?: string
    readonly env?: Record<string, string>
  } = {},
) => {
  const script = `echo ${name} >> ${base}/log; until [ -e ${base}/${name}.end ]; do sleep 0.02; done`
  const program = side === "Blood" ? [trial, "run"] : [process.execPath, join(root, "tests/job.ts")]
  const job = spawn(
    [...program, JSON.stringify(request), "sh", "-c", script],
    await folderOf(options.folder ?? name),
    environment(options.slots ?? 4, options.env),
  )
  return { ...job, name, end: () => Bun.write(join(base, `${name}.end`), "") }
}
type Job = Awaited<ReturnType<typeof start>>

const log = async () => (await text(join(base, "log"))).split("\n").filter(Boolean)
const runs = ({ name }: Job) => until(`${name} runs`, async () => (await log()).includes(name))
const placeOf = ({ job }: Pick<Job, "job">) => `waiting-${job.pid}-1.wait`
const waits = (job: Job) =>
  until(`${job.name} waits`, async () =>
    (await readdir(line).catch((): Array<string> => [])).includes(placeOf(job)),
  )
/** The first job has to end before the second starts. */
const isServedAfter = async (second: Job, first: Job) => {
  await waits(second)
  await Bun.sleep(200)
  expect(await log()).not.toContain(second.name)
  await first.end()
  await runs(second)
  await second.end()
  expect([await first.job.exited, await second.job.exited]).toEqual([0, 0])
  return second.said
}

const ask = async (side: Side, words: ReadonlyArray<string>, folder = "asks") => {
  const program = side === "Blood" ? [trial] : [process.execPath, CLI, "lease"]
  const { job, printed, said } = spawn(
    [...program, ...words],
    await folderOf(folder),
    environment(4),
  )
  const output = await printed
  if ((await job.exited) !== 0) throw new Error(`${side} ${words.join(" ")}: ${await said}`)
  return output
}
/** The ids of the jobs in line as one side serves them. */
const idsBy = async (side: Side) => {
  const said = await ask(side, ["status"])
  if (side === "Blood") return [...said.matchAll(/^waiting (\S+)/gm)].map(([, id]) => id)
  // Jobs with the same fields are the rows of a table, others are blocks.
  const waiting = /^waiting.*\n((?: .*\n?)*)/m.exec(said)?.[1] ?? ""
  return [...waiting.matchAll(/^ +(?:- id: )?"?([\da-f]+(?:-\d+)?)"?(?:,|$)/gm)].map(([, id]) => id)
}

describe.each(PAIRS)("%s first, then %s", (one, other) => {
  test("a job waits for a slot, says why, and starts when it is free", async () => {
    const first = await start(one, "first", {}, { slots: 1 })
    await runs(first)
    const second = await start(other, "second", {}, { slots: 1 })
    const why = await isServedAfter(second, first)
    expect(why).toContain("waiting for a heavy-check slot: 1 of 1 in use")
    expect(why).toContain("(first, 0 min, length unknown, as it was started without --minutes)")
    expect((await readdir(line)).filter((name) => !name.startsWith("took-"))).toEqual([])
  })

  test("two jobs run together where there are slots for both", async () => {
    const jobs = [await start(one, "first"), await start(other, "second")]
    await Promise.all(jobs.map(runs))
    for (const job of jobs) await job.end()
    expect(await Promise.all(jobs.map(({ job }) => job.exited))).toEqual([0, 0])
  })

  test("nothing starts beside a measurement, and it starts beside nothing", async () => {
    const measuring = await start(one, "measuring", { measure: true })
    await runs(measuring)
    const plain = await start(other, "plain")
    const why = await isServedAfter(plain, measuring)
    expect(why).toContain("measuring, so nothing else heavy runs")
    const running = await start(one, "running")
    await runs(running)
    await isServedAfter(await start(other, "measuring-2", { measure: true }), running)
  })

  test.each(["card", "disk"] as const)(
    "one job at a time has the %s, others go on",
    async (part) => {
      const first = await start(one, "first", { [part]: true })
      await runs(first)
      const second = await start(other, "second", { [part]: true })
      await waits(second)
      const beside = await start(other, "beside")
      await runs(beside)
      await beside.end()
      await isServedAfter(second, first)
    },
  )

  test("one job at a time uses a shared thing, and others go on", async () => {
    const first = await start(one, "first", { uses: "agents-screen" })
    await runs(first)
    const second = await start(other, "second", { uses: "agents-screen" })
    await waits(second)
    const beside = await start(other, "beside", { uses: "another" })
    await runs(beside)
    await beside.end()
    expect(await isServedAfter(second, first)).toContain(
      "waiting for agents-screen, which one job uses at a time",
    )
  })

  test("a job on the card takes no slot of the processor", async () => {
    const card = await start(one, "card", { card: true }, { slots: 1 })
    await runs(card)
    const plain = await start(other, "plain", {}, { slots: 1 })
    await runs(plain)
    await Promise.all([card.end(), plain.end()])
    expect(await Promise.all([card.job.exited, plain.job.exited])).toEqual([0, 0])
  })

  test("both serve the line in one order, and as the person orders it", async () => {
    const first = await start(one, "first", {}, { slots: 1 })
    await runs(first)
    const names: ReadonlyArray<readonly [Side, string, Request]> = [
      [other, "long", { minutes: 600 }],
      [one, "short", { minutes: 1 }],
      [other, "usual", {}],
      [one, "urgent", { first: true }],
    ]
    const jobs: Array<Job> = []
    for (const [side, name, request] of names) {
      const job = await start(side, name, request, { slots: 1 })
      await waits(job)
      jobs.push(job)
    }
    const id = ({ job }: Job) => `${job.pid}-1`
    const [long, short, usual, urgent] = jobs as [Job, Job, Job, Job]
    expect(await idsBy(one)).toEqual([urgent, short, usual, long].map(id))
    expect(await idsBy(other)).toEqual([urgent, short, usual, long].map(id))
    const words = one === "Blood" ? [] : ["--said", "as said"]
    await ask(one, ["order", id(long), id(usual), ...words])
    expect(await idsBy(one)).toEqual([long, usual, urgent, short].map(id))
    expect(await idsBy(other)).toEqual([long, usual, urgent, short].map(id))
    expect(await ask(other, ["status"])).toContain("as said")
    for (const job of [first, ...jobs]) await job.end()
    await Promise.all(jobs.map(({ job }) => job.exited))
    expect(await log()).toEqual(["first", "long", "usual", "urgent", "short"])
  })

  test("the work of the conversation the person wrote to last goes first", async () => {
    const first = await start(one, "first", {}, { slots: 1 })
    await runs(first)
    const older = await start(other, "older", {}, { slots: 1 })
    await waits(older)
    const spoken = await start(
      one,
      "spoken",
      {},
      { slots: 1, env: { CLAUDE_CODE_SESSION_ID: "talk" } },
    )
    await waits(spoken)
    const session = new Bun.CryptoHasher("sha1").update("talk").digest("hex").slice(0, 12)
    await Bun.write(join(line, "spoken.json"), JSON.stringify({ session }))
    const ids = [spoken, older].map(({ job }) => `${job.pid}-1`)
    expect([await idsBy(one), await idsBy(other)]).toEqual([ids, ids])
    for (const job of [first, older, spoken]) await job.end()
    await Promise.all([older.job.exited, spoken.job.exited])
    expect(await log()).toEqual(["first", "spoken", "older"])
  })

  test("a project that goes first keeps the machine between its jobs, until it gives it back", async () => {
    await mkdir(join(base, "work/chosen/.git"), { recursive: true })
    const words = ["hold", "--said", "that one first"]
    expect(await ask("JavaScript", words, "chosen")).toContain("project: chosen")
    const kept = await start(other, "kept", { first: true })
    await waits(kept)
    const own = await start(one, "own", {}, { folder: "chosen" })
    await runs(own)
    await own.end()
    expect(await own.job.exited).toBe(0)
    await expect(ask("JavaScript", ["hold", "--end"], "another")).rejects.toThrow()
    await Bun.sleep(200)
    expect(await log()).toEqual(["own"])
    await ask("JavaScript", ["hold", "--end"], "chosen")
    await runs(kept)
    await kept.end()
    expect(await kept.job.exited).toBe(0)
    expect(await kept.said).toContain(
      "waiting for chosen, which the user put first (“that one first”)",
    )
  })

  test("a turn that one keeps holds back the other, and is taken over in its folder", async () => {
    const words = one === "Blood" ? ['{"measure":true}', "5"] : ["--measure", "--minutes", "5"]
    await ask(one, ["reserve", ...words], "prepared")
    const [kept] = await idsBy(other)
    const held = await start(other, "held")
    await waits(held)
    const prepared = await start(other, "prepared", { measure: true }, { folder: "prepared" })
    await runs(prepared)
    expect(await log()).toEqual(["prepared"])
    expect(await readdir(line)).not.toContain(`reserved-${kept}.hold`)
    await isServedAfter(held, prepared)
  })

  test("a turn is given back by the other", async () => {
    const words = one === "Blood" ? ['{"measure":true}', "5"] : ["--measure", "--minutes", "5"]
    await ask(one, ["reserve", ...words], "prepared")
    const held = await start(other, "held")
    await waits(held)
    await ask(other, other === "Blood" ? ["cancel"] : ["reserve", "--cancel"], "prepared")
    await runs(held)
    await held.end()
    expect(await held.job.exited).toBe(0)
  })

  test("the slot and the place of a killed job are taken over", async () => {
    const first = await start(one, "first", {}, { slots: 1 })
    await runs(first)
    const gone = await start(one, "gone", { first: true }, { slots: 1 })
    await waits(gone)
    const second = await start(other, "second", {}, { slots: 1 })
    await waits(second)
    for (const { job } of [gone, first]) job.kill("SIGKILL")
    // The command of a killed job lives on, without a slot.
    await first.end()
    await runs(second)
    await second.end()
    expect(await second.job.exited).toBe(0)
  }, 40_000)

  test("a slot nobody touched for long is taken over though its process id lives", async () => {
    await mkdir(line, { recursive: true, mode: 0o700 })
    const file = join(line, "heavy-0.lease")
    await Bun.write(file, `${process.pid}\n`)
    const old = new Date(Date.now() - 31_000)
    await utimes(file, old, old)
    const job = await start(other, "job", {}, { slots: 1 })
    await runs(job)
    expect(await text(file)).toStartWith(`${job.job.pid}\n`)
    await job.end()
    expect(await job.job.exited).toBe(0)
  })

  test("a job that runs or waits stays alive in the eyes of the other", async () => {
    const first = await start(one, "first", {}, { slots: 1 })
    await runs(first)
    const second = await start(one, "second", {}, { slots: 1 })
    await waits(second)
    // Old enough to see a touch, and not so old that one could take the slot of the other before it.
    const old = new Date(Date.now() - 22_000)
    const files = ["heavy-0.lease", placeOf(second)].map((name) => join(line, name))
    for (const file of files) await utimes(file, old, old)
    const isFresh = async (file: string) =>
      Date.now() - (await Bun.file(file).stat()).mtimeMs < 20_000
    await until("both are touched", async () =>
      (await Promise.all(files.map(isFresh))).every(Boolean),
    )
    expect(await idsBy(other)).toEqual([`${second.job.pid}-1`])
    await isServedAfter(second, first)
  })
})

/** A command under the whole `lease run` of one side. */
const whole = async (side: Side, command: ReadonlyArray<string>, folder = "whole", extra = {}) =>
  spawn(
    side === "Blood"
      ? [trial, "run", "{}", ...command]
      : [process.execPath, CLI, "lease", "run", "--", ...command],
    await folderOf(folder),
    environment(4, extra),
  )

describe.each(PAIRS)("the end of a job of %s, seen by %s", (one, other) => {
  test.each([
    ["SIGINT", 130],
    ["SIGTERM", 143],
    ["SIGHUP", 129],
  ] as const)(
    "%s ends the command with all it started and frees the slot",
    async (signal, code) => {
      const script = `sleep 300 & echo $! > ${base}/child; echo up > ${base}/log; wait`
      const { job } = await whole(one, ["sh", "-c", script])
      await until("it runs", async () => (await log()).length > 0)
      const child = Number(await text(join(base, "child")))
      const next = await start(other, "next", { measure: true })
      await waits(next)
      job.kill(signal)
      expect(await job.exited).toBe(code)
      await runs(next)
      const state = async () => (await $`ps -o stat= -p ${child}`.nothrow().quiet().text()).trim()
      await until("the child is gone", async () => /^(?:Z.*)?$/.test(await state()))
      await next.end()
      expect(await next.job.exited).toBe(0)
    },
  )

  test("a signal takes a job out of the line", async () => {
    const first = await start(other, "first", { measure: true })
    await runs(first)
    const { job } = await whole(one, ["true"])
    await until("it waits", async () => (await readdir(line)).includes(placeOf({ job })))
    job.kill("SIGTERM")
    expect(await job.exited).toBe(143)
    expect(await idsBy(other)).toEqual([])
    await first.end()
    expect(await first.job.exited).toBe(0)
  })

  test("what a command took is known to the other", async () => {
    const command = ["sh", "-c", `echo ${"é".repeat(120)}\n  sleep 7`]
    expect(await (await whole(one, command)).job.exited).toBe(0)
    const [file = ""] = (await readdir(line)).filter((name) => name.startsWith("took-"))
    const took = JSON.parse(await text(join(line, file))) as object
    expect(took).toMatchObject({ minutes: 0.1 })
    const again = await whole(other, command)
    const slot = () => text(join(line, "heavy-0.lease"))
    await until("it runs", async () => (await slot()).includes("asLastTime"))
    expect(JSON.parse((await slot()).split("\n")[1] ?? "")).toMatchObject({
      minutes: 0.1,
      asLastTime: true,
    })
    again.job.kill("SIGTERM")
    await again.job.exited
  })
})

describe.each(["Blood", "JavaScript"] as const)("a command under %s", (side) => {
  test("its exit code is the job's, also of a signal and of no start", async () => {
    const codeOf = async (command: ReadonlyArray<string>) => (await whole(side, command)).job.exited
    expect(await codeOf(["sh", "-c", "exit 7"])).toBe(7)
    expect(await codeOf(["sh", "-c", "kill -9 $$"])).toBe(137)
    // The signals its runner holds back reach it.
    expect(await codeOf(["sh", "-c", "kill -TERM $$"])).toBe(143)
    expect(await codeOf(["holyagent-no-such-program"])).toBe(127)
  })

  test("one that starts in another runs under the slot of that one", async () => {
    const first = await start(side, "first", { measure: true })
    await runs(first)
    const held = { HOLYAGENT_LEASE_HELD: join(line, "heavy-0.lease") }
    expect(await (await whole(side, ["true"], "whole", held)).job.exited).toBe(0)
    // One elsewhere with the name of a slot is none.
    await cp(join(line, "heavy-0.lease"), join(base, "heavy-0.lease"))
    const { job } = await whole(side, ["true"], "whole", {
      HOLYAGENT_LEASE_HELD: join(base, "heavy-0.lease"),
    })
    await until("it waits", async () => (await readdir(line)).includes(placeOf({ job })))
    await first.end()
    expect(await job.exited).toBe(0)
  })

  test("gives way to the person's own programs, and has no input", async () => {
    // The priority is lowered just after the command starts, which a busy machine may do late.
    const lowered =
      'for i in $(seq 100); do n=$(ps -o ni= -p $$); [ "$n" -ge 10 ] && break; sleep 0.1; done; echo "$n"; cat'
    const { job, printed } = await whole(side, ["sh", "-c", lowered])
    expect(await job.exited).toBe(0)
    expect(Number(await printed)).toBeGreaterThanOrEqual(10)
  })
})
