import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { defaultConfig } from "@holyagent/core/config/schema.ts"
import { toPosix } from "@holyagent/core/domain/paths.ts"
import { type AgentKind, BASE_AGENTS } from "@holyagent/core/domain/route.ts"
import { $ } from "bun"
import { Effect } from "effect"

import { PI_HOST_PACKAGES } from "../../../../scripts/dependency-pins.ts"
import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import { build } from "../build.ts"
import packageJson from "../package.json" with { type: "json" }
import { agentTools } from "../src/agents.ts"
import { runtimeArgs } from "../src/extension.ts"
import { EXTRA_PI_FAMILIES, familyAgents } from "../src/families.ts"
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import { bundleExtension, generate, HOST_MODULES } from "../src/generate.ts"
import { AGENT_TYPES } from "../src/specialists.ts"
import { generateStandalone } from "../src/standalone.ts"
import { removeTemporary } from "./temp-folder.ts"

const read = (...path: Array<string>) => readFileSync(join(REPOSITORY, ...path), "utf8")
const readJson = (...path: Array<string>) => JSON.parse(read(...path)) as Record<string, unknown>

// The package and the standalone skills package, which one build writes together.
const generated = [...(await generate()), ...(await generateStandalone())]
const config = await Effect.runPromise(defaultConfig)
describe("the build of the Pi package", () => {
  test("writes every generated file and removes any other file of the package", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-pi-"))
    const stale = join(root, DIST_DIRECTORY, "skills", "stale", "SKILL.md")
    await Bun.write(stale, "old")
    await build(root)
    expect(await Bun.file(stale).exists()).toBe(false)
    for (const { path, content } of generated)
      expect({ path, text: await Bun.file(join(root, path)).text() }).toEqual({
        path,
        text: content,
      })
    await removeTemporary(root)
  })
})

describe("the package manifest", () => {
  const manifest = JSON.parse(
    generated.find((file) => file.path === `${DIST_DIRECTORY}/package.json`)?.content ?? "{}",
  ) as Record<string, unknown>

  test("declares the host modules as peers with the range * and bundles none", () => {
    expect(manifest["peerDependencies"]).toEqual(
      Object.fromEntries(PI_HOST_PACKAGES.map((name) => [name, "*"])),
    )
    expect(HOST_MODULES.toSorted()).toEqual([...PI_HOST_PACKAGES].toSorted())
  })

  test("is what a git install of the repository root finds: the root pi key points at the build", () => {
    // A folder list is an array under its kind; `subagents` nests its own under `agents`.
    type PiKey = Record<string, ReadonlyArray<string> | { agents: ReadonlyArray<string> }>
    const folders = (pi: PiKey) =>
      Object.fromEntries(
        Object.entries(pi).map(([kind, entries]) => [
          kind === "subagents" ? "subagents.agents" : kind,
          Array.isArray(entries) ? entries : (entries as { agents: ReadonlyArray<string> }).agents,
        ]),
      ) as Record<string, ReadonlyArray<string>>
    const rootPi = folders(readJson("package.json")["pi"] as PiKey)
    const fromRoot = (entries: ReadonlyArray<string> = []) =>
      entries.map((entry) => resolve(REPOSITORY, entry))
    const fromPackage = (entries: ReadonlyArray<string>) =>
      entries.map((entry) => resolve(REPOSITORY, DIST_DIRECTORY, entry))
    const own = folders(manifest["pi"] as PiKey)
    expect(Object.keys(own)).toContain("subagents.agents")
    expect(Object.keys(rootPi).toSorted()).toEqual(Object.keys(own).toSorted())
    for (const [kind, entries] of Object.entries(own))
      expect({ kind, paths: fromRoot(rootPi[kind]) }).toEqual({
        kind,
        paths: fromPackage(entries),
      })
  })
})

describe("the runtime scripts", () => {
  const scriptsOf = (path: string) =>
    generated.find((file) => file.path === `${DIST_DIRECTORY}/${path}`)

  test("the wrapper starts Bun with the arguments the extension passes, flag for flag", () => {
    const line = (scriptsOf("scripts/holyagent")?.content ?? "")
      .split("\n")
      .find((entry) => entry.startsWith('exec "$bun" '))
    // `exec "$bun"` and `"$@"` are the wrapper's own; the rest, with the shell quoting and the
    // wrapper's folder removed, is the flags and the file, which `runtimeArgs` repeats with only
    // the file's name left of each path (a path module that keeps its last part).
    const wrapped = (line ?? "")
      .split(" ")
      .slice(2, -1)
      .map((word) => word.replaceAll('"', "").replaceAll("$here/", ""))
    expect(wrapped.length).toBeGreaterThan(1)
    expect(wrapped).toEqual([...runtimeArgs("/pkg", { join: (...parts) => parts.at(-1) ?? "" })])
  })

  test(
    "the sh wrapper runs the bundle",
    async () => {
      const root = await mkdtemp(join(tmpdir(), "holyagent-pi-bundle-run-"))
      // `/` only: the shell reads a script path without one as a bare name, as it is on Windows.
      const wrapper = toPosix(join(REPOSITORY, DIST_DIRECTORY, "scripts/holyagent"))
      const run = await $`sh ${wrapper} --version`
        .cwd(root)
        .env({ ...process.env, HOLYAGENT_HOME: join(root, "home") })
        .quiet()
      expect(run.text().trim()).toBe(packageJson.version)
      await removeTemporary(root)
    },
    PROCESS_TIMEOUT_MS,
  )
})

describe("the specialists", () => {
  const files = generated.filter((file) => file.path.startsWith(`${DIST_DIRECTORY}/agents/`))
  const parsed = (file: { readonly content: string }) => {
    const [, head = "", body = ""] = /^---\n([\s\S]*?)\n---\n\n([\s\S]*)$/.exec(file.content) ?? []
    return { frontmatter: Bun.YAML.parse(head) as Record<string, unknown>, body }
  }

  test("only a visual kind with a desktop may drive it, and no headless form can sign a browser in", () => {
    const tools = (name: string) => {
      const file = files.find((entry) => entry.path.endsWith(`/${name}.md`)) ?? { content: "" }
      return String(parsed(file).frontmatter["tools"]).split(", ")
    }
    const desktop = (name: string) => tools(name).some((tool) => tool.includes("cua_driver"))
    for (const { name, kind } of BASE_AGENTS) {
      const visual = kind === "visual" || kind === "inspector"
      expect(desktop(name), name).toBe(visual)
      expect(desktop(`${name}-screen`), name).toBe(visual)
      expect(tools(`${name}-screen`), name).toContain("mcp__browse__*")
      const headless = tools(`${name}-headless-screen`)
      expect(headless, name).toContain("mcp__browser_use__browser_exec")
      for (const tool of ["mcp__browser_use__browser_login", "mcp__browser_use__*"])
        expect(headless, name).not.toContain(tool)
      expect(headless.join(), name).not.toMatch(/browse__|cua_driver/)
    }
  })

  test("the kinds differ in tools as the config decides", () => {
    const tools = (kind: AgentKind) => agentTools(config, kind)
    for (const kind of ["reader", "writer", "visual"] as const) {
      // A shell is `bash` and Windows' `powershell` together.
      expect(tools(kind)).toContain("bash")
      expect(tools(kind)).toContain("powershell")
    }
    expect(tools("inspector")).not.toContain("bash")
    expect(tools("inspector")).not.toContain("powershell")
    expect(tools("inspector").some((tool) => tool.startsWith("mcp__t3"))).toBe(true)
    expect(tools("inspector")).toContain("mcp__holyagent_cua_driver__get_window_state")
    for (const { kind } of BASE_AGENTS)
      for (const root of ["todo", "ask_user_question"]) expect(tools(kind)).not.toContain(root)
  })

  test("are the base agents in every family, and only a writer or a visual one can edit a file", () => {
    for (const folder of ["agents", ...EXTRA_PI_FAMILIES.map(familyAgents)]) {
      const shipped = generated.filter(
        (file) => file.path.startsWith(`${DIST_DIRECTORY}/${folder}/`) && file.path.endsWith(".md"),
      )
      expect(shipped.map((file) => file.path.split("/").at(-1) ?? "").toSorted()).toEqual(
        AGENT_TYPES.map((name) => `${name}.md`).toSorted(),
      )
      for (const file of shipped) {
        const { frontmatter } = parsed(file)
        const tools = String(frontmatter["tools"]).split(", ")
        const edits = /-(?:writer|visual)(?:-|$)/.test(String(frontmatter["name"]))
        for (const tool of ["write", "edit"]) expect(tools.includes(tool), file.path).toBe(edits)
      }
    }
  })

  test("follow the config: no web tools with web off, no T3 tools with mcp off, the web kit as a fallback", () => {
    const withFeatures = (features: Partial<typeof config.pi.features>) => ({
      ...config,
      pi: { ...config.pi, features: { ...config.pi.features, ...features } },
    })
    expect(agentTools(withFeatures({ web: false }), "reader").join()).not.toContain("web")
    expect(agentTools(withFeatures({ web: "pi-web-kit" }), "reader")).toContain(
      "ext:pi-web-kit/web_search",
    )
    expect(agentTools(withFeatures({ mcp: false }), "inspector").join()).not.toContain("mcp__")
    expect(agentTools(withFeatures({ computerUse: false }), "inspector").join()).not.toContain(
      "computer",
    )
  })
})

describe("the extension", () => {
  test("leaves the host modules as imports, not bundled", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-pi-bundle-"))
    const entry = join(root, "extension.ts")
    await Bun.write(
      entry,
      [
        ...HOST_MODULES.map((name, at) => `import * as host${at} from "${name}"`),
        `import { Type } from "typebox/compile"`,
        `export default () => [${HOST_MODULES.map((_name, at) => `host${at}`).join(", ")}, Type]`,
      ].join("\n"),
    )
    const text = await bundleExtension(entry, "source.ts")
    for (const name of HOST_MODULES) expect(text).toContain(`from "${name}"`)
    expect(text).toContain(`from "typebox/compile"`)
    expect(text).toStartWith("// Generated by packages/integrations/pi/build.ts from source.ts;")
    await removeTemporary(root)
  })
})
