import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, readdir, readlink, realpath, rm, symlink, writeFile } from "node:fs/promises"
import { delimiter, dirname, join, relative } from "node:path"

import { BASE_AGENTS } from "@holyagent/core/domain/route.ts"
import { Effect } from "effect"

import { run } from "../src/cli/program.ts"
import {
  CODEX_ASSET_VERSION,
  CODEX_MARKETPLACE,
  CODEX_PLUGIN,
  CODEX_ROOT_TEXT,
} from "../src/setup/codex/assets.ts"
import { codexSpecialistInstructions } from "../src/setup/codex/instructions.ts"
import {
  CODEX_STARTUP_MARKETPLACE,
  legacyDirectCodexStartupConfig,
} from "../src/setup/codex/startup.ts"
import { initialState, pressControl, reviewActions, reviewed } from "../src/setup/tui/model.ts"
import type { SetupTuiModule, TuiInput, TuiOutcome } from "../src/setup/tui/types.ts"
import { scratch } from "./setup-fixture.ts"

let fixture: Awaited<ReturnType<typeof scratch>>
let env: Record<string, string | undefined>
const bin = () => join(fixture.directory, "bin")
const nativeHome = () => join(fixture.directory, "native", ".codex")
const alternative = () => join(fixture.directory, "alternate")
const explicit = () => join(fixture.directory, "explicit")
const legacy = () => join(fixture.directory, "old", "codex")
const marker = "Private owner notes.\r\n"
const originalConfig =
  'approval_policy = "never"\nsandbox_mode = "read-only"\n[features]\nmulti_agent_v2 = false\n'

beforeEach(async () => {
  fixture = await scratch("holyagent-codex-public-tui-")
  await mkdir(bin(), { recursive: true })
  env = {
    HOME: dirname(nativeHome()),
    HOLYAGENT_HOME: dirname(legacy()),
    PATH: [bin(), dirname(process.execPath)].join(delimiter),
    // An interactive terminal can run local profile setup without a local browser/desktop
    // handoff.
    SSH_CONNECTION: "127.0.0.1 60000 127.0.0.1 22",
    TERM: "xterm",
  }
  await mkdir(env.HOME!, { recursive: true })
  const stub = join(bin(), "codex-fixture.js")
  await Bun.write(
    stub,
    `
    import { appendFile, cp } from "node:fs/promises";
    import { join } from "node:path";
    const [verb, sub, target] = Bun.argv.slice(2);
    const home = process.env.CODEX_HOME;
    const market = ${JSON.stringify(CODEX_MARKETPLACE)};
    const plugin = ${JSON.stringify(CODEX_PLUGIN)};
    const version = ${JSON.stringify(CODEX_ASSET_VERSION)};
    if (verb === "--version") console.log("codex-cli 0.172.0");
    else if (Bun.argv.includes("--help"))
      console.log("Usage: codex plugin " + (sub === "marketplace" ? "marketplace add [OPTIONS] source" : sub + " [OPTIONS] plugin") + "\\n  --json\\n  --marketplace <NAME>");
    else if (verb === "plugin" && sub === "marketplace") {
      const value = Bun.argv[5];
      await appendFile(join(home, "config.toml"), '\\n[marketplaces."' + market + '"]\\nsource = ' + JSON.stringify(value) + '\\nsource_type = "local"\\n');
      console.log(JSON.stringify({ marketplaceName: market }));
    } else if (verb === "plugin" && sub === "add") {
      await cp(join(home, ${JSON.stringify(CODEX_STARTUP_MARKETPLACE)}, "plugins", "holyagent"), join(home, "plugins", "cache", market, "holyagent", version), {recursive:true});
      await appendFile(join(home,"config.toml"),'\\n[plugins."' + plugin + '"]\\nenabled = true\\n');
      console.log(JSON.stringify({ pluginId: target, version }));
    } else if (verb === "plugin" && sub === "list") {
      if (process.env.HOLYAGENT_FIXTURE_CODEX_LIST_FAIL === "1") process.exit(23);
      console.log(JSON.stringify({ installed: [{ pluginId: plugin, enabled: true, version }] }));
    } else process.exit(29);
  `,
  )
  await writeFile(join(bin(), "codex"), `#!/bin/sh\nexec "${process.execPath}" "${stub}" "$@"\n`, {
    mode: 0o755,
  })
  await Bun.write(join(legacy(), "sentinel"), "untouched")
})
afterEach(() => fixture.remove())

const child = async (args: readonly string[]) => {
  const process_ = Bun.spawn(
    [
      process.execPath,
      "--no-env-file",
      join(import.meta.dir, "../../integrations/pi/dist/scripts/holyagent-public.js"),
      ...args,
    ],
    {
      cwd: fixture.directory,
      env,
      stdin: "ignore",
      stdout: "pipe",
      stderr: "pipe",
      timeout: 20_000,
    },
  )
  const [code, stdout, stderr] = await Promise.all([
    process_.exited,
    new Response(process_.stdout).text(),
    new Response(process_.stderr).text(),
  ])
  return { code, stdout, stderr }
}

const tui = async (args: readonly string[], drive: (input: TuiInput) => Promise<TuiOutcome>) => {
  let fixtureFailure: { cause: unknown } | undefined
  const runSetupTui = async (input: TuiInput) => {
    try {
      return await drive(input)
    } catch (cause) {
      fixtureFailure = { cause }
      throw cause
    }
  }
  const output = await Effect.runPromise(
    run(
      args,
      {
        cwd: fixture.directory,
        env,
        stdin: Effect.die("the setup cannot consume redirected stdin"),
        terminal: { stdin: true, stdout: true },
        setupTui: () => Effect.succeed({ runSetupTui } as unknown as SetupTuiModule),
      },
      "public",
    ),
  )
  if (fixtureFailure !== undefined) throw fixtureFailure.cause
  return output
}

test.each(["native", "environment", "explicit"] as const)(
  "the bare public TUI reviews and applies the %s Codex profile only",
  async (selection) => {
    if (selection !== "native") env["CODEX_HOME"] = alternative()
    const args = [
      "setup",
      "--skip-ctx7",
      ...(selection === "explicit" ? ["--codex-home", explicit()] : []),
    ]
    const selected =
      selection === "explicit"
        ? explicit()
        : selection === "environment"
          ? alternative()
          : nativeHome()
    const unselected = [nativeHome(), alternative(), explicit()].filter((name) => name !== selected)
    for (const other of unselected) await Bun.write(join(other, "config.toml"), "# unrelated\n")
    const canonical = join(await realpath(fixture.directory), relative(fixture.directory, selected))
    const output = await tui(args, async (input) => {
      expect(input.offer.harnesses?.codexHome).toBe(selected)
      expect(input.offer.harnesses?.codexDesktop).toBeUndefined()
      const choices = { ...input.initial, harnesses: { pi: false, claude: false, codex: true } }
      const review = await input.review(choices)
      const planned = review.harnesses?.[0]?.lines.join("\n") ?? ""
      expect(planned).toContain(canonical)
      expect(planned.includes("To select this profile explicitly")).toBe(selection === "explicit")
      expect(await Bun.file(join(selected, "config.toml")).exists()).toBe(false)
      return { _tag: "Applied", applied: await input.apply(choices, new AbortController().signal) }
    })
    expect(output.code, output.stdout + output.stderr).toBe(0)
    expect(await Bun.file(join(selected, "config.toml")).text()).toContain(CODEX_MARKETPLACE)
    for (const other of unselected)
      expect(await Bun.file(join(other, "config.toml")).text()).toBe("# unrelated\n")
    expect(await Bun.file(join(legacy(), "config.toml")).exists()).toBe(false)
  },
  25_000,
)

const conflictedProfile = async () => {
  const home = nativeHome()
  const config = join(home, "config.toml")
  const instructions = join(home, "AGENTS.md")
  await Bun.write(config, originalConfig)
  await Bun.write(instructions, marker)
  return { config, instructions }
}

test("the packed public setup writes the assembled root text and each base agent's specialist text", async () => {
  const output = await child(["setup", "codex", "--non-interactive", "--skip-ctx7"])
  expect(output.code, output.stdout + output.stderr).toBe(0)
  const home = nativeHome()
  const agents = await Bun.file(join(home, "AGENTS.md")).text()
  // The managed block holds the root text, line endings aside.
  expect(agents.replaceAll("\r\n", "\n")).toContain(CODEX_ROOT_TEXT.trimEnd())
  for (const { name: agent } of BASE_AGENTS) {
    const role = Bun.TOML.parse(
      await Bun.file(join(home, "agents", `holyagent-${agent}.toml`)).text(),
    ) as Record<string, string>
    expect(role.developer_instructions, agent).toBe(codexSpecialistInstructions(agent))
  }
}, 25_000)

test("default-profile TUI lists both conflicts and cancels without writing", async () => {
  const { config, instructions } = await conflictedProfile()
  // Setup reports the canonical profile. On macOS, TMPDIR itself may use a symlinked ancestor.
  const configPath = await realpath(config)
  const instructionsPath = await realpath(instructions)
  const cancelled = await tui(["setup", "codex", "--skip-ctx7"], async (input) => {
    const review = await input.review(input.initial)
    expect(review.conflicts?.map(({ file }) => file).toSorted()).toEqual(
      [configPath, instructionsPath].toSorted(),
    )
    expect(review.conflicts?.find(({ file }) => file === configPath)?.detail).toContain(
      "features.multi_agent_v2 = false",
    )
    const state = reviewed({ ...initialState(input.initial, true), screen: "review" }, review)
    expect(reviewActions(state)).toContain("replace-root")
    expect(pressControl(state, [], { action: "replace-root" }).command).toBe("review")
    return { _tag: "Cancelled" }
  })
  expect(cancelled.code, cancelled.stdout + cancelled.stderr).toBe(1)
  expect(cancelled.stdout).toContain("setup cancelled; nothing was written")
  expect(await Bun.file(config).text()).toBe(originalConfig)
  expect(await Bun.file(instructions).text()).toBe(marker)
}, 30_000)

test("default-profile TUI keeps user instructions and installs one idempotent managed block", async () => {
  const { config, instructions } = await conflictedProfile()
  // Keep both review/apply iterations in the same TUI session.
  const output = await tui(["setup", "codex", "--skip-ctx7"], async (input) => {
    const apply = async () => {
      await input.review(input.initial)
      const applied = await input.apply(input.initial, new AbortController().signal)
      expect(applied.ok, applied.lines.join("\n")).toBe(true)
      const text = await Bun.file(instructions).text()
      expect(text.startsWith(marker)).toBe(true)
      expect(text.match(/holyagent:managed-root:start/g)).toHaveLength(1)
      expect((await Bun.file(config).text()).startsWith(originalConfig)).toBe(true)
      return applied
    }
    await apply()
    return { _tag: "Applied", applied: await apply() }
  })
  expect(output.code, output.stdout + output.stderr).toBe(0)
}, 30_000)

test("the packed public --force, or -f, reviews and replaces foreign AGENTS.md with a backup but keeps user config", async () => {
  const home = nativeHome()
  const file = join(home, "AGENTS.md")
  const config = join(home, "config.toml")
  const auth = join(home, "auth.json")
  await Bun.write(file, marker)
  await Bun.write(config, originalConfig)
  await Bun.write(auth, '{"fixture":true}\n')
  const base = ["setup", "codex", "--non-interactive", "--skip-ctx7"]
  const blocked = await child(base)
  expect(blocked.code).toBe(1)
  expect(blocked.stdout).toContain("Existing Codex AGENTS.md needs review")
  const preview = await child([...base, "-f", "--dry-run"])
  expect(preview.code, preview.stdout + preview.stderr).toBe(0)
  expect(preview.stdout).toContain("replace the existing file and save a recovery backup")
  expect(await Bun.file(file).text()).toBe(marker)
  expect(await Bun.file(config).text()).toBe(originalConfig)
  const applied = await child([...base, "--force"])
  expect(applied.code, applied.stdout + applied.stderr).toBe(0)
  const backupRoot = join(home, "holyagent", "setup-backups")
  const [backup] = await readdir(backupRoot)
  expect(await Bun.file(join(backupRoot, backup!, "AGENTS.md")).text()).toBe(marker)
  expect(await Bun.file(file).text()).not.toContain(marker)
  expect((await Bun.file(config).text()).startsWith(originalConfig)).toBe(true)
  expect(await Bun.file(auth).text()).toBe('{"fixture":true}\n')
}, 25_000)

test("a failed native plugin check restores explicitly replaced AGENTS.md", async () => {
  const home = nativeHome()
  const file = join(home, "AGENTS.md")
  await Bun.write(file, marker)
  await Bun.write(join(home, "config.toml"), originalConfig)
  env.HOLYAGENT_FIXTURE_CODEX_LIST_FAIL = "1"
  const failed = await child(["setup", "codex", "--non-interactive", "--skip-ctx7", "--force"])
  expect(failed.code).toBe(1)
  expect(failed.stdout).toContain("Restored the previous AGENTS.md")
  expect(await Bun.file(file).text()).toBe(marker)
}, 25_000)

// Codex adds `[shell_environment_policy.set]` variables to the environment of every command it
// runs (ShellEnvironmentPolicyToml.set in codex-rs/config/src/shell_environment_policy.rs), which is
// how the HolyAgent CLI learns that its caller is Codex.
test("a fresh profile sets HOLYAGENT_HOST for the commands Codex runs, and a second run leaves it", async () => {
  const args = ["setup", "codex", "--non-interactive", "--skip-ctx7"]
  const config = join(nativeHome(), "config.toml")
  const preview = await child([...args, "--dry-run"])
  expect(preview.code, preview.stdout + preview.stderr).toBe(0)
  expect(preview.stdout).toContain("Codex host: set HOLYAGENT_HOST=codex")
  expect(await Bun.file(config).exists()).toBe(false)

  const first = await child(args)
  expect(first.code, first.stdout + first.stderr).toBe(0)
  const written = await Bun.file(config).text()
  expect(Bun.TOML.parse(written)).toMatchObject({
    shell_environment_policy: { set: { HOLYAGENT_HOST: "codex" } },
  })

  const second = await child(args)
  expect(second.code, second.stdout + second.stderr).toBe(0)
  expect(second.stdout).toContain("HOLYAGENT_HOST=codex is already set")
  expect(await Bun.file(config).text()).toBe(written)
}, 40_000)

describe("a profile whose AGENTS.md is a link", () => {
  const args = ["setup", "codex", "--non-interactive", "--skip-ctx7"]
  const shared = () => join(fixture.directory, "shared", "AGENTS.md")
  const link = () => join(nativeHome(), "AGENTS.md")
  const config = () => join(nativeHome(), "config.toml")
  const receipt = () => join(nativeHome(), "holyagent", "setup-v1.json")
  const lineKey = "config.toml#developer-instructions"
  const text = () => Bun.file(config()).text()
  const instructions = async () =>
    (Bun.TOML.parse(await text()) as Record<string, unknown>).developer_instructions
  const linkedProfile = async (before: string) => {
    await Bun.write(shared(), marker)
    await Bun.write(config(), before)
    await symlink(shared(), link())
  }
  const untouched = async () => {
    expect(await readlink(link())).toBe(shared())
    expect(await Bun.file(shared()).text()).toBe(marker)
    expect(await readdir(dirname(shared()))).toEqual(["AGENTS.md"])
    expect(await Bun.file(join(nativeHome(), "AGENTS.override.md")).exists()).toBe(false)
  }
  const ok = async (...command: string[]) => {
    const output = await child(command)
    expect(output.code, output.stdout + output.stderr).toBe(0)
    await untouched()
    return output.stdout
  }

  test("setup, a second setup, an update and turning Codex off leave the link and the shared file", async () => {
    await linkedProfile(originalConfig)
    expect(await ok(...args, "--dry-run")).toContain("AGENTS.md is a link")
    expect(await text()).toBe(originalConfig)

    await ok(...args)
    expect(await instructions()).toBe(CODEX_ROOT_TEXT.trimEnd())
    const written = await text()
    expect(written).toContain(originalConfig)
    await ok(...args)
    expect(await text()).toBe(written)

    // The text of an earlier version, as its setup recorded it.
    const old = 'developer_instructions = "earlier text"'
    await Bun.write(config(), written.replace(/^developer_instructions = .*$/m, old))
    const record = (await Bun.file(receipt()).json()) as { files: Record<string, string> }
    record.files[lineKey] = Bun.CryptoHasher.hash("sha256", old, "hex")
    await Bun.write(receipt(), JSON.stringify(record))
    await ok(...args)
    expect(await text()).toBe(written)

    // The settings command looks for the repository it runs in.
    env["PATH"] = [env["PATH"], dirname(Bun.which("git") ?? "")].join(delimiter)
    const off = ["settings", "set", "codex.enable", "false"]
    await ok(...off, "--dry-run")
    expect(await text()).toBe(written)
    expect(await ok(...off)).toContain("removed HolyAgent's developer_instructions")
    expect((await text()).startsWith(originalConfig)).toBe(true)
    expect(await instructions()).toBeUndefined()
  }, 60_000)

  test("instructions of the person's own in config.toml stop setup with nothing written", async () => {
    const own = 'developer_instructions = "mine"\n'
    await linkedProfile(own)
    const refused = await child([...args, "--force"])
    expect(refused.code).toBe(1)
    expect(refused.stdout + refused.stderr).toContain("already holds other text")
    expect(await text()).toBe(own)
    expect(await Bun.file(receipt()).exists()).toBe(false)
    await untouched()
  }, 25_000)

  test("a failed plugin check leaves a receipt that a rerun and turning Codex off can use", async () => {
    await linkedProfile(originalConfig)
    env["HOLYAGENT_FIXTURE_CODEX_LIST_FAIL"] = "1"
    expect((await child(args)).code).toBe(1)
    await untouched()
    expect(await instructions()).toBeUndefined()
    delete env["HOLYAGENT_FIXTURE_CODEX_LIST_FAIL"]
    await ok(...args)
    expect(await instructions()).toBe(CODEX_ROOT_TEXT.trimEnd())
  }, 40_000)

  test("the text moves between config.toml and AGENTS.md when the link comes or goes", async () => {
    await linkedProfile(originalConfig)
    await ok(...args)
    await rm(link())
    expect((await child(args)).code).toBe(0)
    expect(await instructions()).toBeUndefined()
    expect(await Bun.file(link()).text()).toContain(CODEX_ROOT_TEXT.trimEnd())

    await rm(link())
    await symlink(shared(), link())
    await ok(...args)
    expect(await instructions()).toBe(CODEX_ROOT_TEXT.trimEnd())
    const files = ((await Bun.file(receipt()).json()) as { files: Record<string, string> }).files
    expect(Object.keys(files)).toContain(lineKey)
    expect(Object.keys(files)).not.toContain("AGENTS.md")
  }, 60_000)
})

const initLegacy = async () => {
  const args = ["setup", "codex", "--non-interactive", "--skip-ctx7"]
  const initial = await child(args)
  expect(initial.code, initial.stdout + initial.stderr).toBe(0)
  const home = nativeHome()
  const config = join(home, "config.toml")
  const receipt = join(home, "holyagent", "setup-v1.json")
  const contents = await Bun.file(config).text()
  const registration = contents.slice(contents.indexOf("[marketplaces."))
  const before =
    legacyDirectCodexStartupConfig +
    '\n[profiles.synthetic]\napproval_policy = "never"\nsandbox_mode = "read-only"\n\n' +
    registration
  await Bun.write(config, before)
  const old = (await Bun.file(receipt).json()) as { preserveDelegation?: true }
  delete old.preserveDelegation
  await Bun.write(receipt, JSON.stringify(old))
  return { args, config, before }
}

test("the public TUI requires a reviewed choice before clearing receipt-backed delegation keys", async () => {
  const { config, before } = await initLegacy()
  const result = await tui(["setup", "codex", "--skip-ctx7"], async (input) => {
    const review = await input.review(input.initial)
    const state = reviewed({ ...initialState(input.initial, true), screen: "review" }, review)
    expect(reviewActions(state)).toContain("repair-delegation")
    expect(state.choices.codexDelegation).toBeUndefined()
    expect(await Bun.file(config).text()).toBe(before)
    const selected = pressControl(state, [], { action: "repair-delegation" })
    expect(selected.command).toBe("review")
    const choices = selected.state.choices
    await expect(input.apply(choices, new AbortController().signal)).rejects.toThrow("Review")
    const revised = await input.review(choices)
    expect(revised.harnesses?.[0]?.lines.join("\n")).toContain(
      "legacy agents.enabled and features.multi_agent_v2",
    )
    return { _tag: "Applied", applied: await input.apply(choices, new AbortController().signal) }
  })
  expect(result.code, result.stdout + result.stderr).toBe(0)
  expect(await Bun.file(config).text()).toBe(
    before.replace("enabled = false\n", "").replace("multi_agent_v2 = false\n", ""),
  )
}, 30_000)
