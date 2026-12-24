import { afterEach, beforeEach, expect, test } from "bun:test"
import { copyFile, mkdir, readdir, writeFile } from "node:fs/promises"
import { delimiter, dirname, join } from "node:path"

import { Effect } from "effect"

import { version } from "../../../package.json" with { type: "json" }
import { publicOutput } from "../src/cli/public-output.ts"
import { summarizeResult } from "../src/setup/tui/result.ts"
import { scratch } from "./setup-fixture.ts"

const scripts = join(import.meta.dir, "../../integrations/pi/dist/scripts")
const launcher = join(scripts, "holyagent-public-bin.js")
const node = Bun.which("node") ?? "node"
// eslint-disable-next-line no-control-regex -- Match only the tested terminal style sequences.
const terminalCodes = /\x1b\[(?:[0-9]+;)*[0-9]+m/g
const posix = process.platform !== "win32"

let directory: string
let remove: () => Promise<void>
let env: Record<string, string | undefined>
beforeEach(async () => {
  const made = await scratch("holyagent-public-output-")
  directory = made.directory
  remove = made.remove
  env = {
    ...process.env,
    HOME: directory,
    USERPROFILE: directory,
    HOLYAGENT_HOME: directory,
    CLAUDE_CONFIG_DIR: join(directory, "claude"),
    T3CODE_HOME: join(directory, "t3"),
    HOLYAGENT_HOST: "claude",
    TERM: "xterm-256color",
    COLORFGBG: "15;0",
    LANG: "C.UTF-8",
    NO_COLOR: "",
    FORCE_COLOR: "1",
    CI: "",
    // A claude.ai cloud session skips the interactive screens; the child is a local terminal.
    CLAUDE_CODE_REMOTE: "",
  }
})
afterEach(() => remove())

type OnOutput = (output: string, io: Bun.Terminal) => void

// A scripted run of several screens takes about 5 s alone and longer beside the rest of the suite,
// so it passes a longer limit than a single command needs.
const pty = async (cmd: ReadonlyArray<string>, onOutput?: OnOutput, timeout = 10_000) => {
  let output = ""
  const decoder = new TextDecoder()
  await using terminal = new Bun.Terminal({
    cols: 110,
    rows: 36,
    data(io, bytes) {
      output += decoder.decode(bytes, { stream: true })
      onOutput?.(Bun.stripANSI(output), io)
    },
  })
  const child = Bun.spawn([...cmd], {
    cwd: directory,
    env,
    terminal,
    signal: AbortSignal.timeout(timeout),
  })
  const code = await child.exited
  await Bun.sleep(25)
  // The terminal turns each newline into CRLF, and on macOS a read boundary can leave an extra
  // carriage return before it, so every run of carriage returns before a newline is one newline.
  return { code, output: (output + decoder.decode()).replace(/\r+\n/g, "\n") }
}

const piped = async (cmd: ReadonlyArray<string>) => {
  const child = Bun.spawn([...cmd], {
    cwd: directory,
    env,
    stdin: "pipe",
    stdout: "pipe",
    stderr: "pipe",
    signal: AbortSignal.timeout(10_000),
  })
  // Keep stdin open while the command runs: the public scripted path must never read it.
  const [code, stdout, stderr] = await Promise.all([
    child.exited,
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ])
  return { code, stdout, stderr }
}

test.skipIf(!posix)(
  "the public entry appends styled help, version and errors without terminal control",
  async () => {
    for (const [args, code, expected] of [
      [["--help"], 0, "Manage your HolyAgent installation."],
      [["--version"], 0, version],
      [["bad-command"], 2, "Error: Unknown command bad-command"],
    ] as const) {
      const result = await pty([node, launcher, ...args])
      expect(result.code).toBe(code)
      expect(result.output).toContain(expected)
      expect(result.output).toMatch(terminalCodes)
      expect(result.output.replace(terminalCodes, "")).not.toContain("\x1b")
    }
  },
  15_000,
)

test("packed setup help, status and errors are human text when captured", async () => {
  const help = await piped([node, launcher, "setup", "-h"])
  expect(help).toMatchObject({ code: 0, stderr: "" })
  expect(help.stdout).toContain("Usage:\n  holyagent setup [pi|claude|codex|agy] [options]")
  expect(help.stdout).toContain("Options:")
  expect(help.stdout).toContain("Examples:")
  expect(help.stdout).not.toContain("note:")
  expect(help.stdout).not.toContain("\x1b")
  const claude = await piped([node, launcher, "setup", "claude", "-h"])
  expect(claude).toMatchObject({ code: 0, stderr: "" })
  expect(claude.stdout).toContain("Configure HolyAgent for Claude Code")
  expect(claude.stdout).toContain("Install the HolyAgent plugin through Claude Code")
  expect(claude.stdout).toContain("not the plugin or a running session")
  const status = await piped([node, launcher, "setup", "codex", "--dry-run"])
  expect(status).toMatchObject({ code: 0, stderr: "" })
  expect(status.stdout).toContain("Codex home:")
  expect(status.stdout).not.toMatch(/^(status|commands|notes)\[?\d*\]?:/m)
  const failure = await piped([node, launcher, "setup", "--non-interactive", "--no-such-flag"])
  expect(failure).toMatchObject({ stdout: "", code: 2 })
  expect(failure.stderr).toContain("Error: Unknown flag --no-such-flag")
}, 15_000)

test.skipIf(!posix)(
  "packed setup uses the same help, status and error text on a TTY",
  async () => {
    for (const args of [
      ["setup", "-h"],
      ["setup", "claude", "-h"],
      ["setup", "codex", "--dry-run"],
      ["setup", "--non-interactive", "--no-such-flag"],
    ]) {
      const command = [node, launcher, ...args]
      const plain = await piped(command)
      const terminal = await pty(command)
      expect(terminal.code).toBe(plain.code)
      // Each line is compared JSON-encoded, so a control or invisible character shows in the diff.
      const encoded = (text: string) => text.split("\n").map((line) => JSON.stringify(line))
      expect(encoded(Bun.stripANSI(terminal.output))).toEqual(encoded(plain.stdout + plain.stderr))
    }
  },
  15_000,
)

test.skipIf(!posix)(
  "the public entry leaves redirected stderr unstyled and preserves its channel",
  async () => {
    const stderr = join(directory, "stderr")
    env["HOLYAGENT_TEST_STDERR"] = stderr
    const shown = await pty([
      "/bin/sh",
      "-c",
      'exec "$@" 2>"$HOLYAGENT_TEST_STDERR"',
      "fixture",
      node,
      launcher,
      "bad-command",
    ])
    expect(shown).toEqual({ code: 2, output: "" })
    const error = await Bun.file(stderr).text()
    expect(error).toStartWith("Error: Unknown command bad-command")
    expect(error).not.toContain("\x1b")
  },
  15_000,
)

test("with stdin open and pipes, public and agent output keep their plain contracts", async () => {
  const publicHelp = await piped([node, launcher, "--help"])
  expect(publicHelp.code).toBe(0)
  expect(publicHelp.stdout).toStartWith("Manage your HolyAgent installation.")
  expect(publicHelp.stdout).not.toContain("\x1b")
  expect(publicHelp.stderr).toBe("")
  const agent = await piped([node, join(scripts, "holyagent-cli-bin.js"), "-v"])
  expect(agent).toEqual({ code: 0, stdout: `version: ${version}\n`, stderr: "" })
}, 15_000)

test("the launcher hands a hook the payload its host writes to stdin", async () => {
  const start = async (payload: object) => {
    const child = Bun.spawn(
      [node, join(scripts, "holyagent-cli-bin.js"), "hook", "agy-session-start"],
      {
        cwd: directory,
        env: { ...env, HOLYAGENT_HOST: "agy", PLUGIN_ROOT: directory },
        stdin: new Blob([JSON.stringify(payload)]),
        stdout: "pipe",
        signal: AbortSignal.timeout(10_000),
      },
    )
    return new Response(child.stdout).text()
  }
  expect(await start({ conversationId: "a", rootConversationId: "a" })).toContain("injectSteps")
  expect(await start({ conversationId: "b", rootConversationId: "a" })).toBe("{}\n")
}, 15_000)

test.skipIf(!posix)(
  "a public update child cannot inject ANSI into redirected diagnostics",
  async () => {
    const bin = join(directory, "bin")
    await mkdir(bin)
    await writeFile(
      join(bin, "npm"),
      "#!/bin/sh\nprintf '\\033[31mchild error\\033[0m\\n' >&2\nexit 1\n",
      { mode: 0o700 },
    )
    await writeFile(join(bin, "pi"), "#!/bin/sh\nexit 0\n", { mode: 0o700 })
    env["PATH"] = [bin, env["PATH"]].join(delimiter)
    const command = [node, launcher, "update", "--dry-run"]
    const redirected = await piped(command)
    expect(redirected.code).toBe(1)
    expect(redirected.stdout).toBe("")
    expect(redirected.stderr).toContain("child error")
    expect(redirected.stderr).not.toContain("\x1b")

    const interactive = await pty(command)
    expect(interactive.code).toBe(1)
    expect(interactive.output.replace(terminalCodes, "")).toBe(redirected.stderr)
  },
  15_000,
)

test.skipIf(!posix)(
  "headless flags skip the renderer bundle even in a real terminal",
  async () => {
    for (const name of [
      "holyagent-public-bin.js",
      "holyagent-public.js",
      "launcher.js",
      "empty-bunfig.toml",
    ])
      await copyFile(join(scripts, name), join(directory, name))
    const preload = join(directory, "node_modules", "@opentui", "solid")
    await mkdir(preload, { recursive: true })
    await Bun.write(
      join(preload, "package.json"),
      JSON.stringify({
        type: "module",
        exports: { "./preload": "./preload.js" },
      }),
    )
    await Bun.write(
      join(preload, "preload.js"),
      'import { writeFileSync } from "node:fs"; writeFileSync("loaded", "yes");',
    )
    await Bun.write(
      join(directory, "setup-tui.js"),
      'export function runSetupTui() { throw new Error("unexpected interactive setup"); } export function renderTerminalOutput() { return "PROBE"; }',
    )
    const copied = join(directory, "holyagent-public-bin.js")
    const spy = Bun.file(join(directory, "loaded"))
    for (const alias of ["--no-tui", "--non-interactive"]) {
      const args = ["setup", "--dry-run", "--skip-ctx7", alias]
      const interactive = await pty([node, copied, ...args])
      const noninteractive = await piped([node, copied, ...args])
      expect(interactive).toEqual({
        code: noninteractive.code,
        output: noninteractive.stdout + noninteractive.stderr,
      })
      expect(interactive.output).toContain("scope:")
      expect(interactive.output).not.toContain("\x1b")
      expect(await spy.exists()).toBe(false)
    }
    expect((await piped([node, copied, "--help"])).stdout).toStartWith("Manage your HolyAgent")
    expect(await spy.exists()).toBe(false)
    expect(await pty([node, copied, "--help"])).toEqual({ code: 0, output: "PROBE" })
    expect(await spy.exists()).toBe(true)
  },
  15_000,
)

test.skipIf(!posix)(
  "one q closes setup and leaves a colored copyable report link in scrollback",
  async () => {
    const steps = [
      ["change harness", "\x1b[C"],
      ["Configure Claude Code", "\r\x1b[F\r"],
      ["❯ Apply", "\r"],
      ["Close (Enter or q)", "q"],
      // After the screen closes, setup asks the telemetry questions once; take the recommended answers.
      ["Record how HolyAgent runs on this machine?", "\r"],
      ["Where should the records be shared?", "\r"],
      // The release channel is not asked: this run turns Claude Code off, and sets nothing of it up.
    ] as const
    let stage = 0
    let offset = 0
    const result = await pty(
      [node, launcher, "setup", "--scope", "user", "--skip-ctx7"],
      (out, io) => {
        const step = steps[stage]
        if (step === undefined || !out.slice(offset).includes(step[0])) return
        stage += 1
        offset = out.length
        io.write(step[1])
      },
      30_000,
    )
    expect(stage).toBe(steps.length)
    expect(result.code).toBe(0)
    const close = result.output.lastIndexOf("\x1b[?1049l")
    expect(close).toBeGreaterThan(0)
    const inline = result.output.slice(close)
    expect(inline).not.toContain("\x1b[?1049h")
    expect(inline).toContain("\x1b[38;2;115;218;202mSetup finished.")
    expect(inline).toContain("\x1b]8;;file://")
    const reportPath = /Full report: ([^\n]+)/.exec(Bun.stripANSI(inline))?.[1]
    expect(reportPath).toBeDefined()
    expect(await Bun.file(reportPath ?? "").text()).toContain("Setup finished.")
    expect(await readdir(dirname(dirname(reportPath ?? "")))).toHaveLength(1)
  },
  40_000,
)

test("typical Pi and Codex outcomes keep configuration and next actions out of warnings", () => {
  const pi = summarizeResult(
    {
      ok: true,
      lines: [
        "~ form: headless",
        "+ Pi model providers: enabled openai-codex (config.json)",
        "= pi package: installed HolyAgent already listed in settings.json",
        '+ pi package: replace "old" with "current" in settings.json',
        "~ OpenCode Browse: close this screen to finish pairing",
        "~ Pi device: profile conflicts with the existing access",
      ],
    },
    false,
  )
  expect(pi).toContainEqual({ title: "Changes", lines: ["Pi model providers", "pi package"] })
  expect(pi).toContainEqual({ title: "Warnings", lines: ["Pi device"] })
  expect(pi).toContainEqual({
    title: "Next steps",
    lines: [
      "OpenCode Browse: close this screen to finish pairing",
      "Check the warnings in the full report.",
    ],
  })

  const start =
    "Start Codex with this CODEX_HOME set before launch; setup does not change a running session."
  const codex = summarizeResult(
    {
      ok: false,
      lines: [
        "~ Codex home: /path/to/profile",
        "~ Startup: direct-only",
        "+ Codex plugin: register the local marketplace",
        `= Codex plugin: ${version} already present in the local cache`,
        `~ ${start}`,
        "! Codex asset: could not be installed",
      ],
    },
    true,
  )
  expect(codex).toContainEqual({ title: "Planned changes", lines: ["Codex plugin"] })
  expect(codex).toContainEqual({ title: "Failures", lines: ["Codex asset"] })
  expect(codex).toContainEqual({
    title: "Next steps",
    lines: [start, "Check the failures in the full report before running setup again."],
  })
  expect(codex.some(({ title }) => title === "Warnings")).toBe(false)
})

test("post-screen Browse progress cannot run into the final setup result", async () => {
  const activity = "OpenCode Browse: verifying the pinned CLI."
  const outcome = "Setup finished.\n"
  for (const targetIsTty of [false, true]) {
    const present = publicOutput([], env, { stdin: true, stdout: true }, 110)
    const notice = (text: string) => Effect.runPromise(present(text, "progress", targetIsTty))
    const result = await Effect.runPromise(present(outcome, "stdout", targetIsTty))
    expect(Bun.stripANSI((await notice(activity)) + result)).toBe(`${activity}\n${outcome}`)
    expect(Bun.stripANSI(await notice(`${activity}\n`))).toBe(`${activity}\n`)
    expect(await notice("")).toBe("")
  }
})

test("combined setup shows one shared scope, names all harnesses, and keeps warnings visible", () => {
  const summary = summarizeResult(
    {
      ok: true,
      lines: [
        "~ Setup harness: Pi",
        "~ scope: user (default)",
        "~ T3 settings: T3 Code has not saved its settings yet.",
        "~ Setup harness: Claude Code",
        "~ scope: user (default)",
        "~ Setup harness: Codex",
        "~ Startup: direct-only (native subagents disabled for this profile)",
        "= Codex plugin: enabled at 0.4.0 in this local profile (verified)",
        "+ Browser selection saved",
        "= OpenCode Browse: verified CLI @opencode/browse@0.1.5 with bunx",
        "~ OpenCode Browse: Helium, Default: connection not verified for this profile; add the extension.",
        "~ OpenCode Browse: Edge, Profile 1: connection not verified for this profile; enable it.",
        "~ ChatGPT browser extension: pending Add to browser in Helium.",
      ],
    },
    false,
  )
  expect(summary).toContainEqual({
    title: "Status",
    lines: [
      "Setup harness: Pi",
      "scope: user (default)",
      "Setup harness: Claude Code",
      "Setup harness: Codex",
      "Startup: direct-only (native subagents disabled for this profile)",
      "Codex plugin: enabled at 0.4.0 in this local profile (verified)",
      "OpenCode Browse: verified CLI @opencode/browse@0.1.5 with bunx",
    ],
  })
  expect(summary).toContainEqual({ title: "Changes", lines: ["Browser selection saved"] })
  expect(summary).toContainEqual({
    title: "Warnings",
    lines: [
      "T3 settings",
      "OpenCode Browse: Helium, Default: connection not verified for this profile; add the extension.",
      "OpenCode Browse: Edge, Profile 1: connection not verified for this profile; enable it.",
    ],
  })
  expect(summary).toContainEqual({
    title: "Next steps",
    lines: [
      "ChatGPT browser extension: pending Add to browser in Helium.",
      "Check the warnings in the full report.",
    ],
  })
})

test("a replaced setting counts as a change and is not a warning", () => {
  const line = '~ modelSettings.claude-opus-5-5.effortLevel: replaced "xhigh" with "high"'
  for (const dryRun of [false, true]) {
    const summary = summarizeResult({ ok: true, lines: [line] }, dryRun)
    expect(summary).toEqual([
      {
        title: dryRun ? "Planned changes" : "Changes",
        lines: ["modelSettings.claude-opus-5-5.effortLevel"],
      },
    ])
  }
})

test("failed browser handoffs name the affected profile and preserve the actionable failure", () => {
  const browse = "OpenCode Browse: Helium, Default: pairing was not confirmed."
  const chatgpt = "ChatGPT browser extension: Edge profile no longer available. Choose it again."
  const runner = "OpenCode Browse: could not run @opencode/browse@0.1.5 with bunx (exit 1)"
  const summary = summarizeResult(
    {
      ok: false,
      lines: [`! ${browse}`, `! ${chatgpt}`, `! ${runner}: opaque subprocess stderr fixture`],
    },
    false,
  )
  expect(summary).toContainEqual({ title: "Failures", lines: [browse, chatgpt, runner] })
})

test.skipIf(!posix)(
  "packed `settings list` is styled on a colour terminal and plain when piped or under --no-tui",
  async () => {
    const styled = await pty([node, launcher, "settings", "list", "telemetry"])
    expect(styled.code).toBe(0)
    expect(styled.output).toMatch(terminalCodes)
    const readable = styled.output.replace(terminalCodes, "")
    expect(readable).toContain("telemetry.enable")
    expect(readable).toContain("telemetry.autosync")
    expect(readable).not.toContain("\x1b")
    for (const args of [
      ["settings", "list", "telemetry"],
      ["settings", "list", "telemetry", "--no-tui"],
    ]) {
      const result = await piped([node, launcher, ...args])
      expect(result).toMatchObject({ code: 0, stderr: "" })
      expect(result.stdout).toMatch(/telemetry\.enable\s+true\s+default/)
      expect(result.stdout).not.toContain("\x1b")
    }
    const plainTty = await pty([node, launcher, "settings", "list", "telemetry", "--no-tui"])
    expect(plainTty.output).not.toMatch(terminalCodes)
  },
  15_000,
)
