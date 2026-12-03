import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()

test("the agent prompt selects local docs or resolves and pins a published release", async () => {
  const prompt = (await read("README.md")).match(/```text\n([\s\S]*?)\n```/)?.[1] ?? ""
  expect(prompt).toContain("use its local INSTALL.md")
  expect(prompt).toContain("npm view holyagent@latest version")
  expect(prompt).toContain("https://registry.npmjs.org/-/package/holyagent/dist-tags")
  expect(prompt).toContain("/blob/holyagent-VERSION/INSTALL.md")
  expect(prompt).toContain("docs/usage.md#install from the same tag")
  expect(prompt).toContain("Install holyagent@VERSION")
  expect(prompt).toContain("report the gap instead of switching branches or channels")
  expect(prompt).not.toMatch(/\/(?:blob|raw)\/(?:dev|main)\//)
})

test("the candidate and checkout routes keep internal links and scripts on the selected revision", async () => {
  const install = await read("INSTALL.md")
  const revision = install.split("## Keep the installation on one revision\n")[1]?.split("\n## ")[0]
  expect(revision).toContain("Resolve relative links against the file that contains them")
  expect(revision).toContain("use the selected release's documentation for that package")
  const candidate = revision?.split("**Unpublished Codex Cloud candidate.**")[1] ?? ""
  expect(candidate).toContain("full reviewed commit SHA")
  expect(candidate).toContain("any candidate helper from that SHA")
  expect(candidate).toContain("not from an npm channel")
  expect(candidate).toContain(
    "If any required file or procedure is absent at the SHA, report the gap",
  )
  expect(candidate).not.toMatch(/\/(?:blob|raw)\/(?:dev|main)\//)
  const link = candidate.match(/\]\(([^)]+)\)/)?.[1] ?? ""
  expect(link).toBe("docs/install/codex-cloud.md")
  expect(await Bun.file(new URL(link, root)).exists()).toBe(true)
})
