import { expect, test } from "bun:test"

import { taskkillCommand } from "../src/state/process.ts"

test("taskkill is the system folder's executable by absolute path, started from that folder", () => {
  expect(taskkillCommand(4242, { SystemRoot: "D:\\Windows" })).toEqual({
    program: "D:\\Windows\\System32\\taskkill.exe",
    args: ["/pid", "4242", "/T", "/F"],
    cwd: "D:\\Windows",
  })
  expect(taskkillCommand(7, { SYSTEMROOT: "E:\\WinNT" }).program).toBe(
    "E:\\WinNT\\System32\\taskkill.exe",
  )
  const fallback = taskkillCommand(7, {})
  expect(fallback.program).toBe("C:\\Windows\\System32\\taskkill.exe")
  expect(fallback.cwd).toBe("C:\\Windows")
})

test("the command never names a bare program, whatever the working directory holds", () => {
  const { program } = taskkillCommand(1, { SystemRoot: "C:\\Windows" })
  expect(program).toMatch(/^[A-Za-z]:\\/)
})
