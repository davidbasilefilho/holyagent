import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()

test("the agent prompt names the repository, follows the channel it takes or asks for and reads INSTALL.md at the release tag", async () => {
  const prompt = (await read("README.md")).match(/```text\n([\s\S]*?)\n```/)?.[1] ?? ""
  expect(prompt).toContain("https://github.com/davidbasilefilho/holyagent")
  expect(prompt).toContain("latest, dev or an")
  expect(prompt).toContain("ask me and recommend latest")
  expect(prompt).toContain("ask nothing and use latest")
  expect(prompt).toContain("A channel is followed, not frozen")
  expect(prompt).toContain("npm view holyagent@CHANNEL version")
  expect(prompt).toContain("/blob/holyagent-VERSION/INSTALL.md")
  expect(prompt).toContain("which integrations to set up")
  expect(prompt).not.toMatch(/checkout|local|\/(?:blob|raw)\/(?:dev|main)\//i)
})

test("the agent prompt fits a code block without scrolling", async () => {
  const prompt = (await read("README.md")).match(/```text\n([\s\S]*?)\n```/)?.[1] ?? ""
  for (const line of prompt.split("\n")) expect(line.length, line).toBeLessThanOrEqual(80)
})

test("INSTALL.md follows the channel, reads its guides at the release tag and has no local-checkout route", async () => {
  const install = await read("INSTALL.md")
  const revision = install.split("## Follow one channel\n")[1]?.split("\n## ")[0]
  expect(revision).toContain("Use the repository on GitHub, never a local checkout")
  expect(revision).toContain("recommending `latest`")
  expect(revision).toContain("In managed Codex Cloud, ask nothing and use `latest`")
  expect(revision).toContain("npm view holyagent@CHANNEL version")
  expect(revision).toContain("https://registry.npmjs.org/-/package/holyagent/dist-tags")
  expect(revision).toContain("blob/holyagent-VERSION/")
  expect(revision).toContain(
    "A channel is followed, not frozen: install and configure `holyagent@CHANNEL` itself",
  )
  expect(revision).toContain("Only an exact version the person asked for is pinned")
  expect(revision).toContain("do not borrow instructions from another revision or switch channels")
  expect(install).not.toMatch(/HolyAgent checkout|local INSTALL\.md|this local file/i)
  expect(revision).not.toMatch(/\/(?:blob|raw)\/(?:dev|main)\//)
})

test("the candidate route keeps internal links and scripts on the selected commit", async () => {
  const install = await read("INSTALL.md")
  const revision = install.split("## Follow one channel\n")[1]?.split("\n## ")[0]
  const candidate = revision?.split("**Unpublished Codex Cloud candidate.**")[1] ?? ""
  expect(candidate).toContain("full reviewed commit SHA")
  expect(candidate).toContain("any candidate helper from that SHA")
  expect(candidate).toContain("not from an npm channel")
  expect(candidate).toContain("If a file or procedure is absent at the SHA, report the gap")
  expect(candidate).not.toMatch(/\/(?:blob|raw)\/(?:dev|main)\//)
  const link = candidate.match(/\]\(([^)]+)\)/)?.[1] ?? ""
  expect(link).toBe("docs/install/codex-cloud.md")
  expect(await Bun.file(new URL(link, root)).exists()).toBe(true)
})
