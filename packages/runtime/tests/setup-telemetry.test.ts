import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import type { SetupTuiLoader } from "../src/cli/types.ts"
import type { Choices, SetupTuiModule, TuiInput } from "../src/setup/tui/types.ts"
import { askTelemetryChoices, TelemetryPrompt } from "../src/telemetry/choices.ts"
import { telemetryFolder } from "../src/telemetry/folder.ts"
import { recordRun } from "../src/telemetry/record.ts"
import { adoptableRemote } from "../src/telemetry/shared-remote.ts"
import { type GhOptions, scratch, writeGhStub, writePiProbeExecutable } from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-choices-")
  home = made.directory
  remove = made.remove
  await mkdir(join(home, "bin"), { recursive: true })
  if (process.platform !== "win32") {
    await mkdir(join(home, "git-bin"), { recursive: true })
    await symlink(GIT, join(home, "git-bin", "git"))
  }
})
afterEach(() => remove())

/**
 * Git is linked alone into a folder of its own, so the PATH the tests give the CLI holds no other
 * tool from git's folder: on a machine where `gh` sits beside `git` (CI runners), a shared folder
 * would make "gh is not installed" untestable. Windows, where a file link needs a privilege and the
 * gh tests are skipped, keeps git's own folder.
 */
const GIT = Bun.which("git") ?? process.execPath
const gitFolder = () => (process.platform === "win32" ? dirname(GIT) : join(home, "git-bin"))
const config = () => join(home, ".holyagent", "config.json")
const readConfig = async (): Promise<Record<string, unknown>> =>
  (await Bun.file(config()).exists()) ? ((await Bun.file(config()).json()) as never) : {}

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  CODEX_HOME: join(home, "codex"),
  PATH: [join(home, "bin"), gitFolder(), dirname(process.execPath)].join(delimiter),
  TERM: "xterm",
  GIT_CONFIG_GLOBAL: join(home, "no-gitconfig"),
  GIT_CONFIG_NOSYSTEM: "1",
  ...extra,
})

/** The telemetry folder a harness records into, for the environment the tests use. */
const folderOf = (harness: "claude" | "pi" | "codex") =>
  telemetryFolder(harness, environment(), "/not/a/plugin/cache/script.js")

/** The `origin` URL of a telemetry repository, or undefined when it has none. */
const originOf = async (folder: string): Promise<string | undefined> => {
  const result = await $`git -C ${folder} remote get-url origin`.quiet().nothrow()
  return result.exitCode === 0 ? result.stdout.toString().trim() : undefined
}

/** The public entry with a terminal attached and no way to read an answer: any prompt dies. */
const publicCli = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: home,
        env: environment(extra),
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("telemetry flags must not read stdin"),
        setupTui: () => Effect.die("telemetry flags must not open the TUI"),
      },
      "public",
    ),
  )

const CLAUDE = ["setup", "claude", "--non-interactive", "--skip-ctx7"] as const

const stubGh = (options: GhOptions = {}) => writeGhStub(home, options)

describe("setup telemetry flags", () => {
  test("--telemetry true|false writes telemetry.enable and says so, and a repeat changes nothing", async () => {
    const off = await publicCli([...CLAUDE, "--telemetry", "false"])
    expect(off.code, off.stdout + off.stderr).toBe(0)
    expect(off.stdout).toContain("+ telemetry: recording is off (telemetry.enable false)")
    expect(await readConfig()).toEqual({ telemetry: { enable: false } })
    const again = await publicCli([...CLAUDE, "--telemetry", "false"])
    expect(again.stdout).toContain("= telemetry: recording is already off")
    const on = await publicCli([...CLAUDE, "--telemetry", "true"])
    expect(on.code, on.stdout + on.stderr).toBe(0)
    expect(on.stdout).toContain("+ telemetry: recording is on (telemetry.enable true)")
    expect(await readConfig()).toEqual({ telemetry: { enable: true } })
  })

  test("--telemetry off falls back to the marker when the config cannot take it, as `telemetry off` does", async () => {
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(config(), "not json")
    const result = await publicCli([...CLAUDE, "--telemetry", "false"])
    expect(result.stdout).toContain("Recording is stopped with a marker file instead")
    expect(await Bun.file(join(folderOf("claude"), "off")).exists()).toBe(true)
  })

  test("--telemetry-autosync true|false writes telemetry.autosync", async () => {
    const on = await publicCli([...CLAUDE, "--telemetry-autosync", "true"])
    expect(on.code, on.stdout + on.stderr).toBe(0)
    expect(on.stdout).toContain("+ telemetry: background sync is on (telemetry.autosync true)")
    expect(await readConfig()).toEqual({ telemetry: { autosync: true } })
    const off = await publicCli([...CLAUDE, "--telemetry-autosync", "false"])
    expect(off.stdout).toContain("+ telemetry: background sync is off (telemetry.autosync false)")
    expect(await readConfig()).toEqual({ telemetry: { autosync: false } })
  })

  test("on and off, which 0.4.5 took, and yes and no stay accepted for both flags", async () => {
    for (const [word, value] of [
      ["off", false],
      ["on", true],
      ["no", false],
      ["yes", true],
    ] as const) {
      const result = await publicCli([...CLAUDE, "--telemetry", word, "--telemetry-autosync", word])
      expect({ word, code: result.code, err: result.stderr }).toEqual({ word, code: 0, err: "" })
      expect(await readConfig()).toEqual({ telemetry: { enable: value, autosync: value } })
    }
  })

  test("the usage names true|false for the flags, not on|off", async () => {
    const bad = await publicCli([...CLAUDE, "--telemetry", "maybe"])
    expect(bad.stderr + bad.stdout).toContain("[--telemetry true|false]")
    expect(bad.stderr + bad.stdout).toContain("[--telemetry-autosync true|false]")
    expect(bad.stderr + bad.stdout).not.toMatch(/--telemetry(-autosync)? on\|off/)
  })

  test("an omitted flag changes nothing that is set and prints nothing about telemetry but the job", async () => {
    await mkdir(join(home, ".holyagent"), { recursive: true })
    const before = JSON.stringify({ telemetry: { enable: false, autosync: true } })
    await writeFile(config(), before)
    await publicCli([...CLAUDE, "--telemetry-remote", "https://example.com/me/records.git"])
    const result = await publicCli([...CLAUDE])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    // The sync is on, so setup looks at its job; this run's home is not the account's own, so it
    // says that it schedules nothing (schedule.test.ts and setup-schedule.test.ts cover the job).
    expect(result.stdout.split("\n").filter((line) => /telemetry/i.test(line))).toEqual([
      expect.stringMatching(
        /^~ telemetry: background sync is not scheduled: this run's home is not/,
      ),
    ])
    expect(await Bun.file(config()).text()).toBe(before)
    expect(await originOf(folderOf("claude"))).toBe("https://example.com/me/records.git")
  })

  test("without any telemetry flag a fresh setup writes no telemetry setting and makes no repository", async () => {
    const result = await publicCli([...CLAUDE])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).not.toMatch(/telemetry/i)
    expect(await Bun.file(config()).exists()).toBe(false)
    expect(await Bun.file(join(folderOf("claude"), ".git")).exists()).toBe(false)
  })

  test("--telemetry-remote <url> sets origin through the rule of `telemetry remote`", async () => {
    const url = "https://example.com/me/records.git"
    const result = await publicCli([...CLAUDE, "--telemetry-remote", url])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain(`+ telemetry: remote set to ${url}`)
    expect(await originOf(folderOf("claude"))).toBe(url)
    const again = await publicCli([...CLAUDE, "--telemetry-remote", url])
    expect(again.stdout).toContain(`= telemetry: remote is already ${url}`)
    const moved = await publicCli([...CLAUDE, "--telemetry-remote", "git@example.com:me/new.git"])
    expect(moved.stdout).toContain(`remote set to git@example.com:me/new.git (was ${url})`)
  })

  describe("the remote the bunx cloud setup line sets, and the repository the plugin hooks record into", () => {
    // The line runs from bunx's cache, before Claude Code starts and before the plugin's data folder
    // exists; the hooks then record into `${CLAUDE_PLUGIN_DATA}`, named `<plugin>-<marketplace>` for
    // whichever marketplace the plugin came from (`holyagent-synced` in a claude.ai container).
    const url = "https://example.com/me/records.git"
    const data = () => join(home, "claude", "plugins", "data", "holyagent-synced")
    const hooks = () => join(data(), "telemetry")
    const saved = () => join(home, ".holyagent", "telemetry", "remote.json")
    const started = () => join(hooks(), "adopting")
    const LINE = ["setup", "claude", "--cloud", "--non-interactive", "--skip-ctx7"] as const
    const MAIN = new URL("../src/cli/main.ts", import.meta.url).pathname

    /** The run the entry of the session-start hook records once it has replied. */
    const hookRun = () =>
      Effect.runPromise(
        recordRun({
          command: "hook session-start",
          durationMs: 5,
          exitCode: 0,
          harness: "claude",
          env: environment({ CLAUDE_PLUGIN_DATA: data() }),
          script: MAIN,
        }),
      )

    /** The run files of a telemetry folder, as one text. */
    const recorded = async (folder: string) => {
      if (!existsSync(join(folder, "events"))) return ""
      const files = await Array.fromAsync(new Bun.Glob("events/*/*.jsonl").scan({ cwd: folder }))
      return (await Promise.all(files.map((file) => Bun.file(join(folder, file)).text()))).join("")
    }

    /** Waits, 25 s at most, for the process the hook started to add the remote and record its run. */
    const added = async (folder: string) => {
      for (let waited = 0; waited < 25_000; waited += 50) {
        if ((await recorded(folder)).includes('"command":"telemetry remote"')) return
        await Bun.sleep(50)
      }
      throw new Error(`nothing added a remote to ${folder}`)
    }

    test("reaches the hooks' repository, whatever the data folder is called, and the setup run made none for the hooks", async () => {
      const result = await publicCli([...LINE, "--telemetry-remote", url])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(result.stdout).toContain(`+ telemetry: remote set to ${url}`)
      expect(existsSync(data())).toBe(false)
      await hookRun()
      await added(hooks())
      expect(await originOf(hooks())).toBe(url)
    }, 30_000)

    test("a repository of the hooks that has an origin of its own keeps it", async () => {
      await mkdir(hooks(), { recursive: true })
      await $`git init -q ${hooks()}`.quiet()
      await $`git -C ${hooks()} remote add origin git@example.com:me/own.git`.quiet()
      const result = await publicCli([...LINE, "--telemetry-remote", url])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      await hookRun()
      // Nothing starts the run that would add a remote, and the origin is the one it had.
      expect(existsSync(started())).toBe(false)
      expect(await originOf(hooks())).toBe("git@example.com:me/own.git")
    })

    test("--telemetry-remote none takes the choice back, and a dry run saves nothing", async () => {
      const dry = await publicCli([...LINE, "--dry-run", "--telemetry-remote", url])
      expect(dry.code, dry.stdout + dry.stderr).toBe(0)
      expect(existsSync(saved())).toBe(false)
      await hookRun()
      expect(existsSync(started())).toBe(false)
      expect(await originOf(hooks())).toBeUndefined()
      await publicCli([...LINE, "--telemetry-remote", url])
      expect(existsSync(saved())).toBe(true)
      const none = await publicCli([...LINE, "--telemetry-remote", "none"])
      expect(none.code, none.stdout + none.stderr).toBe(0)
      expect(existsSync(saved())).toBe(false)
      await hookRun()
      expect(existsSync(started())).toBe(false)
      expect(await originOf(hooks())).toBeUndefined()
    })
  })

  describe("the remote kept for every harness of the machine", () => {
    const url = "https://example.com/me/records.git"
    const saved = () => join(home, ".holyagent", "telemetry", "remote.json")
    /** A command of the CLI as a harness runs it, such as the background run that adopts the remote. */
    const hostCli = (argv: ReadonlyArray<string>, harness: "claude" | "pi" | "codex" = "claude") =>
      Effect.runPromise(
        run(argv, {
          cwd: home,
          env: environment({ HOLYAGENT_HOST: harness }),
          stdin: Effect.die("telemetry commands read no input"),
        }),
      )

    test("--telemetry-remote none also removes the origin another harness adopted, and keeps one that is its own", async () => {
      expect((await publicCli([...CLAUDE, "--telemetry-remote", url])).code).toBe(0)
      // Pi's repository had none and takes the saved remote, as the run a Pi command starts does.
      const adopted = await hostCli(["telemetry", "remote", url, "--adopt"], "pi")
      expect(adopted.code, adopted.stdout + adopted.stderr).toBe(0)
      expect(await originOf(folderOf("pi"))).toBe(url)
      // Codex's repository has an origin the person set there, which is no business of this setup.
      const own = "git@example.com:me/own.git"
      await mkdir(folderOf("codex"), { recursive: true })
      await $`git init -q ${folderOf("codex")}`.quiet()
      await $`git -C ${folderOf("codex")} remote add origin ${own}`.quiet()

      const dry = await publicCli([...CLAUDE, "--dry-run", "--telemetry-remote", "none"])
      expect(dry.code, dry.stdout + dry.stderr).toBe(0)
      expect(await originOf(folderOf("pi"))).toBe(url)
      expect(existsSync(saved())).toBe(true)

      const none = await publicCli([...CLAUDE, "--telemetry-remote", "none"])
      expect(none.code, none.stdout + none.stderr).toBe(0)
      expect(none.stdout).toContain("- telemetry: remote removed from the pi repository too")
      expect(none.stdout).not.toContain("codex")
      expect(existsSync(saved())).toBe(false)
      expect(await originOf(folderOf("claude"))).toBeUndefined()
      expect(await originOf(folderOf("pi"))).toBeUndefined()
      expect(await originOf(folderOf("codex"))).toBe(own)
    })

    test("--telemetry-remote none removes what another harness adopted even when this harness has no origin", async () => {
      expect((await publicCli([...CLAUDE, "--telemetry-remote", url])).code).toBe(0)
      expect((await hostCli(["telemetry", "remote", url, "--adopt"], "pi")).code).toBe(0)
      await $`git -C ${folderOf("claude")} remote remove origin`.quiet()
      const none = await publicCli([...CLAUDE, "--telemetry-remote", "none"])
      expect(none.code, none.stdout + none.stderr).toBe(0)
      expect(await originOf(folderOf("pi"))).toBeUndefined()
      expect(existsSync(saved())).toBe(false)
    })

    test("telemetry remote <url> saves the URL for the other harnesses too, and the adopting run leaves the saved one as it is", async () => {
      expect((await publicCli([...CLAUDE, "--telemetry-remote", url])).code).toBe(0)
      const other = "https://example.com/me/other.git"
      const set = await hostCli(["telemetry", "remote", other])
      expect(set.code, set.stdout + set.stderr).toBe(0)
      expect(await Bun.file(saved()).json()).toEqual({ url: other })
      // A harness with no origin now adopts the new URL, not the one setup first saved.
      expect(await Effect.runPromise(adoptableRemote(folderOf("pi"), environment()))).toBe(other)
      expect((await hostCli(["telemetry", "remote", other, "--adopt"], "pi")).code).toBe(0)
      expect(await originOf(folderOf("pi"))).toBe(other)
      expect(await Bun.file(saved()).json()).toEqual({ url: other })
    })

    test.skipIf(process.platform === "win32")(
      "a run that added the origin beside `telemetry remote` neither fails it nor is reported as a failure",
      async () => {
        // The first `git remote add origin` of each case is preceded by the same command from another
        // process, as when the run that adopts the saved remote starts while `telemetry remote` runs.
        const marker = join(home, "bin", "git.raced")
        await writeFile(
          join(home, "bin", "git"),
          `#!/bin/sh\ncase " $* " in\n  *" remote add origin "*)\n    if [ ! -e "${marker}" ]; then : > "${marker}"; "${GIT}" "$@" >/dev/null 2>&1; fi ;;\nesac\nexec "${GIT}" "$@"\n`,
        )
        await chmod(join(home, "bin", "git"), 0o755)

        const set = await hostCli(["telemetry", "remote", url], "pi")
        expect(set.code, set.stdout + set.stderr).toBe(0)
        expect(await originOf(folderOf("pi"))).toBe(url)

        await rm(marker)
        const adopted = await hostCli(["telemetry", "remote", url, "--adopt"], "codex")
        expect(adopted.code, adopted.stdout + adopted.stderr).toBe(0)
        expect(await originOf(folderOf("codex"))).toBe(url)
        // A failure of the adoption is what `telemetry` shows as the last outcome: there is none.
        expect(existsSync(join(folderOf("codex"), "push.json"))).toBe(false)
      },
    )

    test("a saved remote that cannot be written is a `!` line and leaves no temporary file behind", async () => {
      await mkdir(saved(), { recursive: true })
      const result = await publicCli([...CLAUDE, "--telemetry-remote", url])
      expect(result.stdout).toContain(
        "! telemetry: could not keep the remote for the other repositories",
      )
      expect(await readdir(dirname(saved()))).toEqual(["remote.json"])
    })
  })

  test("a remote that `telemetry remote` would refuse is a usage error and writes nothing", async () => {
    for (const bad of ["http://example.com/me/r", "file:///tmp/r", "/tmp/r", "https://u:p@h/r"]) {
      const result = await publicCli([...CLAUDE, "--telemetry-remote", bad])
      expect(result.code, bad).toBe(2)
      expect(result.stderr + result.stdout).toContain("--telemetry-remote")
    }
    expect(await Bun.file(join(folderOf("claude"), ".git")).exists()).toBe(false)
    expect(await Bun.file(join(home, "claude", "settings.json")).exists()).toBe(false)
  })

  test("--telemetry-remote none removes the remote and keeps the records, and says so when there is none", async () => {
    await publicCli([...CLAUDE, "--telemetry-remote", "https://example.com/me/records.git"])
    const none = await publicCli([...CLAUDE, "--telemetry-remote", "none"])
    expect(none.code, none.stdout + none.stderr).toBe(0)
    expect(none.stdout).toContain("- telemetry: remote https://example.com/me/records.git removed")
    expect(await originOf(folderOf("claude"))).toBeUndefined()
    const again = await publicCli([...CLAUDE, "--telemetry-remote", "none"])
    expect(again.stdout).toContain("= telemetry: no remote is set")
  })

  test("a value other than true or false is refused with the usage", async () => {
    for (const flag of ["--telemetry", "--telemetry-autosync"]) {
      const result = await publicCli([...CLAUDE, flag, "maybe"])
      expect(result.code).toBe(2)
      expect(result.stderr + result.stdout).toContain(`Invalid value for ${flag}: maybe`)
    }
  })

  test("--undo takes no telemetry flag", async () => {
    const result = await publicCli(["setup", "claude", "--undo", "--telemetry", "false"])
    expect(result.code).toBe(2)
    expect(result.stderr + result.stdout).toContain("--undo takes no telemetry flag")
  })

  test("--dry-run describes the choices, writes nothing and never runs gh", async () => {
    const calls = await stubGh()
    const result = await publicCli([
      ...CLAUDE,
      "--dry-run",
      "--telemetry",
      "false",
      "--telemetry-remote",
      "create",
      "--telemetry-autosync",
      "true",
    ])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(result.stdout).toContain("~ telemetry: would turn recording off")
    expect(result.stdout).toContain("~ telemetry: would make the private repository")
    expect(result.stdout).toContain("~ telemetry: would turn the background sync on")
    expect(await calls()).toEqual([])
    expect(await Bun.file(config()).exists()).toBe(false)
    expect(await Bun.file(join(folderOf("claude"), ".git")).exists()).toBe(false)
  })

  test("setup pi and setup codex take the same flags and use their own harness's override and folder", async () => {
    await mkdir(join(home, ".holyagent"), { recursive: true })
    await writeFile(config(), JSON.stringify({ pi: { telemetry: { enable: true } } }))
    const pi = await publicCli([
      "setup",
      "pi",
      "--non-interactive",
      "--skip-ctx7",
      "--telemetry",
      "false",
    ])
    expect(pi.stdout).toContain("+ telemetry: recording is off")
    expect(await readConfig()).toEqual({ pi: { telemetry: { enable: false } } })
    const url = "https://example.com/me/codex.git"
    const codex = await publicCli([
      "setup",
      "codex",
      "--cloud",
      "--skip-ctx7",
      "--telemetry-remote",
      url,
      "--telemetry-autosync",
      "true",
    ])
    expect(codex.code, codex.stdout + codex.stderr).toBe(0)
    expect(codex.stdout).toContain(`+ telemetry: remote set to ${url}`)
    expect(await originOf(folderOf("codex"))).toBe(url)
    expect(await originOf(folderOf("pi"))).toBeUndefined()
    expect(await readConfig()).toEqual({
      pi: { telemetry: { enable: false } },
      telemetry: { autosync: true },
    })
  })
})

describe.skipIf(process.platform === "win32")(
  "setup creates a private telemetry repository",
  () => {
    const CREATE = [...CLAUDE, "--telemetry-remote", "create"] as const

    test("runs gh only when chosen, makes it private and sets it as the remote", async () => {
      const calls = await stubGh()
      await publicCli([...CLAUDE, "--telemetry", "true"])
      expect(await calls()).toEqual([])
      const result = await publicCli(CREATE)
      expect(result.code, result.stdout + result.stderr).toBe(0)
      const url = "https://github.com/octo/holyagent-telemetry"
      expect(result.stdout).toContain(
        `+ telemetry: created private repository octo/holyagent-telemetry and set the remote to ${url}`,
      )
      const log = await calls()
      expect(log).toEqual([
        "auth status --hostname github.com",
        "api --hostname github.com user --jq .login",
        "repo create octo/holyagent-telemetry --private --description HolyAgent telemetry records",
      ])
      expect(log.join("\n")).not.toMatch(/--public|--internal/)
      expect(await originOf(folderOf("claude"))).toBe(url)
    })

    test("reports a missing gh as a line, never a crash, and sets no remote", async () => {
      const result = await publicCli(CREATE)
      expect(result.code).toBe(1)
      expect(result.stdout).toContain("! telemetry: gh is not installed, so no private repository")
      expect(result.stdout).toContain("--telemetry-remote create")
      expect(await originOf(folderOf("claude"))).toBeUndefined()
    })

    test("reports a gh that is not signed in and creates nothing", async () => {
      const calls = await stubGh({ signedIn: false })
      const result = await publicCli(CREATE)
      expect(result.code).toBe(1)
      expect(result.stdout).toContain("! telemetry: gh is not signed in to github.com")
      expect(result.stdout).toContain("gh auth login")
      expect(await calls()).toEqual(["auth status --hostname github.com"])
      expect(await originOf(folderOf("claude"))).toBeUndefined()
    })

    test("reports a taken name with the URL to use instead and sets no remote", async () => {
      await stubGh({ create: "taken" })
      const result = await publicCli(CREATE)
      expect(result.code).toBe(1)
      expect(result.stdout).toContain(
        "! telemetry: octo/holyagent-telemetry already exists, so nothing was made",
      )
      expect(result.stdout).toContain(
        "--telemetry-remote https://github.com/octo/holyagent-telemetry",
      )
      expect(await originOf(folderOf("claude"))).toBeUndefined()
    })

    test("reports any other refusal with gh's own first line", async () => {
      await stubGh({ create: "denied" })
      const result = await publicCli(CREATE)
      expect(result.code).toBe(1)
      expect(result.stdout).toContain(
        "! telemetry: gh repo create: failed (exit 1): HTTP 403: Resource not accessible by personal access token",
      )
    })

    test("a failed creation does not stop the other choices or the rest of setup", async () => {
      await stubGh({ signedIn: false })
      const result = await publicCli([
        ...CREATE,
        "--telemetry",
        "true",
        "--telemetry-autosync",
        "true",
      ])
      expect(result.stdout).toContain("+ telemetry: recording is on")
      expect(result.stdout).toContain("+ telemetry: background sync is on")
      expect(result.stdout).toContain("! telemetry: gh is not signed in")
      expect(await readConfig()).toEqual({ telemetry: { enable: true, autosync: true } })
      expect(await Bun.file(join(home, "claude", "settings.json")).exists()).toBe(true)
    })

    test("a cloud run still exits 0 when gh is missing, not signed in or the name is taken", async () => {
      const cloud = [...CREATE, "--cloud"]
      const missing = await publicCli(cloud)
      expect(missing.code, missing.stdout + missing.stderr).toBe(0)
      expect(missing.stdout).toContain("! telemetry: gh is not installed")
      expect(missing.stdout).toContain(
        "~ cloud: a failed step above does not fail this run (exit 0)",
      )
      await stubGh({ signedIn: false })
      const signedOut = await publicCli(cloud)
      expect(signedOut.code, signedOut.stdout + signedOut.stderr).toBe(0)
      expect(signedOut.stdout).toContain("! telemetry: gh is not signed in")
      await stubGh({ create: "taken" })
      const taken = await publicCli(cloud, { CLAUDE_CODE_REMOTE: "true" })
      expect(taken.code, taken.stdout + taken.stderr).toBe(0)
      expect(taken.stdout).toContain("already exists")
    })
  },
)

/** A prompt that answers from a script and keeps every question it was put. */
const scripted = (answers: ReadonlyArray<string | undefined>) => {
  const asked: Array<string> = []
  return {
    asked,
    service: TelemetryPrompt.of({
      ask: (question) =>
        Effect.sync(() => {
          asked.push(question)
          return answers[asked.length - 1]
        }),
    }),
  }
}

const PI_HOME = () => join(home, "pi")

/** The environment of a machine with Pi and T3 Code, whose public setup opens the screen. */
const piMachine = (extra: Record<string, string> = {}) =>
  environment({
    HOLYAGENT_HOST: "pi",
    T3CODE_HOME: join(home, "t3"),
    PI_CODING_AGENT_DIR: PI_HOME(),
    ANDROID_HOME: join(home, "no-sdk"),
    DEVELOPER_DIR: join(home, "no-xcode"),
    ...(process.env["SystemRoot"] === undefined ? {} : { SystemRoot: process.env["SystemRoot"] }),
    ...extra,
  })

/**
 * The public Pi setup of that machine in a terminal. The screen picks a provider, applies and
 * closes, which is when the telemetry questions are put, to the scripted `answers`.
 */
const interactive = async (
  answers: ReadonlyArray<string | undefined>,
  argv: ReadonlyArray<string> = [],
) => {
  await writePiProbeExecutable(join(home, "bin"))
  await mkdir(join(home, "t3"), { recursive: true })
  const initial = await Effect.runPromise(defaultConfig)
  await Bun.write(
    join(PI_HOME(), "settings.json"),
    JSON.stringify({ packages: piPackages(initial, undefined, "headless") }),
  )
  const screen: SetupTuiLoader = () =>
    Effect.succeed({
      runSetupTui: async (input: TuiInput) => {
        const choices: Choices = {
          ...input.initial,
          piProviders: { providers: ["kimi-coding-global"] },
        }
        await input.review(choices)
        return {
          _tag: "Applied",
          applied: await input.apply(choices, new AbortController().signal),
        }
      },
    } as unknown as SetupTuiModule)
  const prompt = scripted(answers)
  const result = await Effect.runPromise(
    run(
      ["setup", "pi", "--skip-ctx7", "--form", "headless", ...argv],
      {
        cwd: home,
        env: piMachine(),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        terminal: { stdin: true, stdout: true },
        setupTui: screen,
      },
      "public",
    ).pipe(Effect.provideService(TelemetryPrompt, prompt.service)),
  )
  return { result, asked: prompt.asked }
}

/**
 * The public setup of a machine whose screen applies the chosen harnesses and closes, in a
 * terminal, with the questions answered from `answers`.
 */
const screenApplying = async (
  harnesses: { readonly pi: boolean; readonly claude: boolean; readonly codex: boolean },
  answers: ReadonlyArray<string | undefined>,
) => {
  const screen: SetupTuiLoader = () =>
    Effect.succeed({
      runSetupTui: async (input: TuiInput) => {
        const choices: Choices = { ...input.initial, harnesses }
        await input.review(choices)
        return {
          _tag: "Applied",
          applied: await input.apply(choices, new AbortController().signal),
        }
      },
    } as unknown as SetupTuiModule)
  const prompt = scripted(answers)
  const result = await Effect.runPromise(
    run(
      ["setup", "--skip-ctx7", "--form", "headless"],
      {
        cwd: home,
        env: environment({ T3CODE_HOME: join(home, "t3") }),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        terminal: { stdin: true, stdout: true },
        setupTui: screen,
      },
      "public",
    ).pipe(Effect.provideService(TelemetryPrompt, prompt.service)),
  )
  return { result, asked: prompt.asked }
}

/** The text of the report the public screen saved: its output only summarizes the lines. */
const reportOf = async (stdout: string): Promise<string> => {
  const file = /^Full report: (.+)$/m.exec(stdout)?.[1]
  return file === undefined ? stdout : await Bun.file(file).text()
}

const piFolder = () => telemetryFolder("pi", piMachine(), "/not/a/plugin/cache/script.js")

describe("interactive setup asks the telemetry questions once", () => {
  test("puts them after the screen has applied, recommended answer first, and keeps recording as the default", async () => {
    const { result, asked } = await interactive(["", ""])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(asked).toHaveLength(2)
    expect(asked[0]).toContain("1) Yes, record it (recommended)\n  2) No, record nothing")
    expect(asked[0]).toContain("Nothing leaves the machine unless you give it a remote")
    expect(asked[1]).toContain("1) Nowhere: keep them on this machine (recommended)")
    expect(await reportOf(result.stdout)).toContain(
      "+ telemetry: recording is on (telemetry.enable true)",
    )
    expect(await readConfig()).toMatchObject({ telemetry: { enable: true } })
    expect(await originOf(piFolder())).toBeUndefined()
  })

  test("a recorded choice means setup never asks again", async () => {
    await interactive(["", ""])
    const second = await interactive([])
    expect(second.asked).toEqual([])
    expect(await reportOf(second.result.stdout)).not.toMatch(/telemetry/i)
  })

  test("recording off ends the questions", async () => {
    const { result, asked } = await interactive(["2"])
    expect(asked).toHaveLength(1)
    expect(await reportOf(result.stdout)).toContain(
      "+ telemetry: recording is off (telemetry.enable false)",
    )
    expect(await readConfig()).toMatchObject({ telemetry: { enable: false } })
  })

  test.skipIf(process.platform === "win32")(
    "a new private repository and the background sync are made and turned on by the answers",
    async () => {
      const calls = await stubGh()
      const { result, asked } = await interactive(["1", "2", "1"])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(asked).toHaveLength(3)
      expect(asked[2]).toContain("1) Yes, sync in the background (recommended)")
      expect((await calls()).at(-1)).toContain("repo create octo/holyagent-telemetry --private")
      expect(await originOf(piFolder())).toBe("https://github.com/octo/holyagent-telemetry")
      expect(await readConfig()).toMatchObject({ telemetry: { enable: true, autosync: true } })
    },
  )

  test("an existing URL is checked before it is taken, and the sync can be left off", async () => {
    const { result, asked } = await interactive([
      "1",
      "3",
      "http://example.com/r",
      "ssh://git@example.com/me/r",
      "2",
    ])
    expect(result.code, result.stdout + result.stderr).toBe(0)
    expect(asked[3]).toContain("Not usable: http:// is not allowed")
    expect(await originOf(piFolder())).toBe("ssh://git@example.com/me/r")
    expect(await readConfig()).toMatchObject({ telemetry: { enable: true, autosync: false } })
  })

  test("a telemetry flag is the answer: nothing is asked, and only what the flag names changes", async () => {
    const { result, asked } = await interactive([], ["--telemetry-autosync", "true"])
    expect(asked).toEqual([])
    expect(await reportOf(result.stdout)).toContain("+ telemetry: background sync is on")
    expect((await readConfig())["telemetry"]).toEqual({ autosync: true })
  })

  test("--no-tui, --non-interactive and --dry-run never ask", async () => {
    for (const flag of ["--no-tui", "--non-interactive", "--dry-run"]) {
      const { asked } = await interactive([], [flag])
      expect(asked, flag).toEqual([])
    }
    // Nothing is written: Pi's setup asks no release channel either.
    expect(await readConfig()).toEqual({})
  })

  test("asks no release channel after Claude Code was applied either: the channel is a cloud session's question", async () => {
    const pi = await interactive(["", ""])
    expect(pi.result.code, pi.result.stdout + pi.result.stderr).toBe(0)
    expect(pi.asked.filter((question) => question.includes("Release channel"))).toEqual([])
    expect(await reportOf(pi.result.stdout)).not.toContain("channel")
    // The telemetry answers are saved already, so the screen that applies Claude Code asks nothing.
    const claude = await screenApplying({ pi: false, claude: true, codex: false }, [])
    expect(claude.result.code, claude.result.stdout + claude.result.stderr).toBe(0)
    expect(claude.asked).toEqual([])
    expect(await readConfig()).not.toHaveProperty("releaseChannel")
  })
})

describe.skipIf(process.platform === "win32")(
  "interactive setup looks for the account's telemetry repository before it asks",
  () => {
    const OTHERS = ["0123456789ab", "ba9876543210"]
    const URL = "https://github.com/octo/holyagent-telemetry"

    test("a private repository that other machines record into is confirmed in one line, and only the sync is asked", async () => {
      const calls = await stubGh({ repository: "private", machines: OTHERS })
      const { result, asked } = await interactive(["1", "1"])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(asked).toHaveLength(2)
      expect(asked[0]).toContain(
        "octo/holyagent-telemetry already holds the records of 2 other machines",
      )
      expect(asked[0]).toContain("1) Yes, record and share into it (recommended)")
      expect(asked[1]).toContain("background")
      expect(await originOf(piFolder())).toBe(URL)
      expect(await readConfig()).toMatchObject({ telemetry: { enable: true, autosync: true } })
      // Only reads: the account, the repository's visibility and its machine folders; nothing made.
      const ran = await calls()
      expect(ran).toEqual([
        "auth status --hostname github.com",
        "api --hostname github.com user --jq .login",
        expect.stringMatching(/^repo view octo\/holyagent-telemetry --json url,isPrivate/),
        expect.stringContaining(
          "api --hostname github.com repos/octo/holyagent-telemetry/contents/events",
        ),
      ])
    })

    test("declining the confirmation goes on with the full questions", async () => {
      await stubGh({ repository: "private", machines: OTHERS.slice(0, 1) })
      const { result, asked } = await interactive(["2", "1", "1"])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(asked[0]).toContain("already holds the records of another machine")
      expect(asked[1]).toContain("Record how HolyAgent runs on this machine?")
      expect(asked[2]).toContain("Where should the records be shared?")
      expect(await originOf(piFolder())).toBeUndefined()
    })

    test("a private repository with no records of other machines is offered in place of making one", async () => {
      const calls = await stubGh({ repository: "private" })
      const { result, asked } = await interactive(["1", "2", "2"])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(asked).toHaveLength(3)
      expect(asked[0]).toContain("Record how HolyAgent runs on this machine?")
      expect(asked[1]).toContain("2) Your existing private repository octo/holyagent-telemetry")
      expect(asked[1]).not.toContain("A new private GitHub repository")
      expect(await originOf(piFolder())).toBe(URL)
      expect(await readConfig()).toMatchObject({ telemetry: { enable: true, autosync: false } })
      expect((await calls()).some((line) => line.startsWith("repo create"))).toBe(false)
    })

    test("a repository that is not private is reported and never offered", async () => {
      await stubGh({ repository: "public", machines: OTHERS })
      const { result, asked } = await interactive(["1", "1"])
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(asked).toHaveLength(2)
      expect(asked[1]).toContain("Where should the records be shared?")
      expect(asked[1]).not.toContain("octo/holyagent-telemetry")
      expect(asked[1]).not.toContain("A new private GitHub repository")
      expect(await reportOf(result.stdout)).toContain("is not private, so it is not offered")
      expect(await originOf(piFolder())).toBeUndefined()
    })

    test("without gh, or with gh signed out, or with no repository, the questions are as they were", async () => {
      // No gh on the path: nothing runs, and a new repository is the second choice.
      const missing = await interactive(["1", "1"])
      expect(missing.asked[1]).toContain("2) A new private GitHub repository")
      await rm(join(home, ".holyagent"), { recursive: true, force: true })
      const signedOut = await stubGh({ signedIn: false })
      const out = await interactive(["1", "1"])
      expect(out.asked).toHaveLength(2)
      expect(out.asked[1]).toContain("2) A new private GitHub repository")
      expect(await signedOut()).toEqual(["auth status --hostname github.com"])
      await rm(join(home, ".holyagent"), { recursive: true, force: true })
      const none = await stubGh({ repository: "none" })
      const empty = await interactive(["1", "1"])
      expect(empty.asked[1]).toContain("2) A new private GitHub repository")
      expect((await none()).some((line) => line.startsWith("repo create"))).toBe(false)
    })
  },
)

describe("the telemetry questions", () => {
  const ask = (answers: ReadonlyArray<string | undefined>) => {
    const prompt = scripted(answers)
    return {
      asked: prompt.asked,
      run: () =>
        Effect.runPromise(
          askTelemetryChoices(environment(), "claude").pipe(
            Effect.provideService(TelemetryPrompt, prompt.service),
          ),
        ),
    }
  }

  test("an answer that is none of the choices is asked again, then taken as no answer", async () => {
    const retry = ask(["maybe", "2"])
    expect((await retry.run()).choices).toEqual({ enable: false })
    expect(retry.asked[1]).toStartWith("Please answer 1 or 2.")
    const hopeless = ask(["x", "y", "z"])
    const answers = await hopeless.run()
    expect(answers.choices).toEqual({})
    expect(answers.notes).toEqual([
      "~ telemetry: no answer about recording, so it is left as it was",
    ])
  })

  test("the end of the input leaves what was not answered as it was", async () => {
    const answers = await ask(["1", undefined]).run()
    expect(answers.choices).toEqual({ enable: true })
    expect(answers.notes).toEqual([
      "~ telemetry: no answer about the remote, so it is left as it was",
    ])
  })

  test("a remote that is already set is kept and not asked about, and only the sync is asked", async () => {
    await publicCli([...CLAUDE, "--telemetry-remote", "https://example.com/me/records.git"])
    const questions = ask(["1", "1"])
    const answers = await questions.run()
    expect(questions.asked).toHaveLength(2)
    expect(questions.asked[1]).toContain("background")
    expect(answers.choices).toEqual({ enable: true, autosync: true })
  })
})
