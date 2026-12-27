import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { councilDecided } from "@holyagent/core/setup/council.ts"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import { completeSetup, scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-council-setup-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, "bin"), { recursive: true })
})
afterEach(() => remove())

const configFile = () => join(home, ".holyagent", "config.json")
const readJson = async () =>
  JSON.parse(await readFile(configFile(), "utf8")) as Record<string, unknown>

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, ".claude"),
  PATH: [join(home, "bin"), dirname(process.execPath)].join(delimiter),
  TERM: "xterm",
  ...extra,
})

/** A login command that exits with `code` and logs each call to `calls.log` in the home. */
const stub = async (name: string, code: number) => {
  const file = join(home, "bin", name)
  await writeFile(
    file,
    `#!/bin/sh\nprintf '%s %s\\n' "${name}" "$*" >> '${join(home, "calls.log")}'\nexit ${code}\n`,
  )
  await chmod(file, 0o755)
}
const calls = async () =>
  existsSync(join(home, "calls.log"))
    ? (await readFile(join(home, "calls.log"), "utf8")).trim().split("\n")
    : []

/** Saves the user's answers as setup would have, on top of a home that is otherwise set up. */
const answered = async (council: unknown) => {
  await completeSetup(home)
  await writeFile(
    configFile(),
    JSON.stringify({ telemetry: { enable: true }, releaseChannel: "latest", council }),
  )
}

const status = async (extra: Record<string, string> = {}) => {
  const result = await Effect.runPromise(
    run(
      ["setup", "status"],
      { cwd: home, env: environment(extra), stdin: Effect.succeed("") },
      "agent",
    ),
  )
  expect(result.code, result.stdout + result.stderr).toBe(0)
  return result.stdout
}

const setup = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      ["setup", "claude", "--cloud", "--non-interactive", "--skip-ctx7", ...argv],
      {
        cwd: home,
        env: environment(extra),
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("setup must not read stdin"),
        setupTui: () => Effect.die("setup must not open the TUI"),
      },
      "public",
    ),
  )

describe.skipIf(process.platform === "win32")("setup status and the council question", () => {
  test("asks once a member could take part, with the flags that record each answer", async () => {
    await completeSetup(home)
    await stub("codex", 0)
    await stub("pi", 1)
    const text = await status()
    expect(text).toContain("open[1]: council")
    expect(text).toContain("--council false")
    expect(text).toContain("--council true")
    expect(text).toContain("--council-members codex")
    // Pi is installed but not logged in, so it is named as not offered rather than asked about.
    expect(text).toContain("not offered, Pi:")
    expect(text).not.toContain("--council-members pi")
    expect(text).toContain("no repository can turn it on")
  })

  test("does not ask again after either answer, and runs no login check for a council that is off", async () => {
    await stub("codex", 0)
    for (const council of [
      { enable: false },
      { enable: true, members: [{ integration: "codex" }] },
    ]) {
      await answered(council)
      const text = await status()
      expect(text).toContain("open: []")
      expect(text).not.toContain("--council true")
    }
    await answered({ enable: false, members: [{ integration: "codex" }] })
    const before = (await calls()).length
    await status()
    expect((await calls()).length).toBe(before)
  })

  test("a project's answer is not an answer: the question is still asked", async () => {
    await completeSetup(home)
    await stub("codex", 0)
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { enable: true }, releaseChannel: "latest" }),
    )
    await mkdir(join(home, "project", ".holyagent"), { recursive: true })
    await writeFile(
      join(home, "project", ".holyagent", "config.json"),
      JSON.stringify({ council: { enable: false } }),
    )
    expect(await Effect.runPromise(councilDecided(environment()))).toBe(false)
    expect(await status()).toContain("open[1]: council")
  })
})

describe("setup --council and --council-members", () => {
  test("save the answers in the user's config, and say each was saved", async () => {
    const result = await setup(["--council", "true", "--council-members", "codex,pi:review+opine"])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("+ council.enable: saved true")
    expect(result.stdout).toContain("+ council.members: saved")
    expect(await readJson()).toMatchObject({
      council: {
        enable: true,
        members: [{ integration: "codex" }, { integration: "pi", roles: ["review", "opine"] }],
      },
    })
    expect(await Effect.runPromise(councilDecided(environment()))).toBe(true)
    const again = await setup(["--council", "true"])
    expect(again.stdout).toContain("= council.enable: already true")
  })
})

describe.skipIf(process.platform === "win32")("holyagent doctor with the council", () => {
  const doctor = async () => {
    const result = await Effect.runPromise(
      run(
        ["doctor"],
        {
          cwd: home,
          env: environment({ HOLYAGENT_HOME: home }),
          terminal: { stdin: true, stdout: true },
          stdin: Effect.die("doctor must not read stdin"),
        },
        "public",
      ),
    )
    return result.stdout.split("\n").filter((line) => line.includes("council"))
  }

  test("prints a line for each configured member only while the council is on, a skipped one as ~ and not as a failure", async () => {
    await completeSetup(home)
    await stub("codex", 0)
    await stub("pi", 1)
    expect((await doctor()).filter((line) => line.includes("council "))).toEqual([])
    await writeFile(
      configFile(),
      JSON.stringify({
        telemetry: { enable: true },
        releaseChannel: "latest",
        council: { enable: true, members: [{ integration: "codex" }, { integration: "pi" }] },
      }),
    )
    const lines = (await doctor()).filter((line) => line.includes("council "))
    expect(lines).toHaveLength(2)
    expect(lines[0]).toMatch(/^ok\s+council codex: can take part as delegate, review, opine/)
    expect(lines[1]).toMatch(/^~\s*council pi: skipped, not logged in/)
  })
})
