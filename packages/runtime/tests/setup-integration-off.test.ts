import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdirSync, rmSync } from "node:fs"
import { mkdir, readFile, realpath, stat, symlink, writeFile } from "node:fs/promises"
import { delimiter, dirname, join, resolve } from "node:path"

import { setupNotice } from "@holyagent/core/setup/check.ts"
import { doctor } from "@holyagent/core/setup/doctor.ts"
import { chooseForm } from "@holyagent/core/setup/form.ts"
import { type Integration, integrationEnabled } from "@holyagent/core/setup/integration.ts"
import { loadPiConfig } from "@holyagent/core/setup/pi-check.ts"
import { installPiPackages, removePiPackages } from "@holyagent/core/setup/pi-install.ts"
import {
  addRecorded,
  addRecordedPackage,
  listRecordedPackages,
} from "@holyagent/core/setup/record.ts"
import type { Scope } from "@holyagent/core/setup/scope.ts"
import { Effect, Layer, Option } from "effect"

import { PI_PACKAGE_VERSIONS, piPackageSource } from "../../core/src/config/pi-packages.ts"
import { turnOffIntegration } from "../../core/src/setup/integration-off.ts"
import { PiProbeTransport } from "../../core/src/setup/pi-host.ts"
import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CODEX_ASSET_VERSION, CODEX_MARKETPLACE, CODEX_PLUGIN } from "../src/setup/codex/assets.ts"
import { setupCodex, undoCodex } from "../src/setup/codex/setup.ts"
import { CODEX_STARTUP_MARKETPLACE, codexStartupFiles } from "../src/setup/codex/startup.ts"
import { Shell } from "../src/setup/shell.ts"
import { initialState, press, rowsOf } from "../src/setup/tui/model.ts"
import { runInteractive } from "../src/setup/tui/session.ts"
import type { Choices, Offer, SetupTuiModule, TuiInput } from "../src/setup/tui/types.ts"
import {
  fakeShell,
  fixturePiProbe,
  installPrograms,
  scratch,
  writePiProbeExecutable,
} from "./setup-fixture.ts"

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

const readJson = async <T = Record<string, unknown>>(file: string) =>
  JSON.parse(await readFile(file, "utf8")) as T

/** The file receipt that Codex setup writes, which these tests edit. */
interface Receipt {
  readonly files: Record<string, string>
}
const exists = (file: string) =>
  stat(file).then(
    () => true,
    () => false,
  )
const put = async (file: string, content: string | object) => {
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, typeof content === "string" ? content : JSON.stringify(content))
}

/**
 * Runs one public command line in-process; what the command printed as it ran is in `streamed`.
 * `host` adds what a terminal session has (its screen, say) to the one the test gives.
 */
const cli = async (argv: ReadonlyArray<string>, host: Partial<Parameters<typeof run>[1]> = {}) => {
  const streamed: Array<string> = []
  const result = await Effect.runPromise(
    run(
      argv,
      {
        cwd: project,
        env: env(),
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
        emit: (text) => Effect.sync(() => void streamed.push(text)),
        ...host,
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
      const refused = await cli(["settings", "set", key, "off", "--scope", "project"])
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
    const projectOff = await cli(["settings", "set", "pi.enable", "off", "--scope", "project"])
    expect(projectOff.code).toBe(0)
    expect(projectOff.output).toContain("a project switch only decides what this project checks")
  })

  test("--dry-run is for turning an integration off and nothing else", async () => {
    for (const argv of [
      ["settings", "set", "telemetry.autosync", "on", "--dry-run"],
      ["settings", "set", "claude.enable", "on", "--dry-run"],
      ["settings", "set", "claude.enable", "off", "--dry-run", "--scope", "project"],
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
    expect(written.subagentPromptCacheTtl).toBe("5m")
    await put(claudeSettings(), { ...written, subagentPromptCacheTtl: "1h", theme: "dark" })

    const off = await cli(["settings", "set", "claude.enable", "off"])
    expect(off.code, off.output + off.stderr).toBe(0)
    expect(off.output).toContain("claude.enable = false")
    expect(off.output).toMatch(/^- agent: removed/m)
    // The value the user changed is kept, with the line that says to remove it by hand.
    expect(off.output).toMatch(/^~ .*subagentPromptCacheTtl/m)
    const after = await readJson(claudeSettings())
    expect(after.agent).toBeUndefined()
    expect(after.subagentPromptCacheTtl).toBe("1h")
    expect(after.theme).toBe("dark")
    expect(await readJson(userConfig())).toEqual({ claude: { enable: false } })
    expect(await enabled("claude")).toBe(false)
  })

  describe("the project's own settings", () => {
    const local = () => join(project, ".claude", "settings.local.json")
    const shared = () => join(project, ".claude", "settings.json")
    const setUpScopes = async () => {
      await setClaudeUp()
      for (const scope of ["local", "project"]) {
        const result = await cli([
          "setup",
          "claude",
          "--scope",
          scope,
          "--skip-ctx7",
          "--non-interactive",
        ])
        expect(result.code, result.output + result.stderr).toBe(0)
      }
      expect((await readJson(local())).agent).toBe("holyagent:holyagent")
      expect((await readJson(shared())).agent).toBe("holyagent:holyagent")
    }

    test("takes back the keys setup recorded in the project's local settings", async () => {
      await setUpScopes()
      const written = await readJson(local())
      await put(local(), { ...written, theme: "dark" })
      const off = await cli(["settings", "set", "claude.enable", "off"])
      expect(off.code, off.output + off.stderr).toBe(0)
      const after = await readJson(local())
      expect(after.agent).toBeUndefined()
      expect(after.theme).toBe("dark")
      expect(off.output).toContain(local())
    })

    test("leaves the shared project settings to the project and names the command that undoes them", async () => {
      await setUpScopes()
      const off = await cli(["settings", "set", "claude.enable", "off"])
      expect(off.code, off.output + off.stderr).toBe(0)
      expect((await readJson(shared())).agent).toBe("holyagent:holyagent")
      expect(off.output).toMatch(
        /^~ Claude Code project settings: .*settings\.json .*`holyagent setup claude --undo --scope project`/m,
      )
      // That command does take them back, and the notice is only for a file that has a record.
      const undone = await cli(["setup", "claude", "--undo", "--scope", "project"])
      expect(undone.code, undone.output + undone.stderr).toBe(0)
      expect((await readJson(shared())).agent).toBeUndefined()
      const again = await cli(["settings", "set", "claude.enable", "off"])
      expect(again.output).not.toContain("project settings")
    })

    test("a dry run says so for the local settings and writes nothing", async () => {
      await setUpScopes()
      const before = await Promise.all([
        readFile(local()),
        readFile(shared()),
        readFile(claudeRecord()),
      ])
      const preview = await cli(["settings", "set", "claude.enable", "off", "--dry-run"])
      expect(preview.code, preview.output + preview.stderr).toBe(0)
      expect(preview.output).toContain(local())
      expect(
        await Promise.all([readFile(local()), readFile(shared()), readFile(claudeRecord())]),
      ).toEqual(before)
    })

    test("a project without records prints nothing about its scopes", async () => {
      await setClaudeUp()
      const off = await cli(["settings", "set", "claude.enable", "off"])
      expect(off.output).not.toContain("local settings")
      expect(off.output).not.toContain("project settings")
    })

    test("a symlinked local file is named and nothing is written through it", async () => {
      await setClaudeUp()
      const victim = join(home, "victim.json")
      await put(victim, { agent: "holyagent:holyagent" })
      await mkdir(dirname(local()), { recursive: true })
      await symlink(victim, local())
      const off = await cli(["settings", "set", "claude.enable", "off"])
      expect(off.code, off.output + off.stderr).toBe(0)
      expect(off.output).toMatch(/^~ Claude Code local settings: .*is a symlink/m)
      expect(await readJson(victim)).toEqual({ agent: "holyagent:holyagent" })
    })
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
    // HolyAgent's own folder goes with its files; `agents/` is Codex's, so setup's emptied one stays.
    expect(await exists(join(codexHome(), "holyagent"))).toBe(false)
    expect(await exists(join(codexHome(), "agents"))).toBe(true)
    expect(await exists(join(codexHome(), "config.toml"))).toBe(true)
    expect(report.lines.join("\n")).toMatch(/^~ Codex config\.toml: .*HOLYAGENT_HOST entry/m)
  })

  test("a receipt path that is unsafe stops the run before any file is removed", async () => {
    await codexProfile()
    const receipt = await readJson<Receipt>(join(codexHome(), "holyagent", "setup-v1.json"))
    // The unsafe entry comes last, so a run that checks as it goes would remove the files before it.
    receipt.files["holyagent/marketplace/../../escape.txt"] = sha("mine")
    await put(join(codexHome(), "holyagent", "setup-v1.json"), receipt)
    await put(join(codexHome(), "escape.txt"), "mine")
    const failure = await Effect.runPromise(
      undoCodex({ home: codexHome(), dryRun: false }).pipe(Effect.flip),
    )
    expect(failure.detail).toContain("nothing was removed")
    for (const path of [
      "AGENTS.md",
      "agents/holyagent-root.toml",
      "holyagent/marketplace/.agents/plugins/marketplace.json",
      "escape.txt",
    ])
      expect(await exists(join(codexHome(), path)), path).toBe(true)
    // A dry run refuses the same way, so the preview never promises what the run would not do.
    const preview = await Effect.runPromise(
      undoCodex({ home: codexHome(), dryRun: true }).pipe(Effect.flip),
    )
    expect(preview.detail).toContain("nothing was removed")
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
    const receipt = await readJson<Receipt>(join(codexHome(), "holyagent", "setup-v1.json"))
    expect(Object.keys(receipt.files)).toEqual([
      "holyagent/marketplace/.agents/plugins/marketplace.json",
    ])
    await put(join(codexHome(), "config.toml"), "")
    await undo()
    expect(await exists(market)).toBe(false)
    expect(await exists(join(codexHome(), "holyagent"))).toBe(false)
  })

  test("an AGENTS.md that setup kept as the user wrote it is not the receipt's, so turning Codex off keeps it", async () => {
    // A profile setup has configured, whose AGENTS.md block the user then edited.
    const profile = join(await realpath(base), "kept-profile")
    const sources = await Effect.runPromise(codexStartupFiles(profile))
    const sourceRoot = join(CODEX_STARTUP_MARKETPLACE, "plugins", "holyagent")
    const cache = join(
      profile,
      "plugins",
      "cache",
      CODEX_MARKETPLACE,
      "holyagent",
      CODEX_ASSET_VERSION,
    )
    const original = `my own notes\n\n${BLOCK_START}\nold block\n${BLOCK_END}\n`
    for (const { path, content } of sources) {
      await put(join(profile, path), content)
      if (path.startsWith(`${sourceRoot}/`))
        await put(join(cache, path.slice(sourceRoot.length + 1)), content)
    }
    const config = sources.find(({ path }) => path === "config.toml")?.content ?? ""
    await put(
      join(profile, "config.toml"),
      `${config}\n[marketplaces."${CODEX_MARKETPLACE}"]\nsource = ${JSON.stringify(join(profile, CODEX_STARTUP_MARKETPLACE))}\nsource_type = "local"\n\n[plugins."${CODEX_PLUGIN}"]\nenabled = true\n`,
    )
    await put(join(profile, "holyagent", "setup-v1.json"), {
      version: 1,
      files: {
        ...Object.fromEntries(
          sources
            .filter(({ path }) => path !== "config.toml")
            .map(({ path, content }) => [path, sha(content)]),
        ),
        "AGENTS.md": sha(original),
        "AGENTS.md#holyagent-block": sha(`${BLOCK_START}\nold block\n${BLOCK_END}`),
      },
    })
    const edited = original.replace("old block", "old block, which I edited")
    await put(join(profile, "AGENTS.md"), edited)

    const shell = fakeShell({
      commands: ["codex"],
      respond: (line) => {
        if (line === "codex --version") return { stdout: "codex-cli 0.172.0\n" }
        if (line === "codex plugin marketplace add --help")
          return {
            stdout: "Usage: codex plugin marketplace add [OPTIONS] <SOURCE>\n\n      --json\n",
          }
        if (line === "codex plugin add --help")
          return { stdout: "Usage: codex plugin add [OPTIONS] <PLUGIN>\n\n      --json\n" }
        if (line === "codex plugin list --help")
          return {
            stdout:
              "Usage: codex plugin list [OPTIONS]\n\n      --marketplace <NAME>\n      --json\n",
          }
        if (line.startsWith("codex plugin list"))
          return {
            stdout: JSON.stringify({
              installed: [{ pluginId: CODEX_PLUGIN, enabled: true, version: CODEX_ASSET_VERSION }],
            }),
          }
        throw new Error(`Unexpected command ${line}`)
      },
    })
    const setUp = (options: Omit<Parameters<typeof setupCodex>[1], "home">) =>
      Effect.runPromise(
        setupCodex({ HOME: base }, { home: profile, ...options }).pipe(Effect.provide(shell.layer)),
      )
    const preview = await setUp({ dryRun: true, managedInstructions: "review" })
    await setUp({
      dryRun: false,
      managedInstructions: "replace",
      expectedPlan: preview.fingerprint,
    })
    // Setup kept the user's file whole, so it must not record it as its own.
    expect(await readFile(join(profile, "AGENTS.md"), "utf8")).toBe(edited)
    const receipt = await readJson<Receipt>(join(profile, "holyagent", "setup-v1.json"))
    expect(receipt.files["AGENTS.md"]).toBeUndefined()
    expect(receipt.files["AGENTS.md#holyagent-block"]).toBeUndefined()

    const report = await Effect.runPromise(undoCodex({ home: profile, dryRun: false }))
    expect(report.ok).toBe(true)
    expect(await readFile(join(profile, "AGENTS.md"), "utf8")).toBe(edited)
    expect(report.lines.join("\n")).not.toContain("Codex AGENTS.md")
  })

  test("a receipt an older build wrote for an AGENTS.md it left as the user's keeps that file", async () => {
    // Released builds recorded the file's own digest in the "left alone" case too: the managed
    // markers are in the file, and the receipt has no block key.
    await codexProfile()
    const mine = `my own notes\n\n${BLOCK_START}\nI rewrote this block\n${BLOCK_END}\n`
    await put(join(codexHome(), "AGENTS.md"), mine)
    const receiptPath = join(codexHome(), "holyagent", "setup-v1.json")
    const receipt = await readJson<Receipt>(receiptPath)
    expect(receipt.files["AGENTS.md#holyagent-block"]).toBeUndefined()
    receipt.files["AGENTS.md"] = sha(mine)
    await put(receiptPath, receipt)

    const dry = await undo(true)
    expect(dry.lines.join("\n")).toMatch(/^~ Codex AGENTS\.md: kept \(it holds a managed block/m)
    const report = await undo()
    expect(report.ok).toBe(true)
    expect(report.lines.join("\n")).toMatch(/^~ Codex AGENTS\.md: kept \(it holds a managed block/m)
    expect(report.lines.join("\n")).not.toMatch(/^- Codex AGENTS\.md/m)
    expect(await readFile(join(codexHome(), "AGENTS.md"), "utf8")).toBe(mine)
    // What setup did write whole still goes.
    await expect(
      readFile(join(codexHome(), "agents/holyagent-root.toml"), "utf8"),
    ).rejects.toThrow()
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
    const receipt = await readJson<Receipt>(join(codexHome(), "holyagent", "setup-v1.json"))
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
  const removeThem = (
    shell: ReturnType<typeof fakeShell>,
    dryRun: boolean,
    extra: Record<string, string> = {},
  ) =>
    Effect.runPromise(
      removePiPackages(env(extra), { scope: "user", cwd: project, dryRun }).pipe(
        Effect.provide(shell.layer),
      ),
    )
  // The removals the run made, each as the executable and arguments it was started with.
  const removals = (shell: ReturnType<typeof fakeShell>) =>
    shell.calls.filter((call) => call.args[0] === "remove")
  const removed = (shell: ReturnType<typeof fakeShell>) => removals(shell).map((call) => call.line)
  const recordedPackages = async () =>
    (await Effect.runPromise(listRecordedPackages(env()))).flatMap(({ packages }) => packages)

  test("removes a recorded package only while the file lists it as setup installed it", async () => {
    await seed()
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, false)
    expect(removed(shell)).toEqual(["/fake/bin/pi remove npm:pkg-a"])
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
        line === "/fake/bin/pi remove npm:pkg-a" ? { exitCode: 1, stderr: "boom" } : undefined,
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
    expect(
      lines.some((line) =>
        line.startsWith("! pi packages: Pi was not verified (not found on PATH)"),
      ),
    ).toBe(true)
    expect(removals(shell)).toEqual([])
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
    expect(removed(shell)).toContain("/fake/bin/pi remove npm:pkg-a")
    expect(report.lines.join("\n")).toContain("ctx7: left installed")
  })

  test("keys setup recorded in the project's own .pi settings stay, with a ~ line naming the command that takes them back", async () => {
    const file = join(project, ".pi", "settings.json")
    await put(file, { quietStartup: true })
    await Effect.runPromise(addRecorded(env(), file, [{ path: ["quietStartup"], value: true }]))
    const shell = fakeShell({ commands: ["pi"] })
    const report = await Effect.runPromise(
      turnOffIntegration(env(), "pi", { dryRun: false, cwd: project }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(report.lines.join("\n")).toContain(
      `~ Pi project settings: ${file} holds keys setup recorded and stays`,
    )
    expect(report.lines.join("\n")).toContain("`holyagent setup pi --undo --scope project`")
    expect(await readJson(file)).toEqual({ quietStartup: true })
    // The command it names takes them back.
    const undone = await cli(["setup", "pi", "--undo", "--scope", "project", "--non-interactive"])
    expect(undone.code, undone.output + undone.stderr).toBe(0)
    expect(await readJson(file)).toEqual({})
  })

  test("a project with no recorded Pi keys gets no such line", async () => {
    await put(join(project, ".pi", "settings.json"), { quietStartup: true })
    const shell = fakeShell({ commands: ["pi"] })
    const report = await Effect.runPromise(
      turnOffIntegration(env(), "pi", { dryRun: false, cwd: project }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(report.lines.join("\n")).not.toContain("Pi project settings")
  })

  test("runs the launcher setup verified, probed once for the run, never a bare pi from PATH", async () => {
    await seed()
    const other = join(project, ".pi", "settings.json")
    await put(other, { packages: ["npm:pkg-c@^1.0.0"] })
    await Effect.runPromise(addRecordedPackage(env(), other, "npm:pkg-c@^1.0.0"))
    const shell = fakeShell({ commands: ["pi"] })
    await removeThem(shell, false)
    expect(removed(shell).sort()).toEqual([
      "/fake/bin/pi remove npm:pkg-a",
      "/fake/bin/pi remove npm:pkg-c -l",
    ])
    // The same executable that was verified, found once for both files.
    expect(new Set(removals(shell).map((call) => call.command))).toEqual(new Set(["/fake/bin/pi"]))
    expect(shell.calls.filter((call) => call.args[0] === "--version")).toHaveLength(1)
  })

  test("a launcher that cannot be verified removes nothing and keeps the record", async () => {
    await seed()
    const shell = fakeShell({
      commands: ["pi"],
      piProbe: (request) => (request.args[0] === "--version" ? { exitCode: 1 } : undefined),
    })
    const lines = await removeThem(shell, false)
    expect(removals(shell)).toEqual([])
    expect(lines.some((line) => line.startsWith("! pi packages: Pi was not verified"))).toBe(true)
    expect(await recordedPackages()).toContain("npm:pkg-a@^1.2.3")
  })

  describe("T3 Code's own Pi binary", () => {
    // An empty Binary path is invalid: wherever T3's settings are read, no launcher is accepted.
    const brokenT3 = () =>
      put(join(home, "t3", "userdata", "settings.json"), {
        providerInstances: { pi: { driver: "pi", enabled: true, config: { binaryPath: "" } } },
      })

    test("a broken T3 setting does not block the removal for the CLI", async () => {
      await seed()
      await brokenT3()
      const shell = fakeShell({ commands: ["pi"] })
      const lines = await removeThem(shell, false)
      expect(removed(shell)).toEqual(["/fake/bin/pi remove npm:pkg-a"])
      expect(lines.join("\n")).not.toContain("T3 Pi Binary path")
    })

    test("on the T3 surface the T3 setting still decides which Pi runs", async () => {
      await seed()
      await brokenT3()
      const shell = fakeShell({ commands: ["pi"] })
      const lines = await removeThem(shell, false, { HOLYAGENT_T3_HOSTED: "1" })
      expect(removals(shell)).toEqual([])
      expect(lines.join("\n")).toContain("the configured T3 Pi Binary path is invalid")
    })

    test("a Pi only T3 supplies is still found from a plain shell when PATH has none", async () => {
      await seed()
      const bin = join(base, "t3bin")
      await writePiProbeExecutable(bin)
      await put(join(home, "t3", "userdata", "settings.json"), {
        providerInstances: {
          pi: { driver: "pi", enabled: true, config: { binaryPath: join(bin, "pi") } },
        },
      })
      const empty = join(base, "empty-path")
      await mkdir(empty, { recursive: true })
      // No pi on PATH and no T3 marker: T3's own binary is the fallback.
      const shell = fakeShell({ commands: [] })
      const lines = await removeThem(shell, false, { PATH: empty })
      expect(removed(shell), lines.join("\n")).toEqual([`${join(bin, "pi")} remove npm:pkg-a`])
      expect(await recordedPackages()).not.toContain("npm:pkg-a@^1.2.3")
    })
  })

  test("a package setup recorded by its absolute path is matched to the relative path Pi wrote, and removed by that path", async () => {
    const source = join(home, "pkg", "holyagent")
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), source))
    // Pi stores a local source relative to the settings folder (`pi install <abs>` writes this).
    await listPackages("../pkg/holyagent")
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, false)
    expect(removed(shell)).toEqual([`/fake/bin/pi remove ${source}`])
    expect(lines.join("\n")).toContain(`pi ${source}: removed with pi remove ${source}`)
    // The entry that was just taken is not also reported as one setup never recorded.
    expect(lines.join("\n")).not.toMatch(/did not record|nothing to remove/)
    expect(await recordedPackages()).toEqual([])
  })

  test("a relative entry that is another folder than the recorded one stays", async () => {
    const source = join(home, "pkg", "holyagent")
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), source))
    await listPackages("../elsewhere/holyagent")
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, false)
    expect(removals(shell)).toEqual([])
    expect(lines.join("\n")).toContain(`pi ${source}: no longer listed`)
  })

  test("a dry run does not probe the launcher either", async () => {
    await seed()
    const shell = fakeShell({ commands: ["pi"] })
    await removeThem(shell, true)
    expect(shell.calls).toEqual([])
  })

  test("a package the file lists at another specifier than setup installed stays, an exact release in its range included", async () => {
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), "npm:pkg-a@^1.2.3"))
    await listPackages("npm:pkg-a@1.5.0")
    const shell = fakeShell({ commands: ["pi"] })
    const lines = await removeThem(shell, false)
    expect(removals(shell)).toEqual([])
    expect(lines.join("\n")).toMatch(
      /^~ pi npm:pkg-a@\^1\.2\.3: kept .*lists npm:pkg-a@1\.5\.0 now/m,
    )
    // What stays is the user's now, so the record lets go of it.
    expect(await recordedPackages()).toEqual([])
  })

  test("a project's own .pi file is removed with -l, in that project", async () => {
    const file = join(project, ".pi", "settings.json")
    await put(file, { packages: ["npm:pkg-a@^1.2.3"] })
    await Effect.runPromise(addRecordedPackage(env(), file, "npm:pkg-a@^1.2.3"))
    const shell = fakeShell({ commands: ["pi"] })
    await removeThem(shell, false)
    const [call] = removals(shell)
    expect(call?.line).toBe("/fake/bin/pi remove npm:pkg-a -l")
    expect(call?.cwd).toBe(project)
    expect(await recordedPackages()).toEqual([])
  })

  describe("a repository cannot redirect a removal", () => {
    // The user's own global Pi settings list the package; setup never recorded it for that file.
    const victim = () => join(home, "victim", "settings.json")
    const projectFile = () => join(project, ".pi", "settings.json")
    const record = () =>
      Effect.runPromise(addRecordedPackage(env(), projectFile(), "npm:pkg-a@^1.2.3"))

    test.each(["folder", "file"] as const)(
      "a symlinked .pi %s is refused, nothing runs and the record stays",
      async (kind) => {
        await put(victim(), { packages: ["npm:pkg-a@^1.2.3"] })
        if (kind === "folder") await symlink(dirname(victim()), join(project, ".pi"))
        else {
          await mkdir(join(project, ".pi"), { recursive: true })
          await symlink(victim(), projectFile())
        }
        await record()
        const shell = fakeShell({ commands: ["pi"] })
        const lines = await removeThem(shell, false)
        expect(removals(shell)).toEqual([])
        expect(
          lines.some((line) => line.startsWith("! pi packages: ") && line.includes("is a symlink")),
        ).toBe(true)
        expect(await recordedPackages()).toEqual(["npm:pkg-a@^1.2.3"])
        expect(await readJson(victim())).toEqual({ packages: ["npm:pkg-a@^1.2.3"] })
      },
    )

    test("the refusal is the same on a dry run", async () => {
      await put(victim(), { packages: ["npm:pkg-a@^1.2.3"] })
      await symlink(dirname(victim()), join(project, ".pi"))
      await record()
      const lines = await removeThem(fakeShell({ commands: ["pi"] }), true)
      expect(lines.some((line) => line.startsWith("! pi packages: "))).toBe(true)
    })
  })

  test("one file that fails does not stop the others", async () => {
    await seed()
    const other = join(project, ".pi", "settings.json")
    await put(other, { packages: ["npm:pkg-c@^1.0.0"] })
    await Effect.runPromise(addRecordedPackage(env(), other, "npm:pkg-c@^1.0.0"))
    // Setting the record aside after the first removal makes the next write of it fail.
    const shell = fakeShell({
      commands: ["pi"],
      respond: (line) => {
        if (line.startsWith("/fake/bin/pi remove") && !line.endsWith(" -l")) {
          rmSync(claudeRecord())
          mkdirSync(claudeRecord())
        }
        return undefined
      },
    })
    const lines = await removeThem(shell, false)
    expect(removed(shell).sort()).toEqual([
      "/fake/bin/pi remove npm:pkg-a",
      "/fake/bin/pi remove npm:pkg-c -l",
    ])
    const failures = lines.filter((line) => line.startsWith("! pi packages: "))
    expect(failures).toHaveLength(2)
    expect(failures.some((line) => line.includes(resolve(piSettings())))).toBe(true)
  })

  test("off stops before removing packages when the Pi settings could not be taken back", async () => {
    await seed()
    // T3 Code's settings that cannot be read stop the undo of the Pi settings.
    await put(join(home, "t3", "userdata", "settings.json"), "{not json")
    const shell = fakeShell({ commands: ["pi"] })
    const report = await Effect.runPromise(
      turnOffIntegration(env(), "pi", { dryRun: false, cwd: project }).pipe(
        Effect.provide(shell.layer),
      ),
    )
    expect(report.ok).toBe(false)
    expect(report.lines.some((line) => line.startsWith("! pi profile"))).toBe(true)
    expect(report.lines.join("\n")).toMatch(/^~ pi packages: left installed, because undoing/m)
    expect(removals(shell)).toEqual([])
    expect(await recordedPackages()).toContain("npm:pkg-a@^1.2.3")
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

describe("the packages a record names", () => {
  const writeRecord = (packages: ReadonlyArray<string>) =>
    put(claudeRecord(), { files: { [resolve(piSettings())]: { keys: [], packages } } })

  test.each([
    "--approve",
    "-l",
    "--offline",
    "git:github.com/owner/pkg@v1",
    "https://example.com/pkg.tgz",
    "pkg-a",
    "./relative/pkg",
    "npm:",
    "npm:--approve",
    "npm:pkg a",
  ])("a record that names %s as a Pi package is refused, and nothing runs", async (source) => {
    await writeRecord([source])
    await put(piSettings(), { packages: [source] })
    const shell = fakeShell({ commands: ["pi"] })
    const failure = await Effect.runPromise(
      removePiPackages(env(), { scope: "user", cwd: project, dryRun: false }).pipe(
        Effect.provide(shell.layer),
        Effect.flip,
      ),
    )
    expect(failure._tag).toBe("SetupFailure")
    expect(failure.message).toContain("is not a setup record")
    expect(shell.calls).toEqual([])
  })

  test("every package setup can install is a source the record accepts", async () => {
    const sources = [
      ...(Object.keys(PI_PACKAGE_VERSIONS) as Array<keyof typeof PI_PACKAGE_VERSIONS>).map(
        piPackageSource,
      ),
      "npm:holyagent@0.5.0",
      "npm:holyagent@0.5.0-dev.20261212T101500Z.abc1234",
      "npm:holyagent@dev",
      "npm:holyagent@latest",
      join(home, "node_modules", "holyagent"),
    ]
    for (const source of sources)
      await Effect.runPromise(addRecordedPackage(env(), piSettings(), source))
    expect(await Effect.runPromise(listRecordedPackages(env()))).toEqual([
      { file: resolve(piSettings()), packages: sources },
    ])
  })

  test("a source the record would refuse is not recorded, so the record stays readable", async () => {
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), "npm:pkg-a@^1.2.3"))
    const failure = await Effect.runPromise(
      addRecordedPackage(env(), piSettings(), "--approve").pipe(Effect.flip),
    )
    expect(failure._tag).toBe("SetupFailure")
    expect((await Effect.runPromise(listRecordedPackages(env())))[0]?.packages).toEqual([
      "npm:pkg-a@^1.2.3",
    ])
  })
})

describe("the Pi switch of a project", () => {
  const projectConfig = (dir: string) => join(dir, ".holyagent", "config.json")

  test("the user's off is final: a project cannot turn Pi back on", async () => {
    await put(userConfig(), { pi: { enable: false } })
    await put(projectConfig(project), { pi: { enable: true } })
    for (const scope of ["user", "project", "local"] as const)
      expect(await enabled("pi", { scope, cwd: project }), scope).toBe(false)
    // What the Pi steps read agrees, so doctor and setup do not disagree about Pi being on.
    const config = await Effect.runPromise(loadPiConfig(env(), project, "project"))
    expect(config.pi.enable).toBe(false)
    const shown = await cli(["settings", "get", "pi.enable"])
    expect(shown.output).toContain("pi.enable = false")
    // A project file cannot set it on either, and may still say off.
    const refused = await cli(["settings", "set", "pi.enable", "on", "--scope", "project"])
    expect(refused.code).not.toBe(0)
    expect(refused.stderr).toContain("switched off for good")
  })

  test("a project may turn Pi off for itself while the user leaves it on", async () => {
    await put(projectConfig(project), { pi: { enable: false } })
    expect(await enabled("pi", { scope: "project", cwd: project })).toBe(false)
    await put(userConfig(), { pi: { enable: true } })
    expect(await enabled("pi", { scope: "project", cwd: project })).toBe(false)
  })

  test("the project's config is found from a subfolder, at the top of its repository", async () => {
    await mkdir(join(project, ".git"), { recursive: true })
    const sub = join(project, "packages", "app")
    await mkdir(sub, { recursive: true })
    await put(projectConfig(project), { pi: { enable: false } })
    expect(await enabled("pi", { scope: "project", cwd: sub })).toBe(false)
    expect(await enabled("pi", { scope: "user", cwd: sub })).toBe(true)
    // The folder's own config is the project's when it has one.
    await put(projectConfig(sub), { pi: { enable: true } })
    expect(await enabled("pi", { scope: "project", cwd: sub })).toBe(true)
    // And doctor, which asks from the folder it runs in, skips Pi on the top's word.
    await Bun.file(projectConfig(sub)).delete()
    const report = await Effect.runPromise(
      doctor(env({ HOLYAGENT_HOST: "pi" }), { fix: false, cwd: sub, scope: "project" }).pipe(
        Effect.provide(fakeShell({ commands: ["bun", "ctx7", "pi"] }).layer),
      ),
    )
    expect(report.lines.some((line) => line.includes("Pi integration is off"))).toBe(true)
    expect(report.lines.some((line) => line.includes("pi package"))).toBe(false)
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

  // Bare `holyagent setup` with a screen that turns the given switches and applies, as a person does.
  const chooser = (
    switches: Partial<Record<Integration, boolean>>,
    extra: ReadonlyArray<string> = [],
    host: Partial<Parameters<typeof run>[1]> = {},
  ) =>
    cli(["setup", "--skip-ctx7", ...extra], {
      ...host,
      terminal: { stdin: true, stdout: true },
      setupTui: () =>
        Effect.succeed({
          runSetupTui: async (input: TuiInput) => {
            const picked: Choices = {
              ...input.initial,
              integrations: {
                ...(input.initial.integrations as object),
                ...switches,
              } as NonNullable<Choices["integrations"]>,
              harnesses: { pi: false, claude: false, codex: false },
            }
            await input.review(picked)
            return {
              _tag: "Applied",
              applied: await input.apply(picked, new AbortController().signal),
            }
          },
        } as unknown as SetupTuiModule),
    })

  test("turning Claude Code off there takes its settings back and writes claude.enable, as settings set does", async () => {
    await setClaudeUp()
    expect((await readJson(claudeSettings())).agent).toBe("holyagent:holyagent")
    const result = await chooser({ claude: false })
    expect(result.code, result.output + result.stderr).toBe(0)
    expect((await readJson(claudeSettings())).agent).toBeUndefined()
    expect(await readJson(userConfig())).toEqual({ claude: { enable: false } })
    expect(await enabled("claude")).toBe(false)
    const read = await cli(["settings", "get", "claude.enable"])
    expect(read.output).toContain("claude.enable = false")
    // Doctor and the session-start notice then skip it, as after `settings set claude.enable false`.
    const notice = await Effect.runPromise(setupNotice(env(), project))
    expect(notice).toContain("Claude Code integration is off (claude.enable)")
    expect(notice).not.toContain("setup is incomplete")
  })

  test("turning Codex off there writes codex.enable too", async () => {
    await codexProfile()
    const result = await chooser({ codex: false })
    expect(result.code, result.output + result.stderr).toBe(0)
    expect(await exists(join(codexHome(), "AGENTS.md"))).toBe(false)
    expect(await readJson(userConfig())).toEqual({ codex: { enable: false } })
    expect(await enabled("codex")).toBe(false)
  })

  test("when the undo fails partway there, the report says the switch is already off and names the command that tries again", async () => {
    // A launcher that cannot be found fails only the real run: the review never probes it.
    await Effect.runPromise(addRecordedPackage(env(), piSettings(), "npm:pkg-a@^1.2.3"))
    await listPackages("npm:pkg-a@^1.2.3")
    const nowhere = join(base, "no-bin")
    await mkdir(nowhere)
    const result = await chooser({ pi: false }, [], { env: env({ PATH: nowhere }) })
    // The summary names the failure and points at the full report.
    const file = /Full report: (.+)$/m.exec(result.output)?.[1]
    expect(file, result.output).toBeDefined()
    const output = await readFile(file ?? "", "utf8")
    expect(output).toContain("Pi was not verified")
    expect(output).toMatch(
      /~ Pi: pi\.enable is already false, .*run `holyagent settings set pi\.enable false` to try again/,
    )
    // The switch is written and the package stays recorded, so the command it names finishes the job.
    expect(await enabled("pi")).toBe(false)
    expect(
      (await Effect.runPromise(listRecordedPackages(env()))).flatMap(({ packages }) => packages),
    ).toEqual(["npm:pkg-a@^1.2.3"])
  })

  test("a dry run there says what it would take back and writes no switch and no file", async () => {
    await setClaudeUp()
    const before = await readFile(claudeSettings(), "utf8")
    const result = await chooser({ claude: false }, ["--dry-run"])
    expect(result.code, result.output + result.stderr).toBe(0)
    expect(await readFile(claudeSettings(), "utf8")).toBe(before)
    expect(await exists(userConfig())).toBe(false)
    expect(await enabled("claude")).toBe(true)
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
