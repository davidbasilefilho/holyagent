import { describe, expect, test } from "bun:test"

import {
  baselineSetup,
  claudeArguments,
  holyagentSetup,
  isolationViolations,
  sandboxSettings,
  sessionEnvironment,
  sessionExtras,
} from "./conditions.ts"
import type { Loaded } from "./schema.ts"

const options = { model: "opus", effort: "high" }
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
      // Nothing edits settings: no --settings flag, no settings file path.
      expect(args).not.toContain("--settings")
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

  test("a session that reported no start proves nothing", () => {
    expect(isolationViolations("baseline", undefined)).toHaveLength(1)
    expect(isolationViolations("holyagent", undefined)).toHaveLength(1)
  })
})

describe("session confinement", () => {
  const settings = sandboxSettings("/out/r1/run/cache")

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

  test("the install cache and telemetry settings of a session point into the run", () => {
    expect(sessionExtras("/out/r1/run/cache")).toEqual({
      BUN_INSTALL_CACHE_DIR: "/out/r1/run/cache",
      NEXT_TELEMETRY_DISABLED: "1",
    })
  })
})
