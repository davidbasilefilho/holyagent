import { describe, expect, test } from "bun:test"
import { join } from "node:path"

/** The headings of Markdown `text`, in order, with the lines of fenced code left out. */
const headings = (text: string): ReadonlyArray<string> => {
  let fenced = false
  return text.split("\n").filter((line) => {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced
    return !fenced && /^#{1,6} /.test(line)
  })
}

describe("README.md", () => {
  test("keeps its sections in the order the maintainer set, so a reader finds the same things in the same place", async () => {
    expect(headings(await Bun.file(join(import.meta.dir, "../README.md")).text())).toEqual([
      "# HolyAgent",
      "## How do I install it?",
      "## Why HolyAgent?",
      "## Development",
      "## Special thanks",
      "## License",
    ])
  })

  test("reads a heading only outside a code fence", () => {
    expect(headings("# One\n\n```bash\n# a comment\n```\n\n## Two\n")).toEqual(["# One", "## Two"])
  })
})
