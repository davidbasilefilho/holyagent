import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

let base: string
let leases: string
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "holyagent-lease-cli-"))
  leases = join(base, `holyagent-lease-${process.getuid?.() ?? process.env.USERNAME ?? "user"}`)
})
afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

const lease = (argv: ReadonlyArray<string>, surface: "host" | "agent" = "host") =>
  Effect.runPromise(
    run(
      ["lease", "run", ...argv],
      {
        cwd: base,
        env: { HOME: base, TMPDIR: base, TEMP: base, TMP: base },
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
    expect(help.stdout).toContain("lease run <command>")
    expect(help.stdout).toContain("exit code")
  })
})
