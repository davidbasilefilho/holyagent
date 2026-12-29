import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Option } from "effect"

import { findCommand } from "../src/setup/shell.ts"

let project: string

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "holyagent-strict-lookup-"))
})
afterEach(() => rm(project, { recursive: true, force: true }))

describe("the strict lookup of a command", () => {
  const exe = (path: string) => (_command: string, _options: { readonly PATH: string }) => path

  test("asks only about absolute entries outside the working directory", () => {
    const asked: Array<string> = []
    const which = (_command: string, options: { readonly PATH: string }) => {
      asked.push(options.PATH)
      return null
    }
    findCommand({ PATH: "/usr/bin:bin::.:/proj/bin:/opt/tool" }, "tool", {
      strict: { cwd: "/proj", platform: "linux", which },
    })
    expect(asked).toEqual(["/usr/bin:/opt/tool"])
  })

  test("refuses a result inside the working directory", () => {
    const find = (cwd: string, path: string) =>
      Option.getOrUndefined(
        findCommand({ PATH: "/opt" }, "tool", {
          strict: { cwd, platform: "linux", which: exe(path) },
        }),
      )
    expect(find("/proj", "/opt/tool")).toBe("/opt/tool")
    expect(find("/proj", "/proj/tool")).toBeUndefined()
    expect(find("/proj", "/proj/bin/tool")).toBeUndefined()
    expect(find("/proj", "/proj2/tool")).toBe("/proj2/tool")
  })
})
