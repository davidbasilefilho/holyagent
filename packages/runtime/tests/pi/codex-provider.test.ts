import { describe, expect, test } from "bun:test"

import { piPackages } from "@holyagent/core/config/packages.ts"
import { Config, KIMI_ROUTES, PROVIDER_ROUTES } from "@holyagent/core/config/schema.ts"
import { RoleTask, routeFor } from "@holyagent/core/domain/route.ts"
import { CODEX_ROUTES, SOL, TERRA } from "@holyagent/core/pi/codex/routes.ts"
import { providerProfile, routeModel, webChoice } from "@holyagent/core/pi/provider.ts"
import { toolArgs, toolSettings } from "@holyagent/core/pi/tools.ts"
import { Effect, Schema } from "effect"

import { APPLY_PATCH_TOOL } from "../../src/pi/codex/apply-patch.ts"
import { type CommandRunner, providerReadiness } from "../../src/pi/readiness.ts"
import { DEFAULT_CONFIG } from "../config/defaults.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

const CODEX = await decode({ pi: { provider: "openai-codex" } })

describe("the Codex route table", () => {
  test("visual work runs on Sol, which leads Terra on WebDev and 3D, and a screen Assignment on Terra", () => {
    for (const key of ["Worker.visual", "Reviewer.visual"] as const)
      expect(CODEX_ROUTES[key].model).toBe(SOL)
    // Computer use is a visual-inspection tool, so the roles that hold it are the visual ones.
    const holders = RoleTask.literals.filter((roleTask) =>
      routeFor(roleTask).capabilities.includes("VisualInspection"),
    )
    expect(holders).toEqual(["Worker.visual", "Reviewer.visual"])
    for (const roleTask of holders) {
      expect(routeModel(CODEX, roleTask).model).toBe(SOL)
      expect(routeModel(CODEX, roleTask, { screen: true }).model).toBe(TERRA)
    }
  })

  test("a partial override keeps the Codex value for the key it leaves out", async () => {
    const config = await decode({
      pi: {
        provider: "openai-codex",
        routes: { "Worker.debugging": { thinking: "high" }, root: { model: "gpt-6.1-terra" } },
      },
    })
    expect(routeModel(config, "Worker.debugging").spec).toBe("openai-codex/gpt-6.3-astra:high")
    expect(routeModel(config, "root").spec).toBe("openai-codex/gpt-6.1-terra:xhigh")
    expect(routeModel(config, "Reviewer.security").spec).toBe("openai-codex/gpt-6.3-astra:xhigh")
  })

  test("the Kimi provider and an empty config still resolve to the Kimi table", async () => {
    expect(DEFAULT_CONFIG.pi.routes).toEqual(KIMI_ROUTES)
    const named = await decode({ pi: { provider: "kimi-coding-global" } })
    expect(named.pi.routes).toEqual(KIMI_ROUTES)
    const override = await decode({ pi: { routes: { root: { thinking: "max" } } } })
    expect(override.pi.routes.root).toEqual({ model: "k3.1-pro", thinking: "max" })
    expect(PROVIDER_ROUTES["kimi-coding-global"]).toBe(KIMI_ROUTES)
  })
})

describe("the Codex provider profile", () => {
  test("selecting Codex loads no provider package or implicit fallback", () => {
    expect(piPackages(CODEX)).not.toContain(piPackages(DEFAULT_CONFIG)[0])
    expect(piPackages(CODEX)[0]).toStartWith("npm:@tintinweb/pi-subagents@")
    expect(piPackages(CODEX).filter((source) => source.includes("pi-provider-kimi-code"))).toEqual(
      [],
    )
    expect(webChoice(providerProfile(CODEX), "provider").source).toBe("provider")
    expect(piPackages(CODEX).some((source) => source.includes("pi-web-kit"))).toBe(false)
    expect(toolSettings(CODEX).some((patch) => patch.file.includes("providers/"))).toBe(false)
  })
})

describe("apply_patch beside Pi's own tools", () => {
  const WRITERS = [
    "Worker.mechanical",
    "Worker.implementation",
    "Worker.integration",
    "Worker.debugging",
    "Worker.visual",
  ] as const

  test("the specialists that write keep read, write, edit and bash and add apply_patch", () => {
    for (const roleTask of WRITERS) {
      const { tools, excludeTools } = toolArgs(CODEX, roleTask)
      for (const tool of ["read", "write", "edit", "bash", APPLY_PATCH_TOOL])
        expect(tools).toContain(tool)
      expect(excludeTools).not.toContain(APPLY_PATCH_TOOL)
    }
  })

  test("every other specialist and the root have no apply_patch, and the root cannot call it", () => {
    for (const roleTask of RoleTask.literals.filter((entry) => !WRITERS.includes(entry as never))) {
      const { tools, excludeTools } = toolArgs(CODEX, roleTask)
      expect(tools).not.toContain(APPLY_PATCH_TOOL)
      expect(excludeTools).toContain(APPLY_PATCH_TOOL)
    }
    const root = toolArgs(CODEX, "root")
    expect(root.excludeTools).toContain(APPLY_PATCH_TOOL)
    for (const tool of ["write", "edit"]) expect(root.excludeTools).not.toContain(tool)
  })

  test("under Kimi no tool list changes", () => {
    for (const key of ["root", ...RoleTask.literals] as const) {
      const { tools, excludeTools } = toolArgs(DEFAULT_CONFIG, key)
      expect([...tools, ...excludeTools]).not.toContain(APPLY_PATCH_TOOL)
    }
  })
})

describe("auth handling", () => {
  const answering =
    (exitCode: number, stdout = "", stderr = ""): CommandRunner =>
    () =>
      Effect.succeed({ exitCode, stdout, stderr })

  test("a login that is missing says to sign in with ChatGPT, not to set a key", async () => {
    const result = await Effect.runPromise(
      providerReadiness(answering(1, '{"status":"not_ready"}'), CODEX),
    )
    expect(result).toMatchObject({ status: "not_ready", provider: "openai-codex" })
    const text = JSON.stringify(result)
    expect(text).toContain("/login openai-codex")
    expect(text).toContain("ChatGPT")
    expect(text).not.toContain("KIMI")
  })
})
