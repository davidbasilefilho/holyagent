// The Pi package's bundles run on the runtime that runs this file: `bun test` runs it on Bun and
// `mise run test:node` on Node, so the same commands are checked on the path a machine with Bun
// takes and on the Node fallback a machine without Bun takes. It reads the committed `dist/`,
// which `pi.test.ts` keeps equal to a fresh build.
import assert from "node:assert/strict"
import { spawnSync } from "node:child_process"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, before, describe, test } from "node:test"
import { pathToFileURL } from "node:url"

import { isBun } from "../../../core/src/platform/index.ts"
import { bunFlags, NODE_FLAGS } from "../../../runtime/src/pi/bun-flags.ts"

const packageRoot = join(import.meta.dirname, "..", "dist")
const scripts = join(packageRoot, "scripts")
const version = (
  (await import(pathToFileURL(join(packageRoot, "package.json")).href, { with: { type: "json" } }))
    .default as { readonly version: string }
).version

// The flags the launchers and the extension pass to each runtime.
const flags = isBun() ? bunFlags(join(scripts, "empty-bunfig.toml")) : NODE_FLAGS

let scratch = ""
let project = ""
let home = ""

const run = (script: string, args: ReadonlyArray<string>, input?: string, at = home) => {
  const done = spawnSync(process.execPath, [...flags, join(scripts, script), ...args], {
    cwd: project,
    input,
    encoding: "utf8",
    env: {
      PATH: process.env["PATH"],
      SystemRoot: process.env["SystemRoot"],
      HOME: at,
      USERPROFILE: at,
      HOLYAGENT_HOME: at,
      XDG_CONFIG_HOME: at,
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: join(at, "no-global-git-config"),
    },
    timeout: 60_000,
  })
  return { code: done.status, stdout: done.stdout, stderr: done.stderr }
}

before(async () => {
  scratch = await mkdtemp(join(tmpdir(), "holyagent-bundles-"))
  project = join(scratch, "project")
  home = join(scratch, "home")
  await mkdir(project)
  await mkdir(home)
  for (const args of [
    ["init", "-q", "-b", "main"],
    [
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=f@example.test",
      "commit",
      "-q",
      "--allow-empty",
      "-m",
      "init",
    ],
  ])
    assert.equal(spawnSync("git", args, { cwd: project }).status, 0)
})

after(async () => {
  await rm(scratch, { recursive: true, force: true })
})

describe("the agent CLI bundle", () => {
  test("prints its version", () => {
    assert.deepEqual(run("holyagent-cli.js", ["--version"]), {
      code: 0,
      stdout: `version: ${version}\n`,
      stderr: "",
    })
  })

  test("records an Intent in the project's state and lists it in the status", () => {
    const created = run("holyagent-cli.js", ["intent", "create", "--objective", "Runtime check"])
    assert.equal(created.code, 0, created.stderr + created.stdout)
    const id = /^id: (\S+)$/m.exec(created.stdout)?.[1]
    assert.ok(id !== undefined, created.stdout)
    const status = run("holyagent-cli.js", ["status"])
    assert.equal(status.code, 0, status.stderr + status.stdout)
    assert.match(status.stdout, new RegExp(`${id},1,Runtime check`))
    assert.match(status.stdout, new RegExp(`inUse: ${id}`))
  })

  test("answers a usage error as a record with its exit code", () => {
    const wrong = run("holyagent-cli.js", ["no-such-command"])
    assert.notEqual(wrong.code, 0)
    assert.match(wrong.stdout, /^error:\n {2}tag: Usage\n/)
  })

  test("registers no background sync job where it cannot, and says why for the runtime", async () => {
    // A home of its own with the sync on, so the other cases keep theirs off. Node has no scheduler,
    // so the job is refused for want of Bun; Bun has one, and refuses this home, which is not the
    // account's own, so the test never registers a job on the machine.
    const telemetryHome = join(scratch, "telemetry-home")
    await mkdir(join(telemetryHome, ".holyagent"), { recursive: true })
    await writeFile(
      join(telemetryHome, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { enable: true, autosync: true } }),
    )
    const registered = run("holyagent-cli.js", ["telemetry", "register"], undefined, telemetryHome)
    assert.equal(registered.code, 0, registered.stderr + registered.stdout)
    assert.match(registered.stdout, /^schedule: "on, but no job is registered: /)
    assert.match(
      registered.stdout,
      isBun()
        ? /this run's home is not the account's own/
        : /the background sync needs Bun with Bun\.cron to schedule its job/,
    )
  })
})

describe("the runtime bundle the extension starts", () => {
  test("prints its version and reads the state mode", () => {
    assert.equal(run("holyagent.js", ["--version"]).stdout, `${version}\n`)
    const mode = run("holyagent.js", ["state", "mode"])
    assert.equal(mode.code, 0, mode.stderr + mode.stdout)
    assert.match(mode.stdout, /^mode: /m)
  })
})

describe("the public CLI bundle", () => {
  test("prints its version and its help", () => {
    assert.equal(run("holyagent-public.js", ["--version"]).stdout, `${version}\n`)
    const help = run("holyagent-public.js", ["--help"])
    assert.equal(help.code, 0, help.stderr)
    assert.match(help.stdout, /setup/)
  })
})

describe("the bash tool's shell bundle", () => {
  test("runs built-in and host commands and reports the state the command left", () => {
    const request = JSON.stringify({
      command:
        'echo hi | tr a-z A-Z; git --version | head -c 3; js-exec -c "const n: number = 2; console.log(n * 3)"; export LEFT=1',
      cwd: project,
      env: { PATH: process.env["PATH"] ?? "", HOME: home },
    })
    const done = run("just-bash.js", [], `${request}\n`)
    assert.equal(done.code, 0, done.stderr)
    const frames = done.stdout
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as Record<string, unknown>)
    const output = frames
      .filter((frame) => frame["type"] === "data")
      .map((frame) => Buffer.from(String(frame["data"]), "base64").toString("utf8"))
      .join("")
    assert.equal(output, "HI\ngit6\n")
    assert.deepEqual(frames.at(-1), {
      type: "end",
      exitCode: 0,
      cwd: project,
      changes: { set: { LEFT: "1" }, unset: [] },
    })
  })
})

describe("the extension bundle", () => {
  test("loads and exports Pi's extension factory", async () => {
    const loaded = (await import(
      pathToFileURL(join(packageRoot, "extensions", "holyagent.js")).href
    )) as { readonly default: unknown }
    assert.equal(typeof loaded.default, "function")
  })
})
