import { describe, expect, test } from "bun:test"
import { join } from "node:path"

const root = join(import.meta.dir, "..")

/**
 * The problems `bun lint` reports for `code` read from standard input as if it were the file at
 * `path`, so the overrides of `.oxlintrc.json` that match `path` apply, as `unix` lines, with the
 * exit code.
 */
const lint = (
  path: string,
  code: string,
): { readonly exitCode: number | null; readonly lines: string } => {
  const result = Bun.spawnSync(
    [
      process.execPath,
      "lint",
      "--no-script",
      "--stdin",
      "--stdin-filename",
      path,
      "--format",
      "unix",
    ],
    { cwd: root, stdin: Buffer.from(code) },
  )
  return { exitCode: result.exitCode, lines: result.stdout.toString() + result.stderr.toString() }
}

describe("bun lint with the repository config", () => {
  test("runs the type-aware rules", () => {
    const { exitCode, lines } = lint(
      "scripts/probe.ts",
      "const run = (): Promise<number> => Promise.resolve(1)\nrun()\n",
    )
    expect(exitCode).toBe(1)
    expect(lines).toContain("typescript(no-floating-promises)")
  })

  test("requires JSDoc on an export through eslint-plugin-jsdoc", () => {
    const { exitCode, lines } = lint("scripts/probe.ts", "export const one = (): number => 1\n")
    expect(exitCode).toBe(1)
    expect(lines).toContain(
      "scripts/probe.ts:1:8: Missing JSDoc comment. [Error/jsdoc-js(require-jsdoc)]",
    )
    expect(
      lint("scripts/probe.ts", "/** One. */\nexport const one = (): number => 1\n").exitCode,
    ).toBe(0)
  })

  test("refuses try/catch, Promise statics, async and new Promise in the runtime only", () => {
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
    const { exitCode, lines } = lint("packages/runtime/src/probe.ts", code)
    expect(exitCode).toBe(1)
    expect(lines).toContain(
      ":2:34: Model failures with Effect and tagged errors instead of try/catch.",
    )
    expect(lines).toContain(":4:41: Compose effects with Effect instead of Promise statics.")
    expect(lines).toContain("oxc(no-async-await)")
    expect(lines).toContain("promise(avoid-new)")
    expect(lint("packages/core/src/probe.ts", code).exitCode).toBe(0)
  })

  test("refuses any, namespaces and a TypeScript comment directive without a reason", () => {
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
    const { exitCode, lines } = lint("scripts/probe.ts", code)
    expect(exitCode).toBe(1)
    expect(lines).toContain("typescript(no-explicit-any)")
    expect(lines).toContain("typescript(no-namespace)")
    expect(lines).toContain('Use "@ts-expect-error" instead of @ts-ignore')
    expect(lines).toContain("Include a description after the @ts-expect-error directive")
  })

  test("lets a @ts-expect-error that gives its reason stand", () => {
    const code = [
      "// @ts-expect-error the value is a string on purpose, to prove the check refuses it",
      "/** A. */",
      "export const a: number = 'x'",
      "",
    ].join("\n")
    expect(lint("scripts/probe.ts", code).exitCode).toBe(0)
  })

  test("lets node:test register its suites without an await", () => {
    const code =
      'import { describe, test } from "node:test"\n\ndescribe("x", () => test("y", () => {}))\n'
    expect(lint("packages/core/tests/probe.node.test.ts", code).exitCode).toBe(0)
    expect(lint("packages/core/src/probe.ts", code).lines).toContain("no-floating-promises")
  })
})
