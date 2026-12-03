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
    { path: guides.claude, questions: "As needed for scope" },
  ])
  expect(choices).toContain("if the user has not already chosen one")
  expect(choices).toContain("ask one question per reply")
  expect(choices).toContain("Keep existing settings unless the user authorizes a change")
  expect(choices).toContain("never bare `holyagent setup`")
})

test("the managed guide forbids questions and local setup, and uses the exported ZIP as evidence", async () => {
  const cloud = await read(guides.cloud)
  const exporter = section(
    await read("docs/agent-cli-output.md"),
    "Prepare a plugin for managed Codex Cloud",
  )
  expect(cloud).toContain("Ask **zero questions**, even if native questions are available")
  expect(cloud).toContain("Do not run local Codex, Pi or Claude setup")
  expect(cloud).not.toMatch(/\bholyagent setup\b|\?/)
  for (const stage of [
    "Export",
    "Workspace availability",
    "Native selection and loading",
    "Runtime support",
  ])
    expect(cloud).toContain(`**${stage}.**`)
  expect(cloud).toContain("report native loading as unverified")
  expect(cloud).toContain("Do not promise a per-task refresh")
  expect(exporter).toContain("`skills/<name>/SKILL.md` entries in the exported ZIP")
  expect(exporter).not.toMatch(/\b(?:two|three|both) (?:loaded |bundled )?skills\b/)
})

test("each outside route only previews its explicit setup target", async () => {
  for (const [guide, target] of [
    [guides.pi, "pi"],
    [guides.codex, "codex"],
    [guides.claude, "claude"],
  ] as const) {
    const commands = (await read(guide)).match(/^ *holyagent setup .+$/gm)
    expect(commands).toHaveLength(1)
    expect(commands?.[0]?.trimStart().split(" ")[2]).toBe(target)
    expect(commands?.[0]).toContain("--non-interactive --dry-run")
  }
})

test("Claude Code is a maintained route with separate local and cloud plugin discovery", async () => {
  const guide = await read(guides.claude)
  const local = section(guide, "Local installation")
  const hosted = section(guide, "Claude Code in the cloud")
  expect(guide).toContain("HolyAgent maintains official support")
  expect(local).toContain("claude plugin marketplace add davidbasilefilho/holyagent")
  expect(local).toContain("claude plugin install holyagent@holyagent --scope user")
  expect(local).toContain("claude plugin update holyagent@holyagent --scope user")
  expect(local).toContain("claude --agent holyagent:holyagent")
  expect(local).toContain("does not install the Claude Code plugin or prove that it loaded")
  expect(hosted).toContain("claude.ai/customize/plugins")
  expect(hosted).toContain("does not carry over")
  expect(hosted).not.toContain("claude plugin install")
  expect(section(guide, "Verify the integration")).toContain("not native startup or execution")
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
