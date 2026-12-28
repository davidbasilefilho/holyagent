import { describe, expect, spyOn, test } from "bun:test"

import { Effect } from "effect"

import { spawnProcess } from "../src/platform/index.ts"
import { killGroup, taskkillCommand } from "../src/state/process.ts"

/** Runs `body` with `process.kill` recorded and answered by `answer` instead of sent. */
const recording = async (body: () => Promise<void>, answer: () => true = () => true) => {
  const calls: Array<[number, string | number | undefined]> = []
  const spy = spyOn(process, "kill").mockImplementation((pid, signal) => {
    calls.push([pid, signal])
    return answer()
  })
  try {
    await body()
  } finally {
    spy.mockRestore()
  }
  return calls
}

const recordedChild = (pid: number | undefined) => {
  const killed: Array<string | number | undefined> = []
  return { pid, killed, kill: (signal?: string | number) => void killed.push(signal) }
}

describe("killGroup", () => {
  test("signals nothing on POSIX for a child that did not start or has no pid of its own", async () => {
    const children = [undefined, 0, 1, -1].map(recordedChild)
    const calls = await recording(async () => {
      for (const child of children) await Effect.runPromise(killGroup(child, "linux"))
    })
    expect(calls).toEqual([])
    expect(children.flatMap(({ killed }) => killed)).toEqual([])
  })

  test("kills the child alone on Windows when its pid is not one to kill a tree of", async () => {
    const children = [undefined, 0, 1].map(recordedChild)
    for (const child of children) await Effect.runPromise(killGroup(child, "win32"))
    expect(children.map(({ killed }) => killed)).toEqual([["SIGKILL"], ["SIGKILL"], ["SIGKILL"]])
  })

  test("kills the child alone when no group has its pid", async () => {
    const child = recordedChild(4242)
    const calls = await recording(
      () => Effect.runPromise(killGroup(child, "linux")),
      () => {
        throw Object.assign(new Error("kill ESRCH"), { code: "ESRCH" })
      },
    )
    expect(calls).toEqual([[-4242, "SIGKILL"]])
    expect(child.killed).toEqual(["SIGKILL"])
  })

  test("ends a running child, whether or not it leads a group", async () => {
    for (const detached of [true, false]) {
      const child = spawnProcess({
        cmd: [process.execPath, "-e", "setInterval(() => {}, 1000)"],
        stdin: "ignore",
        stdout: "ignore",
        stderr: "ignore",
        detached,
      })
      await Effect.runPromise(killGroup(child))
      expect(await child.exited).not.toBe(0)
    }
  })
})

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
  // A folder that is not an absolute path is not the system's.
  for (const SystemRoot of ["", "Windows", ".\\Windows", "\\Windows"])
    expect(taskkillCommand(7, { SystemRoot }).program).toBe("C:\\Windows\\System32\\taskkill.exe")
})
