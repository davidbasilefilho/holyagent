import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

import {
  bunUses,
  checkedModules,
  NODE_ENTRIES,
  nodeModules,
  RUNTIME_LAYER,
} from "./node-runtime.ts"

const repoRoot = resolve(import.meta.dir, "..")

/** Writes `files` below a new folder, runs `body` on it, then removes it. */
const withFixture = async (
  files: Readonly<Record<string, string>>,
  body: (root: string) => Promise<void>,
): Promise<void> => {
  const root = await mkdtemp(join(tmpdir(), "node-runtime-"))
  try {
    for (const [path, text] of Object.entries(files)) {
      await mkdir(dirname(join(root, path)), { recursive: true })
      await writeFile(join(root, path), text)
    }
    await body(root)
  } finally {
    await rm(root, { recursive: true, force: true })
  }
}

describe("a fixture", () => {
  test("names the file, line and column of each use of Bun in code Node imports, and nothing else", async () => {
    await withFixture(
      {
        "entry.ts":
          'import { read } from "./uses.ts"\nimport note from "./note.txt" with { type: "text" }\nexport const run = () => [read(), note]\n',
        "note.txt": "Bun.file(here) is only text\n",
        "uses.ts": [
          'import { $ } from "bun"',
          "// Bun.write in a comment is not a use",
          'const words = "Bun.file in a string is not one either"',
          "type Child = Bun.Subprocess",
          "export const read = () => Bun.file(words).text()",
          'export const ffi = () => import("bun:ffi")',
          "export const here = import.meta.dir",
          "export const own = globalThis.Bun",
          "export const fine = import.meta.dirname",
          "export type { Child }",
          "export { $ }",
          "",
        ].join("\n"),
        "unused.ts": "export const never = Bun.file('x')\n",
      },
      async (root) => {
        const modules = await nodeModules(root, ["entry.ts"])
        expect(modules).toEqual(["entry.ts", "uses.ts"])
        const uses = await bunUses(root, modules)
        expect(uses.map((use) => use.split(": ")[0])).toEqual([
          "uses.ts:1:1",
          "uses.ts:5:27",
          "uses.ts:6:26",
          "uses.ts:7:21",
          "uses.ts:8:20",
        ])
        expect(uses[3]).toContain("import.meta.dir is Bun's only")
        expect(uses.every((use) => use.includes(RUNTIME_LAYER))).toBe(true)
      },
    )
  })
})

describe("this repository", () => {
  test("the Node entries include the extension, the launchers and the bundles they start", async () => {
    const modules = await nodeModules(repoRoot)
    for (const entry of NODE_ENTRIES) expect(modules).toContain(entry)
    expect(modules).toContain(`${RUNTIME_LAYER}index.ts`)
    expect(modules.some((path) => path.endsWith(".txt") || path.includes("node_modules"))).toBe(
      false,
    )
  })

  test("code that must run on Node reaches Bun only through the runtime layer", async () => {
    expect(await bunUses(repoRoot, await checkedModules(repoRoot))).toEqual([])
  })
})
