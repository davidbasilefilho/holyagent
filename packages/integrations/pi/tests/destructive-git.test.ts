import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtemp, realpath } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { newId } from "@holyagent/core/domain/ids.ts"
import { linkBranch } from "@holyagent/core/domain/links.ts"
import { updateState } from "@holyagent/core/state/store.ts"
import { Effect } from "effect"

import { StdinMissing } from "../../../runtime/src/cli/errors.ts"
import { run } from "../../../runtime/src/cli/program.ts"
import { registerDestructiveGit } from "../src/destructive-git.ts"
import { removeTemporary } from "./temp-folder.ts"

type Handler = (event: unknown, ctx: unknown) => unknown

let project: string
beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-pi-destructive-")))
})
afterEach(() => removeTemporary(project))

const env = () => ({ HOME: project })

/** The `tool_call` handler on a stand-in for Pi's API, and the dialogs it opened. */
const register = (off = false) => {
  const handlers: Array<Handler> = []
  registerDestructiveGit(
    {
      on: (name: string, handler: Handler) => {
        if (name === "tool_call") handlers.push(handler)
        return () => undefined
      },
    } as unknown as ExtensionAPI,
    { env: env(), off: () => off },
  )
  const dialogs: Array<{ title: string; message: string }> = []
  return {
    count: handlers.length,
    dialogs,
    call: async (
      command: unknown,
      { tool = "bash", answer = true, hasUI = true } = {},
    ): Promise<unknown> =>
      await handlers[0]?.(
        { toolName: tool, input: { command } },
        {
          cwd: project,
          hasUI,
          ui: {
            confirm: (title: string, message: string) => {
              dialogs.push({ title, message })
              return Promise.resolve(answer)
            },
          },
        },
      ),
  }
}

const REASON =
  "Destructive Git: git reset --hard discards uncommitted changes in tracked files. Allow it only if you asked for it."

describe("destructive Git on Pi asks in the confirmation dialog", () => {
  test("registers one tool_call handler", () => {
    expect(register().count).toBe(1)
  })

  test("a confirmed destructive step runs, after the dialog showed the reason", async () => {
    const pi = register()
    expect(await pi.call("git reset --hard HEAD~1")).toBeUndefined()
    expect(pi.dialogs).toEqual([{ title: "Destructive Git", message: REASON }])
  })

  test("a powershell call asks the same way", async () => {
    const pi = register()
    expect(await pi.call("git reset --hard", { tool: "powershell", answer: false })).toEqual({
      block: true,
      reason: `${REASON} It was not confirmed, so it did not run.`,
    })
    expect(pi.dialogs).toEqual([{ title: "Destructive Git", message: REASON }])
  })

  test("a powershell call is read as PowerShell, where the backtick joins lines", async () => {
    const pi = register()
    const command = "git push `\n  --force-with-lease origin feat/x"
    expect(await pi.call(command, { tool: "powershell", answer: false })).toMatchObject({
      block: true,
    })
    expect(pi.dialogs).toHaveLength(1)
    expect(
      await pi.call("$out = git clean -fd", { tool: "powershell", answer: false }),
    ).toMatchObject({
      block: true,
    })
    expect(pi.dialogs).toHaveLength(2)
  })

  test("a step that is not confirmed does not run, and says so", async () => {
    const pi = register()
    expect(await pi.call("git reset --hard", { answer: false })).toEqual({
      block: true,
      reason: `${REASON} It was not confirmed, so it did not run.`,
    })
  })

  test("with nobody to ask, it does not run and says so", async () => {
    const pi = register()
    expect(await pi.call("git reset --hard", { hasUI: false })).toEqual({
      block: true,
      reason: `${REASON} Nobody could be asked, so it did not run.`,
    })
    expect(pi.dialogs).toEqual([])
  })

  test("ordinary Git, other commands, other tools and a switched-off session open no dialog", async () => {
    const pi = register()
    for (const command of ["git status", "git push origin feat/x", "git checkout -b x", "ls"])
      expect(await pi.call(command)).toBeUndefined()
    expect(await pi.call("git reset --hard", { tool: "read" })).toBeUndefined()
    expect(await pi.call(undefined)).toBeUndefined()
    expect(await register(true).call("git reset --hard")).toBeUndefined()
    expect(pi.dialogs).toEqual([])
  })

  test("a catch-up drop's clean-up of a recorded branch opens no dialog, and anything else does", async () => {
    const host = {
      cwd: project,
      env: env(),
      stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
    }
    const holy = async (...argv: Array<string>) => {
      const result = await Effect.runPromise(run(argv, host, "agent"))
      expect(result.code, result.stdout + result.stderr).toBe(0)
      return result.stdout
    }
    const id = /^id: (intent-[a-z0-9-]+)$/m.exec(
      await holy("intent", "create", "--objective=Ship the report"),
    )?.[1]
    if (id === undefined) throw new Error("the Intent was not created")
    const branch = await Effect.runPromise(newId("branch"))
    await Effect.runPromise(
      updateState(join(project, ".holyagent"), (snapshot) =>
        linkBranch(snapshot.project, {
          id: branch,
          intentId: id,
          branch: "feat/report",
          commit: "abc123",
          committedAt: new Date().toISOString(),
        }),
      ),
    )
    const pi = register()
    await pi.call("git branch -D feat/report", { answer: false })
    expect(pi.dialogs).toHaveLength(1)

    await holy("intent", "drop", "--user-request=catch up on the report and drop it")
    expect(await pi.call("git branch -D feat/report", { answer: false })).toBeUndefined()
    expect(pi.dialogs).toHaveLength(1)
    expect(await pi.call("git branch -D feat/other", { answer: false })).toMatchObject({
      block: true,
    })
    expect(pi.dialogs).toHaveLength(2)
  })
})
