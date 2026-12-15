import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { mkdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import launcher from "../src/telemetry/launcher.txt" with { type: "text" }
import { scratch } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-launcher-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, ".holyagent", "telemetry"), { recursive: true })
})
afterEach(() => remove())

const folder = () => join(home, ".holyagent", "telemetry")
const sync = () => join(folder(), "sync.ts")
const log = () => join(home, "launches.jsonl")

/** The CLI an installed copy stands for: it records how it was started and ends. */
const CLI = `import { appendFileSync } from "node:fs"
appendFileSync(process.env.LAUNCH_LOG, JSON.stringify({ script: import.meta.path, args: process.argv.slice(2), cwd: process.cwd() }) + "\\n")
`

/** Installs a copy of the CLI at `scripts/holyagent-cli.js` below `root`. */
const cliAt = async (root: string) => {
  await mkdir(join(root, "scripts"), { recursive: true })
  await writeFile(join(root, "scripts", "holyagent-cli.js"), CLI)
  return join(root, "scripts", "holyagent-cli.js")
}

/** A version of the plugin in Claude Code's plugin cache. */
const claude = (version: string, config = join(home, ".claude")) =>
  cliAt(join(config, "plugins", "cache", "holyagent", "holyagent", version))

/** The npm package of Pi (`pi`) or of `bun add -g` (`bun`), whose folder holds its own version. */
const npm = async (where: "pi" | "bun", version: string) => {
  const root =
    where === "pi"
      ? join(home, ".pi", "agent", "npm", "node_modules", "holyagent")
      : join(home, ".bun", "install", "global", "node_modules", "holyagent")
  await mkdir(root, { recursive: true })
  await writeFile(join(root, "package.json"), JSON.stringify({ name: "holyagent", version }))
  return cliAt(root)
}

const env = (extra: Record<string, string> = {}) => ({
  PATH: process.env.PATH ?? "",
  HOME: home,
  USERPROFILE: home,
  LAUNCH_LOG: log(),
  ...extra,
})

interface Launch {
  readonly script: string
  readonly args: ReadonlyArray<string>
  readonly cwd: string
}

const launches = async (): Promise<ReadonlyArray<Launch>> =>
  existsSync(log())
    ? (await readFile(log(), "utf8"))
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Launch)
    : []

/**
 * Runs the launcher as the scheduler does: the module is loaded and its `scheduled()` is called.
 * The launcher is the file setup writes, here the text this version ships.
 */
const scheduled = async (extra: Record<string, string> = {}) => {
  await writeFile(sync(), launcher)
  const runner = join(home, "runner.ts")
  await writeFile(runner, `import job from ${JSON.stringify(sync())}\nawait job.scheduled()\n`)
  const child = Bun.spawn([process.execPath, "--no-env-file", runner], {
    env: env(extra),
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })
  const [code, out, err] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  return { code, out, err }
}

describe("the launcher the scheduled job runs", () => {
  test("starts the newest installed CLI with `telemetry scheduled`, from the home folder", async () => {
    const newest = await claude("0.10.0")
    await claude("0.9.0")
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([
      { script: newest, args: ["telemetry", "scheduled"], cwd: home },
    ])
  })

  test("orders versions as semver does, not by name: 0.10.0 is newer than 0.9.0 and than its own prerelease", async () => {
    await claude("0.9.0")
    await claude("0.10.0-beta.1")
    const release = await claude("0.10.0")
    await claude("0.10.0-alpha.3")
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([release])
  })

  test("takes the newest across Claude Code's plugin cache, Pi's npm folder and the global Bun install", async () => {
    await claude("0.10.0")
    const pi = await npm("pi", "0.10.1")
    const bun = await npm("bun", "0.11.0-rc.1")
    await scheduled()
    // A prerelease of a later version is newer than the release before it.
    expect((await launches()).map(({ script }) => script)).toEqual([bun])
    await rm(join(home, ".bun"), { recursive: true })
    await rm(log())
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([pi])
  })

  test("passes over a copy it cannot place: a folder that is no version, one with no CLI, a package with no version", async () => {
    const good = await claude("0.9.0")
    await claude("latest")
    await mkdir(join(home, ".claude", "plugins", "cache", "holyagent", "holyagent", "1.0.0"), {
      recursive: true,
    })
    const broken = join(home, ".pi", "agent", "npm", "node_modules", "holyagent")
    await mkdir(join(broken, "scripts"), { recursive: true })
    await writeFile(join(broken, "package.json"), "{ not json")
    await writeFile(join(broken, "scripts", "holyagent-cli.js"), CLI)
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([good])
  })

  test("looks where setup saw the harnesses' folders, which a scheduler's bare environment does not carry", async () => {
    const config = join(home, "elsewhere", "claude")
    const saved = await claude("0.12.0", config)
    // Nothing is installed below the home's default folders.
    await writeFile(
      join(folder(), "schedule.json"),
      JSON.stringify({ minutes: 30, cron: "*/30 * * * *", env: { CLAUDE_CONFIG_DIR: config } }),
    )
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([saved])
  })

  test("runs nothing, and fails nothing, when no CLI is installed", async () => {
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([])
  })

  /** What setup saved: the period, the folders it saw, and the CLI that registered the job. */
  const savedRecord = (cli: string | undefined) =>
    writeFile(
      join(folder(), "schedule.json"),
      JSON.stringify({
        minutes: 30,
        cron: "*/30 * * * *",
        env: {},
        ...(cli === undefined ? {} : { cli }),
      }),
    )

  test("falls back on the CLI that registered the job when its search finds no installed one", async () => {
    // A machine whose only HolyAgent runs through bunx or Codex's install.
    const registered = await cliAt(join(home, "bunx-cache", "holyagent"))
    await savedRecord(registered)
    const result = await scheduled()
    expect(result).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([
      { script: registered, args: ["telemetry", "scheduled"], cwd: home },
    ])
  })

  test("uses the CLI that registered the job only when the search finds nothing", async () => {
    const installed = await claude("0.9.0")
    await savedRecord(await cliAt(join(home, "bunx-cache", "holyagent")))
    await scheduled()
    expect((await launches()).map(({ script }) => script)).toEqual([installed])
  })

  test("runs nothing, and fails nothing, when the saved CLI is gone or the record has none", async () => {
    await savedRecord(join(home, "bunx-cache", "holyagent", "scripts", "holyagent-cli.js"))
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    await savedRecord(undefined)
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    await writeFile(join(folder(), "schedule.json"), JSON.stringify({ env: {}, cli: 7 }))
    expect(await scheduled()).toMatchObject({ code: 0, err: "" })
    expect(await launches()).toEqual([])
  })

  test("waits for the CLI to end, so a slow sync is not started a second time by the next period", async () => {
    const slow = join(
      home,
      ".claude",
      "plugins",
      "cache",
      "holyagent",
      "holyagent",
      "0.9.0",
      "scripts",
    )
    await mkdir(slow, { recursive: true })
    await writeFile(
      join(slow, "holyagent-cli.js"),
      `import { appendFileSync } from "node:fs"
await Bun.sleep(600)
appendFileSync(process.env.LAUNCH_LOG, JSON.stringify({ script: import.meta.path, args: [], cwd: "" }) + "\\n")
`,
    )
    await scheduled()
    // The module's scheduled() returned only after the CLI had written its line.
    expect(await launches()).toHaveLength(1)
  })

  test("is the file setup writes: a standalone program that imports nothing of HolyAgent", () => {
    const imports = [...launcher.matchAll(/^import .* from "([^"]+)"/gm)].map((match) => match[1])
    expect(imports.toSorted((a, b) => String(a).localeCompare(String(b)))).toEqual([
      "node:fs",
      "node:os",
      "node:path",
    ])
    expect(launcher).toContain("export default")
    expect(launcher).toContain("scheduled()")
  })
})

describe("the loop a cloud container runs", () => {
  /** Starts the launcher as a loop and stops it at the end, whatever the test does. */
  const started: Array<ReturnType<typeof Bun.spawn>> = []
  afterEach(() => {
    for (const child of started.splice(0)) child.kill()
  })

  const loop = async (...extra: ReadonlyArray<string>) => {
    await writeFile(sync(), launcher)
    const child = Bun.spawn(
      [process.execPath, "--no-env-file", sync(), "--every", "30", ...extra],
      {
        env: env(),
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
      },
    )
    started.push(child)
    return child
  }

  test("is one for each container: a second start finds the first one running and ends", async () => {
    const first = await loop()
    const lock = join(folder(), "loop.json")
    const deadline = Date.now() + 10_000
    while (!existsSync(lock) && Date.now() < deadline) await Bun.sleep(50)
    expect(JSON.parse(await readFile(lock, "utf8"))).toEqual({ pid: first.pid, minutes: 30 })
    const second = await loop()
    expect(await second.exited).toBe(0)
    expect(first.killed).toBe(false)
    expect(JSON.parse(await readFile(lock, "utf8"))).toMatchObject({ pid: first.pid })
  })

  test("without --every a start syncs once through the CLI it was given, and ends", async () => {
    const cli = await cliAt(join(home, "given"))
    await writeFile(sync(), launcher)
    const child = Bun.spawn([process.execPath, "--no-env-file", sync(), "--cli", cli], {
      env: env(),
      stdin: "ignore",
      stdout: "ignore",
      stderr: "ignore",
    })
    expect(await child.exited).toBe(0)
    expect(await launches()).toEqual([{ script: cli, args: ["telemetry", "scheduled"], cwd: home }])
  })
})
