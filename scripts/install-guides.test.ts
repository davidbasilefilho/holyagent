import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()
const install = await read("INSTALL.md")
const guides = {
  cloud: "docs/install/codex-cloud.md",
  pi: "docs/install/t3-pi.md",
  codex: "docs/install/codex-native.md",
  claude: "docs/install/claude-code.md",
} as const
const section = (markdown: string, heading: string) =>
  markdown.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? ""

test("the installation router resolves the environment before questions and has one Cloud-only route", () => {
  const detection = section(install, "Detect the environment first")
  const choices = section(install, "Choose one route")
  const routes = [...choices.matchAll(/^\| [^|]+\| \[[^\]]+\]\(([^)]+)\)\s*\| ([^|]+)\|$/gm)].map(
    ([, path, questions]) => ({ path, questions: questions?.trim() }),
  )
  expect(detection).toContain("Before asking a question or running setup")
  expect(detection).toContain("take the Cloud route immediately")
  expect(detection).toContain("even if a native question tool is available")
  expect(detection).toContain("without asking questions or trying local setup")
  expect(routes).toEqual([
    { path: guides.cloud, questions: "None" },
    { path: guides.pi, questions: "As needed outside Cloud" },
    { path: guides.codex, questions: "As needed outside Cloud" },
    { path: guides.claude, questions: "As needed outside Cloud" },
  ])
  expect(choices).toContain("if the user has not already chosen one")
  expect(choices).toContain("ask one question per reply")
  expect(choices).toContain("Keep existing settings unless the user authorizes a change")
  expect(choices).toContain("never bare `holyagent setup`")
})

test("the managed guide keeps filesystem, private registration, and native load evidence separate", async () => {
  const cloud = await read(guides.cloud)
  const exporter = section(
    await read("docs/agent-cli-output.md"),
    "Prepare a plugin for managed Codex Cloud",
  )
  expect(cloud).toMatch(/Do not ask which harness\s+to use or run local Codex, Pi or Claude setup/)
  expect(cloud).not.toMatch(/^\s*holyagent setup\b/m)

  const snapshot = section(cloud, "Prepare the published environment")
  expect(snapshot).toContain("**Install script**")
  expect(snapshot).toContain("**Start skill**")
  expect(snapshot).toContain("diskArchive: verified-identical")
  expect(snapshot).toContain("it is not a native plugin check")

  const privateCatalog = section(cloud, "Find the private plugin through the target account")
  expect(privateCatalog).toContain("Plugins → Personal")
  expect(privateCatalog).toContain("Admin console → Plugins → Add → Upload plugin")
  expect(privateCatalog).toContain("does not prove that the Cloud launcher")

  const native = section(cloud, "Verify native use in the published task")
  expect(native).toContain("**without** adding it")
  expect(native).toContain("Sources → Use plugins")
  expect(native).toContain("Before manually opening any skill file")
  expect(native).toContain("native skill inventory or load")
  expect(native).toContain("report it as unverified")
  expect(section(cloud, "Working in the HolyAgent repository")).toContain(
    "Repository entries do not prove native loading",
  )
  expect(exporter).toContain("SHA-256 and expected")
  expect(exporter).toContain("cloudActivation: unverified")
})

test("each outside route only previews its explicit setup target", async () => {
  for (const [guide, target] of [
    [guides.pi, "pi"],
    [guides.codex, "codex"],
    [guides.claude, "claude"],
  ] as const) {
    const commands = (await read(guide)).match(/^holyagent setup .+$/gm)
    expect(commands).toHaveLength(1)
    expect(commands?.[0]?.split(" ")[2]).toBe(target)
    expect(commands?.[0]).toContain("--non-interactive --dry-run")
  }
})

test("the README leaves the Cloud details collapsed and offers two paths", async () => {
  const instructions = section(await read("README.md"), "How do I install it?")
  const prompt = instructions.match(/```text\n([^`]+)\n```/)?.[1] ?? ""
  expect(prompt).toContain("INSTALL.md")
  expect(prompt).toContain("Detect the environment first")
  expect(instructions).toContain("<details>\n<summary>Managed Codex Cloud</summary>")
  expect(instructions).not.toContain("<details open")
  expect(instructions).toContain("**Quick start**")
  expect(instructions).toContain("**Alternative / configurable setup**")
  expect(instructions).toContain(`${guides.cloud}#optional-agent-internet-access`)
})

const anchor = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")

test("installation links point to existing files and headings", async () => {
  const sources = [
    ["INSTALL.md", install],
    ["README.md", section(await read("README.md"), "How do I install it?")],
    [
      "docs/agent-cli-output.md",
      section(await read("docs/agent-cli-output.md"), "Prepare a plugin for managed Codex Cloud"),
    ],
    [
      "packages/integrations/codex/README.md",
      section(await read("packages/integrations/codex/README.md"), "Managed Codex Cloud"),
    ],
    ...(await Promise.all(
      Object.values(guides).map(async (path) => [path, await read(path)] as const),
    )),
  ] as const
  for (const [path, markdown] of sources) {
    for (const [link, href = ""] of markdown.matchAll(/\]\(([^\s)]+)\)/g)) {
      if (/^https?:/.test(href)) continue
      const destination = new URL(href, new URL(path, root))
      const hash = destination.hash.slice(1)
      destination.hash = ""
      const file = Bun.file(destination)
      const label = `${path} ${link}`
      expect(await file.exists(), label).toBe(true)
      if (hash !== "") {
        const headings = [...(await file.text()).matchAll(/^#{1,6} (.+)$/gm)].map(
          ([, title = ""]) => anchor(title),
        )
        expect(headings, label).toContain(hash)
      }
    }
  }
})
