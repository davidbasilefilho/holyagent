import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readdir, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { Effect } from "effect"

import { Context7ProbeTransport } from "../../core/src/setup/ctx7-anonymous.ts"
import { run } from "../src/cli/program.ts"
import { setupGaps } from "../src/setup/gaps.ts"
import { installPrograms, scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-channel-")
  home = made.directory
  remove = made.remove
})
afterEach(() => remove())

const configFile = () => join(home, ".holyagent", "config.json")
const recordFile = () => join(home, ".holyagent", "cloud-setup.json")
const readJson = async (file: string) => (await Bun.file(file).json()) as Record<string, unknown>

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  PATH: dirname(process.execPath),
  TERM: "xterm",
  ...extra,
})

/** The public Context7 service with its monthly allowance spent: the ctx7 step fails. */
const QUOTA_SPENT = Context7ProbeTransport.of({
  run: ({ args }) =>
    Effect.succeed(
      args[0] === "--version"
        ? { exitCode: 0, stdout: "0.13.3", stderr: "" }
        : {
            exitCode: 1,
            stdout: "",
            stderr: "✖ Monthly quota exceeded. Create a free API key at https://context7.com",
          },
    ),
})

interface Options {
  readonly env?: Record<string, string>
  readonly installedPackageRoot?: string
  readonly probe?: typeof QUOTA_SPENT
}

/** The public entry with a terminal attached and no way to read an answer: any prompt dies. */
const publicCli = (argv: ReadonlyArray<string>, options: Options = {}) => {
  const program = run(
    argv,
    {
      cwd: home,
      env: environment(options.env),
      terminal: { stdin: true, stdout: true },
      stdin: Effect.die("setup must not read stdin"),
      setupTui: () => Effect.die("setup must not open the TUI"),
      ...(options.installedPackageRoot === undefined
        ? {}
        : { installedPackageRoot: options.installedPackageRoot }),
    },
    "public",
  )
  return Effect.runPromise(
    options.probe === undefined
      ? program
      : program.pipe(Effect.provideService(Context7ProbeTransport, options.probe)),
  )
}

const CLOUD = ["setup", "claude", "--cloud", "--non-interactive", "--skip-ctx7"] as const

describe("--channel", () => {
  test("saves latest, next, dev or an exact version as releaseChannel, and says what each runs", async () => {
    for (const channel of ["latest", "next", "dev", "0.5.0", "0.5.1-dev.20261212.ab12cd3"]) {
      const result = await publicCli([...CLOUD, "--channel", channel])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect((await readJson(configFile()))["releaseChannel"]).toBe(channel)
      const line = result.stdout.split("\n").find((text) => text.startsWith("+ channel:"))
      expect(line).toContain(`saved ${channel}`)
      expect(line).toContain(
        ["latest", "next", "dev"].includes(channel)
          ? `holyagent@${channel} is then`
          : "never changes",
      )
    }
  })

  test("is a usage error that writes nothing when the value is no channel", async () => {
    for (const bad of ["beta", "^0.5.0", "0.5", "v0.5.0", "0.5.0;id", "$(id)", ""]) {
      const result = await publicCli([...CLOUD, "--channel", bad])
      expect({ bad, code: result.code }).toEqual({ bad, code: 2 })
      expect(result.stderr).toContain("a release channel is latest, next, dev or an exact version")
      expect(existsSync(configFile())).toBe(false)
      expect(existsSync(recordFile())).toBe(false)
    }
  })

  test("a dry run says what it would save and writes nothing, and a second run finds it saved", async () => {
    const dry = await publicCli([...CLOUD, "--dry-run", "--channel", "dev"])
    expect(dry.code, dry.stdout + dry.stderr).toBe(0)
    expect(dry.stdout).toContain("~ channel: would save dev")
    expect(existsSync(configFile())).toBe(false)
    expect(existsSync(recordFile())).toBe(false)
    await publicCli([...CLOUD, "--channel", "dev"])
    const again = await publicCli([...CLOUD, "--channel", "dev"])
    expect(again.stdout).toContain("= channel: dev is already saved")
  })
})

describe("a run that gives no channel", () => {
  const bunx = (selector: string) => ({
    installedPackageRoot: join(home, `bunx-1-holyagent@${selector}`, "node_modules", "holyagent"),
    env: { npm_command: "exec", npm_execpath: "/usr/bin/bunx" },
  })

  test("started as bunx holyagent@dev or @latest, it names that release but saves nothing, so the person is still asked", async () => {
    for (const selector of ["dev", "latest"]) {
      const result = await publicCli(CLOUD, bunx(selector))
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(result.stdout).toContain(
        `~ channel: not chosen yet (this run was started as holyagent@${selector}, which is not saved); the cloud setup line runs latest.`,
      )
      expect(result.stdout).not.toContain("+ channel:")
      expect(existsSync(configFile())).toBe(false)
      expect((await readJson(recordFile()))["channel"]).toBeNull()
      // The next session's SessionStart line is the cue that asks: no answer is on record.
      expect(
        (await Effect.runPromise(setupGaps(environment({ CLAUDE_CODE_REMOTE: "true" })))).questions,
      ).toContain("release channel")
    }
  })

  test("a config that cannot be written never fails a run for a release it only detected, and a given answer still fails", async () => {
    await mkdir(dirname(configFile()), { recursive: true })
    await writeFile(configFile(), JSON.stringify({ unknownKey: true }))
    for (const selector of ["dev", "latest"]) {
      const result = await publicCli(
        ["setup", "claude", "--non-interactive", "--skip-ctx7"],
        bunx(selector),
      )
      expect({ selector, code: result.code, text: result.stdout + result.stderr }).toEqual({
        selector,
        code: 0,
        text: expect.not.stringContaining("! channel"),
      })
    }
    const given = await publicCli([
      "setup",
      "claude",
      "--non-interactive",
      "--skip-ctx7",
      "--channel",
      "dev",
    ])
    expect(given.code).toBe(1)
    expect(given.stdout).toContain("! channel: could not save dev")
  })

  test("a saved channel is not replaced by the one the run was started as, and is not mentioned", async () => {
    await publicCli([...CLOUD, "--channel", "0.5.0"])
    const result = await publicCli(CLOUD, bunx("dev"))
    expect(result.stdout).not.toContain("channel:")
    expect((await readJson(configFile()))["releaseChannel"]).toBe("0.5.0")
  })
})

describe("the record of a cloud setup run", () => {
  test("a failed step is recorded with its ! line, the run still exits 0, and the next clean run replaces it", async () => {
    await installPrograms(home)
    const failedRun = await publicCli(
      ["setup", "claude", "--cloud", "--non-interactive", "--channel", "dev"],
      { probe: QUOTA_SPENT },
    )
    expect(failedRun.code, failedRun.stdout + failedRun.stderr).toBe(0)
    const record = (await readJson(recordFile())) as { failed: ReadonlyArray<string> }
    expect(record.failed).toEqual([
      expect.stringContaining("! ctx7: anonymous ctx7 library lookup failed"),
    ])
    expect(record.failed.every((line) => line.length <= 200)).toBe(true)
    await publicCli([...CLOUD, "--channel", "dev"])
    expect((await readJson(recordFile()))["failed"]).toEqual([])
  })

  test("a run from inside a session never replaces the record of the environment's script", async () => {
    await installPrograms(home)
    await publicCli(["setup", "claude", "--cloud", "--non-interactive", "--channel", "dev"], {
      probe: QUOTA_SPENT,
    })
    const failed = await readJson(recordFile())
    const inSession = await publicCli([...CLOUD, "--channel", "dev"], {
      env: { CLAUDECODE: "1", CLAUDE_CODE_REMOTE: "true" },
    })
    expect(inSession.code, inSession.stdout + inSession.stderr).toBe(0)
    expect(await readJson(recordFile())).toEqual(failed)
  })

  test("a dry run, an undo and a run outside the cloud leave no record", async () => {
    await publicCli([...CLOUD, "--dry-run"])
    await publicCli(["setup", "claude", "--non-interactive", "--skip-ctx7"])
    await publicCli(["setup", "claude", "--undo", "--non-interactive", "--cloud"])
    expect(existsSync(recordFile())).toBe(false)
  })

  test("a record that cannot be written never fails the run and leaves no temporary file behind", async () => {
    await mkdir(recordFile(), { recursive: true })
    const result = await publicCli(CLOUD)
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(await readdir(dirname(recordFile()))).toEqual(["cloud-setup.json"])
  })
})

describe("what the file of the user config keeps", () => {
  test("a channel written by hand that is no channel reads as not chosen", async () => {
    await mkdir(dirname(configFile()), { recursive: true })
    await writeFile(configFile(), JSON.stringify({ releaseChannel: "^0.5.0" }))
    const result = await publicCli(CLOUD)
    expect(result.stdout).toContain("~ channel: not chosen yet")
  })
})
