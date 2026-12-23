import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readdir } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { CAPABILITIES } from "@holyagent/core/config/capabilities.ts"
import { piPackages } from "@holyagent/core/config/packages.ts"
import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { Effect } from "effect"

import { AndroidSdkArchivePin } from "../../core/src/setup/android-sdk-archive.ts"
import { deviceToolchainSupported } from "../../core/src/setup/device-toolchains.ts"
import {
  protectSyntheticAndroidSdkProfile,
  syntheticAndroidSdkZip,
  syntheticAndroidSdkZipEntries,
} from "../../core/tests/android-sdk-zip-fixture.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import type { SetupTuiLoader } from "../src/cli/types.ts"
import { TuiUnavailable } from "../src/setup/tui/load.ts"
import type {
  Choices,
  Review,
  SetupDisplayProgress,
  SetupTuiModule,
  TuiInput,
} from "../src/setup/tui/types.ts"
import { scratch, writePiProbeExecutable } from "./setup-fixture.ts"

let home: string
let t3Home: string
let androidSdk: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-setup-tui-cli-")
  home = join(made.directory, "home")
  t3Home = join(made.directory, "t3")
  androidSdk = join(made.directory, "sdk")
  await mkdir(home, { recursive: true })
  remove = made.remove
})
afterEach(() => remove())

const TERMINAL = { stdin: true, stdout: true }

/** The default switches as displayed in the setup form. */
const DEFAULT_SWITCHES = Object.fromEntries(
  CAPABILITIES.map((capability) => [capability.feature, capability.defaultOn]),
)

/** A machine with T3 Code, and an Android SDK unless `sdk` is false. */
const machine = async (options: { sdk?: boolean; t3?: boolean } = {}) => {
  if (options.t3 !== false) {
    const bin = join(home, "bin")
    await mkdir(bin, { recursive: true })
    await writePiProbeExecutable(bin)
    await mkdir(t3Home, { recursive: true })
  }
  if (options.sdk !== false) await mkdir(androidSdk, { recursive: true })
}

const environment = (extra: Record<string, string> = {}) => ({
  HOME: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  PATH: [join(home, "bin"), dirname(process.execPath)].join(delimiter),
  HOLYAGENT_HOST: "pi",
  T3CODE_HOME: t3Home,
  ANDROID_HOME: androidSdk,
  // Do not let the host's Xcode override the fixture's Android SDK choice.
  DEVELOPER_DIR: join(home, "no-xcode"),
  ...extra,
})

const cli = (
  argv: ReadonlyArray<string>,
  options: {
    env?: Record<string, string>
    terminal?: { stdin: boolean; stdout: boolean }
    setupTui?: SetupTuiLoader
    publicEntry?: boolean
    /** Opt into the native Windows shell only for fixtures that actually apply the Pi setup. */
    runPiProbe?: boolean
    androidSdkArchivePin?: Parameters<typeof AndroidSdkArchivePin.of>[0]
  } = {},
) =>
  Effect.runPromise(
    run(
      argv[0] === "pi"
        ? ["setup", "pi", "--skip-ctx7", ...argv.slice(1)]
        : ["setup", "--skip-ctx7", ...argv],
      {
        cwd: home,
        env: environment({
          ...(options.runPiProbe === true && process.env["SystemRoot"] !== undefined
            ? { SystemRoot: process.env["SystemRoot"] }
            : {}),
          ...options.env,
        }),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        ...(options.terminal === undefined ? {} : { terminal: options.terminal }),
        ...(options.setupTui === undefined ? {} : { setupTui: options.setupTui }),
      },
      options.publicEntry === true ? "public" : "host",
    ).pipe((effect) =>
      options.androidSdkArchivePin === undefined
        ? effect
        : Effect.provideService(effect, AndroidSdkArchivePin, options.androidSdkArchivePin),
    ),
  )

const t3File = () => join(t3Home, "userdata", "settings.json")
const t3Settings = async (): Promise<Record<string, unknown>> => {
  const file = Bun.file(t3File())
  return (await file.exists()) ? ((await file.json()) as Record<string, unknown>) : {}
}
const t3Line = (stdout: string) => stdout.split("\n").find((line) => line.includes("t3 settings"))
const tuiLine = (stdout: string) => stdout.split("\n").find((line) => line.startsWith("~ t3 tui:"))

/** A loader whose interface the test drives: it receives the input and answers an outcome. */
const interface_ = (
  drive: (input: TuiInput) => Promise<unknown>,
): { loader: SetupTuiLoader; loaded: () => number } => {
  let loaded = 0
  return {
    loaded: () => loaded,
    loader: () => {
      loaded += 1
      return Effect.succeed({ runSetupTui: drive } as unknown as SetupTuiModule)
    },
  }
}

describe("setup flags for the T3 choices", () => {
  test("public Pi apply does not follow a T3 profile changed after the review", async () => {
    await machine()
    const first = join(home, "reviewed-pi")
    const later = join(home, "later-pi")
    const settingsWith = (profile: string) =>
      JSON.stringify({
        providerInstances: {
          pi: {
            driver: "pi",
            enabled: true,
            environment: [{ name: "PI_CODING_AGENT_DIR", value: profile }],
          },
        },
      })
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({ pi: { providers: ["kimi-coding-global"] } }),
    )
    await Bun.write(t3File(), settingsWith(first))
    const shown = interface_(async (input) => {
      const choices = input.initial
      await input.review(choices)
      await Bun.write(t3File(), settingsWith(later))
      await expect(input.apply(choices, new AbortController().signal)).rejects.toThrow(
        /profile changed after review/i,
      )
      return { _tag: "Cancelled" }
    })
    const result = await cli(["pi", "--form", "headless"], {
      publicEntry: true,
      terminal: TERMINAL,
      setupTui: shown.loader,
    })
    expect(result.code, result.stdout + result.stderr).toBe(1)
    expect(result.stdout).toContain("cancelled")
    expect(shown.loaded()).toBe(1)
    expect(await Bun.file(t3File()).text()).toBe(settingsWith(later))
    for (const profile of [first, later])
      expect(await Bun.file(join(profile, "settings.json")).exists()).toBe(false)
  })

  test.each([
    ["headless", []],
    ["normal", ["computerUse", "browserUse"]],
  ] as const)(
    "public %s setup offers only environment-dependent controls",
    async (form, features) => {
      await machine()
      let seen: TuiInput | undefined
      const shown = interface_(async (input) => {
        seen = input
        return { _tag: "Cancelled" }
      })
      const result = await cli(["--form", form], {
        terminal: TERMINAL,
        setupTui: shown.loader,
        publicEntry: true,
      })
      expect(shown.loaded()).toBe(1)
      expect(seen?.offer.capabilities.map((offer) => offer.feature)).toEqual([...features])
      expect(result.stdout).toContain("setup cancelled")
      expect(await t3Settings()).toEqual({})
    },
  )

  test("--worktrees false leaves new threads local and keeps device access on, without the interface", async () => {
    await machine()
    const shown = interface_(() => Promise.reject(new Error("must not run")))
    const result = await cli(["--worktrees", "false"], {
      terminal: TERMINAL,
      setupTui: shown.loader,
    })
    expect(shown.loaded()).toBe(0)
    const written = await t3Settings()
    expect(written["defaultThreadEnvMode"]).toBeUndefined()
    expect(written["enableDeviceSupport"]).toBe(true)
    expect(written["enableAgentDeviceAccess"]).toBe(true)
    expect(tuiLine(result.stdout)).toBe(
      "~ t3 tui: a choice flag was passed, so it applies directly; using the line-based setup",
    )
  })

  test("--device-access false keeps worktrees on", async () => {
    await machine()
    await cli(["--device-access", "false"])
    const written = await t3Settings()
    expect(written["defaultThreadEnvMode"]).toBe("worktree")
    expect(written["enableDeviceSupport"]).toBeUndefined()
    expect(written["enableAgentDeviceAccess"]).toBeUndefined()
  })

  test("true makes the choice explicitly and both flags together apply both", async () => {
    await machine()
    await cli(["--worktrees", "true", "--device-access", "true"])
    expect(await t3Settings()).toMatchObject({
      defaultThreadEnvMode: "worktree",
      enableDeviceSupport: true,
    })
  })

  test("on and off, which 0.4.5 took, and yes and no stay accepted for both choices", async () => {
    await machine()
    await cli(["--worktrees", "off", "--device-access", "no"])
    const off = await t3Settings()
    expect(off["defaultThreadEnvMode"]).toBeUndefined()
    expect(off["enableDeviceSupport"]).toBeUndefined()
    await cli(["--worktrees", "yes", "--device-access", "on"])
    expect(await t3Settings()).toMatchObject({
      defaultThreadEnvMode: "worktree",
      enableDeviceSupport: true,
    })
  })

  test("--no-tui applies both choices on in a terminal, with a note saying why", async () => {
    await machine()
    const shown = interface_(() => Promise.reject(new Error("must not run")))
    const result = await cli(["--no-tui"], { terminal: TERMINAL, setupTui: shown.loader })
    expect(shown.loaded()).toBe(0)
    expect(await t3Settings()).toMatchObject({
      defaultThreadEnvMode: "worktree",
      enableDeviceSupport: true,
    })
    expect(tuiLine(result.stdout)).toBe("~ t3 tui: --no-tui was passed; using the line-based setup")
  })

  test("a value other than true or false is refused with the usage", async () => {
    const result = await cli(["--worktrees", "maybe"])
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain("Invalid value for --worktrees: maybe")
    expect(result.stderr).toContain(
      "[--worktrees true|false] [--device-access true|false] [--no-tui]",
    )
  })

  test("the setup help documents the flags, the screen and its fallbacks", async () => {
    const result = await cli(["--help"])
    const text = result.stdout
    expect(text).toContain("[--worktrees true|false] [--device-access true|false] [--no-tui]")
    expect(text).toContain("--worktrees true|false and --device-access true|false make a choice")
    expect(text).toContain("--no-tui keeps the screen out")
    expect(text).toContain("the installed public CLI loads the renderer from its own package")
    expect(text).toContain("Esc or Ctrl-C cancels without writing")
  })
})

describe("the public setup renderer", () => {
  test("fresh public Pi setup refuses review and apply until a provider is chosen", async () => {
    await machine()
    const shown = interface_(async (input) => {
      expect(input.initial.piProviders).toEqual({ providers: [] })
      await expect(input.review(input.initial)).rejects.toThrow(
        "Select at least one Pi model provider.",
      )
      await expect(input.apply(input.initial, new AbortController().signal)).rejects.toThrow(
        "Select at least one Pi model provider.",
      )
      expect(await Bun.file(t3File()).exists()).toBe(false)
      return { _tag: "Cancelled" }
    })
    const result = await cli(["pi", "--form", "headless"], {
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
    })
    expect(result.stdout).toContain("setup cancelled; nothing was written")
    expect(await Bun.file(join(home, ".holyagent", "config.json")).exists()).toBe(false)
  })

  test("fresh unattended Pi setup reports the prerequisite and preserves native choices", async () => {
    await machine()
    const pi = join(home, "pi")
    const file = join(pi, "settings.json")
    const native = { defaultProvider: "openai-codex", defaultModel: "gpt-6.2-sol", theme: "dark" }
    await Bun.write(file, JSON.stringify(native))
    const result = await cli(["pi", "--no-tui", "--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      publicEntry: true,
    })
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("No providers are configured")
    expect(await Bun.file(file).json()).toEqual(native)
    expect(await Bun.file(t3File()).exists()).toBe(false)
    expect(await Bun.file(join(home, ".holyagent", "config.json")).exists()).toBe(false)
  })

  test("fresh public Pi setup enables two providers and seeds the existing root policy", async () => {
    await machine()
    const pi = join(home, "pi")
    const config = join(home, ".holyagent", "config.json")
    const initial = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({ packages: piPackages(initial, undefined, "headless") }),
    )
    const shown = interface_(async (input) => {
      expect(input.initial.piProviders).toEqual({ providers: [] })
      const choices: Choices = {
        ...input.initial,
        piProviders: { providers: ["openai-codex", "kimi-coding-global"] },
      }
      const review = await input.review(choices)
      const lines = review.harnesses?.flatMap((entry) => entry.lines) ?? []
      expect(lines.join("\n")).toContain("openai-codex, kimi-coding-global")
      // The root follows pi.providers: the first provider is the root's.
      expect(lines.join("\n")).toContain('defaultModel "gpt-6.3-astra"')
      expect(lines.join("\n")).toContain('"model":"openai-codex/gpt-6.3-astra"')
      return {
        _tag: "Applied",
        applied: await input.apply(choices, new AbortController().signal),
      }
    })
    const result = await cli(["pi", "--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      runPiProbe: true,
    })
    expect(result.code).toBe(0)
    expect((await Bun.file(config).json()).pi).toEqual({
      providers: ["openai-codex", "kimi-coding-global"],
    })
    const settings = await Bun.file(join(pi, "settings.json")).json()
    expect(settings).toMatchObject({
      defaultProvider: "openai-codex",
      defaultModel: "gpt-6.3-astra",
      defaultThinkingLevel: "xhigh",
    })
    expect(await t3Settings()).toMatchObject({
      defaultModelSelection: {
        instanceId: "pi",
        model: "openai-codex/gpt-6.3-astra",
        options: [{ id: "thinking", value: "xhigh" }],
      },
    })
  })

  test("public Pi setup reviews and applies two providers without flattening routes", async () => {
    await machine()
    const pi = join(home, "pi")
    const config = join(home, ".holyagent", "config.json")
    await Bun.write(
      config,
      JSON.stringify({
        pi: {
          provider: "kimi-coding-global",
          routes: { root: { thinking: "high" } },
        },
      }),
    )
    const initial = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({
        packages: piPackages(initial, undefined, "headless"),
        defaultProvider: "some-provider",
        defaultModel: "my-model",
        defaultThinkingLevel: "low",
      }),
    )
    const shown = interface_(async (input) => {
      const choices: Choices = {
        ...input.initial,
        piProviders: {
          providers: ["kimi-coding-global", "openai-codex"],
        },
      }
      await expect(input.apply(choices, new AbortController().signal)).rejects.toThrow("Review")
      const review = await input.review(choices)
      expect(review.harnesses?.[0]?.lines.join("\n")).toContain("kimi-coding-global, openai-codex")
      expect((await Bun.file(config).json()).pi.providers).toBeUndefined()
      const result = await input.apply(choices, new AbortController().signal)
      return { _tag: "Applied", applied: result }
    })
    const result = await cli(["pi", "--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      runPiProbe: true,
    })
    expect(result.code).toBe(0)
    expect((await Bun.file(config).json()).pi).toEqual({
      provider: "kimi-coding-global",
      providers: ["kimi-coding-global", "openai-codex"],
      routes: { root: { thinking: "high" } },
    })
    expect(await Bun.file(join(pi, "settings.json")).json()).toMatchObject({
      defaultProvider: "some-provider",
      defaultModel: "my-model",
      defaultThinkingLevel: "low",
    })
  })

  test("bare setup plans both selected harnesses once and cancel writes neither", async () => {
    await machine()
    const claude = join(home, "claude", "settings.json")
    await Bun.write(claude, '{"theme":"light"}')
    const pi = join(home, "pi")
    const config = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({ packages: piPackages(config, undefined, "headless") }),
    )
    const shown = interface_(async (input) => {
      const claudeOnly = { ...input.initial, harnesses: { pi: false, claude: true } }
      const claudeReview = await input.review(claudeOnly)
      expect(claudeReview.harnesses?.map(({ name }) => name)).toEqual(["Claude Code"])
      const choices = {
        ...input.initial,
        harnesses: { pi: true, claude: true },
        piProviders: { providers: ["kimi-coding-global"] as const },
      }
      await expect(input.apply(choices, new AbortController().signal)).rejects.toThrow("Review")
      const review = await input.review(choices)
      expect(review.harnesses?.map(({ name }) => name)).toEqual(["Pi / T3 Code", "Claude Code"])
      expect(review.harnesses?.[1]?.lines.join("\n").toLowerCase()).toContain("would")
      await expect(
        input.apply(
          { ...choices, harnesses: { pi: false, claude: true } },
          new AbortController().signal,
        ),
      ).rejects.toThrow("Review")
      expect(await Bun.file(t3File()).exists()).toBe(false)
      expect(await Bun.file(claude).json()).toEqual({ theme: "light" })
      return { _tag: "Cancelled" }
    })
    const result = await cli(["--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
    })
    expect(result.stdout).toContain("setup cancelled; nothing was written")
    expect(await Bun.file(t3File()).exists()).toBe(false)
    expect(await Bun.file(claude).json()).toEqual({ theme: "light" })
  })

  test("bare public setup reports the actual phases of each selected harness", async () => {
    await machine()
    const pi = join(home, "pi")
    const config = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({ packages: piPackages(config, undefined, "headless") }),
    )
    const updates: Array<SetupDisplayProgress> = []
    const shown = interface_(async (input) => {
      const choices = {
        ...input.initial,
        harnesses: { pi: true, claude: true },
        piProviders: { providers: ["kimi-coding-global"] as const },
      }
      await input.review(choices)
      expect(updates).toEqual([])
      const applied = await input.apply(choices, new AbortController().signal, (update) =>
        updates.push(update),
      )
      return { _tag: "Applied", applied }
    })
    const result = await cli(["--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi, HOLYAGENT_HOST: "pi" },
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      runPiProbe: true,
    })
    const piHarness = { index: 1, total: 2, label: "Pi / T3 Code" }
    const claudeHarness = { index: 2, total: 2, label: "Claude Code" }
    expect(result.code).toBe(0)
    expect(updates).toEqual([
      { harness: piHarness },
      ...[
        "Capability settings",
        "Pi packages",
        "Pi tool settings",
        "Browser-use checks",
        "T3 Code settings",
      ].map((label, index) => ({
        harness: piHarness,
        phase: { index: index + 1, total: 5, label },
      })),
      { harness: claudeHarness },
      { harness: claudeHarness, phase: { index: 1, total: 1, label: "Claude Code settings" } },
    ])
  })

  test("prints a copyable report path after the screen closes, with no color or raw details", async () => {
    await machine()
    const lines = [
      "+ pi package: installed with npm --global /fixture/package.tgz",
      "= t3 settings: already configured",
      "~ pi device: authorize the simulator",
    ]
    const shown = interface_(async () => {
      const directory = join(home, ".holyagent", "setup-reports")
      expect(await readdir(directory).catch(() => [])).toEqual([])
      return { _tag: "Applied", applied: { ok: true, lines } }
    })
    const result = await cli([], {
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      env: { NO_COLOR: "1" },
    })
    expect(result.code).toBe(0)
    expect(result.stdout).toContain("Changes\n  pi package")
    expect(result.stdout).toContain("Warnings\n  pi device")
    expect(result.stdout).not.toContain("npm --global")
    expect(result.stdout).not.toContain("already configured")
    expect(result.stdout).not.toContain("\x1b")
    const file = /^Full report: (.*)$/m.exec(result.stdout)?.[1]
    expect(file).toBeDefined()
    expect(await Bun.file(file ?? "").text()).toContain(lines.join("\n"))
  })

  test("keeps the command result plain and leaves dry runs free of writes", async () => {
    await machine()
    const shown = interface_(() =>
      Promise.resolve({ _tag: "Applied", applied: { ok: true, lines: ["+ pi setup: added"] } }),
    )
    const options = {
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      env: { TERM: "xterm-256color", FORCE_COLOR: "1", NO_COLOR: "" },
    }
    const dry = await cli(["--dry-run"], options)
    expect(dry.stdout).toContain("Dry run finished")
    expect(dry.stdout).not.toContain("Full report")
    const directory = join(home, ".holyagent", "setup-reports")
    expect(await readdir(directory).catch(() => [])).toEqual([])
    const actual = await cli([], options)
    expect(actual.stdout).not.toContain("\x1b")
    expect(actual.stdout).toContain(`Full report: ${directory}`)
    expect((await readdir(directory)).length).toBe(1)
  })

  test.each([
    ["the bundle cannot load", () => Effect.fail(new TuiUnavailable({ reason: "missing bundle" }))],
    [
      "the renderer cannot start",
      interface_(() => Promise.reject(new Error("no native library"))).loader,
    ],
    [
      "the renderer reports an invalid outcome",
      interface_(() => Promise.resolve({ _tag: "Applied" })).loader,
    ],
  ] as const)("stops without writing when %s", async (_, setupTui) => {
    await machine()
    const initial = JSON.stringify({ theme: "light" })
    await Bun.write(t3File(), initial)
    const result = await cli([], { terminal: TERMINAL, setupTui, publicEntry: true })
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("! t3 tui:")
    expect(result.stdout).toContain("setup changed no settings")
    expect(result.stdout).not.toContain("using the line-based setup")
    expect(await Bun.file(t3File()).text()).toBe(initial)
    expect(await Bun.file(join(home, ".holyagent", "config.json")).exists()).toBe(false)
  })

  test("a review rejection never applies the line-based defaults", async () => {
    await machine()
    const changedByUser = "{"
    const shown = interface_(async (input) => {
      await Bun.write(t3File(), changedByUser)
      return input.review(input.initial)
    })
    const result = await cli([], {
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
    })
    expect(result.code).toBe(1)
    expect(result.stdout).toContain("setup changed no settings")
    expect(result.stdout).not.toContain("using the line-based setup")
    expect(await Bun.file(t3File()).text()).toBe(changedByUser)
    expect(await Bun.file(join(home, ".holyagent", "config.json")).exists()).toBe(false)
  })

  test("--no-tui keeps the explicit line-based path even when the renderer is unavailable", async () => {
    await machine()
    const shown = interface_(() => Promise.reject(new Error("no native library")))
    const pi = join(home, "pi")
    const config = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({
        packages: ["npm:holyagent@0.3.4", ...piPackages(config, undefined, "headless")],
      }),
    )
    const result = await cli(["--no-tui", "--form", "headless"], {
      env: { PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      setupTui: shown.loader,
      publicEntry: true,
      runPiProbe: true,
    })
    expect(shown.loaded()).toBe(0)
    expect(result.code).toBe(0)
    expect((await t3Settings())["defaultThreadEnvMode"]).toBe("worktree")
  })
})

describe("setup without the interface", () => {
  test.each([
    ["no terminal", undefined, {}, "stdin or stdout is not a terminal"],
    ["stdout piped", { stdin: true, stdout: false }, {}, "stdin or stdout is not a terminal"],
    ["CI", TERMINAL, { CI: "true" }, "CI is set"],
    ["a dumb terminal", TERMINAL, { TERM: "dumb" }, "TERM is dumb"],
  ])(
    "%s falls back with one line saying why and applies the defaults",
    async (_, terminal, env, why) => {
      await machine()
      const shown = interface_(() => Promise.reject(new Error("must not run")))
      const result = await cli([], {
        env,
        ...(terminal === undefined ? {} : { terminal }),
        setupTui: shown.loader,
      })
      expect(shown.loaded()).toBe(0)
      expect(result.stdout.split("\n").filter((line) => line.startsWith("~ t3 tui:"))).toEqual([
        `~ t3 tui: ${why}; using the line-based setup`,
      ])
      expect(await t3Settings()).toMatchObject({ defaultThreadEnvMode: "worktree" })
    },
  )

  test.each([
    ["no terminal", [], undefined],
    ["--no-tui", ["--no-tui"], TERMINAL],
    ["a capability flag", ["--todo", "false"], TERMINAL],
  ])("%s prints no interface line where the T3 part has no work", async (_, argv, terminal) => {
    await machine({ t3: false })
    const shown = interface_(() => Promise.reject(new Error("must not run")))
    const result = await cli(argv, {
      ...(terminal === undefined ? {} : { terminal }),
      setupTui: shown.loader,
    })
    expect(shown.loaded()).toBe(0)
    expect(result.stdout).not.toContain("t3 tui")
  })

  test("says nothing about the interface where Pi is not in use, and for an undo", async () => {
    await machine({ t3: false })
    const shown = interface_(() => Promise.reject(new Error("must not run")))
    const result = await cli([], {
      env: { HOLYAGENT_HOST: "claude" },
      terminal: TERMINAL,
      setupTui: shown.loader,
    })
    expect(shown.loaded()).toBe(0)
    expect(result.stdout).not.toContain("t3 tui")
    const undone = await cli(["--undo"], { terminal: TERMINAL, setupTui: shown.loader })
    expect(shown.loaded()).toBe(0)
    expect(undone.stdout).not.toContain("t3 tui")
  })
})

describe("setup with the interface", () => {
  test("offers the rows the machine allows, then reviews and applies what the person chose", async () => {
    await machine()
    let seen: TuiInput | undefined
    let review: Review | undefined
    const shown = interface_(async (input) => {
      seen = input
      const choices: Choices = {
        worktrees: false,
        deviceAccess: true,
        capabilities: DEFAULT_SWITCHES,
      }
      review = await input.review(choices)
      const applied = await input.apply(choices, new AbortController().signal)
      return { _tag: "Applied", applied }
    })
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(seen?.offer).toMatchObject({
      t3: true,
      device: `the Android SDK (${androidSdk})`,
      worktrees: true,
    })
    expect(seen?.offer.capabilities.map((capability) => capability.name)).toEqual(
      CAPABILITIES.map((capability) => capability.name),
    )
    expect(seen?.initial).toEqual({
      worktrees: true,
      deviceAccess: true,
      capabilities: DEFAULT_SWITCHES,
    })
    expect(seen?.dryRun).toBe(false)
    expect(review?.file).toBe(t3File())
    expect(review?.choices.map((line) => [line.mark, line.name])).toEqual([
      ["+", "Pi provider"],
      ["+", "T3 Device Simulator"],
      ["-", "New threads in worktrees"],
    ])
    expect(review?.always.map((line) => line.name)).toEqual([
      "Default model for new threads",
      "Background activity",
      "Source control writing",
      "Threads and git",
      "Branch naming",
      "Storage cleanup",
    ])
    expect(review?.always.every((line) => line.mark === "+")).toBe(true)
    // The review wrote nothing; the apply wrote what was chosen.
    const written = await t3Settings()
    expect(written["defaultThreadEnvMode"]).toBeUndefined()
    expect(written["enableDeviceSupport"]).toBe(true)
    expect(t3Line(result.stdout)).toContain("added")
    expect(result.stdout).not.toContain("t3 tui")
    expect(result.stdout.startsWith("~ scope: user (default)\n")).toBe(true)
  })

  test("opens for the capability rows alone where the T3 part has no work, and writes the switch the person made", async () => {
    await machine({ t3: false })
    let seen: TuiInput | undefined
    const shown = interface_(async (input) => {
      seen = input
      const choices: Choices = {
        ...input.initial,
        capabilities: { ...input.initial.capabilities, todo: false },
      }
      const review = await input.review(choices)
      expect(review.file).toBeUndefined()
      expect(review.capabilities?.find((line) => line.name === "todo")?.mark).toBe("-")
      const applied = await input.apply(choices, new AbortController().signal)
      return { _tag: "Applied", applied }
    })
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(seen?.offer.t3).toBe(false)
    expect(seen?.offer.capabilities.map((offer) => offer.name)).toEqual(
      CAPABILITIES.map((capability) => capability.name),
    )
    expect(seen?.initial.capabilities).toEqual(DEFAULT_SWITCHES)
    // Only the switch the person changed is written; the untouched rows keep their defaults out of the file.
    expect(await Bun.file(join(home, ".holyagent", "config.json")).json()).toEqual({
      pi: { features: { todo: false } },
    })
    expect(result.stdout).toContain("- capability todo: set to false")
    expect(result.stdout).not.toContain("t3 tui")
  })

  test("a capability flag applies directly and keeps the interface out", async () => {
    await machine()
    const shown = interface_(() => Promise.reject(new Error("must not run")))
    const result = await cli(["--todo", "false"], { terminal: TERMINAL, setupTui: shown.loader })
    expect(shown.loaded()).toBe(0)
    expect(tuiLine(result.stdout)).toBe(
      "~ t3 tui: a choice flag was passed, so it applies directly; using the line-based setup",
    )
    expect(await Bun.file(join(home, ".holyagent", "config.json")).json()).toEqual({
      pi: { features: { todo: false } },
    })
  })

  test("offers no device row on a machine without Xcode or an Android SDK", async () => {
    await machine({ sdk: false })
    let seen: TuiInput | undefined
    const shown = interface_((input) => {
      seen = input
      return Promise.resolve({ _tag: "Cancelled" })
    })
    await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(seen?.offer.device).toBeUndefined()
  })

  test.skipIf(!deviceToolchainSupported(process.platform, process.arch))(
    "public local setup previews a fresh Device Simulator host and gives a resumable SDK handoff",
    async () => {
      await machine({ sdk: false })
      const windows = process.platform === "win32"
      const localAppData = join(home, "AppData", "Local")
      if (windows) {
        await mkdir(localAppData, { recursive: true })
        androidSdk = join(localAppData, "Android", "Sdk")
      }
      const pi = join(home, "pi")
      const config = await Effect.runPromise(defaultConfig)
      await Bun.write(
        join(pi, "settings.json"),
        JSON.stringify({ packages: piPackages(config, undefined, "normal") }),
      )
      let seen: TuiInput | undefined
      const drive = async (input: TuiInput) => {
        seen = input
        const notSelected: Choices = {
          ...input.initial,
          piProviders: { providers: ["openai-codex"] },
          browseSetup: false,
        }
        const skipped = await input.review(notSelected)
        expect(skipped.harnesses?.flatMap(({ lines }) => lines).join("\n")).toContain(
          "not selected; keep current simulator settings and do not download",
        )
        const selected: Choices = { ...notSelected, deviceAccess: true }
        const review = await input.review(selected)
        const preview = review.harnesses?.flatMap(({ lines }) => lines).join("\n")
        expect(preview).toContain(`Android: no existing SDK verified at ${androidSdk}`)
        if (windows) expect(preview).toContain("--android-sdk-tools-zip")
        expect(await Bun.file(t3File()).exists()).toBe(false)

        const applied = await input.apply(selected, new AbortController().signal)
        expect(applied.lines.join("\n")).toContain(
          `Android: no existing SDK verified at ${androidSdk}`,
        )
        if (windows) {
          expect(applied.lines.join("\n")).toContain(
            "download the official command-line tools ZIP yourself",
          )
          expect(applied.lines.join("\n")).toContain("gives you Google's license command")
          expect(await Bun.file(join(androidSdk, "licenses", "android-sdk-license")).exists()).toBe(
            false,
          )
        }
        return { _tag: "Applied", applied }
      }
      let failure: unknown
      const shown = interface_((input) =>
        drive(input).catch((error) => {
          failure = error
          throw error
        }),
      )
      const result = await cli(["pi", "--form", "normal"], {
        env: {
          DISPLAY: ":0",
          PI_CODING_AGENT_DIR: pi,
          ...(windows ? { USERPROFILE: home, LOCALAPPDATA: localAppData, ANDROID_HOME: "" } : {}),
        },
        terminal: TERMINAL,
        setupTui: shown.loader,
        publicEntry: true,
        runPiProbe: true,
      })
      if (failure !== undefined) throw failure
      expect(result.code, `${result.stdout}\n${result.stderr}`).toBe(0)
      expect(seen?.offer.deviceSetup).toBe(true)
      expect(seen?.offer.device).toBeUndefined()
      expect(seen?.initial.deviceAccess).toBe(false)
      expect(await Bun.file(t3File()).exists()).toBe(true)
      const written = await t3Settings()
      expect(written["enableDeviceSupport"]).toBeUndefined()
      expect(written["enableAgentDeviceAccess"]).toBeUndefined()
    },
    // The full setup preview spawns several processes, which takes about five seconds on the Windows
    // runner, the default limit; a slow run there is not a hung one.
    30_000,
  )

  test.skipIf(process.platform !== "win32" || process.arch !== "x64")(
    "public Windows setup imports official-layout ZIP and resumes SDK packages only after the license handoff",
    async () => {
      await machine({ sdk: false })
      const local = join(home, "AppData", "Local")
      await mkdir(local, { recursive: true })
      await protectSyntheticAndroidSdkProfile(home, local)
      const sdk = join(local, "Android", "Sdk")
      const marker = join(sdk, "simulated-package-install")
      const licenses = join(sdk, "licenses", "android-sdk-license")
      const java = join(home, "test-jdk")
      await Bun.write(join(java, "bin", "java.exe"), "synthetic JDK path for the test batch file")
      const invoked = join(sdk, "simulated-manager-invoked")
      const script = [
        "@echo off",
        "setlocal",
        'set "SDK=%~dp0..\\..\\.."',
        'echo invoked>"%SDK%\\simulated-manager-invoked"',
        'set "INSTALL="',
        ":next",
        'if "%~1"=="" goto run',
        'if /i "%~1"=="--licenses" exit /b 87',
        'if /i "%~1"=="--install" set "INSTALL=1"',
        "shift",
        "goto next",
        ":run",
        "if not defined INSTALL exit /b 88",
        'mkdir "%SDK%\\platform-tools"',
        'mkdir "%SDK%\\emulator"',
        'echo fixture>"%SDK%\\platform-tools\\adb.exe"',
        'echo fixture>"%SDK%\\emulator\\emulator.exe"',
        'echo installed>"%SDK%\\simulated-package-install"',
        "exit /b 0",
      ].join("\r\n")
      const zip = syntheticAndroidSdkZip(
        syntheticAndroidSdkZipEntries.map((entry) =>
          entry[0] === "cmdline-tools/bin/sdkmanager.bat"
            ? [entry[0], script]
            : entry[0] === "cmdline-tools/source.properties"
              ? [entry[0], "Pkg.Desc=Android SDK Command-line Tools\nPkg.Revision=20.0\n"]
              : entry,
        ),
      )
      const archive = join(home, "reviewed-android-tools.zip")
      await Bun.write(archive, zip)
      const pi = join(home, "pi")
      await Bun.write(
        join(home, ".holyagent", "config.json"),
        JSON.stringify({ pi: { providers: ["openai-codex"] } }),
      )
      const config = await Effect.runPromise(defaultConfig)
      await Bun.write(
        join(pi, "settings.json"),
        JSON.stringify({ packages: piPackages(config, undefined, "normal") }),
      )
      const options = {
        env: {
          USERPROFILE: home,
          LOCALAPPDATA: local,
          ANDROID_HOME: "",
          JAVA_HOME: java,
          PI_CODING_AGENT_DIR: pi,
        },
        terminal: TERMINAL,
        runPiProbe: true,
        publicEntry: true,
        androidSdkArchivePin: AndroidSdkArchivePin.of({
          bytes: zip.length,
          sha256: Bun.CryptoHasher.hash("sha256", zip, "hex"),
        }),
      }
      const args = ["pi", "--device-access", "true"]
      const reviewed = await cli(
        [...args, "--android-sdk-tools-zip", archive, "--dry-run"],
        options,
      )
      expect(reviewed.code, reviewed.stdout + reviewed.stderr).toBe(0)
      expect(reviewed.stdout).toContain("would verify Google's archive")
      expect(
        await Bun.file(join(sdk, "cmdline-tools", "latest", "source.properties")).exists(),
      ).toBe(false)

      const imported = await cli([...args, "--android-sdk-tools-zip", archive], options)
      expect(imported.code, imported.stdout + imported.stderr).toBe(0)
      expect(imported.stdout).toContain("verified and installed Google's command-line tools")
      expect(imported.stdout).toContain("--licenses")
      expect(await Bun.file(invoked).exists()).toBe(false)
      expect(await Bun.file(marker).exists()).toBe(false)
      expect(await Bun.file(licenses).exists()).toBe(false)

      const pending = await cli(args, options)
      expect(pending.stdout).toContain("review and answer Google's prompts yourself")
      expect(await Bun.file(invoked).exists()).toBe(false)
      expect(await Bun.file(marker).exists()).toBe(false)

      // Synthetic simulator tools only. This is not a Google license or an actual SDK install.
      await Bun.write(licenses, `${"0".repeat(40)}\n`)
      const resumed = await cli(args, options)
      expect(resumed.code, resumed.stdout + resumed.stderr).toBe(0)
      expect(await Bun.file(invoked).exists(), resumed.stdout).toBe(true)
      expect(await Bun.file(marker).exists(), resumed.stdout).toBe(true)
      expect(resumed.stdout).toContain(
        "Platform-Tools, Emulator and current Command-line Tools verified",
      )
      expect(await t3Settings()).not.toHaveProperty("enableAgentDeviceAccess")
    },
    45000,
  )

  test("an Android SDK ZIP needs explicit local user device consent", async () => {
    const result = await cli(["pi", "--android-sdk-tools-zip", "C:\\placeholder.zip"], {
      terminal: TERMINAL,
      publicEntry: true,
    })
    expect(result.code).not.toBe(0)
    expect(result.stderr).toContain(
      "--android-sdk-tools-zip requires local interactive Windows x64 user setup and --device-access true",
    )
    expect(await t3Settings()).toEqual({})
    const unattended = await cli(
      [
        "pi",
        "--android-sdk-tools-zip",
        "C:\\placeholder.zip",
        "--device-access",
        "true",
        "--non-interactive",
      ],
      { terminal: TERMINAL, publicEntry: true },
    )
    expect(unattended.code).not.toBe(0)
    expect(await t3Settings()).toEqual({})
  })

  test("explicit public setup honors T3's previous opt-out before checking the SDK", async () => {
    await machine()
    await mkdir(dirname(t3File()), { recursive: true })
    await Bun.write(t3File(), JSON.stringify({ enableAgentDeviceAccess: false }))
    const pi = join(home, "pi")
    const config = await Effect.runPromise(defaultConfig)
    await Bun.write(
      join(home, ".holyagent", "config.json"),
      JSON.stringify({
        pi: { providers: ["openai-codex"] },
      }),
    )
    await Bun.write(
      join(pi, "settings.json"),
      JSON.stringify({
        packages: piPackages(config, undefined, "normal"),
      }),
    )
    const result = await cli(["pi", "--no-tui", "--device-access", "true", "--form", "normal"], {
      env: { DISPLAY: ":0", PI_CODING_AGENT_DIR: pi },
      terminal: TERMINAL,
      publicEntry: true,
      runPiProbe: true,
    })
    expect(result.code).toBe(0)
    expect(result.stdout).toContain("T3 Code's enableAgentDeviceAccess setting is not enabled")
    const written = await t3Settings()
    expect(written["enableAgentDeviceAccess"]).toBe(false)
    expect(written["enableDeviceSupport"]).toBeUndefined()
  })

  test("cancelling writes nothing, says so and exits 1", async () => {
    await machine()
    const shown = interface_(() => Promise.resolve({ _tag: "Cancelled" }))
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(result.stdout).toBe("~ setup cancelled; nothing was written\n")
    expect(result.code).toBe(1)
    expect(await Bun.file(t3File()).exists()).toBe(false)
    expect(await Bun.file(join(home, "claude", "settings.json")).exists()).toBe(false)
  })

  test("an interrupted apply is reported as a failure that names the way on", async () => {
    await machine()
    const shown = interface_(() => Promise.resolve({ _tag: "Interrupted" }))
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(result.stdout).toBe(
      "! setup was interrupted while applying; run holyagent setup again to finish\n",
    )
    expect(result.code).toBe(1)
  })

  test("a failed apply exits 1 and prints the report the person saw", async () => {
    await machine()
    await Bun.write(t3File(), "[1]")
    const shown = interface_(async (input) => ({
      _tag: "Applied",
      applied: await input.apply(input.initial, new AbortController().signal),
    }))
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(t3Line(result.stdout)).toStartWith("! t3 settings:")
    expect(result.code).toBe(1)
    expect(await Bun.file(t3File()).text()).toBe("[1]")
  })

  test("a dry run goes through the interface and writes nothing", async () => {
    await machine()
    let dry: boolean | undefined
    const shown = interface_(async (input) => {
      dry = input.dryRun
      return {
        _tag: "Applied",
        applied: await input.apply(input.initial, new AbortController().signal),
      }
    })
    const result = await cli(["--dry-run"], { terminal: TERMINAL, setupTui: shown.loader })
    expect(dry).toBe(true)
    expect(t3Line(result.stdout)).toContain("would add")
    expect(await Bun.file(t3File()).exists()).toBe(false)
  })

  test("uses the line-based setup, with the reason, when the interface cannot be installed or imported", async () => {
    await machine()
    const result = await cli([], {
      terminal: TERMINAL,
      setupTui: () =>
        Effect.fail(
          new TuiUnavailable({
            reason: "bun install failed (exit 1): ENOTFOUND registry.npmjs.org",
          }),
        ),
    })
    expect(tuiLine(result.stdout)).toBe(
      "~ t3 tui: unavailable (bun install failed (exit 1): ENOTFOUND registry.npmjs.org); using the line-based setup",
    )
    expect(await t3Settings()).toMatchObject({ defaultThreadEnvMode: "worktree" })
  })

  test("shows the reason as plain text, with no escape sequence or control character of its own", async () => {
    await machine()
    const result = await cli([], {
      terminal: TERMINAL,
      setupTui: () =>
        Effect.fail(
          new TuiUnavailable({ reason: "bun install failed: \u001B[2J\u001B[31mENOTFOUND\u0007" }),
        ),
    })
    expect(tuiLine(result.stdout)).toBe(
      "~ t3 tui: unavailable (bun install failed: ENOTFOUND); using the line-based setup",
    )
    expect(result.stdout).not.toContain("\u001B")
  })

  test("uses the line-based setup when the screen fails to start", async () => {
    await machine()
    const shown = interface_(() => Promise.reject(new Error("no native library for linux-riscv64")))
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(tuiLine(result.stdout)).toBe(
      "~ t3 tui: failed to start (no native library for linux-riscv64); using the line-based setup",
    )
    expect(await t3Settings()).toMatchObject({ defaultThreadEnvMode: "worktree" })
  })

  test("uses the line-based setup when the interface answers in a shape the command does not know", async () => {
    await machine()
    const shown = interface_(() => Promise.resolve({ _tag: "Applied", applied: { ok: true } }))
    const result = await cli([], { terminal: TERMINAL, setupTui: shown.loader })
    expect(tuiLine(result.stdout)).toContain("~ t3 tui: failed to start (")
    expect(await t3Settings()).toMatchObject({ defaultThreadEnvMode: "worktree" })
    const extra = interface_(() => Promise.resolve({ _tag: "Cancelled", surprise: 1 }))
    const second = await cli([], { terminal: TERMINAL, setupTui: extra.loader })
    expect(tuiLine(second.stdout)).toContain("~ t3 tui: failed to start (")
  })
})
