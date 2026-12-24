import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"

import { makeContext } from "@holyagent/core"
import { Effect } from "effect"

import {
  CREATE_STATE_MODE_NOTICE,
  remoteStateNotice,
  RESUMED_WITHOUT_INTENT_NOTICE,
  SESSION_STATE_MODE_NOTICE,
} from "../src/hooks/state-mode-notice.ts"
import { executeNative } from "../src/native/catalog.ts"
import { cleanup, fakeGitHub, GIT_ENV, initRepo, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

// Each case runs a handful of git processes and the CLI in-process, slow on a Windows runner.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup)

/** A repository with one commit and no state, whose state mode no layer has chosen. */
const project = async () => {
  const dir = await initRepo()
  await seed(dir, { "a.txt": "a\n" })
  return dir
}

/** What the SessionStart hook adds to the context of a main thread that is not the root. */
const started = async (cwd: string, source = "startup") => {
  const result = await vcs(
    cwd,
    ["hook", "session-start"],
    fakeGitHub().layer,
    { hook_event_name: "SessionStart", source, cwd },
    { HOLYAGENT_TELEMETRY: "off" },
  )
  expect({ code: result.code, stderr: result.stderr }).toEqual({ code: 0, stderr: "" })
  return result.stdout === ""
    ? ""
    : (JSON.parse(result.stdout) as { hookSpecificOutput: { additionalContext: string } })
        .hookSpecificOutput.additionalContext
}

const create = async (cwd: string, objective: string) =>
  toon(await vcs(cwd, ["intent", "create"], fakeGitHub().layer, { objective }))

/** The result of the native `intent create` tool, which a host without the session-start line calls. */
const nativeCreate = async (cwd: string, objective: string) => {
  const context = await Effect.runPromise(
    makeContext({
      cwd,
      env: { HOME: cwd, ...GIT_ENV, HOLYAGENT_TELEMETRY: "off" },
      host: "pi",
      authorize: () => true,
      deferRouting: true,
    }),
  )
  return (await Effect.runPromise(executeNative(context, "intent create", { objective }))) as {
    readonly objective: string
    readonly notice?: string
  }
}

describe("the state-mode line while the project's mode is unset", () => {
  test("the lines are one line each and name the skill that makes the choice", () => {
    for (const line of [SESSION_STATE_MODE_NOTICE, CREATE_STATE_MODE_NOTICE]) {
      expect(line).not.toContain("\n")
      expect(line).toContain("state-mode skill")
      expect(line.length).toBeLessThan(230)
    }
    expect(SESSION_STATE_MODE_NOTICE).toContain("holyagent:state-mode")
    expect(SESSION_STATE_MODE_NOTICE).toContain("`intent create`")
  })

  test("the session line asks for the Intent before the steps that need one, and exempts a question", () => {
    expect(SESSION_STATE_MODE_NOTICE).toContain("first commit, push, pull request or deploy")
    expect(SESSION_STATE_MODE_NOTICE).toContain("a question or a read needs neither")
  })

  test("the lines say the mode is unset and add no reassurance about where state is kept meanwhile", () => {
    for (const line of [SESSION_STATE_MODE_NOTICE, CREATE_STATE_MODE_NOTICE]) {
      expect(line).toContain("state mode is unset")
      expect(line).not.toMatch(/local|stays|stored/i)
    }
  })

  test("session start carries the line while the mode is unset and the project holds no Intent", async () => {
    const dir = await project()
    const context = await started(dir)
    expect(context).toContain(SESSION_STATE_MODE_NOTICE)
    expect(context.split(SESSION_STATE_MODE_NOTICE)).toHaveLength(2)
  })

  test("session start leaves the line out once a mode is chosen, in any layer", async () => {
    const dir = await project()
    expect(
      toon(await vcs(dir, ["state", "mode", "local", "--scope", "clone"], fakeGitHub().layer)).mode,
    ).toBe("local")
    expect(await started(dir)).not.toContain(SESSION_STATE_MODE_NOTICE)
  })

  test("session start leaves the line out once the project holds an Intent, mode unset or not", async () => {
    const dir = await project()
    await create(dir, "Ship it")
    expect(toon(await vcs(dir, ["state", "mode"], fakeGitHub().layer)).configured).toBe(false)
    expect(await started(dir)).not.toContain(SESSION_STATE_MODE_NOTICE)
  })

  test("session start leaves the line out when the project's only Intents are closed", async () => {
    const dir = await project()
    await create(dir, "Ship it")
    toon(await vcs(dir, ["intent", "close", "--reason=done"], fakeGitHub().layer))
    expect(await started(dir)).not.toContain(SESSION_STATE_MODE_NOTICE)
  })

  test("session start says nothing outside a git repository, where the mode cannot be read", async () => {
    const dir = await project()
    await sh(dir, ["rm", "-rf", ".git"])
    expect(await started(dir)).not.toContain(SESSION_STATE_MODE_NOTICE)
  })

  test("the result of the first intent create carries the line while the mode is unset", async () => {
    const dir = await project()
    const first = await create(dir, "Ship it")
    expect(first.notice).toBe(CREATE_STATE_MODE_NOTICE)
    expect(first.objective).toBe("Ship it")
  })

  test("a later intent create carries no line, since the project already holds an Intent", async () => {
    const dir = await project()
    await create(dir, "First")
    expect(await create(dir, "Second")).not.toHaveProperty("notice")
  })

  test("intent create carries no line once a mode is chosen", async () => {
    const dir = await project()
    await vcs(dir, ["state", "mode", "local", "--scope", "clone"], fakeGitHub().layer)
    const first = await create(dir, "Ship it")
    expect(first).not.toHaveProperty("notice")
    expect(first.objective).toBe("Ship it")
  })

  test("the native intent create carries the same line for a host without the session-start line", async () => {
    const dir = await project()
    const first = await nativeCreate(dir, "Ship it")
    expect(first.notice).toBe(CREATE_STATE_MODE_NOTICE)
    expect(first.objective).toBe("Ship it")
    expect(await nativeCreate(dir, "Second")).not.toHaveProperty("notice")
  })

  test("the native intent create carries no line once a mode is chosen", async () => {
    const dir = await project()
    await vcs(dir, ["state", "mode", "local", "--scope", "clone"], fakeGitHub().layer)
    const first = await nativeCreate(dir, "Ship it")
    expect(first).not.toHaveProperty("notice")
    expect(first.objective).toBe("Ship it")
  })
})

describe("the state branch an earlier session pushed to origin", () => {
  const BRANCH = "holyagent/state"
  /** The clone as it is after a fetch that saw the state branch on origin. */
  const fetched = async () => {
    const dir = await project()
    await sh(dir, ["git", "update-ref", `refs/remotes/origin/${BRANCH}`, "HEAD"])
    return dir
  }

  test("session start names it and the mode that brings its Intents in", async () => {
    const context = await started(await fetched())
    expect(context).toContain(SESSION_STATE_MODE_NOTICE)
    expect(context).toContain(remoteStateNotice(BRANCH))
    expect(context).toContain("In a repository the user controls")
  })

  test("session start leaves it out in local mode, and when the clone knows none", async () => {
    const local = await fetched()
    await sh(local, ["git", "config", "holyagent.stateMode", "local"])
    expect(await started(local)).not.toContain(BRANCH)
    expect(await started(await project())).not.toContain(BRANCH)
  })
})

describe("a session that goes on with no Intent in use", () => {
  test.each(["resume", "compact"])("is asked for one after a %s", async (source) => {
    const dir = await project()
    await sh(dir, ["git", "config", "holyagent.stateMode", "local"])
    expect(await started(dir, source)).toContain(RESUMED_WITHOUT_INTENT_NOTICE)
    await create(dir, "Ship it")
    expect(await started(dir, source)).not.toContain(RESUMED_WITHOUT_INTENT_NOTICE)
    toon(await vcs(dir, ["intent", "close", "--reason=done"], fakeGitHub().layer))
    expect(await started(dir, source)).toContain(RESUMED_WITHOUT_INTENT_NOTICE)
  })

  test("is not asked at a start, or outside a git repository", async () => {
    const dir = await project()
    expect(await started(dir)).not.toContain(RESUMED_WITHOUT_INTENT_NOTICE)
    await sh(dir, ["rm", "-rf", ".git"])
    expect(await started(dir, "compact")).not.toContain(RESUMED_WITHOUT_INTENT_NOTICE)
  })
})
