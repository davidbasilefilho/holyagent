import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { discoverBrowsers } from "../../core/src/setup/browser-discovery.ts"
import { findChromium } from "../../core/src/setup/chromium.ts"
import { deviceToolchains } from "../../core/src/setup/device-toolchains.ts"
import { agentScreen, describeScreen, type Screen } from "../../core/src/setup/screen.ts"
import { Shell } from "../../core/src/setup/shell.ts"
import { buildTrial } from "../../state/tests/build.ts"

// What this package finds on a machine against what the JavaScript version finds on the same one.
// Every machine here is made up: its home, its programs and its settings.
let trial: string
let remove: () => Promise<void>
beforeAll(async () => {
  ;({ trial, remove } = await buildTrial("machine"))
}, 300_000)
afterAll(() => remove())

let root: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-machine-")))
  await mkdir(join(root, "home"))
  await mkdir(join(root, "bin"))
  await mkdir(join(root, "work"))
})
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

type Env = Readonly<Record<string, string>>
const machine = (more: Env = {}): Env => ({
  HOME: join(root, "home"),
  PATH: join(root, "bin"),
  ...more,
})

/** Writes files of the machine; those in a `bin` folder can be started. */
const put = async (files: Readonly<Record<string, string>>) => {
  for (const [path, text] of Object.entries(files)) {
    await mkdir(dirname(join(root, path)), { recursive: true })
    await Bun.write(join(root, path), text)
    if (path.includes("bin/")) await chmod(join(root, path), 0o755)
  }
}
const program = (body = "exit 0") => `#!/bin/sh\n${body}\n`

interface Found {
  readonly screen: Screen
  readonly agents: ReadonlyArray<{ readonly name: string; readonly version: string | null }>
  readonly browsers: ReadonlyArray<{ readonly id: string }>
  readonly chromium: string | null
  readonly runners: ReadonlyArray<{ readonly name: string }>
  readonly android: unknown
}
const look = async (more: Env = {}, cwd = join(root, "work")) =>
  (await $`${trial}`.cwd(cwd).env(machine(more)).json()) as Found

describe("the screen agents can use", () => {
  const T3OS = { command: "/bin/sh", args: ["/usr/local/lib/t3os/desktop_mcp.py"] }
  const claude = (server: unknown) =>
    JSON.stringify({ numStartups: 3, mcpServers: { other: {}, desktop: server } })
  const codex = (more = "") =>
    `model = "x"\n\n[mcp_servers.desktop] # by T3 OS\ncommand = "/bin/sh"\nargs = ["a", "b"]\n${more}\n[other]\ncommand = "no"\n`
  const skill = (header: string) => `---\nname: x\n${header}\n---\nagent-screen: not this\n`
  const server = (agents: ReadonlyArray<string>, args = T3OS.args) =>
    ({ kind: "server", name: "desktop", command: "/bin/sh", args, agents }) as const
  const none = { kind: "none" } as const
  const desktop = { kind: "desktop" } as const
  const command = (text: string) => ({ kind: "command", command: text }) as const
  // macOS has a desktop without any variable.
  const bare = process.platform === "darwin" ? desktop : none

  test.each<[string, Readonly<Record<string, string>>, Env, Screen]>([
    ["nothing", {}, {}, bare],
    ["a desktop", {}, { DISPLAY: ":0" }, desktop],
    ["a desktop by Wayland", {}, { WAYLAND_DISPLAY: "wayland-1" }, desktop],
    ["an empty DISPLAY", {}, { DISPLAY: "" }, bare],
    ["t1omarchy", { "bin/t1omarchy": program() }, {}, command("t1omarchy screen")],
    [
      "Omarchy with a desktop",
      { "bin/omarchy-agent-computer": program() },
      { DISPLAY: ":0" },
      command("omarchy agent computer"),
    ],
    [
      "a system that says so in a skill",
      {
        "bin/other": program(),
        "bin/t1omarchy": program(),
        "home/.claude/skills/other/SKILL.md": skill('metadata:\n  agent-screen: "other look"'),
      },
      {},
      command("other look"),
    ],
    [
      "a skill whose program is gone",
      { "home/.agents/skills/other/SKILL.md": skill("agent-screen: other look") },
      {},
      bare,
    ],
    [
      "a skill that says so only in its text",
      { "bin/not": program(), "home/.agents/skills/x/SKILL.md": skill("description: y") },
      {},
      bare,
    ],
    ["T3 OS in Claude Code", { "home/.claude.json": claude(T3OS) }, {}, server(["claude"])],
    [
      "T3 OS in both, before a command",
      {
        "home/.claude.json": claude(T3OS),
        "home/.codex/config.toml": codex(),
        "bin/t1omarchy": program(),
      },
      {},
      server(["codex", "claude"]),
    ],
    ["T3 OS in Codex", { "home/.codex/config.toml": codex() }, {}, server(["codex"], ["a", "b"])],
    [
      "T3 OS in Codex, with its list over several lines",
      { "home/.codex/config.toml": codex().replace('["a", "b"]', "[\n  'a', # one\n  \"b\",\n]") },
      {},
      server(["codex"], ["a", "b"]),
    ],
    [
      "a server that is off in Codex",
      { "home/.codex/config.toml": codex("enabled = false") },
      {},
      bare,
    ],
    [
      "a server whose program is gone",
      { "home/.claude.json": claude({ command: "/nowhere/python3" }) },
      {},
      bare,
    ],
    ["a server by address", { "home/.claude.json": claude({ url: "http://x" }) }, {}, bare],
    ["damaged settings", { "home/.claude.json": "{", "home/.codex/config.toml": "[" }, {}, bare],
    [
      "settings elsewhere",
      { "c/.claude.json": claude(T3OS), "x/config.toml": codex() },
      { CLAUDE_CONFIG_DIR: "$/c", CODEX_HOME: "$/x" },
      server(["codex", "claude"]),
    ],
  ])("%s", async (_, files, more, expected) => {
    await put(files)
    const env = Object.fromEntries(
      Object.entries(more).map(([key, value]) => [key, value.replace("$", root)]),
    )
    expect(agentScreen(machine(env), join(root, "work"))).toEqual(expected)
    expect((await look(env)).screen).toEqual(expected)
    const text = await $`${trial} text`.cwd(join(root, "work")).env(machine(env)).text()
    expect(text.split("\n")[0]).toBe(`Screen for agents: ${describeScreen(expected)}`)
  })

  test("a program that the project itself brings is none", async () => {
    await put({ "work/bin/t1omarchy": program(), "work/.git/HEAD": "ref: refs/heads/main\n" })
    const env = { PATH: `bin:${join(root, "work/bin")}` }
    expect(agentScreen(machine(env), join(root, "work"))).toEqual(bare)
    expect((await look(env)).screen).toEqual(bare)
  })
})

test("browsers and Chromium", async () => {
  await put({
    "bin/firefox": program(),
    "bin/chromium-browser": program(),
    "bin/helium": "",
    "bin/brave": program(),
    "opt/own/browser": program(),
    "opt/own/resources.pak": "x",
    "opt/own/chrome-sandbox": "x",
    "home/.config/vivaldi/Local State": "{}",
    "home/.local/share/applications/own.desktop": `[Desktop Entry]\nType=Application\nName=Own\nExec=${root}/opt/own/browser %U\nMimeType=x-scheme-handler/http;x-scheme-handler/https;\n`,
    "home/.local/share/applications/hidden.desktop": `[Desktop Entry]\nType=Application\nName=Hidden\nHidden=true\nExec=${root}/bin/brave\nMimeType=x-scheme-handler/https;\n`,
    "builds/chromium-9/chrome-linux64/chrome": "x",
    "builds/chromium-100/chrome-linux/chrome": "x",
    "builds/chromium-100/chrome-mac-arm64/Chromium.app/Contents/MacOS/Chromium": "x",
  })
  await chmod(join(root, "opt/own/browser"), 0o755)
  await symlink(join(root, "bin/brave"), join(root, "bin/brave-browser"))
  const env = {
    XDG_DATA_DIRS: join(root, "share"),
    PLAYWRIGHT_BROWSERS_PATH: join(root, "builds"),
  }
  const expected = await Effect.runPromise(
    discoverBrowsers(machine(env)).pipe(Effect.provide(Shell.live(machine(env)))),
  )
  const found = await look(env)
  const sorted = (all: ReadonlyArray<{ readonly id: string }>) =>
    all.toSorted((a, b) => (a.id < b.id ? -1 : 1))
  expect(sorted(found.browsers)).toEqual(sorted(expected))
  expect(found.browsers.map(({ id }) => id)).toContain("firefox")
  expect(found.chromium).toBe(findChromium(machine(env)) ?? null)
  expect(found.chromium).toContain("chromium-100")
  for (const named of [
    { HOLYAGENT_CHROMIUM_PATH: "chromium-browser" },
    { HOLYAGENT_CHROMIUM_PATH: "/nowhere", ...env },
  ])
    expect((await look(named)).chromium).toBe(findChromium(machine(named)) ?? null)
})

/** What only the JavaScript version says in each state, in the words of its report. */
const ANDROID: Readonly<Record<string, RegExp>> = {
  "no-sdk": /no existing SDK verified/,
  "no-tools": /missing verified platform-tools/,
  "no-command-line-tools": /T3 also needs Android SDK Command-line Tools/,
  unknown: /could not list Android Virtual Devices/,
  "no-device": /no Android Virtual Device verified/,
  "no-acceleration": /hardware acceleration not verified/,
  "no-video": /FFmpeg/,
}

test("the Android SDK, step by step", async () => {
  const sdk = process.platform === "darwin" ? "home/Library/Android/sdk" : "home/Android/Sdk"
  const image = "system-images/android-35/google_apis/x86_64"
  const emulator = (devices: string, acceleration: string) =>
    program(`case $1 in -list-avds) ${devices};; *) ${acceleration};; esac`)
  const steps: ReadonlyArray<readonly [string, Readonly<Record<string, string>>]> = [
    ["no-sdk", {}],
    ["no-tools", { [`${sdk}/platform-tools/bin/x`]: program() }],
    [
      "no-command-line-tools",
      {
        [`${sdk}/platform-tools/adb`]: program(),
        [`${sdk}/emulator/emulator`]: emulator("exit 1", "exit 1"),
      },
    ],
    ["unknown", { [`${sdk}/cmdline-tools/latest/bin/avdmanager`]: program() }],
    ["no-device", { [`${sdk}/emulator/emulator`]: emulator("echo Pixel", "exit 1") }],
    [
      "no-acceleration",
      {
        "home/.android/avd/Pixel.ini": `path=${root}/home/.android/avd/Pixel.avd\n`,
        "home/.android/avd/Pixel.avd/config.ini": `image.sysdir.1=${image}/\n`,
        [`${sdk}/${image}/system.img`]: "x",
      },
    ],
    [
      "no-video",
      {
        [`${sdk}/emulator/emulator`]: emulator(
          "echo Pixel",
          "printf 'accel:\\n0\\nKVM\\naccel\\n'",
        ),
      },
    ],
    ["ready", { "bin/ffmpeg": program("echo ' V....D libx264  H.264'") }],
  ]
  for (const [state, files] of steps) {
    await put(files)
    for (const name of ["platform-tools/adb", "emulator/emulator"])
      if (await Bun.file(join(root, sdk, name)).exists()) await chmod(join(root, sdk, name), 0o755)
    const told = await Effect.runPromise(
      deviceToolchains(machine(), {
        mode: "inspect",
        cwd: join(root, "work"),
        platform: process.platform,
        arch: process.arch,
      }).pipe(Effect.provide(Shell.live(machine()))),
    )
    expect((await look()).android, state).toEqual({ sdk: join(root, sdk), state })
    const last = told.lines.at(-1) ?? ""
    // On macOS a simulator of the machine that runs this can be ready before Android is.
    if (state === "ready") expect(told.ready).toContain("Android SDK")
    else expect(last).toMatch(ANDROID[state] ?? /^$/)
  }
})

test("agents and runners, asked without a trace and without waiting for one that hangs", async () => {
  await put({
    "bin/claude": program("echo '2.1.0 (Claude Code)'"),
    "bin/codex": program("echo codex-cli v0.9.1-beta.2"),
    "bin/agy": program("echo broken >&2; exit 3"),
    "bin/pi": program(`echo $$ > ${root}/pid; /bin/sleep 61 & exec /bin/sleep 62`),
    "bin/bunx": program(),
  })
  const before = await readdir(root, { recursive: true })
  const start = performance.now()
  const found = await look()
  expect(performance.now() - start).toBeLessThan(20_000)
  expect(found.agents.map(({ name, version }) => [name, version])).toEqual([
    ["Claude Code", "2.1.0"],
    ["Codex", "0.9.1-beta.2"],
    ["Antigravity CLI", null],
    ["Pi", null],
  ])
  expect(found.runners.map(({ name }) => name)).toEqual(["bunx"])
  const pid = Number(await Bun.file(join(root, "pid")).text())
  expect(() => process.kill(pid, 0)).toThrow()
  // Nothing of the group is left, the sleep in the background neither. An ended one still counts
  // until the system has taken note of it, a moment later.
  const isLeft = () => {
    try {
      return process.kill(-pid, 0)
    } catch {
      return false
    }
  }
  for (let tries = 0; tries < 40 && isLeft(); tries++) await Bun.sleep(50)
  expect(isLeft()).toBe(false)
  await rm(join(root, "pid"))
  expect((await readdir(root, { recursive: true })).toSorted()).toEqual(before.toSorted())
}, 30_000)
