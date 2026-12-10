import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { Option } from "effect"

import { findCommand } from "../src/setup/shell.ts"

let project: string

beforeEach(async () => {
  project = await mkdtemp(join(tmpdir(), "holyagent-strict-lookup-"))
})
afterEach(() => rm(project, { recursive: true, force: true }))

describe("the strict lookup of a command", () => {
  const exe = (path: string) => (_command: string, _options: { readonly PATH: string }) => path

  test("asks only about absolute entries outside the working directory, by the platform's rules", () => {
    const asked: Array<string> = []
    const which = (_command: string, options: { readonly PATH: string }) => {
      asked.push(options.PATH)
      return null
    }
    findCommand({ PATH: "C:\\tools;bin;;.;C:\\proj\\bin;D:\\apps" }, "tool", {
      strict: { cwd: "C:\\proj", platform: "win32", which },
    })
    findCommand({ PATH: "/usr/bin:bin::.:/proj/bin:/opt/tool" }, "tool", {
      strict: { cwd: "/proj", platform: "linux", which },
    })
    expect(asked).toEqual(["C:\\tools;D:\\apps", "/usr/bin:/opt/tool"])
  })

  test("on Windows accepts an .exe and refuses a .cmd or .bat shim, which would go through cmd.exe", () => {
    const find = (path: string) =>
      Option.getOrUndefined(
        findCommand({ PATH: "C:\\tools" }, "tool", {
          strict: { cwd: "C:\\proj", platform: "win32", which: exe(path) },
        }),
      )
    expect(find("C:\\tools\\tool.exe")).toBe("C:\\tools\\tool.exe")
    expect(find("C:\\tools\\TOOL.EXE")).toBe("C:\\tools\\TOOL.EXE")
    expect(find("C:\\tools\\tool.cmd")).toBeUndefined()
    expect(find("C:\\tools\\tool.bat")).toBeUndefined()
    expect(find("C:\\tools\\tool")).toBeUndefined()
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

  test.skipIf(process.platform !== "win32")(
    "on Windows resolves a real .exe on PATH (bun.exe stands in for tool.exe)",
    () => {
      const found = findCommand({ PATH: dirname(process.execPath) }, "bun", {
        strict: { cwd: project },
      })
      expect(Option.getOrUndefined(found)?.toLowerCase()).toEndWith(".exe")
    },
  )
})
