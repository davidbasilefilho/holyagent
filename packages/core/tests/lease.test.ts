import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  acquireLease,
  leaseDirectory,
  liveLeases,
  readMachine,
  releaseLease,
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

  test("more slots let that many heavy checks hold the lease together", async () => {
    const two = { slots: () => 2 }
    const a = await run(acquireLease(directory, two))
    const b = await run(acquireLease(directory, two))
    expect([a.slot, b.slot].toSorted((x, y) => x - y)).toEqual([0, 1])
    expect(await run(liveLeases(directory))).toBe(2)
    await Promise.all([run(releaseLease(a)), run(releaseLease(b))])
  })

  test("clears the lease of a holder that died, by process id and by heartbeat", async () => {
    await mkdir(directory, { recursive: true })
    const dead = join(directory, "heavy-0.lease")
    // The id of a process that has exited: spawn one and wait for it.
    const child = Bun.spawn([process.execPath, "-e", ""])
    await child.exited
    await writeFile(dead, `${child.pid}\n`)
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
