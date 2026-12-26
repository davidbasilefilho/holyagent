import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { getPriority, tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { cliBundle } from "./run-cli.ts"

const BUNDLE = await cliBundle()

let base: string
let leases: string
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "holyagent-lease-cli-"))
  leases = join(base, `holyagent-lease-${process.getuid?.() ?? process.env.USERNAME ?? "user"}`)
})
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

const lease = (
  argv: ReadonlyArray<string>,
  surface: "host" | "agent" = "host",
  extra: Record<string, string> = {},
) =>
  Effect.runPromise(
    run(
      ["lease", "run", ...argv],
      {
        cwd: base,
        env: { HOME: base, TMPDIR: base, TEMP: base, TMP: base, ...extra },
        stdin: Effect.fail(new StdinMissing({ reason: "none" })),
      },
      surface,
    ),
  )
const bun = (script: string) => ["--", process.execPath, "-e", script]
const agent = async (
  argv: ReadonlyArray<string>,
): Promise<{ code: number; stdout?: string; stderr?: string; exitCode?: number }> => {
  const result = await lease(argv, "agent")
  return {
    code: result.code,
    ...(decode(result.stdout) as { stdout?: string; stderr?: string; exitCode?: number }),
  }
}

describe("lease run", () => {
  test("passes the command's exit code through and leaves no lease behind", async () => {
    expect((await lease(bun("process.exit(0)"))).code).toBe(0)
    expect((await lease(bun("process.exit(7)"))).code).toBe(7)
    expect(await readdir(leases)).toEqual([])
  })

  test("holds the lease while the command runs, in the OS temp folder only", async () => {
    const result = await agent(
      bun(`console.log(require("node:fs").readdirSync(${JSON.stringify(leases)}).join(","))`),
    )
    expect(result).toMatchObject({ code: 0, exitCode: 0, stdout: "heavy-0.lease\n" })
    expect(await readdir(base)).toEqual([expect.stringContaining("holyagent-lease-")])
  })

  test("returns the command's output and exit code on the agent CLI", async () => {
    const result = await agent(bun('console.log("out"); console.error("err"); process.exit(3)'))
    expect(result).toMatchObject({ code: 3, exitCode: 3, stdout: "out\n", stderr: "err\n" })
  })

  test("a command that cannot start exits 127", async () => {
    expect((await lease(["--", join(base, "no-such-program")])).code).toBe(127)
    const result = await agent(["--", join(base, "no-such-program")])
    expect(result).toMatchObject({ code: 127 })
    expect(await readdir(leases)).toEqual([])
  })

  test("waits for a free slot, says why, and runs when it frees", async () => {
    await mkdir(leases, { recursive: true })
    // Hold every slot any machine can derive, as a live process would.
    const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
    await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
    const started = Date.now()
    const waiting = agent(bun('console.log("ran")'))
    await Bun.sleep(300)
    await Promise.all(held.map((file) => rm(file)))
    const result = await waiting
    expect(result).toMatchObject({ code: 0, stdout: "ran\n" })
    expect(String(result.stdout)).not.toContain("waiting")
    expect(Date.now() - started).toBeGreaterThanOrEqual(250)
  })

  test("says why it waits on stderr of the agent result", async () => {
    await mkdir(leases, { recursive: true })
    const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
    await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
    const waiting = lease(["--", process.execPath, "-e", ""], "agent")
    await Bun.sleep(200)
    await Promise.all(held.map((file) => rm(file)))
    const result = decode((await waiting).stdout) as { stderr: string }
    expect(result.stderr).toContain("waiting for a heavy-check slot")
  })

  test("tells the command the path of the lease it runs under", async () => {
    const result = await agent(bun("console.log(process.env.HOLYAGENT_LEASE_HELD)"))
    expect(result).toMatchObject({ code: 0, stdout: `${join(leases, "heavy-0.lease")}\n` })
  })

  test("runs inside an outer lease at once instead of waiting for a second slot", async () => {
    await mkdir(leases, { recursive: true })
    // Every slot held, as an outer `lease run` on a one-slot machine holds the only one.
    const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
    await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
    const started = Date.now()
    const result = decode(
      (
        await lease(bun('console.log("ran")'), "agent", {
          HOLYAGENT_LEASE_HELD: held[0] ?? "",
        })
      ).stdout,
    ) as { stdout: string; stderr: string; exitCode: number }
    expect(result).toMatchObject({ exitCode: 0, stdout: "ran\n" })
    expect(result.stderr).not.toContain("waiting")
    expect(Date.now() - started).toBeLessThan(5000)
    expect((await readdir(leases)).length).toBe(64)
  })

  test("a variable left by a lease that is gone or dead is not an outer lease: it takes a slot of its own", async () => {
    await mkdir(leases, { recursive: true })
    const dead = join(leases, "heavy-5.lease")
    // A holder that has ended: a process id no live process has.
    await writeFile(dead, "2147483646\n")
    // A live holder's file, but outside the lease folder: the name alone does not make it a lease.
    await writeFile(join(base, "heavy-0.lease"), `${process.pid}\n`)
    for (const stale of [
      join(leases, "heavy-3.lease"), // released: the file is gone
      dead, // its holder died
      join(base, "notes.txt"), // not a lease at all
      join(base, "heavy-0.lease"), // named like one, outside the lease folder
      "x",
    ]) {
      const stalled = decode(
        (
          await lease(bun("console.log(process.env.HOLYAGENT_LEASE_HELD)"), "agent", {
            HOLYAGENT_LEASE_HELD: stale,
          })
        ).stdout,
      ) as { stdout: string }
      // The command got a lease of its own, not the stale value it was handed.
      expect({ stale, held: stalled.stdout }).toEqual({
        stale,
        held: `${join(leases, "heavy-0.lease")}\n`,
      })
    }
  })

  test("a variable left behind queues for a slot when every slot is held, instead of skipping the wait", async () => {
    await mkdir(leases, { recursive: true })
    const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
    await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
    // The path it names is a lease file, but of no live holder once its process id is replaced.
    const left = join(leases, "heavy-70.lease")
    await writeFile(left, "2147483646\n")
    const waiting = lease(bun('console.log("ran")'), "agent", { HOLYAGENT_LEASE_HELD: left })
    await Bun.sleep(300)
    await Promise.all(held.map((file) => rm(file)))
    const result = decode((await waiting).stdout) as { stdout: string; stderr: string }
    expect(result.stderr).toContain("waiting for a heavy-check slot")
    expect(result.stdout).toBe("ran\n")
  })

  test("tells others what runs, and runs it below the priority of the user's own programs", async () => {
    const script = [
      'const { getPriority } = require("node:os")',
      "await Bun.sleep(50)",
      `const status = Bun.spawnSync([process.execPath, ${JSON.stringify(BUNDLE)}, "lease", "status"])`,
      "console.log(getPriority(), status.stdout.toString())",
    ].join(";")
    const own = getPriority()
    const usual = String((await agent(bun(script))).stdout)
    expect(Number.parseInt(usual, 10)).toBe(Math.max(own, 10))
    expect(usual).toContain("getPriority")
    expect(usual).toContain(base)
    const urgent = String((await agent(["--first", ...bun(script)])).stdout)
    expect(Number.parseInt(urgent, 10)).toBe(own)
  })

  test("needs a command, and documents itself", async () => {
    const missing = await lease([])
    expect(missing.code).toBe(2)
    expect(missing.stderr).toContain("lease run needs a command")
    const help = await Effect.runPromise(
      run(["lease", "run", "--help"], {
        cwd: base,
        env: { HOME: base },
        stdin: Effect.fail(new StdinMissing({ reason: "none" })),
      }),
    )
    expect(help.stdout).toContain("lease run [--first] <command>")
    expect(help.stdout).toContain("exit code")
  })
})

describe("lease run when a signal ends it", () => {
  /**
   * Whether the process still runs. A signal-0 probe also succeeds on a zombie, a process that has
   * ended but that no parent has reaped yet; an orphaned grandchild waits for its new parent to
   * reap it, which can take seconds on a loaded runner, so on Linux the state in /proc counts a
   * zombie as ended.
   */
  const alive = (pid: number) => {
    try {
      process.kill(pid, 0)
    } catch {
      return false
    }
    if (process.platform !== "linux") return true
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8")
      return stat.slice(stat.lastIndexOf(")") + 2, stat.lastIndexOf(")") + 3) !== "Z"
    } catch {
      return false
    }
  }

  const grandchildren: Array<number> = []
  // A failing test must not leave its sleeping grandchild behind.
  afterEach(() => {
    for (const pid of grandchildren.splice(0)) {
      try {
        process.kill(pid, "SIGKILL")
      } catch {
        // Already stopped.
      }
    }
  })

  /** Starts the CLI as a process that runs `command` under a lease of its own. */
  const spawnCli = (command: ReadonlyArray<string>) =>
    Bun.spawn([process.execPath, BUNDLE, "lease", "run", "--", ...command], {
      cwd: base,
      // The suite itself runs under `lease run` (mise's test task), so the inherited marker of the
      // outer lease is dropped: this process must take a lease of its own.
      env: {
        ...process.env,
        HOLYAGENT_LEASE_HELD: "",
        HOME: base,
        TMPDIR: base,
        TEMP: base,
        TMP: base,
      },
      stdout: "ignore",
      stderr: "ignore",
    })

  /** Runs the CLI as a process whose command starts a grandchild, and waits until it runs. */
  const started = async () => {
    const pidFile = join(base, "grandchild.pid")
    const cli = spawnCli(["sh", "-c", `sleep 300 & echo $! > ${JSON.stringify(pidFile)}; wait`])
    for (let waited = 0; waited < 200; waited++) {
      if ((await readdir(base)).includes("grandchild.pid") && (await readFile(pidFile, "utf8")))
        break
      await Bun.sleep(50)
    }
    const grandchild = Number.parseInt(await readFile(pidFile, "utf8"), 10)
    grandchildren.push(grandchild)
    return { cli, grandchild, lease: join(leases, "heavy-0.lease") }
  }

  test("SIGTERM stops the command's whole process group, releases the lease and exits 143", async () => {
    const { cli, grandchild, lease } = await started()
    expect(alive(grandchild)).toBe(true)
    expect(await readFile(lease, "utf8")).toStartWith(`${cli.pid}\n`)
    cli.kill("SIGTERM")
    expect(await cli.exited).toBe(143)
    expect(await readdir(leases)).toEqual([])
    for (let waited = 0; waited < 40 && alive(grandchild); waited++) await Bun.sleep(50)
    expect(alive(grandchild)).toBe(false)
  })

  test("SIGTERM that arrives the moment the lease exists still releases it and exits 143", async () => {
    const cli = spawnCli(["sleep", "3"])
    const lease = join(leases, "heavy-0.lease")
    // Spin, not sleep: the signal must come before the process gets from taking the lease to
    // starting the command, a gap a poll every few milliseconds would almost always miss.
    for (const limit = Date.now() + 10_000; !existsSync(lease) && Date.now() < limit;) {
      // Waiting for the lease file.
    }
    cli.kill("SIGTERM")
    expect(await cli.exited).toBe(143)
    expect(await readdir(leases)).toEqual([])
  })

  test("still exits with the signal's code when the lease file is already gone", async () => {
    const { cli, grandchild, lease } = await started()
    await rm(lease)
    cli.kill("SIGINT")
    expect(await cli.exited).toBe(130)
    for (let waited = 0; waited < 40 && alive(grandchild); waited++) await Bun.sleep(50)
    expect(alive(grandchild)).toBe(false)
  })

  test("leaves a lease another process took over alone", async () => {
    const { cli, grandchild, lease } = await started()
    await writeFile(lease, "1\n")
    cli.kill("SIGHUP")
    expect(await cli.exited).toBe(129)
    expect(await readFile(lease, "utf8")).toBe("1\n")
    for (let waited = 0; waited < 40 && alive(grandchild); waited++) await Bun.sleep(50)
    expect(alive(grandchild)).toBe(false)
  })
})
