import { expect, test } from "bun:test"

const root = new URL("../", import.meta.url)
const read = (path: string) => Bun.file(new URL(path, root)).text()

test.each([
  ["README.md", "```text\n", "\n```"],
  ["INSTALL.md", "## Follow one channel\n", "\n## "],
])("%s reads the guides at the release tag, never on a branch", async (path, start, end) => {
  const text = (await read(path)).split(start)[1]?.split(end)[0]
  expect(text).toContain("npm view holyagent@CHANNEL version")
  expect(text).toContain("https://github.com/davidbasilefilho/holyagent/blob/holyagent-VERSION/")
  expect(text).not.toMatch(/\/(?:blob|raw)\/(?:dev|main)\//)
})
