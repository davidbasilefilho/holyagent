import { expect, test } from "bun:test"
import { join, resolve } from "node:path"

import { framed, hashOf, LEDGER, longest, wordsOf, WRITTEN } from "./written.ts"

const repo = resolve(import.meta.dir, "..")

test("every text agents read is what the clean-room writer wrote, within its length", async () => {
  const ledger = (await Bun.file(join(repo, LEDGER)).json()) as Record<string, string>
  const files = (
    await Promise.all(WRITTEN.map((each) => Array.fromAsync(new Bun.Glob(each).scan(repo))))
  ).flat()
  const wrong: Array<string> = []
  for (const file of files.toSorted()) {
    const text = await Bun.file(join(repo, file)).text()
    if (ledger[file] !== hashOf(text))
      wrong.push(`${file}: changed by hand; change its brief and run \`mise run write:clean\``)
    if (wordsOf(text).length > longest(file)) wrong.push(`${file}: over ${longest(file)} words`)
  }
  expect(wrong).toEqual([])
  expect(Object.keys(ledger)).toEqual(files.toSorted())
})

test("a changed word shows, and marks and line breaks do not", () => {
  const text = "# Title\n\nOne <!-- holyagent-only -->sentence<!-- /holyagent-only --> here."
  expect(hashOf(`---\nname: a\n---\n\n${text.replaceAll(" here", "\nhere")}`)).toBe(hashOf(text))
  expect(hashOf(text.replace("One", "No"))).not.toBe(hashOf(text))
  const before = "---\nname: a\n---\n\n<!-- holyagent-only -->\n\nold\n<!-- /holyagent-only -->\n"
  expect(framed(before, "new")).toBe(before.replace("old", "new"))
})
