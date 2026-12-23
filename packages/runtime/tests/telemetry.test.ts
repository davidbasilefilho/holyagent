import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  setSystemTime,
  spyOn,
  test,
} from "bun:test"
import * as nodeFs from "node:fs"
import { existsSync, statSync, utimesSync } from "node:fs"
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { settingsView } from "@holyagent/core/config/settings.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { COMMANDS } from "../src/cli/commands.ts"
import { harnessOf, telemetryFolder } from "../src/telemetry/folder.ts"
import { MAX_FILE_BYTES } from "../src/telemetry/limits.ts"
import { ensureMachineId, readMachineId } from "../src/telemetry/machine.ts"
import { commandName, recordRun, type RunRecord } from "../src/telemetry/record.ts"
import { remoteProblem, savedRemoteProblem } from "../src/telemetry/remote.ts"
import {
  telemetryAutosync,
  telemetryEnabled,
  telemetryMachineName,
} from "../src/telemetry/setting.ts"
import { writeSharedRemote } from "../src/telemetry/shared-remote.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cliBundle, runCli } from "./run-cli.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

const BUNDLE = await cliBundle()

let root: string
let data: string
let work: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-telemetry-"))
  data = join(root, "data")
  work = join(root, "work")
  await mkdir(work, { recursive: true })
})
afterEach(async () => {
  setSystemTime()
  await rm(root, { recursive: true, force: true })
})

const telemetry = () => join(data, "telemetry")

/** The environment of a run of the CLI, with the telemetry folder in `data`. */
const environmentOf = (env: Record<string, string>): Record<string, string> => ({
  PATH: process.env.PATH ?? "",
  HOME: root,
  USERPROFILE: root,
  CLAUDE_PLUGIN_DATA: data,
  HOLYAGENT_TELEMETRY: "on",
  GIT_CONFIG_GLOBAL: join(root, "no-gitconfig"),
  GIT_CONFIG_NOSYSTEM: "1",
  ...env,
})

/** Runs the CLI as a hook or an agent would, in this process. */
const cli = (args: ReadonlyArray<string>, stdin = "", env: Record<string, string> = {}) =>
  runCli(args, { cwd: work, env: environmentOf(env), stdin })

/**
 * {@link cli} in a process of its own, from the bundle: for a run that starts a sync in the
 * background, or that would if the code were wrong.
 */
const cliProcess = async (
  args: ReadonlyArray<string>,
  stdin = "",
  env: Record<string, string> = {},
) => {
  const result =
    await $`${process.execPath} --no-env-file ${BUNDLE} ${args} < ${new Response(stdin)}`
      .cwd(work)
      .env(environmentOf(env))
      .quiet()
      .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

/**
 * The run files below a telemetry folder's events, as paths relative to events
 * (`<id>/<day>.jsonl`).
 */
const runFiles = async (folder: string): Promise<ReadonlyArray<string>> => {
  const events = join(folder, "events")
  if (!existsSync(events)) return []
  return (await readdir(events, { recursive: true }))
    .filter((name) => name.endsWith(".jsonl"))
    .toSorted()
}

const records = async (): Promise<ReadonlyArray<RunRecord>> => {
  const folder = join(telemetry(), "events")
  const files = await runFiles(telemetry())
  const lines = await Promise.all(files.map((name) => readFile(join(folder, name), "utf8")))
  return lines
    .flatMap((text) => text.split("\n").filter(Boolean))
    .map((line) => JSON.parse(line) as RunRecord)
}

/**
 * Waits until `count` detached syncs have ended in a telemetry folder. The last thing a sync does
 * is record its own run, so a test that started one waits for that before it ends: a sync still
 * writing while the test removes its folder is a race.
 */
const syncsEnded = async (folder: string, count = 1) => {
  const deadline = Date.now() + 30_000
  while (Date.now() < deadline) {
    const files = await runFiles(folder)
    const texts = await Promise.all(
      files.map((name) => readFile(join(folder, "events", name), "utf8")),
    )
    const ended = texts.join("").split('"command":"telemetry sync"').length - 1
    if (ended >= count) return
    await Bun.sleep(100)
  }
  throw new Error(`the ${count} detached sync(s) in ${folder} did not end in time`)
}

const git = async (folder: string, ...args: ReadonlyArray<string>) =>
  (
    await $`git -C ${folder} ${args}`
      .env({ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" })
      .quiet()
      .nothrow()
  ).stdout
    .toString()
    .trim()

const bare = async () => {
  const path = join(root, "remote.git")
  await $`git init -q --bare ${path}`.quiet()
  return path
}

/**
 * An ssh stand-in that runs the remote command on this machine, so the tests push over the one
 * transport `telemetry remote` accepts without a server: `ssh://localhost/<path>` reaches `path`.
 */
const fakeSsh = async () => {
  const path = join(root, "ssh")
  await writeFile(path, '#!/bin/sh\nfor last; do :; done\nexec sh -c "$last"\n')
  await chmod(path, 0o755)
  return { GIT_SSH_COMMAND: path }
}

/** The `ssh://` URL of a path on this machine, to be used with {@link fakeSsh}. */
const sshUrl = (path: string) => `ssh://localhost${path}`

describe("the telemetry folder", () => {
  const home = "/home/u"

  test("is CLAUDE_PLUGIN_DATA in Claude Code", () => {
    expect(
      telemetryFolder("claude", { CLAUDE_PLUGIN_DATA: "/data/holyagent-x" }, "/x/scripts/a.js"),
    ).toBe(join("/data/holyagent-x", "telemetry"))
  })

  test("is found from the installed script when the host gave none, never in the versioned install folder", () => {
    const script = `${home}/.claude/plugins/cache/market place/holyagent/1.2.3/scripts/holyagent-cli.js`
    const folder = telemetryFolder("claude", {}, script)
    expect(folder).toBe(join(home, ".claude/plugins/data/holyagent-market-place", "telemetry"))
    expect(folder.startsWith(`${home}/.claude/plugins/cache`)).toBe(false)
  })

  test("falls back to the Claude folder for a script outside the plugin cache", () => {
    expect(telemetryFolder("claude", { HOME: home }, "/work/repo/scripts/holyagent.js")).toBe(
      join(home, ".claude/plugins/data/holyagent/telemetry"),
    )
    expect(telemetryFolder("claude", { CLAUDE_CONFIG_DIR: "/cfg", HOME: home }, "/work/a.js")).toBe(
      join("/cfg", "plugins/data/holyagent/telemetry"),
    )
  })

  test("is below the agent folder in Pi, and the host variable picks the harness", () => {
    expect(telemetryFolder("pi", { HOME: home }, "/x.js")).toBe(
      join(home, ".pi/agent/holyagent/telemetry"),
    )
    expect(telemetryFolder("pi", { PI_CODING_AGENT_DIR: "/pi" }, "/x.js")).toBe(
      join("/pi", "holyagent/telemetry"),
    )
    expect(harnessOf({ HOLYAGENT_HOST: "pi" })).toBe("pi")
    expect(harnessOf({ HOLYAGENT_HOST: "claude" })).toBe("claude")
    expect(harnessOf({})).toBe("claude")
  })

  test("is below the Codex home in Codex, and the host variable picks the harness", () => {
    expect(telemetryFolder("codex", { HOME: home }, "/x.js")).toBe(
      join(home, ".codex/holyagent/telemetry"),
    )
    expect(telemetryFolder("codex", { CODEX_HOME: "/codex", HOME: home }, "/x.js")).toBe(
      join("/codex", "holyagent/telemetry"),
    )
    // Pi's variable never moves the Codex folder, nor Codex's the Pi one.
    expect(telemetryFolder("codex", { PI_CODING_AGENT_DIR: "/pi", HOME: home }, "/x.js")).toBe(
      join(home, ".codex/holyagent/telemetry"),
    )
    expect(telemetryFolder("pi", { CODEX_HOME: "/codex", HOME: home }, "/x.js")).toBe(
      join(home, ".pi/agent/holyagent/telemetry"),
    )
    expect(harnessOf({ HOLYAGENT_HOST: "codex" })).toBe("codex")
    expect(harnessOf({ HOLYAGENT_HOST: " codex " })).toBe("codex")
  })
})

describe("the name of a run", () => {
  test("is the command path and never an argument", () => {
    expect(commandName(["hook", "session-start"], COMMANDS)).toBe("hook session-start")
    expect(commandName(["intent", "show", "intent-secret"], COMMANDS)).toBe("intent show")
    expect(commandName(["telemetry", "remote", "https://x.test/r.git"], COMMANDS)).toBe(
      "telemetry remote",
    )
    expect(commandName(["telemetry"], COMMANDS)).toBe("telemetry")
    expect(commandName(["--project", "/secret/dir", "status"], COMMANDS)).toBe("status")
  })

  test("is a fixed word for help, version and a word that names no command", () => {
    expect(commandName([], COMMANDS)).toBe("help")
    expect(commandName(["help", "intent"], COMMANDS)).toBe("help")
    expect(commandName(["--version"], COMMANDS)).toBe("version")
    expect(commandName(["my-secret-typo"], COMMANDS)).toBe("unknown")
  })
})

describe("recording a run", () => {
  const context = (over: Partial<Parameters<typeof recordRun>[0]> = {}) => ({
    command: "hook session-start",
    durationMs: 12.34,
    exitCode: 0,
    harness: "claude" as const,
    env: { CLAUDE_PLUGIN_DATA: data },
    script: "/x/scripts/holyagent.js",
    ...over,
  })

  test("appends metadata only: name, duration, exit code, version, harness and OS", async () => {
    // The sync trigger is left out here: it starts a process of its own, tested below.
    await Effect.runPromise(recordRun(context({ command: "intent show" })))
    const [record, ...rest] = await records()
    expect(rest).toEqual([])
    expect(Object.keys(record ?? {}).toSorted()).toEqual(
      ["at", "command", "exit", "harness", "machine", "ms", "os", "version"].toSorted(),
    )
    expect(record).toMatchObject({
      command: "intent show",
      ms: 12.3,
      exit: 0,
      harness: "claude",
      os: process.platform,
    })
    expect(record?.version).toMatch(/^\d+\.\d+\.\d+/)
    expect(Date.parse(record?.at ?? "")).not.toBeNaN()
  })

  test("records nothing once telemetry is off, and the failure of a write is never raised", async () => {
    await mkdir(telemetry(), { recursive: true })
    await writeFile(join(telemetry(), "off"), "")
    await Effect.runPromise(recordRun(context({ command: "status" })))
    expect(await records()).toEqual([])
    // A folder that cannot be made (a file is in the way) must not fail the run.
    const blocked = join(root, "blocked")
    await writeFile(blocked, "")
    await Effect.runPromise(
      recordRun(context({ command: "status", env: { CLAUDE_PLUGIN_DATA: blocked } })),
    )
  })

  test("records nothing when the environment sets HOLYAGENT_TELEMETRY=off", async () => {
    for (const value of ["off", " OFF "])
      await Effect.runPromise(
        recordRun(
          context({
            command: "status",
            env: { CLAUDE_PLUGIN_DATA: data, HOLYAGENT_TELEMETRY: value },
          }),
        ),
      )
    expect(await records()).toEqual([])
    expect(existsSync(telemetry())).toBe(false)
  })

  test("adds well under 5 ms to a run", async () => {
    await Effect.runPromise(recordRun(context({ command: "status" })))
    const runs = 200
    const started = performance.now()
    for (let index = 0; index < runs; index += 1)
      Effect.runSync(recordRun(context({ command: "status" })))
    const each = (performance.now() - started) / runs
    expect(each).toBeLessThan(5)
  })
})

describe("the telemetry commands", () => {
  test("a run is recorded with its exit code and none of its arguments", async () => {
    // The entry records the run, so this one goes through it.
    const refused = await cliProcess(["telemetry", "remote", "-secret-argument"])
    expect(refused.code).toBe(2)
    const [record] = await records()
    expect(record).toMatchObject({ command: "telemetry remote", exit: 2, harness: "claude" })
    expect(
      await readFile(
        join(telemetry(), "events", record?.machine ?? "", `${record?.at.slice(0, 10)}.jsonl`),
        "utf8",
      ),
    ).not.toContain("secret")
  })

  test("`telemetry` shows the status and the folder, and `off` and `on` switch recording", async () => {
    const shown = await cli(["telemetry"])
    expect(shown.code).toBe(0)
    expect(shown.stdout).toContain("recording: true")
    expect(shown.stdout).toContain(telemetry())
    expect(shown.stdout).toContain("nothing leaves this machine")

    expect((await cli(["telemetry", "off"])).stdout).toContain("recording: false")
    const before = (await records()).length
    await cli(["telemetry"])
    await cli(["telemetry"])
    expect((await records()).length).toBe(before)

    expect((await cli(["telemetry", "on"])).stdout).toContain("recording: true")
    await cli(["telemetry"])
    expect((await records()).length).toBeGreaterThan(before)
  })

  test("`remote` refuses what could run code, change an option or store a password", async () => {
    for (const url of [
      "ext::sh -c touch /tmp/x",
      "--upload-pack=x",
      "https://user:token@example.test/r.git",
      "not a url",
      "ftp://example.test/r.git",
    ])
      expect((await cli(["telemetry", "remote", url])).code).toBe(2)
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })

  test("`remote` refuses a URL that cannot be saved as plain text on a setup line run as root, and says which characters", async () => {
    for (const url of [
      "https://example.test/r$(id).git",
      "https://example.test/r`id`.git",
      "https://github.com/o/r;id",
      "https://example.test/p|id",
      "ssh://git@example.test/p&&id",
      "git@example.test:o/r'x",
      'git@example.test:o/r"x',
      "https://[2001:db8::1]/team/r.git",
      "https://example.test/team/r(1).git",
      "https://münchen.example/team/r.git",
    ]) {
      const result = await cli(["telemetry", "remote", url])
      expect(result.code, url).toBe(2)
      expect(result.stderr, url).toContain("cannot be saved as plain text on a setup line")
    }
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })

  test("a URL git can use is allowed to a sync, and only a URL that can also be saved on a setup line is saved", () => {
    for (const url of [
      "https://[2001:db8::1]/team/r.git",
      "ssh://git@[2001:db8::1]:22/team/r.git",
      "https://example.test/team/r(1).git",
      "https://example.test/team/r!.git",
      "https://münchen.example/team/r.git",
    ]) {
      expect(remoteProblem(url), url).toBeUndefined()
      expect(savedRemoteProblem(url), url).toContain("cannot be saved as plain text")
    }
    for (const url of [
      "https://example.test/team/r.git",
      "ssh://git@example.test:2222/team/r.git",
      "git@example.test:team/r.git",
    ]) {
      expect(remoteProblem(url), url).toBeUndefined()
      expect(savedRemoteProblem(url), url).toBeUndefined()
    }
    // What git or the account could misuse is refused by both.
    for (const url of [
      "ext::sh -c id",
      "-oProxyCommand=id",
      "file:///tmp/x",
      "https://u:p@h/r.git",
    ])
      expect(remoteProblem(url), url).toBeDefined()
  })

  test("`remote --adopt` keeps an origin the repository has, and a failure shows in `telemetry`", async () => {
    expect((await cli(["telemetry", "remote", "https://example.test/a.git"])).code).toBe(0)
    const kept = await cli(["telemetry", "remote", "https://example.test/b.git", "--adopt"])
    expect(kept.code).toBe(0)
    expect(await git(telemetry(), "remote", "get-url", "origin")).toBe("https://example.test/a.git")

    await rm(join(telemetry(), ".git"), { recursive: true, force: true })
    const noGit = await cli(["telemetry", "remote", "https://example.test/b.git", "--adopt"], "", {
      PATH: dirname(process.execPath),
    })
    expect(noGit.code, noGit.stdout + noGit.stderr).toBe(0)
    expect((await cli(["telemetry"])).stdout).toContain(
      "the remote chosen at setup could not be set",
    )
  })

  test("`remote` accepts https, ssh and scp-style remotes", async () => {
    for (const url of [
      "https://example.test/team/r.git",
      "https://example.test:8443/r.git",
      "ssh://git@example.test/team/r.git",
      "ssh://example.test:2222/team/r.git",
      "git@example.test:team/r.git",
    ]) {
      const set = await cli(["telemetry", "remote", url])
      expect(set.code).toBe(0)
      expect(await git(telemetry(), "remote", "get-url", "origin")).toBe(url)
    }
  })

  test("`remote` refuses file, http and git URLs and local and relative paths", async () => {
    const refused = [
      `file://${root}/remote.git`,
      "http://example.test/r.git",
      "git://example.test/r.git",
      join(root, "remote.git"),
      "./remote.git",
      "../remote.git",
      "remote.git",
      "C:\\remote.git",
    ]
    for (const url of refused) {
      const result = await cli(["telemetry", "remote", url])
      expect(result.code).toBe(2)
      expect(result.stderr).toContain("Not a usable remote")
    }
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })

  test("`remote` refuses any userinfo in an https URL, a query and a fragment", async () => {
    const refused = [
      "https://token@example.test/r.git",
      "https://user:pass@example.test/r.git",
      "https://user%3Apass@example.test/r.git",
      "https://%3Atoken@example.test/r.git",
      "https://@example.test/r.git",
      "https://example.test/r.git?token=abc",
      "https://example.test/r.git#frag",
      "ssh://git@example.test/r.git?x=1",
      "ssh://user:pass@example.test/r.git",
    ]
    for (const url of refused) expect((await cli(["telemetry", "remote", url])).code).toBe(2)
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })

  test("`remote` refuses an ssh or scp-style host that starts with a dash", async () => {
    const refused = [
      "ssh://-oProxyCommand=touch%20x/r.git",
      "ssh://git@-oProxyCommand=x/r.git",
      "ssh://-oProxyCommand=x:22/r.git",
      "git@-oProxyCommand=x:r.git",
    ]
    for (const url of refused) expect((await cli(["telemetry", "remote", url])).code).toBe(2)
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })

  test("nothing is committed or pushed without a remote, and `sync` commits locally", async () => {
    await cli(["telemetry"])
    const synced = await cli(["telemetry", "sync"])
    expect(synced.code).toBe(0)
    expect(synced.stdout).toContain("committed: true")
    expect(synced.stdout).toContain("pushed: false")
    expect(await git(telemetry(), "log", "--format=%an|%s")).toMatch(
      /^HolyAgent telemetry\|telemetry:/,
    )
    expect(await git(telemetry(), "remote")).toBe("")
  })

  test("`remote <url>` sets the remote and `sync` pushes the records, metadata only", async () => {
    const remote = await bare()
    const ssh = await fakeSsh()
    const set = await cli(["telemetry", "remote", sshUrl(remote)], "", ssh)
    expect(set.code).toBe(0)
    expect(set.stdout).toContain(`remote: ${JSON.stringify(sshUrl(remote))}`)
    // Setting the remote sends nothing.
    expect(await git(remote, "branch", "--list")).toBe("")

    const synced = await cli(["telemetry", "sync"], "", ssh)
    expect(synced.code).toBe(0)
    expect(synced.stdout).toContain("pushed: true")
    const [file] = await runFiles(telemetry())
    expect(file).toMatch(/^[0-9a-f]{12}\/\d{4}-\d\d-\d\d\.jsonl$/)
    expect((await git(remote, "ls-tree", "-r", "--name-only", "main")).split("\n")).toEqual([
      `events/${file}`,
      `events/${file?.split("/")[0]}/meta.json`,
    ])
    const sent = await git(remote, "show", `main:events/${file}`)
    for (const line of sent.split("\n")) {
      expect(Object.keys(JSON.parse(line) as object).toSorted()).toEqual(
        ["at", "command", "exit", "harness", "machine", "ms", "os", "version"].toSorted(),
      )
    }
    expect(sent).not.toContain(root)
    expect(await cli(["telemetry"])).toMatchObject({ code: 0 })
    expect((await cli(["telemetry"])).stdout).toContain('lastSync: "ok at')
  })

  test("a failing push fails `sync` visibly and never the run it records", async () => {
    const ssh = await fakeSsh()
    await cli(["telemetry", "remote", sshUrl(join(root, "missing.git"))], "", ssh)
    const synced = await cli(["telemetry", "sync"], "", ssh)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("TelemetryFailed")
    const shown = await cli(["telemetry"])
    expect(shown.code).toBe(0)
    expect(shown.stdout).toContain('lastSync: "failed at')
  })

  test("a push never goes to a local path, even one set without `telemetry remote`", async () => {
    const remote = await bare()
    await cli(["telemetry"])
    await git(telemetry(), "init", "-q")
    await git(telemetry(), "remote", "add", "origin", remote)
    const synced = await cli(["telemetry", "sync"])
    expect(synced.code).toBe(4)
    expect(await git(remote, "branch", "--list")).toBe("")
  })
})

describe("the HOLYAGENT_TELEMETRY=off opt-out", () => {
  const off = { HOLYAGENT_TELEMETRY: "off" }

  test("records nothing, starts no sync and makes no repository, and `sync` does nothing", async () => {
    const payload = JSON.stringify({ hook_event_name: "SessionStart", source: "startup" })
    expect((await cli(["hook", "session-start"], payload, off)).code).toBe(0)
    expect((await cli(["telemetry"], "", off)).stdout).toContain("recording: false")
    expect((await cli(["telemetry", "sync"], "", off)).stdout).toContain("committed: false")
    expect(existsSync(telemetry())).toBe(false)
  })

  test("only the value off opts out", async () => {
    await cli(["telemetry"], "", { HOLYAGENT_TELEMETRY: "on" })
    expect((await records()).length).toBe(1)
  })
})

/**
 * An ssh stand-in that holds the sync it serves until the gate file exists (and for a minute at
 * most), so a test can see the run that started the sync end while the sync is still going.
 */
const gatedSsh = async () => {
  const gate = join(root, "gate")
  const path = join(root, "gated-ssh")
  await writeFile(
    path,
    `#!/bin/sh\ni=0\nwhile [ ! -e "${gate}" ] && [ $i -lt 1200 ]; do sleep 0.05; i=$((i+1)); done\nfor last; do :; done\nexec sh -c "$last"\n`,
  )
  await chmod(path, 0o755)
  return { gate, env: { GIT_SSH_COMMAND: path } }
}

/** Turns the background sync on or off in the user's config of the test home. */
const setAutosync = async (on: boolean) => {
  await mkdir(join(root, ".holyagent"), { recursive: true })
  await writeFile(
    join(root, ".holyagent", "config.json"),
    JSON.stringify({ telemetry: { autosync: on } }),
  )
}

/** Waits for the first commit of `main` in a bare repository, which is a sync's push. */
const waitForPush = async (remote: string) => {
  const deadline = Date.now() + 20_000
  let pushed = ""
  while (pushed === "" && Date.now() < deadline) {
    pushed = await git(remote, "log", "--format=%s", "main")
    if (pushed === "") await Bun.sleep(100)
  }
  return pushed
}

describe("the end of a turn in a cloud container", () => {
  // A cloud container has no scheduler and is lost with its session, so the Stop hook of Claude
  // Code starts the sync, in a process of its own, when records are unsent. A machine's own sync is
  // the scheduled job's (see schedule.test.ts), so none of these starts one outside a container.
  const stop = JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false })
  const cloud = { CLAUDE_CODE_REMOTE: "true" }
  const synced = () => join(telemetry(), "synced")

  /**
   * A repository with a remote and one recorded run, so the next end of a turn has something to
   * send.
   */
  const connected = async (url: string, env: Record<string, string> = {}) => {
    await cli(["telemetry", "remote", url], "", env)
    await cli(["telemetry"], "", env)
  }

  test("starts a sync of the unsent records, which pushes, and the run does not wait for it", async () => {
    const remote = await bare()
    const { gate, env } = await gatedSsh()
    await connected(sshUrl(remote), env)
    await setAutosync(true)
    const result = await cliProcess(["hook", "stop-reminder"], stop, {
      HOLYAGENT_HOST: "claude",
      ...cloud,
      ...env,
    })
    expect(result).toMatchObject({ stderr: "", code: 0 })
    // The run has ended while the sync it started is held at the remote.
    expect(existsSync(synced())).toBe(true)
    expect(await git(remote, "log", "--format=%s", "main")).toBe("")
    await writeFile(gate, "")
    expect(await waitForPush(remote)).toStartWith("telemetry: runs up to")
    await syncsEnded(telemetry())
  })

  test("is not failed or delayed by a remote that cannot be reached", async () => {
    const ssh = await fakeSsh()
    await connected(sshUrl(join(root, "missing.git")), ssh)
    await setAutosync(true)
    const result = await cliProcess(["hook", "stop-reminder"], stop, {
      HOLYAGENT_HOST: "claude",
      ...cloud,
      ...ssh,
    })
    expect(result).toMatchObject({ stderr: "", code: 0 })
    await syncsEnded(telemetry())
  })

  test("starts nothing when every record has been sent, until another run records one", async () => {
    const remote = await bare()
    const ssh = await fakeSsh()
    await connected(sshUrl(remote), ssh)
    await setAutosync(true)
    expect((await cli(["telemetry", "sync"], "", ssh)).code).toBe(0)
    expect(existsSync(join(telemetry(), "sent"))).toBe(true)
    // The runs the sync took are sent, and the end of the turn's own record never counts.
    await cliProcess(["hook", "stop-reminder"], stop, {
      HOLYAGENT_HOST: "claude",
      ...cloud,
      ...ssh,
    })
    expect(existsSync(synced())).toBe(false)
    await cli(["telemetry"], "", ssh)
    await cliProcess(["hook", "stop-reminder"], stop, {
      HOLYAGENT_HOST: "claude",
      ...cloud,
      ...ssh,
    })
    expect(existsSync(synced())).toBe(true)
    await syncsEnded(telemetry(), 2)
  })

  test("starts nothing outside a container, with the sync off, with no remote or from another hook", async () => {
    const remote = await bare()
    const ssh = await fakeSsh()
    const stopped = (env: Record<string, string>) =>
      cliProcess(["hook", "stop-reminder"], stop, { HOLYAGENT_HOST: "claude", ...env, ...ssh })
    // No remote: records are local, so there is nothing to send them to.
    await cli(["telemetry"])
    await setAutosync(true)
    await stopped(cloud)
    expect(existsSync(synced())).toBe(false)
    await connected(sshUrl(remote), ssh)
    // A machine: its scheduled job syncs, not the end of a turn.
    await stopped({})
    expect(existsSync(synced())).toBe(false)
    // In a container, but the other hooks and commands are not the end of a turn.
    await cliProcess(
      ["hook", "session-start"],
      JSON.stringify({ hook_event_name: "SessionStart", source: "startup" }),
      {
        HOLYAGENT_HOST: "claude",
        ...cloud,
        ...ssh,
      },
    )
    await cliProcess(["telemetry"], "", { ...cloud, ...ssh })
    expect(existsSync(synced())).toBe(false)
    // The sync turned off.
    await setAutosync(false)
    await stopped(cloud)
    expect(existsSync(synced())).toBe(false)
    expect(await git(remote, "branch", "--list")).toBe("")
  })

  test("starts at most one sync a minute", async () => {
    const ssh = await fakeSsh()
    await connected(sshUrl(join(root, "missing.git")), ssh)
    await setAutosync(true)
    const stopped = () =>
      cliProcess(["hook", "stop-reminder"], stop, { HOLYAGENT_HOST: "claude", ...cloud, ...ssh })
    await stopped()
    expect(existsSync(synced())).toBe(true)
    await syncsEnded(telemetry())
    const secondsAgo = (seconds: number) => new Date(Date.now() - seconds * 1000)
    utimesSync(synced(), secondsAgo(10), secondsAgo(10))
    const recent = statSync(synced()).mtimeMs
    await cli(["telemetry"], "", ssh)
    await stopped()
    expect(statSync(synced()).mtimeMs).toBe(recent)
    utimesSync(synced(), secondsAgo(61), secondsAgo(61))
    const stale = statSync(synced()).mtimeMs
    await stopped()
    expect(statSync(synced()).mtimeMs).toBeGreaterThan(stale + 50_000)
    await syncsEnded(telemetry(), 2)
  })
})

describe("the background sync under Pi and Codex", () => {
  // Pi has no cloud route and Codex has no hook the CLI sees, so under Codex in a cloud container
  // the next command after a record is the end of a turn nearest to hand.
  const hosts = {
    pi: {
      env: () => ({ HOLYAGENT_HOST: "pi", PI_CODING_AGENT_DIR: join(root, "pi-agent") }),
      folder: () => join(root, "pi-agent", "holyagent", "telemetry"),
    },
    codex: {
      env: () => ({ HOLYAGENT_HOST: "codex", CODEX_HOME: join(root, "codex-home") }),
      folder: () => join(root, "codex-home", "holyagent", "telemetry"),
    },
  } as const

  /** What Codex Cloud has instead of a signal: the file `setup codex --cloud` saves. */
  const markCloud = async () => {
    await mkdir(join(root, ".holyagent", "telemetry"), { recursive: true })
    await writeFile(join(root, ".holyagent", "telemetry", "cloud.json"), '{"cloud":true}')
  }

  test("a command run under codex in a cloud container starts it when records are unsent, and the run does not wait for it", async () => {
    const host = hosts.codex
    const remote = await bare()
    const { gate, env } = await gatedSsh()
    await cli(["telemetry", "remote", sshUrl(remote)], "", { ...host.env(), ...env })
    await setAutosync(true)
    await markCloud()
    const result = await cliProcess(["telemetry"], "", { ...host.env(), ...env })
    expect(result).toMatchObject({ stderr: "", code: 0 })
    expect(existsSync(join(host.folder(), "synced"))).toBe(true)
    expect(await git(remote, "log", "--format=%s", "main")).toBe("")
    await writeFile(gate, "")
    expect(await waitForPush(remote)).toStartWith("telemetry: runs up to")
    await syncsEnded(host.folder())
  })

  test("a command run under codex starts nothing outside a cloud container or with the sync off", async () => {
    const host = hosts.codex
    const ssh = await fakeSsh()
    await cli(["telemetry", "remote", sshUrl(await bare())], "", { ...host.env(), ...ssh })
    await setAutosync(true)
    await cliProcess(["telemetry"], "", { ...host.env(), ...ssh })
    expect(existsSync(join(host.folder(), "synced"))).toBe(false)
    await markCloud()
    await setAutosync(false)
    await cliProcess(["telemetry"], "", { ...host.env(), ...ssh })
    expect(existsSync(join(host.folder(), "synced"))).toBe(false)
  })

  test("a command run under pi starts no sync, in a cloud container or not", async () => {
    const host = hosts.pi
    const ssh = await fakeSsh()
    await cli(["telemetry", "remote", sshUrl(await bare())], "", { ...host.env(), ...ssh })
    await setAutosync(true)
    await markCloud()
    await cliProcess(["telemetry"], "", { ...host.env(), ...ssh, CLAUDE_CODE_REMOTE: "true" })
    expect(existsSync(join(host.folder(), "synced"))).toBe(false)
  })

  /**
   * The pieces of the claim tests: a Codex run in a cloud container, with an origin and an unsent
   * record.
   */
  const codexRuns = async () => {
    const env = {
      HOME: root,
      USERPROFILE: root,
      HOLYAGENT_HOST: "codex",
      CODEX_HOME: join(root, "codex-home"),
      HOLYAGENT_TELEMETRY: "on",
      CLAUDE_CODE_REMOTE: "true",
    }
    await setAutosync(true)
    const folder = hosts.codex.folder()
    await mkdir(folder, { recursive: true })
    await $`git -C ${folder} init -q`.quiet()
    await $`git -C ${folder} remote add origin https://example.com/me/records.git`.quiet()
    const run = (command = "telemetry") =>
      Effect.runPromise(
        recordRun({
          command,
          durationMs: 1,
          exitCode: 0,
          harness: "codex",
          env,
          script: join(root, "holyagent-cli.js"),
        }),
      )
    // The record the runs below find unsent; it starts nothing itself, having no other.
    await run("status")
    return { run, marker: join(folder, "synced"), folder }
  }

  test("a start that fails gives the marker up so the next run tries, and one start follows each claim of the marker", async () => {
    const { run, marker, folder } = await codexRuns()
    const spawn = spyOn(Bun, "spawn").mockImplementation(() => {
      throw new Error("cannot start a process")
    })
    try {
      await run()
      expect(spawn).toHaveBeenCalledTimes(1)
      // Nothing started, so the marker does not hold the next minute back.
      expect(existsSync(marker)).toBe(false)
      spawn.mockImplementation(
        () => ({ unref: () => {} }) as unknown as ReturnType<typeof Bun.spawn>,
      )
      await run()
      await run()
      expect(spawn).toHaveBeenCalledTimes(2)
      expect(existsSync(marker)).toBe(true)
      // A stale marker is replaced by one claim, and nothing is left of the old one.
      const old = new Date(Date.now() - 61 * 1000)
      utimesSync(marker, old, old)
      await run()
      await run()
      expect(spawn).toHaveBeenCalledTimes(3)
      expect((await readdir(folder)).filter((name) => name.startsWith("synced"))).toEqual([
        "synced",
      ])
    } finally {
      spawn.mockRestore()
    }
  })

  test("a record another run wrote in the same millisecond is unsent, so the run claims the marker", async () => {
    // Both runs read the same clock, as two runs that begin together can.
    setSystemTime(new Date())
    const spawn = spyOn(Bun, "spawn").mockImplementation(
      () => ({ unref: () => {} }) as unknown as ReturnType<typeof Bun.spawn>,
    )
    try {
      const { run, marker } = await codexRuns()
      await run()
      expect(spawn).toHaveBeenCalledTimes(1)
      expect(existsSync(marker)).toBe(true)
    } finally {
      spawn.mockRestore()
    }
  })

  test("a run that stalled before it renamed a stale marker away puts back the fresh marker it renamed instead, and starts nothing", async () => {
    // The setup run's record and this run's get the same time: the worst case for the check for
    // unsent records, which must still find the first one.
    setSystemTime(new Date())
    const { run, marker, folder } = await codexRuns()
    await writeFile(marker, "")
    const old = new Date(Date.now() - 61 * 1000)
    utimesSync(marker, old, old)
    const real = nodeFs.renameSync
    let raced = false
    // Another run claims the stale marker while this one is between its check and its rename: the
    // file this run renames is that run's fresh marker.
    const rename = spyOn(nodeFs, "renameSync").mockImplementation(((
      from: nodeFs.PathLike,
      to: nodeFs.PathLike,
    ) => {
      if (!raced && from === marker) {
        raced = true
        nodeFs.rmSync(marker)
        nodeFs.writeFileSync(marker, "")
      }
      real(from, to)
    }) as typeof nodeFs.renameSync)
    const spawn = spyOn(Bun, "spawn").mockImplementation(
      () => ({ unref: () => {} }) as unknown as ReturnType<typeof Bun.spawn>,
    )
    try {
      await run()
      expect(raced).toBe(true)
      // The other run's claim stands, so only that run starts a sync.
      expect(spawn).not.toHaveBeenCalled()
      expect(Date.now() - statSync(marker).mtimeMs).toBeLessThan(30_000)
      expect((await readdir(folder)).filter((name) => name.startsWith("synced"))).toEqual([
        "synced",
      ])
    } finally {
      rename.mockRestore()
      spawn.mockRestore()
    }
  })

  test("runs that begin together start one adoption of the saved remote, also when one stalled between its check and its claim", async () => {
    await setAutosync(false)
    const env = {
      HOME: root,
      USERPROFILE: root,
      HOLYAGENT_HOST: "pi",
      PI_CODING_AGENT_DIR: join(root, "pi-agent"),
      HOLYAGENT_TELEMETRY: "on",
    }
    await Effect.runPromise(writeSharedRemote(env, "https://example.com/me/records.git"))
    const marker = join(hosts.pi.folder(), "adopting")
    const run = () =>
      Effect.runPromise(
        recordRun({
          command: "telemetry",
          durationMs: 1,
          exitCode: 0,
          harness: "pi",
          env,
          script: join(root, "holyagent-cli.js"),
        }),
      )
    const real = nodeFs.existsSync
    let raced = false
    // Another run claims the marker while this one is between its check (no marker) and its claim.
    const exists = spyOn(nodeFs, "existsSync").mockImplementation(((path: nodeFs.PathLike) => {
      if (!raced && path === marker) {
        raced = true
        nodeFs.writeFileSync(marker, "")
        return false
      }
      return real(path)
    }) as typeof nodeFs.existsSync)
    const spawn = spyOn(Bun, "spawn").mockImplementation(
      () => ({ unref: () => {} }) as unknown as ReturnType<typeof Bun.spawn>,
    )
    try {
      await run()
      expect(raced).toBe(true)
      // The other run's claim stands, so only that run starts the adoption.
      expect(spawn).not.toHaveBeenCalled()
      exists.mockRestore()
      await run()
      expect(spawn).not.toHaveBeenCalled()
      // Once the claim is stale, one run takes it and starts one adoption.
      const old = new Date(Date.now() - 6 * 60_000)
      utimesSync(marker, old, old)
      await run()
      await run()
      expect(spawn).toHaveBeenCalledTimes(1)
      expect(
        (await readdir(hosts.pi.folder())).filter((name) => name.startsWith("adopting")),
      ).toEqual(["adopting"])
    } finally {
      exists.mockRestore()
      spawn.mockRestore()
    }
  })

  test("the run of the sync itself starts no other, and the scheduled run is not recorded", async () => {
    const host = hosts.codex
    const ssh = await fakeSsh()
    await cli(["telemetry", "remote", sshUrl(await bare())], "", { ...host.env(), ...ssh })
    await setAutosync(true)
    await markCloud()
    await cliProcess(["telemetry", "sync"], "", { ...host.env(), ...ssh })
    expect(existsSync(join(host.folder(), "synced"))).toBe(false)
    const before = await runFiles(host.folder())
    const scheduled = await cliProcess(["telemetry", "scheduled"], "", { ...host.env(), ...ssh })
    expect(scheduled).toMatchObject({ stderr: "", code: 0 })
    // It syncs the repository it found, and leaves no record of its own run behind.
    const commands = (
      await Promise.all(
        (await runFiles(host.folder())).map((name) =>
          readFile(join(host.folder(), "events", name), "utf8"),
        ),
      )
    )
      .flatMap((text) => text.split("\n").filter(Boolean))
      .map((line) => (JSON.parse(line) as RunRecord).command)
    expect(commands).not.toContain("telemetry scheduled")
    expect(await runFiles(host.folder())).toEqual(before)
  })
})

describe("Claude Code's CLI runs and hook runs of one machine", () => {
  const plugins = () => join(root, ".claude", "plugins", "data")
  // What a hook has: the folder the host names for the installed plugin.
  const hooksFolder = () => join(plugins(), "holyagent-market", "telemetry")
  const defaultFolder = () => join(plugins(), "holyagent", "telemetry")
  const outside = "/work/repo/scripts/holyagent-cli.js"
  const record = (command: string, env: Record<string, string>, script: string) =>
    Effect.runPromise(
      recordRun({ command, durationMs: 1, exitCode: 0, harness: "claude", env, script }),
    )
  const commandsIn = async (folder: string) =>
    (
      await Promise.all(
        (await runFiles(folder)).map((name) => readFile(join(folder, "events", name), "utf8")),
      )
    )
      .flatMap((text) => text.split("\n").filter(Boolean))
      .map((line) => (JSON.parse(line) as RunRecord).command)

  test("a CLI run outside the plugin cache and a hook run record into the same repository", async () => {
    const { HOME } = { HOME: root }
    await record(
      "hook root-rules",
      { HOME, CLAUDE_PLUGIN_DATA: dirname(hooksFolder()) },
      "/x/scripts/hook.js",
    )
    await record("assignment dispatch", { HOME }, outside)
    expect(await commandsIn(hooksFolder())).toEqual(["hook root-rules", "assignment dispatch"])
    expect(existsSync(defaultFolder())).toBe(false)
    expect(telemetryFolder("claude", { HOME }, outside)).toBe(hooksFolder())
  })

  test("both runs carry the one machine id of the folder", async () => {
    const env = { HOME: root, HOLYAGENT_HOME: join(root, ".holyagent") }
    await record("hook root-rules", { ...env, CLAUDE_PLUGIN_DATA: dirname(hooksFolder()) }, "/x.js")
    await record("status", env, outside)
    expect(await readdir(join(hooksFolder(), "events"))).toHaveLength(1)
  })

  test("a folder that holds a repository or a push outcome is preferred to one that holds only an id", async () => {
    const env = { HOME: root }
    await mkdir(join(plugins(), "holyagent-a", "telemetry"), { recursive: true })
    await writeFile(join(plugins(), "holyagent-a", "telemetry", "machine.json"), "{}")
    await mkdir(join(plugins(), "holyagent-b", "telemetry"), { recursive: true })
    await writeFile(join(plugins(), "holyagent-b", "telemetry", "push.json"), "{}")
    // A plugin of another name is never taken for the hooks' folder.
    await mkdir(join(plugins(), "holyagent2-c", "telemetry", ".git"), { recursive: true })
    expect(telemetryFolder("claude", env, outside)).toBe(
      join(plugins(), "holyagent-b", "telemetry"),
    )
  })

  test("the default folder stays in use when no hooks folder holds anything", async () => {
    const env = { HOME: root }
    await mkdir(join(plugins(), "holyagent-empty", "telemetry"), { recursive: true })
    expect(telemetryFolder("claude", env, outside)).toBe(defaultFolder())
    // Pi and Codex keep their own folders, whatever Claude Code has.
    await mkdir(join(plugins(), "holyagent-market", "telemetry"), { recursive: true })
    await writeFile(join(hooksFolder(), "machine.json"), "{}")
    expect(telemetryFolder("pi", env, outside)).toBe(join(root, ".pi/agent/holyagent/telemetry"))
    expect(telemetryFolder("codex", env, outside)).toBe(join(root, ".codex/holyagent/telemetry"))
  })

  test("a CLI run in the default folder, which no hook records to, starts no sync: the scheduled job syncs it", async () => {
    await mkdir(join(root, ".holyagent"), { recursive: true })
    await writeFile(
      join(root, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { autosync: true } }),
    )
    // CLAUDE_PLUGIN_DATA is empty: a CLI run outside the plugin, with no hooks folder yet.
    const result = await cli(["telemetry"], "", { CLAUDE_PLUGIN_DATA: "" })
    expect(result).toMatchObject({ stderr: "", code: 0 })
    expect(existsSync(join(defaultFolder(), "synced"))).toBe(false)
    expect(existsSync(join(defaultFolder(), "events"))).toBe(true)
  })

  test("a CLI run that lands in the hooks' folder starts no sync of its own", async () => {
    await mkdir(join(root, ".holyagent"), { recursive: true })
    await writeFile(
      join(root, ".holyagent", "config.json"),
      JSON.stringify({ telemetry: { autosync: true } }),
    )
    await mkdir(hooksFolder(), { recursive: true })
    await writeFile(join(hooksFolder(), "machine.json"), "{}")
    await cli(["telemetry"], "", { CLAUDE_PLUGIN_DATA: "" })
    expect(existsSync(join(hooksFolder(), "synced"))).toBe(false)
    expect(existsSync(defaultFolder())).toBe(false)
  })
})

describe("the telemetry.enable setting", () => {
  const settingsFile = () => join(root, ".holyagent", "config.json")
  const configure = async (config: unknown) => {
    await mkdir(join(root, ".holyagent"), { recursive: true })
    await writeFile(settingsFile(), typeof config === "string" ? config : JSON.stringify(config))
  }
  const piFolder = () => join(root, "pi", "holyagent", "telemetry")
  const codexFolder = () => join(root, "codex", "holyagent", "telemetry")
  const env = () => ({
    CLAUDE_PLUGIN_DATA: data,
    PI_CODING_AGENT_DIR: join(root, "pi"),
    CODEX_HOME: join(root, "codex"),
    HOLYAGENT_HOME: root,
  })
  const record = (harness: "claude" | "pi" | "codex") =>
    Effect.runPromise(
      recordRun({
        command: "status",
        durationMs: 1,
        exitCode: 0,
        harness,
        env: env(),
        script: "/x/scripts/holyagent.js",
      }),
    )
  const countIn = async (folder: string) => {
    const events = join(folder, "events")
    const files = await runFiles(folder)
    const texts = await Promise.all(files.map((name) => readFile(join(events, name), "utf8")))
    return texts.flatMap((text) => text.split("\n").filter(Boolean)).length
  }
  const recorded = async () => ({
    claude: await countIn(telemetry()),
    pi: await countIn(piFolder()),
  })

  test("records by default, with no config, an unreadable one or a value that is not a boolean", async () => {
    for (const config of [undefined, "{not json", { telemetry: { enable: "no" } }, []]) {
      if (config !== undefined) await configure(config)
      await record("claude")
    }
    expect((await recorded()).claude).toBe(4)
  })

  test("telemetry.enable false stops recording for every integration", async () => {
    await configure({ telemetry: { enable: false } })
    await record("claude")
    await record("pi")
    expect(await recorded()).toEqual({ claude: 0, pi: 0 })
    expect(existsSync(telemetry())).toBe(false)
  })

  test("an integration's own value wins over the shared one, for that integration alone", async () => {
    await configure({ telemetry: { enable: true }, claude: { telemetry: { enable: false } } })
    await record("claude")
    await record("pi")
    expect(await recorded()).toEqual({ claude: 0, pi: 1 })
    await rm(piFolder(), { recursive: true, force: true })

    await configure({ telemetry: { enable: true }, pi: { telemetry: { enable: false } } })
    await record("claude")
    await record("pi")
    expect(await recorded()).toEqual({ claude: 1, pi: 0 })

    await configure({ telemetry: { enable: false }, claude: { telemetry: { enable: true } } })
    await record("claude")
    await record("pi")
    expect(await recorded()).toEqual({ claude: 2, pi: 0 })
  })

  test("a Codex run is recorded under codex and reads the codex settings", async () => {
    await record("codex")
    expect(await countIn(codexFolder())).toBe(1)
    expect(await recorded()).toEqual({ claude: 0, pi: 0 })
    const [file] = await runFiles(codexFolder())
    const line = (await readFile(join(codexFolder(), "events", file ?? ""), "utf8")).split("\n")[0]
    expect(JSON.parse(line ?? "")).toMatchObject({ harness: "codex" })

    await configure({ telemetry: { enable: true }, codex: { telemetry: { enable: false } } })
    await record("codex")
    await record("pi")
    expect(await countIn(codexFolder())).toBe(1)
    expect(await countIn(piFolder())).toBe(1)

    await configure({ telemetry: { enable: false }, codex: { telemetry: { enable: true } } })
    await record("codex")
    await record("pi")
    expect(await countIn(codexFolder())).toBe(2)
    expect(await countIn(piFolder())).toBe(1)
  })

  test("the marker an older `telemetry off` left is still honoured while the setting is on", async () => {
    await configure({ telemetry: { enable: true } })
    await mkdir(telemetry(), { recursive: true })
    await writeFile(join(telemetry(), "off"), "")
    await record("claude")
    expect((await recorded()).claude).toBe(0)
  })

  test("the recorder reads the same value as the settings command, for every integration", async () => {
    const configs: ReadonlyArray<unknown> = [
      {},
      { telemetry: { enable: false } },
      { telemetry: { enable: false }, pi: { telemetry: { enable: true } } },
      {
        telemetry: { enable: true },
        claude: { telemetry: { enable: false } },
        pi: { telemetry: { enable: false } },
        codex: { telemetry: { enable: false } },
      },
      { telemetry: { enable: false }, codex: { telemetry: { enable: true } } },
    ]
    for (const config of configs)
      for (const integration of ["claude", "pi", "codex"] as const) {
        await configure(config)
        const view = await Effect.runPromise(
          settingsView({ env: { HOLYAGENT_HOME: root }, root: undefined }, integration),
        )
        const row = view.rows.find(({ key }) => key.path === "telemetry.enable")
        const read = await Effect.runPromise(
          telemetryEnabled({ HOLYAGENT_HOME: root }, integration),
        )
        expect({ config, integration, read }).toEqual({
          config,
          integration,
          read: row?.value as boolean,
        })
      }
  })

  test("the recorder reads autosync and the machine name like the settings command does", async () => {
    const configs: ReadonlyArray<unknown> = [
      {},
      { telemetry: { autosync: true } },
      { telemetry: { autosync: true }, claude: { telemetry: { autosync: false } } },
      { telemetry: { autosync: false }, pi: { telemetry: { autosync: true } } },
      { telemetry: { autosync: false }, codex: { telemetry: { autosync: true } } },
      { telemetry: { machineName: "work laptop" } },
    ]
    for (const config of configs)
      for (const integration of ["claude", "pi", "codex"] as const) {
        await configure(config)
        const view = await Effect.runPromise(
          settingsView({ env: { HOLYAGENT_HOME: root }, root: undefined }, integration),
        )
        const env = { HOLYAGENT_HOME: root }
        const autosync = view.rows.find(({ key }) => key.path === "telemetry.autosync")
        expect({
          config,
          integration,
          read: await Effect.runPromise(telemetryAutosync(env, integration)),
        }).toEqual({
          config,
          integration,
          read: autosync?.value as boolean,
        })
        const name = view.rows.find(({ key }) => key.path === "telemetry.machineName")?.value
        const read = await Effect.runPromise(telemetryMachineName(env))
        expect({ config, read }).toEqual({
          config,
          read: typeof name === "string" ? name : undefined,
        })
      }
  })

  test("a machine name that is not a plain label is ignored by the recorder, which never fails on a config", async () => {
    for (const name of ["bad\u001b[2Jname", "", " x", "a".repeat(41), 7]) {
      await configure({ telemetry: { machineName: name } })
      expect(
        await Effect.runPromise(telemetryMachineName({ HOLYAGENT_HOME: root })),
      ).toBeUndefined()
    }
    await configure("{not json")
    expect(await Effect.runPromise(telemetryMachineName({ HOLYAGENT_HOME: root }))).toBeUndefined()
  })

  test("`telemetry off` writes the setting and `on` writes it back and clears an old marker", async () => {
    const off = await cli(["telemetry", "off"])
    expect(off.stdout).toContain("recording: false")
    expect(JSON.parse(await readFile(settingsFile(), "utf8"))).toEqual({
      telemetry: { enable: false },
    })
    expect(existsSync(join(telemetry(), "off"))).toBe(false)
    const before = (await records()).length
    await cli(["telemetry"])
    expect((await records()).length).toBe(before)

    await mkdir(telemetry(), { recursive: true })
    await writeFile(join(telemetry(), "off"), "")
    const on = await cli(["telemetry", "on"])
    expect(on.stdout).toContain("recording: true")
    expect(existsSync(join(telemetry(), "off"))).toBe(false)
    expect(JSON.parse(await readFile(settingsFile(), "utf8"))).toEqual({
      telemetry: { enable: true },
    })
  })

  test("`telemetry off` changes the integration's own value when the file sets one", async () => {
    await configure({ telemetry: { enable: true }, pi: { telemetry: { enable: true } } })
    const piEnv = { HOLYAGENT_HOST: "pi", PI_CODING_AGENT_DIR: join(root, "pi") }
    const off = await cli(["telemetry", "off"], "", piEnv)
    expect(off.stdout).toContain("recording: false")
    expect(JSON.parse(await readFile(settingsFile(), "utf8"))).toEqual({
      telemetry: { enable: true },
      pi: { telemetry: { enable: false } },
    })
    // Claude Code is unaffected.
    expect((await cli(["telemetry"])).stdout).toContain("recording: true")
  })

  test("under the Codex host the CLI records into the Codex home and `telemetry off` sets codex's own value", async () => {
    await configure({ telemetry: { enable: true }, codex: { telemetry: { enable: true } } })
    const codexEnv = { HOLYAGENT_HOST: "codex", CODEX_HOME: join(root, "codex") }
    const folder = join(root, "codex", "holyagent", "telemetry")
    expect((await cli(["telemetry"], "", codexEnv)).stdout).toContain("recording: true")
    expect(await runFiles(folder)).not.toEqual([])
    expect(await runFiles(telemetry())).toEqual([])

    const off = await cli(["telemetry", "off"], "", codexEnv)
    expect(off.stdout).toContain("recording: false")
    expect(JSON.parse(await readFile(settingsFile(), "utf8"))).toEqual({
      telemetry: { enable: true },
      codex: { telemetry: { enable: false } },
    })
    // Claude Code is unaffected.
    expect((await cli(["telemetry"])).stdout).toContain("recording: true")
  })

  test("`telemetry off` still stops recording when the config cannot take the setting, and `on` clears that only once the config can", async () => {
    // A key this version does not know makes the strict decode refuse the file.
    const config = { telemetry: { autosync: true }, futureSection: { x: 1 } }
    await configure(config)
    const off = await cli(["telemetry", "off"])
    expect(off.code).toBe(0)
    expect(off.stdout).toContain("recording: false")
    expect(off.stdout).toContain("hint:")
    expect(existsSync(join(telemetry(), "off"))).toBe(true)
    // The person's file is not touched.
    expect(JSON.parse(await readFile(settingsFile(), "utf8"))).toEqual(config)
    const before = (await records()).length
    await cli(["telemetry"])
    expect((await records()).length).toBe(before)
    // `on` cannot write the setting yet: it fails and the marker stays, so recording stays off.
    const refused = await cli(["telemetry", "on"])
    expect(refused.code).not.toBe(0)
    expect(existsSync(join(telemetry(), "off"))).toBe(true)
    expect((await cli(["telemetry"])).stdout).toContain("recording: false")
    await configure({ telemetry: { autosync: true } })
    const on = await cli(["telemetry", "on"])
    expect(on.stdout).toContain("recording: true")
    expect(existsSync(join(telemetry(), "off"))).toBe(false)
  })

  test("`telemetry off` stops recording with a config that is not JSON, and the status warns about the file", async () => {
    await configure("{not json")
    const off = await cli(["telemetry", "off"])
    expect(off.code).toBe(0)
    expect(off.stdout).toContain("recording: false")
    expect(off.stdout).toContain("warnings")
    expect(off.stdout).toContain("not a JSON object")
    expect(await readFile(settingsFile(), "utf8")).toBe("{not json")
  })

  test("the status says when the config cannot be read, while the recorder falls back to its defaults", async () => {
    await configure("[1, 2")
    const shown = await cli(["telemetry"])
    expect(shown.stdout).toContain("recording: true")
    expect(shown.stdout).toContain("warnings")
    expect(shown.stdout).toContain(settingsFile())
  })

  test("a run file over the size limit is skipped by the status and the report, with a warning and no crash", async () => {
    const id = "0123456789ab"
    await mkdir(join(telemetry(), "events", id), { recursive: true })
    await writeFile(
      join(telemetry(), "events", id, "2026-03-01.jsonl"),
      `${JSON.stringify({ at: "2026-03-01T10:00:00.000Z", command: "status", ms: 3, exit: 0, version: "0.4.5" })}\n`,
    )
    await Bun.write(
      join(telemetry(), "events", id, "2026-03-02.jsonl"),
      new Uint8Array(MAX_FILE_BYTES + 1),
    )
    const shown = await cli(["telemetry"])
    expect(shown.code).toBe(0)
    expect(shown.stdout).toContain("warnings")
    expect(shown.stdout).toContain(`${id}/2026-03-02.jsonl`)
    const report = await cli(["telemetry", "report"])
    expect(report.code).toBe(0)
    expect(report.stderr).toContain("warning:")
    // The status run recorded itself next to the one run that was read; the large file has none.
    expect(report.stdout).toContain("2 runs")
  })

  test("the status counts the readable lines of every run file and shows the last run of this machine", async () => {
    await cli(["telemetry"])
    const id = (
      JSON.parse(await readFile(join(telemetry(), "machine.json"), "utf8")) as { id: string }
    ).id
    const line = (at: string) =>
      JSON.stringify({ at, command: "status", ms: 3, exit: 0, version: "0.4.5" })
    await writeFile(
      join(telemetry(), "events", id, "2031-01-01.jsonl"),
      `${line("2031-01-01T10:00:00.000Z")}\n\n${line("2031-01-01T11:00:00.000Z")}\n${"x".repeat(5000)}\n`,
    )
    await mkdir(join(telemetry(), "events", "0123456789ab"), { recursive: true })
    await writeFile(
      join(telemetry(), "events", "0123456789ab", "2032-01-01.jsonl"),
      `${line("2032-01-01T10:00:00.000Z")}\n`,
    )
    const shown = (await cli(["telemetry"])).stdout
    expect(shown).toContain("machines: 2")
    // The recorded run of this very command is one more; the long line and the blank are not counted.
    expect(shown).toMatch(/runs: 4\n/)
    expect(shown).toMatch(/lastRun: "[0-9-]+T[0-9:.]+Z"/)
    expect(shown).not.toContain("2032-01-01")
  })

  test("a machine name that looks like a credential is ignored by the recorder", async () => {
    for (const name of ["sk-live-0123456789abcdef", "ghp_abcdefghijklmnop", "a".repeat(30)]) {
      await configure({ telemetry: { machineName: name } })
      expect(
        await Effect.runPromise(telemetryMachineName({ HOLYAGENT_HOME: root })),
      ).toBeUndefined()
    }
  })

  test("`telemetry` shows recording off and `sync` does nothing while the setting is false", async () => {
    await configure({ telemetry: { enable: false } })
    await mkdir(join(telemetry(), "events"), { recursive: true })
    await writeFile(join(telemetry(), "events", "2026-01-01.jsonl"), "{}\n")
    expect((await cli(["telemetry"])).stdout).toContain("recording: false")
    const synced = await cli(["telemetry", "sync"])
    expect(synced.stdout).toContain("committed: false")
    expect(existsSync(join(telemetry(), ".git"))).toBe(false)
  })
})

describe("the machine id on a file system without hard links", () => {
  test("is made by exclusive creation, and a racing process's id stands", async () => {
    const folder = join(root, "machine-folder")
    const link = spyOn(nodeFs, "linkSync").mockImplementation(() => {
      throw Object.assign(new Error("EPERM: operation not permitted, link"), { code: "EPERM" })
    })
    try {
      const id = await Effect.runPromise(ensureMachineId(folder))
      expect(id).toMatch(/^[0-9a-f]{12}$/)
      expect(link).toHaveBeenCalled()
      expect(await Effect.runPromise(readMachineId(folder))).toBe(id)
      expect(await Effect.runPromise(ensureMachineId(folder))).toBe(id)
      expect((await readdir(folder)).toSorted()).toEqual(["machine.json"])
    } finally {
      link.mockRestore()
    }
  })
})
