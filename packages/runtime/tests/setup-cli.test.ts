import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, realpath, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"
import { pathToFileURL } from "node:url"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { Effect } from "effect"

import { PiProbeTransport } from "../../core/src/setup/pi-host.ts"
import { normalizePiProfilePath } from "../../core/src/setup/pi-profile.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import {
  fixturePiProbe,
  programName,
  scratch,
  writeCompleteSettings,
  writePiProbeExecutable,
} from "./setup-fixture.ts"

let home: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-cli-")
  home = made.directory
  remove = made.remove
})
afterEach(() => remove())

/** Runs one command line in-process; the config folder is a temp folder, never the real one. */
const cli = (argv: ReadonlyArray<string>, extra: Record<string, string> = {}) =>
  Effect.runPromise(
    run(argv, {
      cwd: home,
      env: {
        HOME: home,
        CLAUDE_CONFIG_DIR: join(home, "claude"),
        PATH: dirname(process.execPath),
        ...extra,
      },
      stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
    }),
  )

const settings = () => join(home, "claude", "settings.json")

const publicEnv = () => ({
  HOME: home,
  USERPROFILE: home,
  XDG_CONFIG_HOME: join(home, "config"),
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  PI_CODING_AGENT_DIR: join(home, "pi"),
  T3CODE_HOME: join(home, "t3"),
  PATH: join(home, "bin"),
  TERM: "xterm",
})

const publicCli = (argv: ReadonlyArray<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: home,
        env: publicEnv(),
        terminal: { stdin: true, stdout: true },
        stdin: Effect.die("non-interactive setup must not read stdin"),
        setupTui: () => Effect.die("this setup must not open the TUI"),
      },
      "public",
    ).pipe(
      Effect.provideService(PiProbeTransport, {
        run: (request) => Effect.succeed(fixturePiProbe(request)),
      }),
    ),
  )

const publicDist = join(import.meta.dir, "../../integrations/pi/dist")

const packagedCli = async (
  args: ReadonlyArray<string>,
  extra: Readonly<Record<string, string | undefined>> = {},
  cwd = home,
) => {
  const child = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      "--no-install",
      join(publicDist, "scripts", "holyagent-public.js"),
      ...args,
    ],
    {
      cwd,
      env: {
        ...publicEnv(),
        ...(process.platform === "win32"
          ? { SystemRoot: process.env["SystemRoot"], WINDIR: process.env["WINDIR"] }
          : {}),
        ...extra,
      },
      stdin: "pipe",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 10_000,
    },
  )
  try {
    const [code, stdout, stderr] = await Promise.all([
      child.exited,
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
    ])
    return { code, stdout, stderr }
  } finally {
    await child.stdin.end()
  }
}

describe("public setup harnesses", () => {
  test("Pi's native Windows drive spellings select the same profile", () => {
    const native = "D:\\Pi Settings"
    for (const value of ["/d/Pi Settings", "/mnt/d/Pi Settings", "/cygdrive/d/Pi Settings"])
      expect(normalizePiProfilePath(value, "C:\\Profile", "win32")).toBe(native)
    expect(normalizePiProfilePath("/d/Pi Settings", "/home/pi", "linux")).toBe("/d/Pi Settings")
  })

  test("packaged Codex preview resolves explicit home, ambient home and the native default without writes", async () => {
    const canonicalHome = await realpath(home)
    const nativeHome = join(canonicalHome, "native-home")
    await mkdir(nativeHome)
    const native = join(nativeHome, ".codex")
    const explicit = join(canonicalHome, "isolated")
    const ambient = join(canonicalHome, "ambient")
    const holyagentHome = join(canonicalHome, "holyagent-profile")
    const opts = ["setup", "codex", "--non-interactive", "--dry-run"]
    const env = {
      HOME: process.platform === "win32" ? home : nativeHome,
      USERPROFILE: process.platform === "win32" ? nativeHome : home,
      HOLYAGENT_HOME: holyagentHome,
    }
    for (const [flags, configured, expected] of [
      [["--codex-home", explicit], "ambient", explicit],
      [[], "ambient", ambient],
      [[], "", native],
    ] as const) {
      const result = await packagedCli([...opts, ...flags], { ...env, CODEX_HOME: configured })
      expect(result.code, result.stdout + result.stderr).toBe(0)
      expect(result.stdout.split("\n")).toContain(`~ Codex home: ${expected}`)
      expect(result.stdout).not.toContain("in this local profile (verified)")
    }
    const invalid = await packagedCli([...opts, "--codex-home", "relative"], {
      ...env,
      CODEX_HOME: "ambient",
    })
    expect(invalid.code).toBe(1)
    expect(invalid.stdout).toContain("--codex-home must be an absolute path")
    for (const dir of [native, ambient, explicit, join(holyagentHome, "codex")])
      expect(await Bun.file(join(dir, "config.toml")).exists()).toBe(false)
  }, 25_000)

  test("packaged Claude setup honors its configured or native profile, preserves settings and is idempotent", async () => {
    const configured = join(home, "configured-claude")
    const nativeHome = join(home, "native-home")
    const native = join(nativeHome, ".claude")
    const wrong = join(home, ".claude", "settings.json")
    const args = ["setup", "claude", "--scope", "user", "--non-interactive", "--skip-ctx7"]
    const previous = { theme: "dark", permissions: { allow: ["Read"] }, env: { TEST_ONLY: "keep" } }
    for (const dir of [configured, native])
      await Bun.write(join(dir, "settings.json"), JSON.stringify(previous))
    await Bun.write(wrong, '{"otherProfile":true}\n')
    for (const [envDir, expected, other] of [
      [configured, configured, native],
      ["", native, configured],
    ] as const) {
      const file = join(expected, "settings.json")
      const otherFile = join(other, "settings.json")
      const before = await Bun.file(otherFile).text()
      const env = {
        HOME: process.platform === "win32" ? home : nativeHome,
        USERPROFILE: process.platform === "win32" ? nativeHome : home,
        CLAUDE_CONFIG_DIR: envDir,
      }
      const preview = await packagedCli([...args, "--dry-run"], env)
      expect(preview.code, preview.stdout + preview.stderr).toBe(0)
      expect(await Bun.file(file).json()).toEqual(previous)
      const applied = await packagedCli(args, env)
      expect(applied.code, applied.stdout + applied.stderr).toBe(0)
      const after = await Bun.file(file).text()
      const parsed = JSON.parse(after) as typeof previous & { subagentPromptCacheTtl?: string }
      expect(parsed).toMatchObject({ ...previous, subagentPromptCacheTtl: "5m" })
      const repeat = await packagedCli(args, env)
      expect(repeat.code, repeat.stdout + repeat.stderr).toBe(0)
      expect(repeat.stdout).toContain("no changes")
      expect(await Bun.file(file).text()).toBe(after)
      expect(await Bun.file(otherFile).text()).toBe(before)
      expect(await Bun.file(wrong).text()).toBe('{"otherProfile":true}\n')
    }
  }, 30_000)

  test("packaged Pi setup bypasses a transient launcher and uses the relative native profile", async () => {
    const cwd = join(home, "invocation")
    const profile = join(cwd, "selected-pi")
    const configured = join(profile, "settings.json")
    const other = join(home, ".pi", "agent", "settings.json")
    const auth = join(profile, "auth.json")
    const args = [
      "setup",
      "pi",
      "--scope",
      "user",
      "--non-interactive",
      "--form",
      "headless",
      "--skip-ctx7",
    ]
    const transientBin = join(home, "bunx-100000", "node_modules", ".bin")
    const durableBin = join(home, ".bun", "bin")
    const env = { PI_CODING_AGENT_DIR: "selected-pi", PATH: transientBin }
    const config = await Effect.runPromise(defaultConfig)
    const previous = {
      packages: [publicDist, ...piPackages(config, undefined, "headless")],
      quietStartup: true,
    }
    await mkdir(transientBin, { recursive: true })
    await writeFile(join(transientBin, programName("pi")), "", { mode: 0o755 })
    await writePiProbeExecutable(durableBin)
    await mkdir(join(home, "t3"), { recursive: true })
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { providers: ["kimi-coding-global"] } }),
    )
    await Bun.write(configured, JSON.stringify(previous))
    await Bun.write(other, '{"otherProfile":true}\n')
    await Bun.write(auth, '{"only":"synthetic"}\n')
    const preview = await packagedCli([...args, "--dry-run"], env, cwd)
    expect(preview.code, preview.stdout + preview.stderr).toBe(0)
    expect(await Bun.file(configured).json()).toEqual(previous)
    const first = await packagedCli(args, env, cwd)
    expect(first.code, first.stdout + first.stderr).toBe(0)
    expect(first.stdout).toMatch(/temporary package-runner|transient/i)
    expect(await Bun.file(configured).json()).toMatchObject(previous)
    expect(first.stdout).toContain(configured)
    const after = await Bun.file(configured).text()
    expect(after).not.toBe(JSON.stringify(previous))
    const repeat = await packagedCli(args, env, cwd)
    expect(repeat.code, repeat.stdout + repeat.stderr).toBe(0)
    expect(await Bun.file(configured).text()).toBe(after)
    expect(await Bun.file(other).text()).toBe('{"otherProfile":true}\n')
    expect(await Bun.file(auth).text()).toBe('{"only":"synthetic"}\n')
    expect(await Bun.file(join(home, "selected-pi", "settings.json")).exists()).toBe(false)

    const uri = await packagedCli(
      args,
      { ...env, PI_CODING_AGENT_DIR: pathToFileURL(profile).href },
      cwd,
    )
    expect(uri.code, uri.stdout + uri.stderr).toBe(0)
    expect(await Bun.file(configured).text()).toBe(after)
    const invalid = await packagedCli(args, { ...env, PI_CODING_AGENT_DIR: "file:///%00" }, cwd)
    expect(invalid.stdout + invalid.stderr).toMatch(/Pi profile|PI_CODING_AGENT_DIR/)
    expect(invalid.code).toBe(1)
    expect(await Bun.file(configured).text()).toBe(after)

    const providerProfile = join(home, "t3-pi-profile")
    const providerSettings = join(providerProfile, "settings.json")
    const t3Settings = join(home, "t3", "userdata", "settings.json")
    const t3 = (await Bun.file(t3Settings).json()) as {
      providerInstances: { pi: { environment?: Array<{ name: string; value: string }> } }
    }
    t3.providerInstances.pi.environment = [{ name: "PI_CODING_AGENT_DIR", value: providerProfile }]
    await Bun.write(t3Settings, JSON.stringify(t3))
    await Bun.write(providerSettings, JSON.stringify(previous))
    const t3Apply = await packagedCli(args, env, cwd)
    expect(t3Apply.code, t3Apply.stdout + t3Apply.stderr).toBe(0)
    expect(t3Apply.stdout).toContain(`${providerProfile} (T3 Pi provider environment)`)
    expect(await Bun.file(providerSettings).json()).toMatchObject(previous)
    expect(await Bun.file(providerSettings).text()).not.toBe(JSON.stringify(previous))
    expect(await Bun.file(configured).text()).toBe(after)
    expect(await Bun.file(other).text()).toBe('{"otherProfile":true}\n')
  }, 30_000)

  test("unattended Codex preview without any backend writes nothing and apply names its own prerequisite", async () => {
    const profile = join(home, "isolated-codex")
    const result = await publicCli([
      "setup",
      "codex",
      "--non-interactive",
      "--dry-run",
      "--codex-home",
      profile,
    ])
    expect(result.code).toBe(0)
    expect(result.stderr).toBe("")
    expect(result.stdout).toContain("Setup does not start or change a session")
    expect(result.stdout).toContain(
      "apply will reuse or install the required CLI and check anonymous documentation",
    )
    expect(result.stdout).not.toContain("\u001b")
    expect(result.stdout).not.toMatch(/install the Pi backend|open T3 Code once|Claude settings/)
    const apply = await publicCli(["setup", "codex", "--non-interactive", "--codex-home", profile])
    expect(apply.code).toBe(1)
    expect(apply.stdout).toContain("Codex is not on PATH")
    expect(apply.stdout).not.toContain("\u001b")
    expect(apply.stdout).not.toMatch(/install the Pi backend|open T3 Code once|Claude settings/)
    for (const file of [
      join(profile, "config.toml"),
      join(home, "pi", "settings.json"),
      join(home, "t3", "userdata", "settings.json"),
      settings(),
    ])
      expect(await Bun.file(file).exists()).toBe(false)
  })

  test("a Pi preview with no backend or initialized T3 names each next step without activating another host", async () => {
    const result = await publicCli(["setup", "pi", "--dry-run", "--non-interactive"])
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("open T3 Code once")
    expect(result.stdout).toContain("then run holyagent setup pi")
    expect(result.stdout).toContain("install the Pi backend from https://pi.dev")
    expect(result.stdout).toContain("see holyagent setup codex --help")
    expect(result.stdout).toContain("activates the current session")
    expect(await Bun.file(join(home, "t3", "userdata", "settings.json")).exists()).toBe(false)
    expect(await Bun.file(join(home, ".holyagent", "codex", "config.toml")).exists()).toBe(false)
    expect(await Bun.file(settings()).exists()).toBe(false)
  })

  test("install is shown inline once and uses setup's exact help and validation", async () => {
    const help = await publicCli(["--help"])
    const setup = help.stdout.split("\n").filter((line) => line.startsWith("  setup "))
    expect(setup).toHaveLength(1)
    expect(setup[0]).toContain("(alias: install)")
    expect(help.stdout).not.toMatch(/^ *install /m)
    for (const args of [
      ["--help"],
      ["pi", "-h"],
      ["claude", "--help"],
      ["claude", "--form", "normal"],
    ]) {
      expect(await publicCli(["install", ...args])).toEqual(await publicCli(["setup", ...args]))
    }
    expect((await publicCli(["setup", "claude", "--form", "normal"])).code).toBe(2)
    expect((await publicCli(["setup", "pi", "--subagent-cache-ttl", "5m"])).code).toBe(2)
    expect((await publicCli(["setup", "codex", "--help"])).code).toBe(0)
    for (const command of ["doctor", "update"]) {
      expect((await publicCli([command, "claude"])).code).toBe(2)
    }
  })

  test("Pi and Claude setup and undo only touch their own settings even with Pi on PATH", async () => {
    const bin = join(home, "bin")
    await mkdir(bin)
    await writeFile(join(bin, programName("pi")), "", { mode: 0o755 })
    const config = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { providers: ["kimi-coding-global"] } }),
    )
    const pi = join(home, "pi", "settings.json")
    const t3 = join(home, "t3", "userdata", "settings.json")
    await Bun.write(pi, JSON.stringify({ packages: piPackages(config, undefined, "headless") }))
    await mkdir(join(home, "t3"), { recursive: true })
    const piResult = await publicCli([
      "setup",
      "pi",
      "--form",
      "headless",
      "--non-interactive",
      "--skip-ctx7",
    ])
    expect(piResult.code).toBe(0)
    expect(await Bun.file(t3).exists()).toBe(true)
    expect(await Bun.file(settings()).exists()).toBe(false)
    const before = await Promise.all([Bun.file(pi).text(), Bun.file(t3).text()])

    const ownClaude = { includeGitInstructions: true, unrelatedSetting: "keep" }
    await Bun.write(settings(), JSON.stringify(ownClaude))
    const result = await publicCli([
      "install",
      "claude",
      "--skip-ctx7",
      "--subagent-cache-ttl",
      "1h",
    ])
    expect(result.code).toBe(0)
    expect(result.stdout).not.toMatch(/pi packages|tool settings|t3 settings/)
    expect(await Bun.file(settings()).json()).toMatchObject({
      ...ownClaude,
      subagentPromptCacheTtl: "1h",
    })
    expect(await Promise.all([Bun.file(pi).text(), Bun.file(t3).text()])).toEqual(before)

    expect((await publicCli(["setup", "claude", "--undo", "--non-interactive"])).code).toBe(0)
    expect(await Bun.file(settings()).json()).toEqual(ownClaude)
    expect(await Promise.all([Bun.file(pi).text(), Bun.file(t3).text()])).toEqual(before)

    const piUndo = await publicCli(["setup", "pi", "--undo"])
    expect(piUndo.code).toBe(0)
    expect(piUndo.stdout).toContain("t3 settings")
    expect(await Bun.file(settings()).json()).toEqual(ownClaude)
  })

  test("explicit Claude dry-run and non-interactive Pi undo exit with stdin held open", async () => {
    for (const [args, report] of [
      [
        ["setup", "claude", "--scope", "user", "--dry-run", "--non-interactive", "--skip-ctx7"],
        "nothing written",
      ],
      [["install", "pi", "--undo", "--dry-run", "--non-interactive"], "--undo only removes"],
    ] as const) {
      const { code, stdout, stderr } = await packagedCli(args)
      expect(code, `${args.join(" ")}\n${stdout}\n${stderr}`).toBe(0)
      expect(stdout).toContain(report)
      expect(stderr).toBe("")
    }
  }, 25_000)
})

describe("holyagent setup and doctor as commands", () => {
  test("--history-days writes how long Claude Code keeps the history, over no value the user set", async () => {
    const written = await cli(["setup", "--history-days", "180", "--skip-ctx7"])
    expect(written.stdout).toContain("+ cleanupPeriodDays: added 180\n")
    expect((await Bun.file(settings()).json()).cleanupPeriodDays).toBe(180)
    const again = await cli(["setup", "--history-days", "30", "--skip-ctx7"])
    expect(again.stdout).toContain("cleanupPeriodDays: kept 180")
    expect((await Bun.file(settings()).json()).cleanupPeriodDays).toBe(180)
    await cli(["setup", "--undo", "--skip-ctx7"])
    expect(await Bun.file(settings()).text()).not.toContain("cleanupPeriodDays")
  })

  test("--history-days refuses what is not a whole number of days, and leaves the shared settings alone", async () => {
    for (const value of ["0", "1.5", "six"]) {
      const result = await cli(["setup", "--history-days", value, "--dry-run", "--skip-ctx7"])
      expect({ value, code: result.code }).toEqual({ value, code: 2 })
      expect(result.stderr).toContain(`Invalid value for --history-days: ${value}`)
    }
    const args = ["--scope", "project", "--history-days", "180", "--dry-run", "--skip-ctx7"]
    const shared = await cli(["setup", ...args])
    expect(shared.stdout).toContain("~ cleanupPeriodDays: not written to the shared project")
    expect(shared.stdout).not.toContain("+ cleanupPeriodDays")
  })

  test("the help states the root's effort that setup writes", async () => {
    const help = await cli(["setup", "--help"])
    expect(help.stdout.replace(/\s+/g, " ")).toContain(
      "effortLevel medium for claude-opus-5-6, high for claude-opus-5-5 and claude-fable-5-2, xhigh for claude-sonnet-5-6 and claude-sonnet-5-5",
    )
  })

  test("setup --dry-run prints the report, exits 0 and writes nothing", async () => {
    const result = await cli(["setup", "--dry-run", "--skip-ctx7"])
    expect(result.code).toBe(0)
    expect(result.stderr).toBe("")
    expect(result.stdout).toContain('+ subagentPromptCacheTtl: added "5m"\n')
    expect(result.stdout).toContain('+ modelSettings.claude-opus-5-6.effortLevel: added "medium"\n')
    expect(result.stdout).toContain('+ modelSettings.claude-opus-5-5.effortLevel: added "high"\n')
    expect(result.stdout).toContain('+ modelSettings.claude-fable-5-2.effortLevel: added "high"\n')
    expect(result.stdout).toContain(
      '+ modelSettings.claude-sonnet-5-6.effortLevel: added "xhigh"\n',
    )
    expect(result.stdout).toContain(
      '+ modelSettings.claude-sonnet-5-5.effortLevel: added "xhigh"\n',
    )
    expect(result.stdout).toEndWith("dry run: would add 14, nothing written\n")
    expect(await Bun.file(settings()).exists()).toBe(false)
  })

  test("setup --keep-effort leaves the effort the settings hold, and a plain run replaces it", async () => {
    await mkdir(dirname(settings()), { recursive: true })
    await writeFile(
      settings(),
      JSON.stringify({ modelSettings: { "claude-opus-5-5": { effortLevel: "max" } } }),
    )
    const kept = await cli(["setup", "--dry-run", "--skip-ctx7", "--keep-effort"])
    expect(kept.code).toBe(0)
    expect(kept.stderr).toBe("")
    expect(kept.stdout).not.toContain("claude-opus-5-5.effortLevel")
    expect(kept.stdout).toContain('+ modelSettings.claude-opus-5-6.effortLevel: added "medium"\n')
    expect(kept.stdout).toContain('+ modelSettings.claude-fable-5-2.effortLevel: added "high"\n')
    expect(kept.stdout).toContain('+ modelSettings.claude-sonnet-5-6.effortLevel: added "xhigh"\n')
    const plain = await cli(["setup", "--dry-run", "--skip-ctx7"])
    expect(plain.stdout).toContain(
      '~ modelSettings.claude-opus-5-5.effortLevel: replaced "max" with "high"\n',
    )
    expect(await Bun.file(settings()).json()).toEqual({
      modelSettings: { "claude-opus-5-5": { effortLevel: "max" } },
    })
  })

  test("setup keeps Claude Code's git instructions and says nothing about them unless apply or keep is passed", async () => {
    const plain = await cli(["setup", "--dry-run", "--skip-ctx7"])
    expect(plain.code).toBe(0)
    expect(plain.stdout).not.toContain("includeGitInstructions")
    expect(plain.stdout).not.toContain("not answered")
    const apply = await cli(["setup", "--dry-run", "--skip-ctx7", "--git-instructions", "apply"])
    expect(apply.code).toBe(0)
    expect(apply.stdout).toContain("+ includeGitInstructions: added false\n")
    expect(apply.stdout).toEndWith("dry run: would add 15, nothing written\n")
    const keep = await cli(["setup", "--dry-run", "--skip-ctx7", "--git-instructions", "keep"])
    expect(keep.stdout).toContain(
      "~ includeGitInstructions: would keep Claude Code's git instructions",
    )
    expect(keep.stdout).toEndWith("dry run: would add 14, nothing written\n")
  })

  test("setup no longer accepts the web, git on|off and effort opt-ins", async () => {
    for (const flag of ["--deny-native-web", "--omit-git-instructions", "--opus-high-effort"]) {
      const result = await cli(["setup", "--dry-run", "--skip-ctx7", flag, "on"])
      expect(result.code, flag).not.toBe(0)
      expect(result.stderr).toContain(flag.slice(2))
    }
  })

  test("setup refuses a git answer other than apply or keep", async () => {
    const result = await cli(["setup", "--skip-ctx7", "--git-instructions", "on"])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("git-instructions")
    expect(await Bun.file(settings()).exists()).toBe(false)
  })

  test("setup merges the user settings of CLAUDE_CONFIG_DIR, and a second run prints no + line", async () => {
    const flags = ["setup", "--skip-ctx7", "--subagent-cache-ttl", "1h"]
    const first = await cli(flags)
    expect(first.code).toBe(0)
    expect(first.stdout).toEndWith("added 14\n")
    const written = (await Bun.file(settings()).json()) as { subagentPromptCacheTtl?: string }
    expect(written.subagentPromptCacheTtl).toBe("1h")
    const second = await cli(flags)
    expect(second.code).toBe(0)
    const changes = second.stdout.split("\n").filter((line) => /^[+!~-] /.test(line))
    // Claude Code's git instructions stay in force by default, so setup has no note to repeat.
    expect(changes).toEqual([
      "~ scope: user (default)",
      "- ctx7: skipped by flag; anonymous documentation readiness was not verified",
      // The telemetry choices stay open until one is given; see setup-telemetry.test.ts. The
      // release channel is open only in a cloud session; see setup-channel.test.ts.
      expect.stringMatching(/^~ telemetry: not chosen yet; /),
    ])
    expect(second.stdout).toEndWith("no changes\n")
  })

  test("setup exits 1 when a step failed, here a settings file that is not an object", async () => {
    await Bun.write(settings(), "[1]")
    const result = await cli(["setup", "--skip-ctx7"])
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("! user settings: ")
    expect(await Bun.file(settings()).text()).toBe("[1]")
  })

  test("setup in a cloud session plans the ctx7 installation like anywhere else and merges the settings", async () => {
    const plan = await cli(["setup", "--dry-run"], { CLAUDE_CODE_REMOTE: "true" })
    expect(plan.code).toBe(0)
    expect(plan.stdout).toContain("ctx7: would install")
    expect(plan.stdout).not.toContain("skipped in a claude.ai cloud session")

    const result = await cli(["setup", "--skip-ctx7"], { CLAUDE_CODE_REMOTE: "true" })
    expect(result.code).toBe(0)
    expect(await Bun.file(settings()).exists()).toBe(true)
  })

  test("setup refuses a cache lifetime Claude Code does not accept", async () => {
    const result = await cli(["setup", "--subagent-cache-ttl", "2h"])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("subagent-cache-ttl")
    expect(await Bun.file(settings()).exists()).toBe(false)
  })

  test("doctor exits 1 on a failing line, in a cloud session too, where a missing ctx7 fails like anywhere else", async () => {
    const failing = await cli(["doctor"], { CLAUDE_CODE_REMOTE: "true" })
    expect(failing.code).toBe(1)
    expect(failing.stdout).toContain("FAIL settings: ")
    expect(failing.stdout).toContain("FAIL ctx7: ")

    await writeCompleteSettings(join(home, "claude"))
    const settingsOnly = await cli(["doctor"], { CLAUDE_CODE_REMOTE: "true" })
    expect(settingsOnly.code).toBe(1)
    expect(settingsOnly.stdout).toContain("ok   settings: ")
    expect(settingsOnly.stdout).toContain("FAIL ctx7: ")
  })

  test("doctor fails on CLAUDE_CODE_EFFORT_LEVEL and names where it is set, since it overrides every specialist's effort", async () => {
    expect((await cli(["doctor"])).stdout).not.toContain("effort:")
    expect((await cli(["doctor"], { CLAUDE_CODE_EFFORT_LEVEL: "" })).stdout).not.toContain(
      "effort:",
    )

    const environment = await cli(["doctor"], { CLAUDE_CODE_EFFORT_LEVEL: "max" })
    expect(environment.code).toBe(1)
    expect(environment.stdout).toContain(
      "FAIL effort: CLAUDE_CODE_EFFORT_LEVEL is set in the environment; it overrides",
    )

    await mkdir(dirname(settings()), { recursive: true })
    await writeFile(settings(), JSON.stringify({ env: { CLAUDE_CODE_EFFORT_LEVEL: "high" } }))
    const file = await cli(["doctor"])
    expect(file.code).toBe(1)
    expect(file.stdout).toContain(
      `FAIL effort: CLAUDE_CODE_EFFORT_LEVEL is set in the env of ${settings()}; it overrides`,
    )
  })

  test("doctor takes --fix and nothing else", async () => {
    expect((await cli(["doctor", "--dry-run"])).code).not.toBe(0)
  })
})
