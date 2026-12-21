import { describe, expect, test } from "bun:test"
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { setupLacks } from "../../packages/core/src/setup/check.ts"
import { PLUGIN_ID } from "../../packages/core/src/setup/settings.ts"
import {
  baselineSetup,
  claudeArguments,
  holyagentSetup,
  holyagentSonnetSetup,
  isolationViolations,
  sandboxSettings,
  sessionEnvironment,
  sessionExtras,
  SONNET_SUBAGENTS,
  toolchainDirectories,
  WORKSPACE_SETTINGS,
} from "./conditions.ts"
import type { Loaded } from "./schema.ts"

const options = { model: "opus", effort: "high", settingsFile: "/out/r1/run/session-settings.json" }
const pluginDirs = (args: ReadonlyArray<string>) =>
  args.flatMap((arg, index) => (args[index - 1] === "--plugin-dir" ? [arg] : []))

describe("condition isolation", () => {
  const holyagent = claudeArguments(holyagentSetup("/assets/holyagent-abc/plugin"), options)
  const baseline = claudeArguments(baselineSetup("/assets/frontend-design"), options)

  test("each condition passes only its own plugin folder", () => {
    expect(pluginDirs(holyagent)).toEqual(["/assets/holyagent-abc/plugin"])
    expect(pluginDirs(baseline)).toEqual(["/assets/frontend-design"])
    expect(baseline.join(" ")).not.toMatch(/holyagent/i)
    expect(holyagent.join(" ")).not.toMatch(/frontend-design/i)
  })

  test("the maintainer's own settings stay out and stay untouched", () => {
    for (const args of [holyagent, baseline]) {
      const sources = args[args.indexOf("--setting-sources") + 1]
      expect(sources?.split(",")).toEqual(["project", "local"])
      expect(args).toContain("--strict-mcp-config")
      // The run's own settings come from a file in the run's folder, outside the workspace,
      // because an untrusted workspace's own allow and allowRead rules are ignored.
      expect(args[args.indexOf("--settings") + 1]).toBe("/out/r1/run/session-settings.json")
    }
  })

  test("a session runs on the maintainer's login: never --bare, never a token flag", () => {
    for (const args of [holyagent, baseline]) {
      expect(args).not.toContain("--bare")
      expect(args).not.toContain("--safe-mode")
      expect(args.join(" ")).not.toMatch(/token|api-key|credential/i)
      expect(args.slice(0, 4)).toEqual(["-p", "--output-format", "stream-json", "--verbose"])
      expect(args).toContain("--no-session-persistence")
    }
  })

  test("the model and effort of the cell reach the session", () => {
    expect(holyagent[holyagent.indexOf("--model") + 1]).toBe("opus")
    expect(holyagent[holyagent.indexOf("--effort") + 1]).toBe("high")
  })

  test("the session never bypasses permissions and runs unattended in dontAsk mode", () => {
    for (const args of [holyagent, baseline]) {
      expect(args.join(" ")).not.toMatch(/bypassPermissions|dangerously-skip-permissions/i)
      expect(args[args.indexOf("--permission-mode") + 1]).toBe("dontAsk")
    }
  })

  test("the environment keeps the login and drops keys that would replace it", () => {
    const env = sessionEnvironment({
      HOME: "/home/m",
      PATH: "/bin",
      ANTHROPIC_API_KEY: "sk-1",
      ANTHROPIC_AUTH_TOKEN: "t",
      CLAUDE_CODE_SIMPLE: "1",
      CLAUDE_CODE_SAFE_MODE: "1",
      CLAUDE_CONFIG_DIR: "/home/m/.claude-alt",
      UNSET: undefined,
    })
    expect(env).toEqual({ HOME: "/home/m", PATH: "/bin", CLAUDE_CONFIG_DIR: "/home/m/.claude-alt" })
  })

  test("the environment drops the claude.ai cloud markers and keeps the login and proxy variables", () => {
    const kept = {
      HOME: "/root",
      ANTHROPIC_BASE_URL: "https://api.example.invalid",
      HTTPS_PROXY: "http://127.0.0.1:3128",
      NO_PROXY: "localhost",
      NODE_EXTRA_CA_CERTS: "/root/.ccr/ca-bundle.crt",
      SSL_CERT_FILE: "/root/.ccr/ca-bundle.crt",
      CLAUDE_CODE_OAUTH_TOKEN: "token",
      CLAUDE_CONFIG_DIR: "/root/.claude",
      CLAUDE_CODE_REMOTENESS: "kept, as no marker is a prefix without its underscore",
    }
    const env = sessionEnvironment({
      ...kept,
      CLAUDE_CODE_REMOTE: "true",
      CLAUDE_CODE_REMOTE_SESSION_ID: "session_1",
      CLAUDE_CODE_REMOTE_ENVIRONMENT_TYPE: "cloud",
      CCR_AGENT_PROXY_ENABLED: "1",
      CCR_SESSION_PROFILE: "default",
    })
    expect(env).toEqual(kept)
  })

  const loaded = (overrides: Partial<Loaded>): Loaded => ({
    skills: [],
    plugins: [],
    agents: [],
    ...overrides,
  })

  test("a baseline that loads the frontend-design skill and no HolyAgent holds", () => {
    expect(
      isolationViolations(
        "baseline",
        loaded({
          skills: ["frontend-design:frontend-design", "simplify"],
          plugins: ["frontend-design"],
        }),
      ),
    ).toEqual([])
  })

  test("a baseline that loads any HolyAgent plugin, skill or agent is a violation", () => {
    const found = isolationViolations(
      "baseline",
      loaded({
        skills: ["frontend-design:frontend-design", "holyagent:methods"],
        plugins: ["frontend-design", "holyagent"],
        agents: ["holyagent:worker-visual"],
      }),
    )
    expect(found).toHaveLength(3)
    expect(found.join(" ")).toContain("holyagent:methods")
  })

  test("a baseline without the skill is a violation", () => {
    expect(isolationViolations("baseline", loaded({ skills: ["simplify"] }))).toEqual([
      "the baseline did not load the frontend-design skill",
    ])
  })

  test("a HolyAgent run that loads the plugin and no frontend-design holds", () => {
    expect(
      isolationViolations(
        "holyagent",
        loaded({ skills: ["holyagent:web-design"], plugins: ["holyagent"] }),
      ),
    ).toEqual([])
  })

  test("a HolyAgent run that loads frontend-design, or no HolyAgent, is a violation", () => {
    expect(
      isolationViolations(
        "holyagent",
        loaded({
          skills: ["frontend-design:frontend-design"],
          plugins: ["holyagent", "frontend-design"],
        }),
      ),
    ).toHaveLength(2)
    expect(isolationViolations("holyagent", loaded({ skills: ["simplify"] }))).toEqual([
      "the HolyAgent run did not load the HolyAgent plugin",
    ])
  })

  test("a Sonnet-builder run loads the HolyAgent plugin like a HolyAgent run, and no frontend-design", () => {
    expect(
      isolationViolations(
        "holyagent-sonnet",
        loaded({ skills: ["holyagent:web-design"], plugins: ["holyagent"] }),
      ),
    ).toEqual([])
    expect(
      isolationViolations(
        "holyagent-sonnet",
        loaded({
          skills: ["frontend-design:frontend-design"],
          plugins: ["holyagent", "frontend-design"],
        }),
      ),
    ).toHaveLength(2)
    expect(isolationViolations("holyagent-sonnet", loaded({ skills: ["simplify"] }))).toEqual([
      "the HolyAgent run did not load the HolyAgent plugin",
    ])
  })

  test("a session that reported no start proves nothing", () => {
    expect(isolationViolations("baseline", undefined)).toHaveLength(1)
    expect(isolationViolations("holyagent", undefined)).toHaveLength(1)
  })
})

describe("the Sonnet-builder arm", () => {
  const plain = holyagentSetup("/assets/holyagent-abc/plugin")
  const arm = holyagentSonnetSetup("/assets/holyagent-abc/plugin")

  test("forces the subagent tier to Sonnet through the environment alone", () => {
    expect(arm.environment).toEqual(SONNET_SUBAGENTS)
    expect(SONNET_SUBAGENTS).toEqual({
      CLAUDE_CODE_SUBAGENT_MODEL: "sonnet",
      CLAUDE_CODE_SUBAGENT_MODEL_FORCE: "1",
    })
    expect(plain.environment).toBeUndefined()
  })

  test("leaves the plugin, the prompt and the arguments of the session as the HolyAgent condition has them", () => {
    expect(claudeArguments(arm, options)).toEqual(claudeArguments(plain, options))
    expect({ ...arm, condition: "holyagent", environment: undefined }).toEqual({
      ...plain,
      environment: undefined,
    })
  })
})

describe("session confinement", () => {
  const settings = sandboxSettings("/out/r1/run/cache", ["/home/me/.bun/bin"])

  test("the Skill tool is allowed, as both conditions' skills are part of what is compared", () => {
    expect(settings.permissions.allow).toEqual(["Edit(*)", "Write(*)", "Skill"])
    expect(settings.permissions.deny).not.toContain("Skill")
  })

  test("sandboxed commands cannot read the npm, gh, git, ssh or Claude credentials", () => {
    const denied = settings.sandbox.credentials.files
    expect(denied.every((entry) => entry.mode === "deny")).toBe(true)
    expect(denied.map((entry) => entry.path)).toEqual(
      expect.arrayContaining(["~/.npmrc", "~/.config/gh", "~/.ssh", "~/.claude/.credentials.json"]),
    )
  })

  test("the generated settings turn the sandbox on and make it mandatory and strict", () => {
    expect(settings.sandbox.enabled).toBe(true)
    expect(settings.sandbox.failIfUnavailable).toBe(true)
    expect(settings.sandbox.allowUnsandboxedCommands).toBe(false)
    expect(settings.sandbox.excludedCommands).toEqual([])
    expect(settings.sandbox.autoAllowBashIfSandboxed).toBe(true)
  })

  test("writes stay in the run, and the network reaches only the package registry", () => {
    expect(settings.sandbox.filesystem.allowWrite).toEqual(["/out/r1/run/cache"])
    expect(settings.sandbox.filesystem.allowRead).toEqual(["/home/me/.bun/bin"])
    expect(settings.sandbox.network.allowedDomains).toEqual(["registry.npmjs.org"])
    expect(settings.sandbox.network.allowedDomains.some((host) => host.includes("*"))).toBe(false)
    expect(settings.permissions.blockWritesOutsideWorkingDirectories).toBe(true)
    expect(settings.permissions.blockReadsOutsideWorkingDirectories).toBe(true)
    expect(settings.permissions.deny).toEqual(expect.arrayContaining(["WebFetch", "WebSearch"]))
  })

  test("the settings never bypass permissions and survive a round trip through JSON", () => {
    const text = JSON.stringify(settings)
    expect(text).not.toMatch(/bypass/i)
    expect(settings.permissions.defaultMode).toBe("dontAsk")
    expect(JSON.parse(text)).toEqual(settings)
  })

  test("a session keeps its install cache in the run, telemetry off and background subagents alive", () => {
    expect(sessionExtras("/out/r1/run/cache")).toEqual({
      BUN_INSTALL_CACHE_DIR: "/out/r1/run/cache",
      NEXT_TELEMETRY_DISABLED: "1",
      CLAUDE_CODE_PRINT_BG_WAIT_CEILING_MS: "0",
    })
  })
})

describe("toolchain directories", () => {
  test("each binary's directory is found through its symlinks, once, and a missing one is left out", () => {
    const which = (name: string) =>
      ({ bun: "/usr/local/bin/bun", node: "/usr/local/bin/node" })[name] ?? null
    const realpath = (path: string) =>
      ({
        "/usr/local/bin/bun": "/home/me/.bun/bin/bun",
        "/usr/local/bin/node": "/opt/node/bin/node",
      })[path] ?? path
    expect(toolchainDirectories(["bun", "node", "bunx", "deno"], which, realpath)).toEqual([
      "/home/me/.bun/bin",
      "/opt/node/bin",
    ])
  })
})

describe("the set-up posture of a condition", () => {
  test("a HolyAgent session's project settings satisfy HolyAgent's own setup check, with empty user settings", async () => {
    const root = await mkdtemp(join(tmpdir(), "benchmark-posture-"))
    try {
      // A home whose Claude Code user settings are empty, and ctx7 on the PATH: only the workspace's
      // settings can supply the required keys.
      const home = join(root, "home")
      const bin = join(root, "bin")
      const workspace = join(root, "workspace")
      await mkdir(join(home, ".claude"), { recursive: true })
      await writeFile(join(home, ".claude", "settings.json"), "{}\n")
      await mkdir(bin, { recursive: true })
      await writeFile(join(bin, "ctx7"), "#!/bin/sh\n")
      await chmod(join(bin, "ctx7"), 0o755)
      await mkdir(workspace, { recursive: true })
      const env = { HOME: home, PATH: bin }
      const lacks = () => Effect.runPromise(setupLacks(env, workspace))
      expect(await lacks()).toEqual(["user settings keys"])
      const settings = holyagentSetup("/assets/holyagent").workspaceSettings
      await mkdir(join(workspace, ".claude"), { recursive: true })
      await writeFile(join(workspace, WORKSPACE_SETTINGS), JSON.stringify(settings))
      expect(await lacks()).toEqual([])
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })

  test("the marketplace copy of HolyAgent stays off, and the baseline is given no settings", () => {
    const settings = holyagentSetup("/assets/holyagent").workspaceSettings
    expect(settings?.["enabledPlugins"]).toEqual({ [PLUGIN_ID]: false })
    expect(settings?.["agent"]).toBe("holyagent:holyagent")
    expect(baselineSetup("/assets/frontend-design").workspaceSettings).toBeUndefined()
    expect(JSON.stringify(baselineSetup("/assets/frontend-design"))).not.toMatch(/holyagent/i)
  })
})
