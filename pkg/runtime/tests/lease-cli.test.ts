import { afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { existsSync, readFileSync } from "node:fs"
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { getPriority, tmpdir, totalmem } from "node:os"
import { join } from "node:path"

import { heavyMemory } from "@holyagent/core/domain/budget.ts"

import { bloodProgram } from "../../../scripts/blood-program.ts"
import { cliBundle } from "./run-cli.ts"

const BUNDLE = await cliBundle("agent")
let program: string
beforeAll(async () => {
  program = await bloodProgram()
}, 300_000)

let base: string
let leases: string
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "holyagent-lease-cli-"))
  leases = join(base, `holyagent-lease-${process.getuid?.() ?? process.env.USERNAME ?? "user"}`)
})
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

// The program in Blood has nobody to hand a call over to here, so it has to answer all of them.
describe.each(["JavaScript", "Blood"])("in %s", (side) => {
  let entry: ReadonlyArray<string>
  beforeEach(() => {
    entry = side === "Blood" ? [program, "cli", base, "false", "--"] : [process.execPath, BUNDLE]
  })

  const lease = async (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) => {
    const cli = Bun.spawn([...entry, "lease", "run", ...argv], {
      cwd: base,
      env: {
        HOME: base,
        HOLYAGENT_TELEMETRY: "off",
        TMPDIR: base,
        TEMP: base,
        TMP: base,
        ...extra,
      },
      stdout: "pipe",
      stderr: "pipe",
    })
    const [stdout, stderr, code] = await Promise.all([
      new Response(cli.stdout).text(),
      new Response(cli.stderr).text(),
      cli.exited,
    ])
    return { code, stdout, stderr }
  }
  const bun = (script: string) => ["--", process.execPath, "-e", script]

  describe("lease run", () => {
    test("passes the command's exit code through and leaves no lease behind", async () => {
      expect((await lease(bun("process.exit(0)"))).code).toBe(0)
      expect((await lease(bun("process.exit(7)"))).code).toBe(7)
      expect(await readdir(leases)).toEqual([])
    })

    test("passes the command's output on as it comes, unchanged", async () => {
      const cli = Bun.spawn(
        [...entry, "lease", "run", ...bun('console.log("a\\tb"); setTimeout(() => {}, 60_000)')],
        {
          cwd: base,
          env: { HOME: base, HOLYAGENT_TELEMETRY: "off", TMPDIR: base, TEMP: base, TMP: base },
          stdout: "pipe",
        },
      )
      const { value } = await cli.stdout.getReader().read()
      expect(new TextDecoder().decode(value)).toBe("a\tb\n")
      cli.kill("SIGTERM")
      await cli.exited
    })

    test("holds the lease while the command runs, in the OS temp folder only", async () => {
      const result = await lease(
        bun(`console.log(require("node:fs").readdirSync(${JSON.stringify(leases)}).join(","))`),
      )
      expect(result).toMatchObject({ code: 0, stdout: "heavy-0.lease\n" })
      // The hidden folders are the home of this test.
      const written = (await readdir(base)).filter((name) => !name.startsWith("."))
      expect(written).toEqual([expect.stringContaining("holyagent-lease-")])
    })

    const runtime = process.env.XDG_RUNTIME_DIR ?? ""
    const userSystemd =
      existsSync(join(runtime, "systemd/private")) &&
      /\/user@\d+\.service\//.test(readFileSync("/proc/self/cgroup", "utf8"))
    test.skipIf(!userSystemd)(
      "a command that runs away meets a ceiling of its own and one it shares",
      async () => {
        const group = "/sys/fs/cgroup$(cut -d: -f3 /proc/self/cgroup)"
        const limits = async (...flags: ReadonlyArray<string>) => {
          const files = ["pids.max", "memory.max", "memory.swap.max", "../memory.max"].map(
            (name) => `${group}/${name}`,
          )
          const { code, stdout } = await lease(
            [...flags, "--", "sh", "-c", `cat ${files.join(" ")}; exit 7`],
            { PATH: process.env.PATH ?? "", XDG_RUNTIME_DIR: runtime },
          )
          expect(code).toBe(7)
          return stdout.trim().split("\n").map(Number)
        }
        const [processes, memory = 0, swap = 0, together] = await limits()
        expect(processes).toBe(4096)
        expect(memory).toBeGreaterThanOrEqual(2 * 1024 ** 3)
        expect(swap).toBeGreaterThan(0)
        // The kernel keeps limits in whole pages.
        expect(together).toBe(Math.floor(heavyMemory(totalmem()) / 4096) * 4096)
        const [, , measuring] = await limits("--measure")
        expect(measuring).toBe(0)
      },
    )

    test.skipIf(!userSystemd)("the ceiling leaves the words of the command alone", async () => {
      const { stdout } = await lease(
        ["--", "sh", "-c", 'test "$$" = "$(($$))" && echo "$0 $1"', "$HOME", "$$"],
        { PATH: process.env.PATH ?? "", XDG_RUNTIME_DIR: runtime },
      )
      expect(stdout).toBe("$HOME $$\n")
    })

    test("waits for a free slot, says why, and runs when it frees", async () => {
      await mkdir(leases, { recursive: true })
      // Hold every slot any machine can derive, as a live process would.
      const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
      await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
      const started = Date.now()
      const waiting = lease(bun('console.log("ran")'))
      await Bun.sleep(1_000)
      await Promise.all(held.map((file) => rm(file)))
      const result = await waiting
      expect(result).toMatchObject({ code: 0, stdout: "ran\n" })
      expect(result.stderr).toContain("waiting for a heavy-check slot")
      expect(Date.now() - started).toBeGreaterThanOrEqual(900)
    })

    test("runs inside an outer lease at once instead of waiting for a second slot", async () => {
      await mkdir(leases, { recursive: true })
      // Every slot held, as an outer `lease run` on a one-slot machine holds the only one.
      const held = Array.from({ length: 64 }, (_, slot) => join(leases, `heavy-${slot}.lease`))
      await Promise.all(held.map((file) => writeFile(file, `${process.pid}\n`)))
      const started = Date.now()
      const result = await lease(bun('console.log("ran")'), { HOLYAGENT_LEASE_HELD: held[0] ?? "" })
      expect(result).toMatchObject({ code: 0, stdout: "ran\n" })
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
        const stalled = await lease(bun("console.log(process.env.HOLYAGENT_LEASE_HELD)"), {
          HOLYAGENT_LEASE_HELD: stale,
        })
        // The command got a lease of its own, not the stale value it was handed.
        expect({ stale, held: stalled.stdout }).toEqual({
          stale,
          held: `${join(leases, "heavy-0.lease")}\n`,
        })
      }
    })

    test("tells others what runs, and runs it below the priority of the user's own programs", async () => {
      const script = [
        'const { getPriority } = require("node:os")',
        "await Bun.sleep(50)",
        `const status = Bun.spawnSync(${JSON.stringify([...entry, "lease", "status"])})`,
        "console.log(getPriority(), status.stdout.toString())",
      ].join(";")
      const own = getPriority()
      const usual = (await lease(bun(script))).stdout
      expect(Number.parseInt(usual, 10)).toBe(Math.max(own, 10))
      expect(usual).toContain("getPriority")
      expect(usual).toContain(base)
      const urgent = (await lease(["--first", ...bun(script)])).stdout
      expect(Number.parseInt(urgent, 10)).toBe(own)
    })
  })

  test("lease order moves the named jobs to the head of the line", async () => {
    const run = async (folder: string, ...argv: ReadonlyArray<string>) => {
      const cwd = join(base, folder)
      await mkdir(cwd, { recursive: true })
      const cli = Bun.spawn([...entry, "lease", ...argv], {
        cwd,
        env: { HOME: base, HOLYAGENT_TELEMETRY: "off", TMPDIR: base, TEMP: base, TMP: base },
        stdout: "pipe",
        stderr: "pipe",
      })
      const [stdout, code] = await Promise.all([new Response(cli.stdout).text(), cli.exited])
      expect({ code, stdout }).toMatchObject({ code: 0 })
      return stdout
    }
    const inLine = (text: string) =>
      [...text.matchAll(/(first|second|third)\b/g)].map(([name]) => name)
    for (const folder of ["first", "second", "third"]) {
      await run(folder, "reserve")
      // Two turns of one millisecond would stand in the order of their ids.
      await Bun.sleep(5)
    }
    const status = await run(".", "status")
    expect(inLine(status)).toEqual(["first", "second", "third"])
    // An id that reads as a number is quoted in the output.
    const [, second = "", third = ""] = [...status.matchAll(/^ {2}"?([0-9a-f]{8})"?,/gm)].map(
      ([, id]) => id,
    )
    expect(
      inLine(await run(".", "order", third, second, "--said", "the last one goes ahead")),
    ).toEqual(["third", "second", "first"])
  })

  test("the work of the project the person wrote to last goes ahead, in any of its work trees", async () => {
    const [mine, other] = [join(base, "mine"), join(base, "other")]
    const env = {
      PATH: process.env.PATH ?? "",
      HOME: base,
      HOLYAGENT_TELEMETRY: "off",
      TMPDIR: base,
      TEMP: base,
      TMP: base,
    }
    const run = async (cwd: string, argv: ReadonlyArray<string>, input = "") => {
      const child = Bun.spawn([...argv], { cwd, env, stdin: new Blob([input]), stdout: "pipe" })
      const [stdout, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
      expect(code).toBe(0)
      return stdout
    }
    for (const folder of [mine, other]) {
      await mkdir(folder, { recursive: true })
      await run(folder, ["git", "init", "--quiet"])
    }
    const identity = ["-c", "user.name=a", "-c", "user.email=a@example.com"]
    await run(mine, ["git", ...identity, "commit", "--quiet", "--allow-empty", "-m", "a"])
    await run(mine, ["git", "worktree", "add", "--quiet", "../mine-tree"])
    await run(other, [...entry, "lease", "reserve"])
    await Bun.sleep(5)
    await run(join(base, "mine-tree"), [...entry, "lease", "reserve"])
    const says = async (cwd: string, prompt: string) =>
      run(
        cwd,
        [process.execPath, await cliBundle(), "hook", "root-rules"],
        JSON.stringify({
          hook_event_name: "UserPromptSubmit",
          session_id: crypto.randomUUID(),
          cwd,
          prompt,
        }),
      )
    const line = async () =>
      [...(await run(base, [...entry, "lease", "status"])).matchAll(/(mine-tree|other)\b/g)].map(
        ([name]) => name,
      )
    expect(await line()).toEqual(["other", "mine-tree"])
    await says(mine, "and now the button")
    expect(await line()).toEqual(["mine-tree", "other"])
    await says(other, "<task-notification>done</task-notification>")
    expect(await line()).toEqual(["mine-tree", "other"])
  })

  describe("lease run when a signal ends it", () => {
    /**
     * Whether the process still runs. A signal-0 probe also succeeds on a zombie, a process that
     * has ended but that no parent has reaped yet; an orphaned grandchild waits for its new parent
     * to reap it, which can take seconds on a loaded runner, so on Linux the state in /proc counts
     * a zombie as ended.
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
      Bun.spawn([...entry, "lease", "run", "--", ...command], {
        cwd: base,
        // The suite itself runs under `lease run` (mise's test task), so the inherited marker of the
        // outer lease is dropped: this process must take a lease of its own.
        env: {
          ...process.env,
          HOLYAGENT_LEASE_HELD: "",
          HOME: base,
          HOLYAGENT_TELEMETRY: "off",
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
})
