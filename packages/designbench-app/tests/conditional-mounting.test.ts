import { describe, expect, test } from "bun:test"

import { parseSync } from "@babel/core"
import { Glob } from "bun"

// The site keeps a pane that comes and goes mounted and hides it, with React's <Activity> or a
// class, so its state, focus and scroll survive and its exit can animate. This test fails on the
// patterns that unmount instead: `cond && <X />`, `cond ? <X /> : null` (either way round), and a
// component that returns null to hide itself. A real exception carries a comment on its line or
// the line above: `mount-exception: <why this one must unmount>`. The benchmark's own rounds and
// starters are outside `src/`, so they are not checked.

/** The marker that excuses one site, with its reason after the colon. */
const MARKER = /mount-exception:\s*\S/

/** A node of Babel's tree, as far as this walk needs it. */
interface Node {
  readonly type: string
  readonly loc?: { readonly start: { readonly line: number } }
  readonly [key: string]: unknown
}

/** A comment Babel kept, with its line. */
interface Comment {
  readonly value: string
  readonly loc: {
    readonly start: { readonly line: number }
    readonly end: { readonly line: number }
  }
}

const isNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { type?: unknown }).type === "string"

const isJsx = (node: unknown): boolean =>
  isNode(node) &&
  (node.type === "JSXElement" ||
    node.type === "JSXFragment" ||
    (node.type === "ParenthesizedExpression" && isJsx(node.expression)))

const isNothing = (node: unknown): boolean =>
  isNode(node) &&
  (node.type === "NullLiteral" ||
    (node.type === "Identifier" && node.name === "undefined") ||
    (node.type === "BooleanLiteral" && node.value === false))

/** The name a function is known by: its own, or the variable it is assigned to. */
const nameOf = (node: Node, parent: Node | undefined): string | undefined => {
  const id = node.id
  if (isNode(id) && typeof id.name === "string") return id.name
  if (
    parent?.type === "VariableDeclarator" &&
    isNode(parent.id) &&
    typeof parent.id.name === "string"
  )
    return parent.id.name
  return undefined
}

const FUNCTIONS = new Set(["FunctionDeclaration", "FunctionExpression", "ArrowFunctionExpression"])

/** Each line of a source where a pane is mounted conditionally, with the pattern found. */
const conditionalMounts = (code: string, file = "source.tsx"): Array<string> => {
  const ast = parseSync(code, {
    filename: file,
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
  }) as Node & { readonly comments?: ReadonlyArray<Comment> }
  const excused = new Set<number>()
  for (const comment of ast.comments ?? []) {
    if (MARKER.test(comment.value)) {
      excused.add(comment.loc.end.line)
      excused.add(comment.loc.end.line + 1)
    }
  }
  const found: Array<string> = []
  const report = (node: Node, pattern: string) => {
    const line = node.loc?.start.line ?? 0
    if (!excused.has(line)) found.push(`${file}:${line} ${pattern}`)
  }

  const walk = (node: Node, parent: Node | undefined, component: boolean) => {
    let inComponent = component
    if (FUNCTIONS.has(node.type)) {
      const name = nameOf(node, parent)
      inComponent = name !== undefined && /^[A-Z]/.test(name)
    }
    if (node.type === "LogicalExpression" && node.operator === "&&" && isJsx(node.right))
      report(node, "`condition && <Element />` unmounts the element; use <Activity> or a class")
    if (
      node.type === "ConditionalExpression" &&
      ((isJsx(node.consequent) && isNothing(node.alternate)) ||
        (isNothing(node.consequent) && isJsx(node.alternate)))
    )
      report(
        node,
        "`condition ? <Element /> : null` unmounts the element; use <Activity> or a class",
      )
    if (node.type === "ReturnStatement" && inComponent && isNothing(node.argument))
      report(
        node,
        "a component returns null to hide itself; let its parent hide it with <Activity>",
      )
    for (const [key, value] of Object.entries(node)) {
      if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue
      if (Array.isArray(value)) {
        for (const child of value) if (isNode(child)) walk(child, node, inComponent)
      } else if (isNode(value)) walk(value, node, inComponent)
    }
  }
  walk(ast, undefined, false)
  return found
}

const SRC = new URL("../src/", import.meta.url).pathname

const sources = [...new Glob("**/*.tsx").scanSync({ cwd: SRC })].toSorted()

describe("conditional mounting in the site", () => {
  test("finds the site's components", () => {
    expect(sources.length).toBeGreaterThan(10)
  })

  test("flags `&&` with an element, a ternary with null either way round, and `return null`", () => {
    expect(conditionalMounts("const a = <div>{open && <Pane />}</div>")).toHaveLength(1)
    expect(conditionalMounts("const a = <div>{open && (<Pane />)}</div>")).toHaveLength(1)
    expect(conditionalMounts("const a = <div>{open ? <Pane /> : null}</div>")).toHaveLength(1)
    expect(conditionalMounts("const a = <div>{open ? null : <Pane />}</div>")).toHaveLength(1)
    expect(conditionalMounts("const a = <div>{open ? <></> : undefined}</div>")).toHaveLength(1)
    expect(
      conditionalMounts("function Pane({ open }) { if (!open) return null; return <div /> }"),
    ).toHaveLength(1)
    expect(
      conditionalMounts("const Pane = ({ open }) => { if (!open) return null; return <div /> }"),
    ).toHaveLength(1)
  })

  test("leaves alone what keeps the pane mounted or picks between two elements", () => {
    expect(
      conditionalMounts(
        'const a = <Activity mode={open ? "visible" : "hidden"}><Pane /></Activity>',
      ),
    ).toEqual([])
    expect(conditionalMounts("const a = <div>{open ? <A /> : <B />}</div>")).toEqual([])
    expect(conditionalMounts("const a = open && ready")).toEqual([])
    expect(
      conditionalMounts(
        "const find = (rows) => { if (rows.length === 0) return null; return rows[0] }",
      ),
    ).toEqual([])
  })

  test("accepts an exception only with the marker and a reason", () => {
    expect(
      conditionalMounts(
        "const a = <div>{\n  // mount-exception: the frame must reload for each run\n  open && <Pane />}</div>",
      ),
    ).toEqual([])
    expect(
      conditionalMounts("const a = <div>{\n  // mount-exception:\n  open && <Pane />}</div>"),
    ).toHaveLength(1)
  })

  test("no file of the site mounts a pane conditionally", async () => {
    const found = (
      await Promise.all(
        sources.map(async (file) =>
          conditionalMounts(await Bun.file(`${SRC}${file}`).text(), file),
        ),
      )
    ).flat()
    expect(found).toEqual([])
  })
})
