import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  acquireLease,
  busyCoresBetween,
  cancelTurn,
  type CpuTimes,
  type HeavyJob,
  heavyWork,
  isLiveLease,
  leaseDirectory,
  liveLeases,
  orderLine,
  readMachine,
  releaseLease,
  releaseOwnLeasesSync,
  reserveTurn,
  STALE_MS,
  withLease,
} from "../src/lease/lease.ts"

let directory: string
beforeEach(async () => {
  directory = join(await mkdtemp(join(tmpdir(), "holyagent-lease-test-")), "lease")
})
afterEach(() => rm(join(directory, ".."), { recursive: true, force: true, maxRetries: 5 }))

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)
const files = () => readdir(directory)

/** The id of a process that has exited. */
const deadPid = async () => {
  const child = Bun.spawn([process.execPath, "-e", ""])
  await child.exited
  return child.pid
}

describe("heavy-check lease", () => {
  test("lives in a folder of the OS temp folder and holds the process id of its holder", async () => {
    expect(leaseDirectory({ TMPDIR: "/somewhere" }, "/fallback")).toStartWith(
      join("/somewhere", "holyagent-lease-"),
    )
    expect(leaseDirectory({}, "/fallback")).toStartWith(join("/fallback", "holyagent-lease-"))
    const lease = await run(acquireLease(directory))
    expect(await files()).toEqual(["heavy-0.lease"])
    expect(await readFile(lease.path, "utf8")).toBe(`${process.pid}\n`)
    expect(await run(liveLeases(directory))).toBe(1)
    await run(releaseLease(lease))
    expect(await files()).toEqual([])
    expect(await run(liveLeases(directory))).toBe(0)
  })

  test("is released when the work ends, whatever the outcome", async () => {
    await run(withLease(directory, () => Effect.void))
    expect(await files()).toEqual([])
    const failed = await Effect.runPromiseExit(withLease(directory, () => Effect.fail("boom")))
    expect(failed._tag).toBe("Failure")
    expect(await files()).toEqual([])
  })

  test("a second heavy check waits for the first, says why, and starts as soon as it ends", async () => {
    const order: Array<string> = []
    const notes: Array<string> = []
    const oneSlot = { slots: () => 1 }
    const first = run(
      withLease(
        directory,
        () =>
          Effect.gen(function* () {
            order.push("first start")
            yield* Effect.sleep(400)
            order.push("first end")
          }),
        oneSlot,
      ),
    )
    await Bun.sleep(100)
    expect(await files()).toEqual(["heavy-0.lease"])
    const waiting = Date.now()
    const second = run(
      withLease(directory, () => Effect.sync(() => void order.push("second")), {
        ...oneSlot,
        onWait: (note) => Effect.sync(() => void notes.push(note)),
      }),
    )
    await Promise.all([first, second])
    expect(order).toEqual(["first start", "first end", "second"])
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain("1 of 1 in use")
    // It woke on the release, not on its slow fallback timer.
    expect(Date.now() - waiting).toBeLessThan(5_000)
    expect(await files()).toEqual([])
  })

  test("sleeps while the slot is held, with others in line, and does not wake itself", async () => {
    const lease = await run(acquireLease(directory, { slots: () => 1 }))
    let attempts = 0
    const slots = () => {
      attempts += 1
      return 1
    }
    const waiting = [run(withLease(directory, () => Effect.void, { slots }))]
    await Bun.sleep(100)
    waiting.push(run(withLease(directory, () => Effect.void, { slots })))
    await Bun.sleep(1_000)
    // Each one tries once on arrival and again when a place in line appears.
    expect(attempts).toBeLessThanOrEqual(6)
    await run(releaseLease(lease))
    await Promise.all(waiting)
  })

  test("more slots let that many heavy checks hold the lease together", async () => {
    const two = { slots: () => 2 }
    const a = await run(acquireLease(directory, two))
    const b = await run(acquireLease(directory, two))
    expect([a.slot, b.slot].toSorted((x, y) => x - y)).toEqual([0, 1])
    expect(await run(liveLeases(directory))).toBe(2)
    await Promise.all([run(releaseLease(a)), run(releaseLease(b))])
  })

  test("shows what runs and waits, and serves what the user waits for first, then who came first", async () => {
    const order: Array<string> = []
    const notes: Array<string> = []
    const contend = (command: string, first = false) =>
      run(
        withLease(directory, () => Effect.sync(() => void order.push(command)), {
          slots: () => 1,
          first,
          job: { command, folder: "/work/demo" },
          onWait: (note) => Effect.sync(() => void notes.push(note)),
        }),
      )
    const held = await run(
      acquireLease(directory, { slots: () => 1, job: { command: "build", folder: "/work/other" } }),
    )
    const pending: Array<Promise<void>> = []
    for (const [command, first] of [
      ["one", false],
      ["two", false],
      ["urgent", true],
    ] as const) {
      pending.push(contend(command, first))
      await Bun.sleep(100)
    }
    // The wait of a process that died is no contender, whatever place it had.
    const pid = await deadPid()
    const gone = { command: "gone", folder: "/", since: 0, first: true }
    await writeFile(join(directory, `waiting-${pid}-1.wait`), `${pid}\n${JSON.stringify(gone)}`)

    const work = await run(heavyWork(directory))
    expect(work.running).toMatchObject([{ command: "build", folder: "/work/other" }])
    expect(work.waiting.map((job) => job.command)).toEqual(["urgent", "one", "two"])
    expect(notes[1]).toContain("running: build (other, 0 min); 1 ahead in line")

    await run(releaseLease(held))
    await Promise.all(pending)
    expect(order).toEqual(["urgent", "one", "two"])
    expect(await files()).toEqual([`waiting-${pid}-1.wait`])
  })

  /** Starts a job that ends when `finish` is called, and says in `log` when it starts and ends. */
  const job = (
    log: Array<string>,
    command: string,
    traits: Partial<Pick<HeavyJob, "measure" | "card">> = {},
    folder = "/work/demo",
  ) => {
    const { promise, resolve } = Promise.withResolvers<void>()
    const done = run(
      withLease(
        directory,
        () =>
          Effect.promise(() => {
            log.push(`${command} starts`)
            return promise.then(() => void log.push(`${command} ends`))
          }),
        { slots: () => 4, job: { command, folder, ...traits } },
      ),
    )
    return {
      finish: () => {
        resolve()
        return done
      },
    }
  }
  const settled = () => Bun.sleep(150)

  test("a measurement runs alone: it waits for what runs, and what comes after waits for it", async () => {
    const log: Array<string> = []
    const build = job(log, "build")
    await settled()
    const measure = job(log, "measure", { measure: true })
    await settled()
    const tests = job(log, "tests")
    await settled()
    expect(log).toEqual(["build starts"])
    await build.finish()
    await settled()
    expect(log).toEqual(["build starts", "build ends", "measure starts"])
    await measure.finish()
    await settled()
    expect(log.slice(3)).toEqual(["measure ends", "tests starts"])
    await tests.finish()
  })

  test("a measurement and a job that start at the same moment never run together", async () => {
    for (let round = 0; round < 5; round += 1) {
      const log: Array<string> = []
      const jobs = [job(log, "measure", { measure: true }), job(log, "build")]
      await settled()
      expect(log).toHaveLength(1)
      const [first, second] = log[0] === "measure starts" ? jobs : jobs.toReversed()
      await first?.finish()
      await second?.finish()
    }
  })

  test("the graphics card has one job at a time, and the processor goes on beside it", async () => {
    const log: Array<string> = []
    const train = job(log, "train", { card: true })
    await settled()
    const render = job(log, "render", { card: true })
    await settled()
    const build = job(log, "build")
    await settled()
    expect(log).toEqual(["train starts", "build starts"])
    await train.finish()
    await settled()
    expect(log.at(-1)).toBe("render starts")
    await Promise.all([render.finish(), build.finish()])
  })

  test("a reserved turn holds its place for the folder that prepares the work, until its time ends", async () => {
    const log: Array<string> = []
    const turn = { command: "", folder: "/work/demo", first: false, measure: true }
    await run(reserveTurn(directory, { ...turn, until: Date.now() + 60_000 }))
    const [{ since } = { since: 0 }] = (await run(heavyWork(directory))).waiting
    const other = job(log, "other", {}, "/work/other")
    await settled()
    // One that came in the same millisecond as the turn still stands behind the job that takes it.
    const name = (await files()).find((file) => file.startsWith("waiting-")) ?? ""
    const [pid, text = "{}"] = (await readFile(join(directory, name), "utf8")).split("\n")
    await writeFile(
      join(directory, name),
      `${pid}\n${JSON.stringify({ ...(JSON.parse(text) as HeavyJob), since })}`,
    )
    const measure = job(log, "measure", { measure: true })
    await settled()
    expect(log).toEqual(["measure starts"])
    await measure.finish()
    await settled()
    expect(log.at(-1)).toBe("other starts")
    await other.finish()
    expect(await files()).toEqual([])

    await run(reserveTurn(directory, { ...turn, until: Date.now() - 1 }))
    expect((await run(heavyWork(directory))).waiting).toEqual([])
    await run(reserveTurn(directory, { ...turn, until: Date.now() + 60_000 }))
    expect(await run(cancelTurn(directory, "/work/demo"))).toBe(true)
    expect(await run(cancelTurn(directory, "/work/demo"))).toBe(false)
  })

  test("serves the line as the person ordered it, a reserved turn included, and says who decided", async () => {
    const log: Array<string> = []
    const held = job(log, "held", { measure: true })
    await settled()
    const [one, two] = [job(log, "one", { measure: true }), job(log, "two", { measure: true })]
    await settled()
    const third = await run(
      reserveTurn(directory, {
        command: "",
        folder: "/work/third",
        first: false,
        measure: true,
        until: Date.now() + 60_000,
      }),
    )
    const line = (await run(heavyWork(directory))).waiting
    const idOf = (command: string) => line.find((row) => row.command === command)?.id ?? ""
    expect(await run(orderLine(directory, ["nobody", idOf("two")], "two goes first"))).toEqual([
      "nobody",
    ])
    expect((await run(heavyWork(directory))).order).toBeUndefined()
    expect(await run(orderLine(directory, [third, idOf("two")], "third, then two"))).toEqual([])
    const work = await run(heavyWork(directory))
    expect(work.waiting.map(({ id }) => id)).toEqual([third, idOf("two"), idOf("one")])
    expect(work.order).toMatchObject({ said: "third, then two" })

    const prepared = job(log, "third", { measure: true }, "/work/third")
    await settled()
    for (const running of [held, prepared, two, one]) {
      await running.finish()
      await settled()
    }
    expect(log.filter((line) => line.endsWith("starts"))).toEqual([
      "held starts",
      "third starts",
      "two starts",
      "one starts",
    ])
  })

  test("clears the lease of a holder that died, by process id and by heartbeat", async () => {
    await mkdir(directory, { recursive: true })
    const dead = join(directory, "heavy-0.lease")
    const pid = await deadPid()
    await writeFile(dead, `${pid}\n`)
    expect(await run(liveLeases(directory))).toBe(0)
    const lease = await run(acquireLease(directory))
    expect(lease.slot).toBe(0)
    expect(await readFile(dead, "utf8")).toBe(`${process.pid}\n`)
    await run(releaseLease(lease))
    // A live process id whose file nobody touched for too long is a reused id, not a holder.
    await writeFile(dead, `${process.pid}\n`)
    const old = new Date(Date.now() - STALE_MS - 5_000)
    await utimes(dead, old, old)
    expect(await run(liveLeases(directory))).toBe(0)
    const again = await run(acquireLease(directory))
    expect(again.slot).toBe(0)
    await run(releaseLease(again))
  })

  test("a path counts as a held lease only while a live holder beats it", async () => {
    const lease = await run(acquireLease(directory))
    expect(await run(isLiveLease(lease.path))).toBe(true)
    // A file that is no heavy-check lease is never one, whoever wrote it.
    await writeFile(join(directory, "notes.lease"), `${process.pid}\n`)
    expect(await run(isLiveLease(join(directory, "notes.lease")))).toBe(false)
    expect(await run(isLiveLease(""))).toBe(false)
    // A holder that died, a file nobody touched for too long and a file that is gone are not.
    const pid = await deadPid()
    const dead = join(directory, "heavy-7.lease")
    await writeFile(dead, `${pid}\n`)
    expect(await run(isLiveLease(dead))).toBe(false)
    const old = new Date(Date.now() - STALE_MS - 5_000)
    await utimes(lease.path, old, old)
    expect(await run(isLiveLease(lease.path))).toBe(false)
    await run(releaseLease(lease))
    expect(await run(isLiveLease(lease.path))).toBe(false)
  })

  test("the machine is read at use time, with the heavy checks of the lease folder", async () => {
    expect(await run(readMachine(directory))).toMatchObject({ heavyChecks: 0 })
    const lease = await run(acquireLease(directory))
    const reading = await run(readMachine(directory))
    expect(reading.heavyChecks).toBe(1)
    expect(reading.cores).toBeGreaterThanOrEqual(1)
    expect(reading.freeMemoryBytes).toBeGreaterThan(0)
    expect(reading.loadAverage).toBeGreaterThanOrEqual(0)
    await run(releaseLease(lease))
  })

  test("never removes a lease another process took after this one was cleared", async () => {
    const lease = await run(acquireLease(directory))
    await writeFile(lease.path, "1\n")
    await run(releaseLease(lease))
    expect(await readFile(lease.path, "utf8")).toBe("1\n")
  })
})

describe("releasing every lease of this process at once", () => {
  test("removes the lease files that name this process, taken or not yet returned, and no other", async () => {
    await mkdir(directory, { recursive: true })
    const own = `${process.pid}\n`
    await Promise.all([
      writeFile(join(directory, "heavy-0.lease"), own),
      writeFile(join(directory, "heavy-1.lease"), own),
      writeFile(join(directory, `waiting-${process.pid}-1.wait`), own),
      // Another process's lease, a file that is no lease and a cleanup lock are not this process's.
      writeFile(join(directory, "heavy-2.lease"), "1\n"),
      writeFile(join(directory, "notes.lease"), own),
      writeFile(join(directory, "heavy-0.lease.cleanup"), own),
    ])
    releaseOwnLeasesSync(directory)
    expect((await files()).sort()).toEqual([
      "heavy-0.lease.cleanup",
      "heavy-2.lease",
      "notes.lease",
    ])
  })

  test("removes this process's drafts of a lease file being created, and no other process's", async () => {
    await mkdir(directory, { recursive: true })
    await Promise.all([
      writeFile(join(directory, `.heavy-0.lease.${process.pid}.1.draft`), `${process.pid}\n`),
      writeFile(
        join(directory, `.heavy-0.lease.cleanup.${process.pid}.2.draft`),
        `${process.pid}\n`,
      ),
      writeFile(join(directory, ".heavy-1.lease.1.3.draft"), "1\n"),
    ])
    releaseOwnLeasesSync(directory)
    expect(await files()).toEqual([".heavy-1.lease.1.3.draft"])
  })

  test("a lease folder that is gone is nothing to release, and nothing fails", () => {
    expect(() => releaseOwnLeasesSync(join(directory, "missing"))).not.toThrow()
  })
})

describe("machine reading", () => {
  const samples = (...readings: ReadonlyArray<CpuTimes | undefined>) => {
    let next = 0
    return () => readings[Math.min(next++, readings.length - 1)]
  }

  test("measures the cores kept busy between two samples of the CPU, not the load average", async () => {
    const cores = availableParallelism()
    const before = Date.now()
    // 200 of 400 ms of CPU time passed idle: half of the cores were busy.
    const reading = await run(
      readMachine(directory, {
        sampleMs: 5,
        cpuTimes: samples({ idle: 1_000, total: 2_000 }, { idle: 1_200, total: 2_400 }),
      }),
    )
    expect(reading.busyCores).toBeCloseTo(cores / 2, 5)
    expect(reading.takenAt).toBeGreaterThanOrEqual(before)
    expect(reading.takenAt).toBeLessThanOrEqual(Date.now())
  })

  test("takes a sample of the real CPU by default and reads between 0 and all the cores", async () => {
    const reading = await run(readMachine(directory, { sampleMs: 20 }))
    expect(reading.busyCores).toBeGreaterThanOrEqual(0)
    expect(reading.busyCores).toBeLessThanOrEqual(reading.cores)
  })

  test("leaves the sample out where the system gives no CPU times, so the load average stands in", async () => {
    // Windows without CPU times, a sandbox that hides them, a clock that did not advance.
    const unavailable = [
      () => undefined,
      samples({ idle: 1, total: 2 }, undefined),
      samples({ idle: 1, total: 2 }, { idle: 1, total: 2 }),
    ]
    for (const cpuTimes of unavailable) {
      const reading = await run(readMachine(directory, { sampleMs: 5, cpuTimes }))
      expect(reading).not.toHaveProperty("busyCores")
      expect(reading.cores).toBeGreaterThanOrEqual(1)
      expect(reading.loadAverage).toBeGreaterThanOrEqual(0)
    }
  })

  test("busy cores between two samples stay within what the machine offers", () => {
    expect(busyCoresBetween({ idle: 0, total: 100 }, { idle: 100, total: 200 }, 4)).toBe(0)
    expect(busyCoresBetween({ idle: 0, total: 100 }, { idle: 0, total: 200 }, 4)).toBe(4)
    // A counter that moved back, or more idle time than time passed, is clamped, not negative.
    expect(busyCoresBetween({ idle: 50, total: 100 }, { idle: 40, total: 200 }, 4)).toBe(4)
    expect(busyCoresBetween({ idle: 0, total: 100 }, { idle: 500, total: 200 }, 4)).toBe(0)
    // No time passed, or no sample: nothing to say.
    expect(busyCoresBetween({ idle: 5, total: 100 }, { idle: 5, total: 100 }, 4)).toBeUndefined()
    expect(busyCoresBetween(undefined, { idle: 5, total: 100 }, 4)).toBeUndefined()
  })
})

describe("stale lease takeover", () => {
  test("several contenders that find the same stale file never hold a slot together", async () => {
    await mkdir(directory, { recursive: true })
    const stale = join(directory, "heavy-0.lease")
    const pid = await deadPid()
    let overlaps = 0
    for (let round = 0; round < 60; round++) {
      await writeFile(stale, `${pid}\n`)
      let holders = 0
      let most = 0
      await Promise.all(
        Array.from({ length: 6 }, () =>
          run(
            withLease(
              directory,
              () =>
                Effect.gen(function* () {
                  holders += 1
                  most = Math.max(most, holders)
                  yield* Effect.sleep(5)
                  holders -= 1
                }),
              { slots: () => 1 },
            ),
          ),
        ),
      )
      if (most > 1) overlaps += 1
    }
    expect(overlaps).toBe(0)
    expect(await files()).toEqual([])
  })

  test("a cleanup lock left by a crashed contender does not block the slot for ever", async () => {
    await mkdir(directory, { recursive: true })
    const dead = await deadPid()
    await writeFile(join(directory, "heavy-0.lease"), `${dead}\n`)
    await writeFile(join(directory, "heavy-0.lease.cleanup"), `${dead}\n`)
    const lease = await run(acquireLease(directory, { slots: () => 1 }))
    expect(lease.slot).toBe(0)
    await run(releaseLease(lease))
    expect(await files()).toEqual([])
  })
})
