import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()
const install = await read("INSTALL.md")
const guides = {
  cloud: "docs/install/codex-cloud.md",
  pi: "docs/install/t3-pi.md",
  codex: "docs/install/codex-native.md",
  agy: "docs/install/antigravity.md",
  claude: "docs/install/claude-code.md",
} as const
const section = (markdown: string, heading: string) =>
  markdown.split(`\n## ${heading}\n`)[1]?.split("\n## ")[0] ?? ""
const agentCliDoc = "docs/guide/agent-cli-output.md"
const codexReadme = "packages/integrations/codex/README.md"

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

test("the guides give the commands that install and update HolyAgent", async () => {
  const claude = await read(guides.claude)
  expect(claude).toContain("claude plugin marketplace add davidbasilefilho/holyagent")
  expect(claude).toContain("claude plugin install holyagent@holyagent --scope user")
  expect(claude).toContain("claude plugin update holyagent@holyagent --scope user")
  expect(await read(guides.cloud)).toContain(
    "HOLYAGENT_CLOUD_VERSION=latest node --input-type=module",
  )
})

const anchor = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")

test("installation links point to existing files and headings", async () => {
  const cli = await read(agentCliDoc)
  const sources = [
    ["INSTALL.md", install],
    ["README.md", section(await read("README.md"), "📦 How do I install it?")],
    [
      agentCliDoc,
      ["Managed Codex Cloud setup", "Export a local skills archive"]
        .map((heading) => section(cli, heading))
        .join("\n"),
    ],
    [codexReadme, section(await read(codexReadme), "Managed Codex Cloud")],
    ["docs/maintain/owned-skills.md", await read("docs/maintain/owned-skills.md")],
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
