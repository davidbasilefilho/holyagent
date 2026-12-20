import { describe, expect, test } from "bun:test"
import { join } from "node:path"

import { $ } from "bun"

const root = join(import.meta.dir, "..")

/**
 * The problems `bun lint` reports for `code` read from standard input as if it were the file at
 * `path`, so the overrides of `.oxlintrc.json` that match `path` apply, as `unix` lines (or in the
 * default format, which also prints the rule's help), with the exit code.
 */
const lint = async (
  path: string,
  code: string,
  format = "unix",
): Promise<{ readonly exitCode: number | null; readonly lines: string }> => {
  const result =
    await $`${process.execPath} lint --no-script --stdin --stdin-filename ${path} --format ${format} < ${Buffer.from(code)}`
      .cwd(root)
      .quiet()
      .nothrow()
  return { exitCode: result.exitCode, lines: result.stdout.toString() + result.stderr.toString() }
}

describe("bun lint with the repository config", () => {
  test("runs the type-aware rules", async () => {
    const { exitCode, lines } = await lint(
      "scripts/probe.ts",
      "const run = (): Promise<number> => Promise.resolve(1)\nrun()\n",
    )
    expect(exitCode).toBe(1)
    expect(lines).toContain("typescript(no-floating-promises)")
  })

  test("requires JSDoc on an export through eslint-plugin-jsdoc", async () => {
    const { exitCode, lines } = await lint(
      "scripts/probe.ts",
      "export const one = (): number => 1\n",
    )
    expect(exitCode).toBe(1)
    expect(lines).toContain(
      "scripts/probe.ts:1:8: Missing JSDoc comment. [Error/jsdoc-js(require-jsdoc)]",
    )
    const documented = await lint(
      "scripts/probe.ts",
      "/** One. */\nexport const one = (): number => 1\n",
    )
    expect(documented.exitCode).toBe(0)
  })

  test("refuses try/catch, Promise statics, async and new Promise in the runtime only", async () => {
    const code = [
      "/** A. */",
      "export const a = (): number => { try { return 1 } catch { return 2 } }",
      "/** B. */",
      "export const b = (): Promise<number> => Promise.resolve(1)",
      "/** C. */",
      "export const c = async (): Promise<void> => {}",
      "/** D. */",
      "export const d = (): Promise<number> => new Promise((resolve) => resolve(1))",
      "",
    ].join("\n")
    const { exitCode, lines } = await lint("packages/runtime/src/probe.ts", code)
    expect(exitCode).toBe(1)
    expect(lines).toContain(
      ":2:34: Model failures with Effect and tagged errors instead of try/catch.",
    )
    expect(lines).toContain(":4:41: Compose effects with Effect instead of Promise statics.")
    expect(lines).toContain("oxc(no-async-await)")
    expect(lines).toContain("promise(avoid-new)")
    expect((await lint("packages/core/src/probe.ts", code)).exitCode).toBe(0)
  })

  test("refuses any, namespaces and a TypeScript comment directive without a reason", async () => {
    const code = [
      "/** A. */",
      "export const a = (value: any): unknown => value",
      "/** B. */",
      "export namespace B {",
      "  /** One. */",
      "  export const one = 1",
      "}",
      "// @ts-ignore",
      "/** C. */",
      "export const c: number = 'x'",
      "// @ts-expect-error",
      "/** D. */",
      "export const d: number = 'x'",
      "",
    ].join("\n")
    const { exitCode, lines } = await lint("scripts/probe.ts", code)
    expect(exitCode).toBe(1)
    expect(lines).toContain("typescript(no-explicit-any)")
    expect(lines).toContain("typescript(no-namespace)")
    expect(lines).toContain('Use "@ts-expect-error" instead of @ts-ignore')
    expect(lines).toContain("Include a description after the @ts-expect-error directive")
  })

  test("lets a @ts-expect-error that gives its reason stand", async () => {
    const code = [
      "// @ts-expect-error the value is a string on purpose, to prove the check refuses it",
      "/** A. */",
      "export const a: number = 'x'",
      "",
    ].join("\n")
    expect((await lint("scripts/probe.ts", code)).exitCode).toBe(0)
  })

  test("lets node:test register its suites without an await", async () => {
    const code =
      'import { describe, test } from "node:test"\n\ndescribe("x", () => test("y", () => {}))\n'
    expect((await lint("packages/core/tests/probe.node.test.ts", code)).exitCode).toBe(0)
    expect((await lint("packages/core/src/probe.ts", code)).lines).toContain("no-floating-promises")
  })

  test("refuses a process started with child_process or Bun.spawn outside the files that must", async () => {
    const code = [
      'import { spawn } from "node:child_process"',
      'import { execFile } from "child_process"',
      "/** A. */",
      'export const a = () => Bun.spawn(["git", "status"])',
      "/** B. */",
      'export const b = () => Bun.spawnSync(["git", "status"])',
      "/** C. */",
      "export const c = () => [spawn, execFile]",
      "",
    ].join("\n")
    for (const path of [
      "packages/runtime/src/probe.ts",
      "scripts/probe.ts",
      "packages/core/tests/probe.test.ts",
    ]) {
      const { exitCode, lines } = await lint(path, code)
      expect({ path, exitCode }).toEqual({ path, exitCode: 1 })
      expect(lines).toContain(":1:1: 'node:child_process' import is restricted from being used")
      expect(lines).toContain(":2:1: 'child_process' import is restricted from being used")
      expect(lines).toContain(":4:24: 'Bun.spawn' is restricted from being used.")
      expect(lines).toContain(":6:24: 'Bun.spawnSync' is restricted from being used.")
    }
    // The help line says what to do instead.
    const report = await lint("scripts/probe.ts", code, "default")
    expect(report.lines).toContain("with spawnProcess in runtime and CLI source")
    expect(report.lines).toContain("with the Bun Shell $ in scripts and tests")
  })

  test("refuses spawn and spawnSync imported from bun, and a require of child_process", async () => {
    const code = [
      'import { spawn, $ } from "bun"',
      'import { spawnSync as run } from "bun"',
      'const a = require("node:child_process")',
      'const b = require("child_process")',
      "/** C. */",
      "export const c = () => [spawn, run, a, b, $]",
      "",
    ].join("\n")
    for (const path of ["packages/runtime/src/probe.ts", "scripts/probe.ts"]) {
      const { exitCode, lines } = await lint(path, code)
      expect({ path, exitCode }).toEqual({ path, exitCode: 1 })
      expect(lines).toContain(":1:10: 'spawn' import from 'bun' is restricted")
      expect(lines).toContain(":2:10: 'spawnSync' import from 'bun' is restricted")
      expect(lines).toContain(":3:11: 'node:child_process' module is restricted from being used")
      expect(lines).toContain(":4:11: 'child_process' module is restricted from being used")
    }
    // The Bun Shell, imported from the same module, stays free.
    expect(
      (await lint("scripts/probe.ts", 'import { $ } from "bun"\n\n/** A. */\nexport const a = $\n'))
        .exitCode,
    ).toBe(0)
  })

  test("lets the files the override lists start a process, and the Bun Shell stay free", async () => {
    const code =
      'import { spawn } from "node:child_process"\n\n/** A. */\nexport const a = () => spawn\n'
    expect((await lint("packages/core/src/platform/process.ts", code)).exitCode).toBe(0)
    const required =
      'const a = require("node:child_process")\n\n/** A. */\nexport const b = () => a\n'
    expect((await lint("packages/core/src/platform/process.ts", required)).exitCode).toBe(0)
    const named = 'import { spawn } from "bun"\n\n/** A. */\nexport const a = () => spawn\n'
    expect((await lint("packages/core/src/platform/process.ts", named)).exitCode).toBe(0)
    const shell = "/** A. */\nexport const a = () => $`git status`\n"
    expect(
      (await lint("packages/runtime/src/probe.ts", `import { $ } from "bun"\n${shell}`)).exitCode,
    ).toBe(0)
  })
})
