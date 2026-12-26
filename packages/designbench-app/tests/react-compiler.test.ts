import { describe, expect, test } from "bun:test"

import { transformSync } from "@babel/core"
import { Glob } from "bun"

/** What the compiler reports about one function it looked at. */
interface Event {
  readonly kind: string
  readonly fnLoc?: { readonly start: { readonly line: number } }
  readonly detail?: {
    readonly reason?: string
    readonly options?: { readonly reason?: string; readonly description?: string | null }
  }
  readonly reason?: string
}

/** Where Babel looks up the compiler plugin by name: this package. */
const HERE = new URL("..", import.meta.url).pathname

const SRC = new URL("../src/", import.meta.url).pathname

const sources = [...new Glob("**/*.{ts,tsx}").scanSync({ cwd: SRC })]
  .filter(
    (file) => file !== "routeTree.gen.ts" && !file.startsWith("server/") && !file.endsWith(".d.ts"),
  )
  .toSorted()

/** Runs the React Compiler over a file and returns what it refused to compile, with the reason. */
const refusals = async (file: string): Promise<Array<string>> => {
  const code = await Bun.file(`${SRC}${file}`).text()
  const events: Array<Event> = []
  transformSync(code, {
    filename: file,
    cwd: HERE,
    configFile: false,
    babelrc: false,
    parserOpts: { plugins: ["typescript", "jsx"] },
    plugins: [
      [
        "babel-plugin-react-compiler",
        {
          // Report every violation of the Rules of React instead of skipping the function silently.
          panicThreshold: "none",
          logger: { logEvent: (_name: string, event: Event) => events.push(event) },
        },
      ],
    ],
  })
  return events
    .filter((event) => event.kind === "CompileError" || event.kind === "PipelineError")
    .map(
      (event) =>
        `${file}:${event.fnLoc?.start.line ?? "?"} ${event.detail?.options?.reason ?? event.detail?.reason ?? event.reason ?? event.kind}`,
    )
}

describe("the React Compiler guidelines", () => {
  test("finds the components and hooks of the site", () => {
    expect(sources.filter((file) => file.endsWith(".tsx")).length).toBeGreaterThan(10)
  })

  test("every component and hook follows the Rules of React, so the compiler compiles all of them", async () => {
    const problems = (await Promise.all(sources.map(refusals))).flat()
    expect(problems).toEqual([])
  })

  test("a function that breaks a rule is reported, so this test can fail", () => {
    const events: Array<Event> = []
    transformSync(
      'import { useState } from "react"\nexport function Bad() { const [count, setCount] = useState(0); setCount(count + 1); return <p>{count}</p> }',
      {
        filename: "bad.tsx",
        cwd: HERE,
        configFile: false,
        babelrc: false,
        parserOpts: { plugins: ["typescript", "jsx"] },
        plugins: [
          [
            "babel-plugin-react-compiler",
            {
              panicThreshold: "none",
              logger: { logEvent: (_name: string, event: Event) => events.push(event) },
            },
          ],
        ],
      },
    )
    expect(events.some((event) => event.kind === "CompileError")).toBe(true)
  })
})
