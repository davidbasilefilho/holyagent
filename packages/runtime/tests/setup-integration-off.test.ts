import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readFile, stat, writeFile } from "node:fs/promises"
import { delimiter, dirname, join, resolve } from "node:path"

import { Effect, Layer, Option } from "effect"

import { turnOffIntegration } from "../../core/src/setup/integration-off.ts"
import { PiProbeTransport } from "../../core/src/setup/pi-host.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { setupNotice } from "../src/setup/check.ts"
import { undoCodex } from "../src/setup/codex/setup.ts"
import { doctor } from "../src/setup/doctor.ts"
import { chooseForm } from "../src/setup/form.ts"
import { type Integration, integrationEnabled } from "../src/setup/integration.ts"
import { installPiPackages, removePiPackages } from "../src/setup/pi-install.ts"
import { addRecordedPackage, listRecordedPackages } from "../src/setup/record.ts"
import type { Scope } from "../src/setup/scope.ts"
import { Shell } from "../src/setup/shell.ts"
import { initialState, press, rowsOf } from "../src/setup/tui/model.ts"
import { runInteractive } from "../src/setup/tui/session.ts"
import type { Choices, Offer, SetupTuiModule, TuiInput } from "../src/setup/tui/types.ts"
import { fakeShell, fixturePiProbe, installPrograms, scratch } from "./setup-fixture.ts"

let base: string
let home: string
let project: string
let remove: () => Promise<void>

beforeEach(async () => {
  const made = await scratch("holyagent-integration-off-")
  base = made.directory
  home = join(base, "home")
  project = join(base, "project")
  await mkdir(home, { recursive: true })
  await mkdir(project, { recursive: true })
  remove = made.remove
})
afterEach(() => remove())

/** The environment every run below shares: each profile lives in the temporary home. */
const env = (extra: Record<string, string> = {}) => ({
  HOME: home,
  USERPROFILE: home,
  HOLYAGENT_HOME: home,
  CLAUDE_CONFIG_DIR: join(home, "claude"),
  CODEX_HOME: join(home, "codex"),
  PI_CODING_AGENT_DIR: join(home, "pi"),
  T3CODE_HOME: join(home, "t3"),
  // Git is on PATH because commands resolve their work tree through it.
  PATH: [dirname(process.execPath), process.env.PATH ?? ""].join(delimiter),
  ...extra,
})

const userConfig = () => join(home, ".holyagent", "config.json")
const claudeSettings = () => join(home, "claude", "settings.json")
const claudeRecord = () => join(home, "claude", "holyagent", "setup-records.json")
const piSettings = () => join(home, "pi", "settings.json")
const codexHome = () => join(home, "codex")

const enabled = (
  integration: Integration,
  options: { readonly scope?: Scope; readonly cwd?: string } = {},
) => Effect.runPromise(integrationEnabled(env(), integration, options))

const readJson = async (file: string) => JSON.parse(await readFile(file, "utf8")) as any
const exists = (file: string) =>
  stat(file).then(
    () => true,
    () => false,
  )
const put = async (file: string, content: string | object) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, typeof content === "string" ? content : JSON.stringify(content))
}

/** Runs one public command line in-process; what the command printed as it ran is in `streamed`. */
const cli = async (argv: ReadonlyArray<string>) => {
  const streamed: Array<string> = []
  const result = await Effect.runPromise(
    run(
      argv,
      {
        cwd: project,
        env: env(),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        emit: (text) => Effect.sync(() => void streamed.push(text)),
      },
      "public",
    ).pipe(
      Effect.provideService(PiProbeTransport, {
        run: (request) => Effect.succeed(fixturePiProbe(request)),
      }),
    ),
  )
  return { ...result, streamed: streamed.join(""), output: `${streamed.join("")}${result.stdout}` }
}

const setClaudeUp = async () => {
  await installPrograms(home)
  const result = await cli(["setup", "claude", "--skip-ctx7", "--non-interactive"])
  expect(result.code, result.output + result.stderr).toBe(0)
}

describe("the switch of each integration", () => {
  test.each(["claude", "pi", "codex"] as const)(
    "%s.enable is a setting that defaults to on and turns off in the user file",
    async (integration) => {
      const key = `${integration}.enable`
      const listed = await cli(["settings", "get", key])
      expect(listed.code).toBe(0)
      expect(listed.output).toContain(`${key} = true`)
      expect(await enabled(integration)).toBe(true)
      await put(userConfig(), { [integration]: { enable: false } })
      expect(await enabled(integration)).toBe(false)
    },
  )

  test("Claude Code and Codex are the user file's to decide; Pi's switch is a project's too", async () => {
    for (const key of ["claude.enable", "codex.enable"]) {
      const refused = await cli(["settings", "set", key, "off", "--project"])
      expect(refused.code).not.toBe(0)
      expect(await exists(join(project, ".holyagent", "config.json"))).toBe(false)
    }
    // A repository's own file cannot turn Claude Code off for the user, whatever it says.
    await put(join(project, ".holyagent", "config.json"), { claude: { enable: false } })
    expect(await enabled("claude", { scope: "project", cwd: project })).toBe(true)
    // Pi is read as the Pi steps read it: the project's file decides at a project scope only.
    await put(join(project, ".holyagent", "config.json"), { pi: { enable: false } })
    expect(await enabled("pi", { scope: "project", cwd: project })).toBe(false)
    expect(await enabled("pi", { scope: "user", cwd: project })).toBe(true)
    const projectOff = await cli(["settings", "set", "pi.enable", "off", "--project"])
    expect(projectOff.code).toBe(0)
    expect(projectOff.output).toContain("a project switch only decides what this project checks")
  })

  test("--dry-run is for turning an integration off and nothing else", async () => {
    for (const argv of [
      ["settings", "set", "telemetry.autosync", "on", "--dry-run"],
      ["settings", "set", "claude.enable", "on", "--dry-run"],
      ["settings", "set", "claude.enable", "off", "--dry-run", "--project"],
    ]) {
      const result = await cli(argv)
      expect(result.code, argv.join(" ")).not.toBe(0)
    }
    expect(await exists(userConfig())).toBe(false)
  })
})

describe("turning Claude Code off", () => {
  test("takes back what setup recorded, keeps what the user changed or added, and writes the switch", async () => {
    await setClaudeUp()
    const written = await readJson(claudeSettings())
    expect(written.agent).toBe("holyagent:holyagent")
    expect(written.subagentPromptCacheTtl).toBe("1h")
    await put(claudeSettings(), { ...written, subagentPromptCacheTtl: "5m", theme: "dark" })

    const off = await cli(["settings", "set", "claude.enable", "off"])
    expect(off.code, off.output + off.stderr).toBe(0)
    expect(off.output).toContain("claude.enable = false")
    expect(off.output).toMatch(/^- agent: removed/m)
    // The value the user changed is kept, with the line that says to remove it by hand.
    expect(off.output).toMatch(/^~ .*subagentPromptCacheTtl/m)
    const after = await readJson(claudeSettings())
    expect(after.agent).toBeUndefined()
    expect(after.subagentPromptCacheTtl).toBe("5m")
    expect(after.theme).toBe("dark")
    expect(await readJson(userConfig())).toEqual({ claude: { enable: false } })
    expect(await enabled("claude")).toBe(false)
  })

  test("a dry run says what would go and writes nothing, the switch included", async () => {
    await setClaudeUp()
    const before = await Promise.all([readFile(claudeSettings()), readFile(claudeRecord())])
    const preview = await cli(["settings", "set", "claude.enable", "off", "--dry-run"])
    expect(preview.code, preview.output + preview.stderr).toBe(0)
    expect(preview.output).toContain("dry run")
    expect(preview.output).toMatch(/^- agent: /m)
    expect(await Promise.all([readFile(claudeSettings()), readFile(claudeRecord())])).toEqual(
      before,
    )
    expect(await exists(userConfig())).toBe(false)
  })

  test("runs again when the switch already held off, and a second run has nothing left to take", async () => {
    await setClaudeUp()
    await cli(["settings", "set", "claude.enable", "off"])
    const again = await cli(["settings", "set", "claude.enable", "off"])
    expect(again.code, again.output + again.stderr).toBe(0)
    expect(again.output).not.toMatch(/^- agent: removed/m)
    expect(await readJson(userConfig())).toEqual({ claude: { enable: false } })
  })

  test("doctor, doctor --fix and the SessionStart notice skip it and say once that it is off", async () => {
    await put(userConfig(), { claude: { enable: false } })
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: true, cwd: project }).pipe(Effect.provide(shell.layer)),
    )
    const off = report.lines.filter((line) => line.includes("Claude Code integration is off"))
    expect(off).toEqual([
      expect.stringMatching(/^~ Claude Code integration is off \(claude\.enable\)/),
    ])
    // No line of the settings check: only the off line mentions Claude Code's settings.
    expect(report.lines.filter((line) => /^(ok|FAIL|WARN)\s+settings/.test(line))).toEqual([])
    expect(report.ok).toBe(true)
    // --fix repaired nothing of Claude Code's settings.
    expect(await exists(claudeSettings())).toBe(false)
    const notice = await Effect.runPromise(setupNotice(env(), project))
    expect(notice).toContain("Claude Code integration is off (claude.enable)")
    expect(notice).toContain("Tell the user once")
    expect(notice).not.toContain("setup is incomplete")
  })

  test("while it is on, the same missing settings fail doctor and --fix writes them", async () => {
    const shell = fakeShell({ commands: ["bun", "ctx7"] })
    const report = await Effect.runPromise(
      doctor(env(), { fix: true, cwd: project }).pipe(Effect.provide(shell.layer)),
    )
    expect(report.lines.some((line) => line.includes("Claude Code integration is off"))).toBe(false)
    expect(await exists(claudeSettings())).toBe(true)
    const notice = await Effect.runPromise(setupNotice(env({ PATH: project }), project))
    expect(notice === undefined || !notice.includes("integration is off")).toBe(true)
  })

  test("turning it on again sets it up as setup does", async () => {
    await setClaudeUp()
    await cli(["settings", "set", "claude.enable", "off"])
    expect((await readJson(claudeSettings())).agent).toBeUndefined()
    const on = await cli(["settings", "set", "claude.enable", "on"])
    expect(on.code, on.output + on.stderr).toBe(0)
    expect((await readJson(claudeSettings())).agent).toBe("holyagent:holyagent")
    expect(await enabled("claude")).toBe(true)
  })

  test("setting it up while it is off turns it on first, and a dry run only says it would", async () => {
    await installPrograms(home)
    await put(userConfig(), { claude: { enable: false } })
    const preview = await cli(["setup", "claude", "--skip-ctx7", "--non-interactive", "--dry-run"])
    expect(preview.output).toContain(
      "Claude Code integration was off (claude.enable); setup would turn it on",
    )
    expect(await enabled("claude")).toBe(false)
    const applied = await cli(["setup", "claude", "--skip-ctx7", "--non-interactive"])
    expect(applied.code, applied.output + applied.stderr).toBe(0)
    expect(applied.output).toContain(
      "Claude Code integration was off (claude.enable); turned it on",
    )
    expect(await enabled("claude")).toBe(true)
    expect((await readJson(claudeSettings())).agent).toBe("holyagent:holyagent")
  })
})

const sha = (text: string) => Bun.CryptoHasher.hash("sha256", text, "hex")
const BLOCK_START = "<!-- holyagent:managed-root:start -->"
const BLOCK_END = "<!-- holyagent:managed-root:end -->"

/** A Codex profile as setup leaves it: its files, the receipt with their digests, and config.toml. */
const codexProfile = async (
  options: { readonly block?: boolean; readonly config?: string } = {},
) => {
  const block = `${BLOCK_START}\nmanaged root\n${BLOCK_END}`
  const agents = options.block === true ? `my own notes\n\n${block}\n` : "managed root\n"
  const role = 'name = "holyagent-root"\n'
  const market = '{"name":"holyagent-local"}\n'
  const files = {
    "AGENTS.md": agents,
    "agents/holyagent-root.toml": role,
    "holyagent/marketplace/.agents/plugins/marketplace.json": market,
  }
  for (const [path, content] of Object.entries(files)) await put(join(codexHome(), path), content)
  await put(join(codexHome(), "holyagent", "setup-v1.json"), {
    version: 1,
    files: {
      ...Object.fromEntries(Object.entries(files).map(([path, content]) => [path, sha(content)])),
      ...(options.block === true ? { "AGENTS.md#holyagent-block": sha(block) } : {}),
    },
  })
  await put(
    join(codexHome(), "config.toml"),
    options.config ?? '[shell_environment_policy.set]\nHOLYAGENT_HOST = "codex"\n',
  )
}

const undo = (dryRun = false) => Effect.runPromise(undoCodex({ home: codexHome(), dryRun }))

describe("turning Codex off", () => {
  test("removes the files its receipt recorded and leaves config.toml, naming what stays", async () => {
    await codexProfile()
    const report = await undo()
    expect(report.ok).toBe(true)
    for (const path of ["AGENTS.md", "agents/holyagent-root.toml", "holyagent/setup-v1.json"])
      expect(await exists(join(codexHome(), path)), path).toBe(false)
    expect(await exists(join(codexHome(), "holyagent"))).toBe(false)
    expect(await exists(join(codexHome(), "agents"))).toBe(false)
    expect(await exists(join(codexHome(), "config.toml"))).toBe(true)
    expect(report.lines.join("\n")).toMatch(/^~ Codex config\.toml: .*HOLYAGENT_HOST entry/m)
  })

  test("keeps a file the user changed with a ~ line, and the user's text around the managed block", async () => {
    await codexProfile({ block: true })
    await put(join(codexHome(), "agents/holyagent-root.toml"), 'name = "mine"\n')
    const report = await undo()
    expect(report.lines.join("\n")).toMatch(
      /^~ Codex agents[\\/]holyagent-root\.toml: kept \(changed/m,
    )
    expect(await readFile(join(codexHome(), "agents/holyagent-root.toml"), "utf8")).toBe(
      'name = "mine"\n',
    )
    expect(await readFile(join(codexHome(), "AGENTS.md"), "utf8")).toBe("my own notes\n")
  })

  test("keeps a managed block the user edited", async () => {
    await codexProfile({ block: true })
    const edited = (await readFile(join(codexHome(), "AGENTS.md"), "utf8")).replace(
      "managed root",
      "edited root",
    )
    await put(join(codexHome(), "AGENTS.md"), edited)
    const report = await undo()
    expect(report.lines.join("\n")).toMatch(
      /^~ Codex AGENTS\.md: kept \(the managed block changed/m,
    )
    expect(await readFile(join(codexHome(), "AGENTS.md"), "utf8")).toBe(edited)
  })

  test("a profile without a receipt is left whole, with a ~ line saying why", async () => {
    await codexProfile({ block: true })
    await Bun.file(join(codexHome(), "holyagent", "setup-v1.json")).delete()
    const before = await readFile(join(codexHome(), "AGENTS.md"), "utf8")
    const report = await undo()
    expect(report.lines.join("\n")).toContain("no setup receipt")
    expect(await readFile(join(codexHome(), "AGENTS.md"), "utf8")).toBe(before)
    expect(await exists(join(codexHome(), "agents/holyagent-root.toml"))).toBe(true)
  })

  test("keeps the marketplace files while config.toml still registers them", async () => {
    await codexProfile({ config: '[marketplaces.holyagent-local]\nsource = "/somewhere"\n' })
    const report = await undo()
    const market = join(codexHome(), "holyagent/marketplace/.agents/plugins/marketplace.json")
    expect(await exists(market)).toBe(true)
    expect(report.lines.join("\n")).toMatch(
      /^~ Codex holyagent[\\/]marketplace.*kept while config\.toml/m,
    )
    expect(await exists(join(codexHome(), "AGENTS.md"))).toBe(false)
    // The receipt keeps only what is still needed, so turning off again finishes once config.toml is clean.
    const receipt = await readJson(join(codexHome(), "holyagent", "setup-v1.json"))
    expect(Object.keys(receipt.files)).toEqual([
      "holyagent/marketplace/.agents/plugins/marketplace.json",
    ])
    await put(join(codexHome(), "config.toml"), "")
    await undo()
    expect(await exists(market)).toBe(false)
    expect(await exists(join(codexHome(), "holyagent"))).toBe(false)
  })

  test("a dry run writes nothing", async () => {
    await codexProfile({ block: true })
    const names = [
      "AGENTS.md",
      "agents/holyagent-root.toml",
      "holyagent/setup-v1.json",
      "config.toml",
    ]
    const before = await Promise.all(names.map((name) => readFile(join(codexHome(), name), "utf8")))
    const report = await undo(true)
    expect(report.lines.join("\n")).toContain("would remove")
    expect(
      await Promise.all(names.map((name) => readFile(join(codexHome(), name), "utf8"))),
    ).toEqual(before)
  })

  test("a receipt that names a path setup does not write deletes nothing", async () => {
    await codexProfile()
    await put(join(codexHome(), "notes.txt"), "mine")
    const receipt = await readJson(join(codexHome(), "holyagent", "setup-v1.json"))
    receipt.files["notes.txt"] = sha("mine")
    await put(join(codexHome(), "holyagent", "setup-v1.json"), receipt)
    const report = await undo()
    expect(await exists(join(codexHome(), "notes.txt"))).toBe(true)
    expect(report.lines.join("\n")).toMatch(/^~ Codex notes\.txt: kept \(not a path setup writes/m)
  })

  test("the switch writes codex.enable, takes the profile back in the same command and a dry run writes neither", async () => {
    await codexProfile()
    const preview = await cli(["settings", "set", "codex.enable", "off", "--dry-run"])
    expect(preview.code, preview.output + preview.stderr).toBe(0)
    expect(preview.output).toContain("would remove")
    expect(await exists(join(codexHome(), "AGENTS.md"))).toBe(true)
    expect(await exists(userConfig())).toBe(false)
    const off = await cli(["settings", "set", "codex.enable", "off"])
    expect(off.code, off.output + off.stderr).toBe(0)
    expect(await exists(join(codexHome(), "AGENTS.md"))).toBe(false)
    expect(await readJson(userConfig())).toEqual({ codex: { enable: false } })
    expect(await enabled("codex")).toBe(false)
  })

  test("setting Codex up while it is off turns it on first; a dry run only says it would", async () => {
    await put(userConfig(), { codex: { enable: false } })
    const preview = await cli(["setup", "codex", "--dry-run"])
    expect(preview.output).toContain(
      "Codex integration was off (codex.enable); setup would turn it on",
    )
    expect(await enabled("codex")).toBe(false)
    await cli(["setup", "codex", "--non-interactive"])
    expect(await enabled("codex")).toBe(true)
  })
})

/** Pi settings as Pi leaves them after `pi install`: the file the packages are listed in. */
const listPackages = (...sources: ReadonlyArray<string>) => put(piSettings(), { packages: sources })

describe("turning Pi off", () => {
  test("setup records each package it installs, so a later off can take it back", async () => {
    const shell = fakeShell({ commands: ["pi"] })
    await Effect.runPromise(
      installPiPackages(env(), {
        scope: "user",
        cwd: project,
        dryRun: false,
        form: "headless",
      }).pipe(Effect.provide(shell.layer)),
    )
    const installed = shell.calls
      .filter((call) => call.args[0] === "install")
      .flatMap((call) => call.args.slice(1, 2))
    expect(installed.length).toBeGreaterThan(0)
    expect(await Effect.runPromise(listRecordedPackages(env()))).toEqual([
      { file: resolve(piSettings()), packages: installed },
    ])
  })

  test("a dry run installs and records nothing", async () => {
    const shell = fakeShell({ commands: ["pi"] })
    await Effect.runPromise(
      installPiPackages(env(), {
        scope: "user",
        cwd: project,
        dryRun: true,
        form: "headless",
      }).pipe(Effect.provide(shell.layer)),
    )
    expect(shell.calls).toEqual([])
    expect(await Effect.runPromise(listRecordedPackages(env()))).toEqual([])
  })

  const seed = async () => {
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), "npm:pkg-a@^1.2.3"))
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), "npm:pkg-b@^2.0.0"))
    await listPackages(
      "npm:pkg-a@^1.2.3",
      "npm:pkg-b@^3.0.0",
      "npm:holyagent@0.5.0",
      "npm:mine@1.0.0",
    )
  }
  const removeThem = (shell: ReturnType<typeof fakeShell>, dryRun: boolean) =>
    Effect.runPromise(
      removePiPackages(env(), { scope: "user", cwd: project, dryRun }).pipe(
        Effect.provide(shell.layer),
      ),
    )

  test("removes a recorded package only while the file lists it as setup installed it", async () => {
    await seed()
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, false)
    expect(shell.lines()).toEqual(["pi remove npm:pkg-a"])
    expect(lines.join("\n")).toMatch(
      /^- pi npm:pkg-a@\^1\.2\.3: removed with pi remove npm:pkg-a$/m,
    )
    // Changed since setup: the user's now, kept with the command that removes it by hand.
    expect(lines.join("\n")).toMatch(
      /^~ pi npm:pkg-b@\^2\.0\.0: kept .*lists npm:pkg-b@\^3\.0\.0 now/m,
    )
    // The HolyAgent package setup never recorded stays too; a package that is not HolyAgent's is not named.
    expect(lines.join("\n")).toMatch(/^~ pi npm:holyagent@0\.5\.0: kept .*did not record/m)
    expect(lines.join("\n")).not.toContain("npm:mine")
    expect(await Effect.runPromise(listRecordedPackages(env()))).toEqual([])
  })

  test("a dry run runs nothing and keeps the record", async () => {
    await seed()
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, true)
    expect(shell.calls).toEqual([])
    expect(lines.join("\n")).toContain("would remove with pi remove npm:pkg-a")
    expect(await Effect.runPromise(listRecordedPackages(env()))).toHaveLength(1)
  })

  test("a failing pi remove is a ! line and keeps the record for the next run", async () => {
    await seed()
    const shell = fakeShell({
      commands: ["pi"],
      respond: (line) =>
        line === "pi remove npm:pkg-a" ? { exitCode: 1, stderr: "boom" } : undefined,
    })
    const lines = await removeThem(shell, false)
    expect(lines.some((line) => line.startsWith("! pi remove npm:pkg-a"))).toBe(true)
    expect((await Effect.runPromise(listRecordedPackages(env())))[0]?.packages).toEqual([
      "npm:pkg-a@^1.2.3",
    ])
  })

  test("without Pi on PATH the packages stay and the line says to try again", async () => {
    await seed()
    const shell = fakeShell({ commands: [] })
    const lines = await removeThem(shell, false)
    expect(lines.some((line) => line.startsWith("! pi packages: pi not found on PATH"))).toBe(true)
    expect((await Effect.runPromise(listRecordedPackages(env())))[0]?.packages).toContain(
      "npm:pkg-a@^1.2.3",
    )
  })

  test("the Pi part of the switch takes back packages and tool settings in one run", async () => {
    await seed()
    const shell = fakeShell({ commands: ["pi"] })
    const report = await Effect.runPromise(
      turnOffIntegration(env(), "pi", { dryRun: false, cwd: project }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(report.ok, report.lines.join("\n")).toBe(true)
    expect(shell.lines()).toContain("pi remove npm:pkg-a")
    expect(report.lines.join("\n")).toContain("ctx7: left installed")
  })

  test("doctor skips every Pi check while Pi is off and says so once; with Pi on it checks", async () => {
    const piEnv = env({ HOLYAGENT_HOST: "pi" })
    await put(userConfig(), { pi: { enable: false } })
    const shell = fakeShell({ commands: ["bun", "ctx7", "pi"] })
    const off = await Effect.runPromise(
      doctor(piEnv, { fix: true, cwd: project }).pipe(Effect.provide(shell.layer)),
    )
    expect(off.lines.filter((line) => line.includes("Pi integration is off"))).toHaveLength(1)
    expect(off.lines.some((line) => line.includes("pi package") || line.includes("pi form"))).toBe(
      false,
    )
    expect(shell.calls.filter((call) => call.command === "pi")).toEqual([])
    await put(userConfig(), {})
    const on = await Effect.runPromise(
      doctor(piEnv, { fix: false, cwd: project }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7", "pi"] }).layer),
      ),
    )
    expect(on.lines.some((line) => line.includes("Pi integration is off"))).toBe(false)
    expect(on.lines.some((line) => line.includes("pi package"))).toBe(true)
  })

  test("turning it on writes the switch and runs the Pi setup, which reports what it needs", async () => {
    await put(userConfig(), { pi: { enable: false } })
    const on = await cli(["settings", "set", "pi.enable", "on"])
    expect(on.output).toContain("pi.enable = true")
    // Pi is not installed here, so its setup fails; the switch stays on and the failure is reported.
    expect(on.output).toContain(
      "! pi: install the Pi backend from https://pi.dev and put pi on PATH",
    )
    expect(on.code).toBe(1)
    expect(await enabled("pi")).toBe(true)
  })

  test("the switch is read through settings and a dry run takes nothing back", async () => {
    const result = await cli(["settings", "set", "pi.enable", "off", "--dry-run"])
    expect(result.code, result.output + result.stderr).toBe(0)
    expect(result.output).toContain("dry run")
    expect(await exists(userConfig())).toBe(false)
  })
})

describe("the chooser's switches", () => {
  const offer: Offer = {
    t3: false,
    device: undefined,
    worktrees: false,
    capabilities: [],
    form: "headless",
    harnesses: { piAvailable: true, scope: "user", codexHome: "/profile/codex" },
  }
  const choices = (integrations: NonNullable<Choices["integrations"]>): Choices => ({
    worktrees: true,
    deviceAccess: false,
    capabilities: {},
    harnesses: { pi: true, claude: false, codex: false },
    integrations,
  })
  const ENTER = { name: "return", ctrl: false } as const

  test("each tab starts with its own switch row, and an integration that is off shows only that row", () => {
    const state = initialState(choices({ pi: true, claude: true, codex: false }))
    expect(rowsOf(offer, state)[0]).toBe("integrationPi")
    expect(rowsOf(offer, { ...state, tab: "claude" })).toEqual([
      "integrationClaude",
      "enableClaude",
    ])
    expect(rowsOf(offer, { ...state, tab: "codex" })).toEqual(["integrationCodex"])
  })

  test("without switches the tabs hold the rows they always did", () => {
    const { integrations: _none, ...plain } = choices({ pi: true, claude: true, codex: true })
    const state = initialState(plain)
    expect(rowsOf(offer, { ...state, tab: "claude" })).toEqual(["enableClaude"])
  })

  test("Enter on a switch turns it off and leaves the harness out of the run, or on and into it", () => {
    const state = {
      ...initialState(choices({ pi: true, claude: true, codex: true })),
      tab: "claude" as const,
    }
    const rows = rowsOf(offer, state)
    const off = press(state, rows, ENTER, undefined, offer).state
    expect(off.choices.integrations?.claude).toBe(false)
    expect(off.choices.harnesses?.claude).toBe(false)
    const on = press(off, rowsOf(offer, off), ENTER, undefined, offer).state
    expect(on.choices.integrations?.claude).toBe(true)
    expect(on.choices.harnesses?.claude).toBe(true)
  })

  test("the session reviews what turning an integration off takes back, then does it before any setup", async () => {
    const calls: Array<string> = []
    const shell = Layer.merge(
      Layer.succeed(Shell, {
        which: () => Effect.succeed(Option.none()),
        run: () => Effect.die("setup must not run a command in this test"),
      }),
      Layer.succeed(PiProbeTransport, {
        fixturePath: () => "/fake/bin/pi",
        run: () => Effect.die("setup must not launch Pi in this test"),
      }),
    )
    let reviewedNames: ReadonlyArray<string> = []
    const result = await Effect.runPromise(
      runInteractive({
        env: { HOME: home, HOLYAGENT_HOME: home, T3CODE_HOME: join(home, "t3") },
        cwd: project,
        scope: "user",
        undo: false,
        dryRun: false,
        terminal: { stdin: true, stdout: true },
        noTui: false,
        choiceFlag: false,
        form: chooseForm({}, "headless", "linux"),
        load: () =>
          Effect.succeed({
            runSetupTui: async (input: TuiInput) => {
              expect(input.initial.integrations).toEqual({ pi: true, claude: true, codex: true })
              const picked: Choices = {
                ...input.initial,
                integrations: { pi: true, claude: false, codex: true },
                harnesses: { pi: false, claude: false, codex: false },
              }
              reviewedNames = ((await input.review(picked)).harnesses ?? []).map(({ name }) => name)
              expect(calls).toEqual(["off claude dry"])
              return {
                _tag: "Applied",
                applied: await input.apply(picked, new AbortController().signal),
              }
            },
          } as unknown as SetupTuiModule),
        notify: () => Effect.void,
        apply: () => Effect.die("combined setup must use a harness"),
        combined: {
          codexHome: codexHome(),
          run: (target) =>
            Effect.sync(() => void calls.push(`setup ${target}`)).pipe(
              Effect.as({ ok: true, lines: [] }),
            ),
          integrations: {
            initial: { pi: true, claude: true, codex: true },
            off: (target, dryRun) =>
              Effect.sync(() => void calls.push(`off ${target}${dryRun ? " dry" : ""}`)).pipe(
                Effect.as({ ok: true, lines: [`- ${target}: taken back`] }),
              ),
            on: (target) =>
              Effect.sync(() => void calls.push(`on ${target}`)).pipe(
                Effect.as({ ok: true, lines: [] }),
              ),
          },
        },
      }).pipe(Effect.provide(shell)),
    )
    expect(reviewedNames).toEqual(["Claude Code (turn off)"])
    expect(calls).toEqual(["off claude dry", "off claude"])
    expect(result.kind).toBe("done")
    if (result.kind !== "line") expect(result.report.lines).toContain("- claude: taken back")
  })

  test("turning an integration on runs its switch before its setup", async () => {
    const calls: Array<string> = []
    const shell = Layer.merge(
      Layer.succeed(Shell, {
        which: () => Effect.succeed(Option.none()),
        run: () => Effect.die("setup must not run a command in this test"),
      }),
      Layer.succeed(PiProbeTransport, {
        fixturePath: () => "/fake/bin/pi",
        run: () => Effect.die("setup must not launch Pi in this test"),
      }),
    )
    await Effect.runPromise(
      runInteractive({
        env: { HOME: home, HOLYAGENT_HOME: home, T3CODE_HOME: join(home, "t3") },
        cwd: project,
        scope: "user",
        undo: false,
        dryRun: false,
        terminal: { stdin: true, stdout: true },
        noTui: false,
        choiceFlag: false,
        form: chooseForm({}, "headless", "linux"),
        load: () =>
          Effect.succeed({
            runSetupTui: async (input: TuiInput) => {
              const picked: Choices = {
                ...input.initial,
                integrations: { pi: true, claude: true, codex: true },
                harnesses: { pi: false, claude: true, codex: false },
              }
              await input.review(picked)
              return {
                _tag: "Applied",
                applied: await input.apply(picked, new AbortController().signal),
              }
            },
          } as unknown as SetupTuiModule),
        notify: () => Effect.void,
        apply: () => Effect.die("combined setup must use a harness"),
        combined: {
          codexHome: codexHome(),
          run: (target, _choices, _chosen, dryRun) =>
            Effect.sync(() => void calls.push(`setup ${target}${dryRun ? " dry" : ""}`)).pipe(
              Effect.as({ ok: true, lines: [] }),
            ),
          integrations: {
            initial: { pi: true, claude: false, codex: true },
            off: () => Effect.die("nothing is turned off"),
            on: (target) =>
              Effect.sync(() => void calls.push(`on ${target}`)).pipe(
                Effect.as({ ok: true, lines: [] }),
              ),
          },
        },
      }).pipe(Effect.provide(shell)),
    )
    expect(calls).toEqual(["setup claude dry", "on claude", "setup claude"])
  })
})
