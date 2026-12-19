import { describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

import {
  bunUses,
  checkedModules,
  NODE_ENTRIES,
  nodeFloorUses,
  nodeModules,
  RUNTIME_LAYER,
  withoutComments,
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

describe("a use of Bun that is not on one plain line", () => {
  test("is found: require of a bun module, import.meta indexed, destructured, read across lines or as env, and the global through an alias", async () => {
    await withFixture(
      {
        "entry.ts": [
          'const a = require("bun")', // 1
          "const b = require('bun:ffi')", // 2
          'export const c = import.meta["dir"]', // 3
          "export const { path } = import.meta", // 4
          "export const d = import.meta.env", // 5
          "export const e = import.meta", // 6
          "  .main", // 7
          "export const f = (globalThis as { Bun?: unknown }).Bun", // 8
          'export const g = globalThis["Bun"]', // 9
          "export const sum = (n: number) =>", // 10
          "  n", // 11
          "  * import.meta.dir.length", // 12
          "export { a, b }",
          "",
        ].join("\n"),
      },
      async (root) => {
        const uses = await bunUses(root, ["entry.ts"])
        const lines = uses.map((use) => Number(use.split(":")[1]))
        // The linter names the line of line 9 (the string index) too, and nothing is reported twice.
        expect(lines).toEqual([1, 2, 3, 4, 5, 6, 8, 9, 12])
        expect(uses.find((use) => use.startsWith("entry.ts:7:"))).toBeUndefined()
        expect(uses.find((use) => use.startsWith("entry.ts:6:"))).toContain("import.meta.main")
        expect(uses.find((use) => use.startsWith("entry.ts:1:"))).toContain(
          "require of a bun module",
        )
      },
    )
  })

  test("is not found in a comment, whatever the line starts with, and a quote in a string starts none", async () => {
    await withFixture(
      {
        "entry.ts": [
          "/**",
          " * import.meta.dir and require('bun') in a JSDoc comment",
          " */",
          "// import.meta.main in a line comment",
          "/* import.meta.env",
          "   in a block comment */",
          'export const url = "https://example.test/import.meta.fine" // import.meta.dir',
          "export const fine = import.meta.dirname",
          "",
        ].join("\n"),
      },
      async (root) => {
        expect(await bunUses(root, ["entry.ts"])).toEqual([])
      },
    )
  })

  test("a comment is blanked with its line breaks kept, and a string with a // in it is left", () => {
    const text = 'a // x\nb /* y\nz */ c "d // e"\n'
    expect(withoutComments(text)).toBe('a     \nb     \n     c "d // e"\n')
  })
})

describe("the ES2026 library Node lacks", () => {
  test("is found with its file, line and column, and not in a comment or a lookalike name", async () => {
    await withFixture(
      {
        "uses.ts": [
          "export const sum = Math.sumPrecise([0.1, 0.2])",
          "export const isError = (cause: unknown) => Error.isError(cause)",
          "export const hex = new Uint8Array([1]).toHex()",
          'export const bytes = Uint8Array.fromBase64("AQ==")',
          "export const seen = new Map<string, number>().getOrInsertComputed(",
          '  "a",',
          "  () => 1,",
          ")",
          "export const both = Iterator.concat([1], [2])",
          "// new Map().getOrInsert(1, 2) in a comment is not a use",
          "export const toHexString = (n: number) => n.toString(16)",
          "",
        ].join("\n"),
      },
      async (root) => {
        const uses = await nodeFloorUses(root, ["uses.ts"])
        expect(uses.map((use) => use.slice(0, use.indexOf(": ")))).toEqual([
          "uses.ts:1:20",
          "uses.ts:2:44",
          "uses.ts:3:39",
          "uses.ts:4:22",
          "uses.ts:5:46",
          "uses.ts:9:21",
        ])
        expect(uses[0]).toBe(
          "uses.ts:1:20: Math.sumPrecise is not on Node 22.13, which runs this code when Bun is missing",
        )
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

  test("code that must run on Node, the runtime layer included, uses no ES2026 API that Node lacks", async () => {
    expect(await nodeFloorUses(repoRoot, await nodeModules(repoRoot))).toEqual([])
  })
})
