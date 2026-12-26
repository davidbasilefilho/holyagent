import { describe, expect, test } from "bun:test"
import { readFileSync, statSync } from "node:fs"
import { mkdtemp } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

import { Config, defaultConfig } from "@holyagent/core/config/schema.ts"
import { toPosix } from "@holyagent/core/domain/paths.ts"
import { type Route, ROUTES } from "@holyagent/core/domain/route.ts"
import { $ } from "bun"
import { Effect, Schema } from "effect"

import { PI_HOST_PACKAGES } from "../../../../scripts/dependency-pins.ts"
import { PI_ROOT_PLACEHOLDER } from "../../../runtime/src/hooks/pi-context.ts"
import { PROCESS_TIMEOUT_MS } from "../../../runtime/tests/fixtures.ts"
import { build } from "../build.ts"
import packageJson from "../package.json" with { type: "json" }
import { agentTools } from "../src/agents.ts"
import { runtimeArgs } from "../src/extension.ts"
import { EXTRA_PI_FAMILIES, familyAgents } from "../src/families.ts"
import { DIST_DIRECTORY, REPOSITORY } from "../src/files.ts"
import {
  bundleExtension,
  DESCRIPTION,
  generate,
  GENERATED_PATHS,
  HOST_MODULES,
} from "../src/generate.ts"
import { HEADLESS_SCREEN_NOTE } from "../src/screen.ts"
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

  test("the commit hook stages exactly the generated paths", () => {
    const step = read("hk.pkl").split('["generated"]')[1]?.split('["versions"]')[0] ?? ""
    expect(step).toContain('"git", "add", "-A", "--"')
    const paths = [...step.matchAll(/"(packages\/integrations\/pi\/[^"]+)"/g)].map(
      (match) => match[1],
    )
    expect(paths).toEqual([...GENERATED_PATHS])
  })
})

describe("the package manifest", () => {
  const manifest = JSON.parse(
    generated.find((file) => file.path === `${DIST_DIRECTORY}/package.json`)?.content ?? "{}",
  ) as Record<string, unknown>

  test("is a Pi package named and versioned from the workspace package", () => {
    expect(manifest).toMatchObject({
      name: "holyagent",
      version: packageJson.version,
      description: DESCRIPTION,
      keywords: ["pi-package"],
      license: "Apache-2.0",
      bin: {
        holyagent: "./scripts/holyagent-public-bin.js",
        "holyagent-cli": "./scripts/holyagent-cli-bin.js",
      },
    })
    expect(packageJson.version).toBe(readJson("package.json")["version"] as string)
  })

  test("declares the host modules as peers with the range * and bundles none", () => {
    expect(manifest["peerDependencies"]).toEqual(
      Object.fromEntries(PI_HOST_PACKAGES.map((name) => [name, "*"])),
    )
    expect(HOST_MODULES.toSorted()).toEqual([...PI_HOST_PACKAGES].toSorted())
  })

  test("installs the public setup renderer and its Solid peer with the package", () => {
    const rootDependencies = readJson("package.json")["devDependencies"] as Record<string, string>
    expect(manifest["dependencies"]).toEqual({
      "@opentui/core": rootDependencies["@opentui/core"],
      "@opentui/solid": rootDependencies["@opentui/solid"],
      "solid-js": rootDependencies["solid-js"],
    })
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

/**
 * True when the file of the repository can be run: its execute bit where the file system keeps one,
 * and on Windows, which keeps none, the mode the repository commits for it, which is what a
 * checkout on POSIX gives it.
 */
const isExecutable = async (path: string, platform: string = process.platform) =>
  platform === "win32"
    ? (await $`git ls-files -s -- ${path}`.cwd(REPOSITORY).quiet().text()).startsWith("100755 ")
    : (statSync(path).mode & 0o111) !== 0

describe("the runtime scripts", () => {
  const scriptsOf = (path: string) =>
    generated.find((file) => file.path === `${DIST_DIRECTORY}/${path}`)

  test("the package ships the wrapper, its empty Bun config and the runtime bundle", async () => {
    for (const path of [
      "scripts/holyagent",
      "scripts/empty-bunfig.toml",
      "scripts/holyagent.js",
      "scripts/holyagent-public.js",
      "scripts/holyagent-cli.js",
      "scripts/holyagent-public-bin.js",
      "scripts/holyagent-cli-bin.js",
      "scripts/launcher.js",
    ])
      expect({ path, shipped: scriptsOf(path) !== undefined }).toEqual({ path, shipped: true })
    for (const command of ["holyagent", "holyagent-cli"]) {
      const name = command === "holyagent" ? "holyagent-public" : command
      expect(scriptsOf(`scripts/${name}-bin.js`)?.executable).toBe(true)
      expect((readJson("package.json")["bin"] as Record<string, string>)[command]).toBe(
        `./packages/integrations/pi/dist/scripts/${name}-bin.js`,
      )
    }
    expect(scriptsOf("scripts/holyagent")?.executable).toBe(true)
    const wrapper = join(REPOSITORY, DIST_DIRECTORY, "scripts/holyagent")
    expect(await isExecutable(wrapper)).toBe(true)
    // The committed mode, which Windows reads in place of the execute bit it lacks.
    expect(await isExecutable(wrapper, "win32")).toBe(true)
  })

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

  // The extension starts Bun on the bundle; the wrapper is what the model runs through its shell.
  const packageRoot = join(REPOSITORY, DIST_DIRECTORY)
  const launchers: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    ["Bun on holyagent.js, as the extension starts it", ["bun", ...runtimeArgs(packageRoot)]],
    // `/` only: the shell reads a script path without one as a bare name, as it is on Windows.
    ["the sh wrapper", ["sh", toPosix(join(packageRoot, "scripts/holyagent"))]],
  ]

  test.each(launchers)(
    "the bundle answers config and otherwise is the CLI: %s",
    async (_name, launcher) => {
      const root = await mkdtemp(join(tmpdir(), "holyagent-pi-bundle-run-"))
      const call = async (...args: Array<string>) => {
        const child = Bun.spawn([...launcher, ...args], {
          cwd: root,
          env: { ...process.env, HOLYAGENT_HOME: join(root, "home") },
          stdout: "pipe",
          stderr: "pipe",
        })
        return {
          stdout: await new Response(child.stdout).text(),
          stderr: await new Response(child.stderr).text(),
          code: await child.exited,
        }
      }
      expect((await call("--version")).stdout.trim()).toBe(packageJson.version)
      const config = await call("config", join(root, ".holyagent"))
      expect(config.code).toBe(0)
      expect(JSON.parse(config.stdout)).toMatchObject({ pi: { enable: true } })
      expect((await call("status")).stdout).toBe("intents: []\n")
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

  test("carry the package's frontmatter: name, a replace prompt, a tools allowlist, and no model or thinking", () => {
    for (const file of files) {
      const { frontmatter } = parsed(file)
      const name = file.path.split("/").at(-1)?.replace(/\.md$/, "")
      expect(Object.keys(frontmatter).toSorted()).toEqual([
        "description",
        "name",
        "prompt_mode",
        "tools",
      ])
      expect(frontmatter["name"]).toBe(name)
      expect(frontmatter["prompt_mode"]).toBe("replace")
    }
  })

  test("a screen specialist has its role's prompt and tools, plus the computer-use, browse and T3 preview tools; the others have none of the browse and preview-only tools", () => {
    const body = (name: string) =>
      parsed(files.find((entry) => entry.path.endsWith(`/${name}.md`)) ?? { content: "" }).body
    const toolsOf = (name: string) =>
      String(
        parsed(files.find((entry) => entry.path.endsWith(`/${name}.md`)) ?? { content: "" })
          .frontmatter["tools"],
      ).split(", ")
    for (const route of ROUTES) {
      const own = toolsOf(route.agent)
      const screen = toolsOf(`${route.agent}-screen`)
      expect(body(`${route.agent}-screen`), route.agent).toBe(body(route.agent))
      expect(screen, route.agent).toEqual([...agentTools(config, route, true)])
      for (const tool of own) expect(screen, route.agent).toContain(tool)
      for (const tool of ["mcp__browse__*", "mcp__t3*code__preview_*"])
        expect(screen, route.agent).toContain(tool)
      // The role's own file never has browse, and only the visual roles have T3's tools or computer use.
      expect(own, route.agent).not.toContain("mcp__browse__*")
      if (!route.capabilities.includes("VisualInspection")) {
        expect(
          own.some((tool) => tool.startsWith("mcp__holyagent_cua_driver__")),
          route.agent,
        ).toBe(false)
        expect(
          screen.some((tool) => tool.startsWith("mcp__holyagent_cua_driver__")),
          route.agent,
        ).toBe(false)
        expect(
          own.some((tool) => tool.startsWith("mcp__t3")),
          route.agent,
        ).toBe(false)
      }
    }
  })

  test("a headless screen specialist lists the headless browser's tools and no computer-use or browse tool, and its prompt says it has no desktop", () => {
    const file = (name: string) =>
      parsed(files.find((entry) => entry.path.endsWith(`/${name}.md`)) ?? { content: "" })
    for (const route of ROUTES) {
      const headless = file(`${route.agent}-headless-screen`)
      const tools = String(headless.frontmatter["tools"]).split(", ")
      expect(tools, route.agent).toEqual([...agentTools(config, route, true, "headless")])
      for (const tool of [
        "mcp__browser_use__browser_exec",
        "mcp__browser_use__browser_screenshot",
        "mcp__t3*code__preview_*",
      ])
        expect(tools, route.agent).toContain(tool)
      // Not even a visual role, whose own file has them: the machine has no desktop to drive.
      for (const tool of ["mcp__holyagent_cua_driver__get_window_state", "mcp__browse__*"])
        expect(tools, route.agent).not.toContain(tool)
      expect(
        tools.some((tool) => /browse__|computer/.test(tool)),
        route.agent,
      ).toBe(false)
      // browser_login opens a browser for a person to approve, so no file grants it or the pattern.
      expect(tools, route.agent).not.toContain("mcp__browser_use__browser_login")
      expect(tools, route.agent).not.toContain("mcp__browser_use__*")
      // The normal screen file has browse and computer use and never the browser-use server.
      const normal = String(file(`${route.agent}-screen`).frontmatter["tools"]).split(", ")
      expect(normal.some((tool) => tool.startsWith("mcp__browser_use__"))).toBe(false)
      expect(normal, route.agent).toContain("mcp__browse__*")
      // The prompt is the role's, then the note that this machine has a headless browser and no desktop.
      expect(headless.body, route.agent).toStartWith(file(route.agent).body)
      expect(headless.body.trimEnd(), route.agent).toEndWith(HEADLESS_SCREEN_NOTE)
      expect(file(`${route.agent}-screen`).body, route.agent).toBe(file(route.agent).body)
    }
  })

  test("the roles differ in tools as the config decides", () => {
    const tools = (agent: string) =>
      agentTools(config, ROUTES.find((route) => route.agent === agent) as Route)
    expect(tools("explorer-map")).toEqual([
      "read",
      "grep",
      "find",
      "ls",
      "ext:pi-fff/multi_grep",
      "ext:pi-fff/ffgrep",
      "ext:pi-fff/fffind",
      "ext:pi-fff/fff-multi-grep",
      "ext:builtin:codemode",
    ])
    expect(tools("worker-implementation")).toContain("write")
    // A shell is `bash` and Windows' `powershell` together, in the agent files of every role.
    for (const agent of ["worker-implementation", "worker-operations", "reviewer-code"]) {
      expect(tools(agent)).toContain("bash")
      expect(tools(agent)).toContain("powershell")
    }
    expect(tools("explorer-map")).not.toContain("powershell")
    expect(tools("reviewer-audit")).not.toContain("powershell")
    expect(tools("reviewer-code")).not.toContain("write")
    expect(tools("librarian-research")).toContain("ext:pi-provider-kimi-code/moonshot_search")
    expect(tools("reviewer-visual").some((tool) => tool.startsWith("mcp__t3"))).toBe(true)
    expect(tools("reviewer-visual")).toContain("mcp__holyagent_cua_driver__get_window_state")
    for (const route of ROUTES)
      for (const root of ["todo", "ask_user_question"])
        expect(tools(route.agent)).not.toContain(root)
  })

  test("follow the config: no web tools with web off, no T3 tools with mcp off, the web kit as a fallback", () => {
    const librarian = ROUTES.find((route) => route.agent === "librarian-research") as Route
    const visual = ROUTES.find((route) => route.agent === "reviewer-visual") as Route
    const withFeatures = (features: Partial<typeof config.pi.features>) => ({
      ...config,
      pi: { ...config.pi, features: { ...config.pi.features, ...features } },
    })
    expect(agentTools(withFeatures({ web: false }), librarian).join()).not.toContain("web")
    expect(agentTools(withFeatures({ web: "pi-web-kit" }), librarian)).toContain(
      "ext:pi-web-kit/web_search",
    )
    expect(agentTools(withFeatures({ mcp: false }), visual).join()).not.toContain("mcp__")
    expect(agentTools(withFeatures({ computerUse: false }), visual).join()).not.toContain(
      "computer",
    )
  })

  test("every web-using specialist lists the web tools of every provider, so a Codex session has pi-web-kit's", async () => {
    const codex = await Effect.runPromise(
      Schema.decodeUnknownEffect(Config)({ pi: { provider: "openai-codex" } }),
    )
    const web = [
      "ext:pi-provider-kimi-code/moonshot_search",
      "ext:pi-provider-kimi-code/moonshot_fetch",
      "ext:pi-web-kit/web_search",
      "ext:pi-web-kit/web_fetch",
    ]
    const searchers = ["librarian-lookup", "librarian-research"]
    for (const route of ROUTES) {
      const searches = searchers.includes(route.agent)
      // Under either provider's config and in every family's file, the tools line is the same.
      for (const from of [config, codex])
        expect(
          agentTools(from, route).filter((tool) => web.includes(tool)),
          route.agent,
        ).toEqual(searches ? web : [])
      for (const folder of ["agents", ...EXTRA_PI_FAMILIES.map(familyAgents)]) {
        const file = generated.find(
          (entry) => entry.path === `${DIST_DIRECTORY}/${folder}/${route.agent}.md`,
        )
        const tools = String(parsed(file ?? { content: "" }).frontmatter["tools"]).split(", ")
        expect(
          tools.filter((tool) => web.includes(tool)),
          `${folder}/${route.agent}`,
        ).toEqual(searches ? web : [])
      }
    }
  })

  test("leave ${HOLYAGENT_PI_ROOT} for the extension to fill when the child starts, never a path", () => {
    for (const file of files) {
      expect(file.content).toContain(PI_ROOT_PLACEHOLDER)
      expect(file.content).not.toContain(REPOSITORY)
    }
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

  test("drops Bun's module comments for a repository path that contains a space", async () => {
    const root = await mkdtemp(join(tmpdir(), "holyagent-pi-"))
    const folder = join(root, "my repo", "src")
    await Bun.write(join(folder, "dep.ts"), "export const dep = 1\n")
    await Bun.write(
      join(folder, "entry.ts"),
      'import { dep } from "./dep.ts"\nexport default () => dep\n',
    )
    const text = await bundleExtension(join(folder, "entry.ts"), "source.ts")
    expect(text.split("\n").filter((line) => /^\/\/ .*\.ts$/.test(line))).toEqual([])
    expect(text).toContain("dep = 1")
    await removeTemporary(root)
  })
})
