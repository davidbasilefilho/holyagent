import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"

import {
  absentStateNotice,
  CREATE_STATE_MODE_NOTICE,
  remoteStateNotice,
  RESUMED_WITHOUT_INTENT_NOTICE,
  SESSION_STATE_MODE_NOTICE,
} from "../src/hooks/state-mode-notice.ts"
import { cleanup, fakeGitHub, initRepo, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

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

describe("the state-mode line while the project's mode is unset", () => {
  test("session start carries the line while the mode is unset and the project holds no Intent", async () => {
    const dir = await project()
    const context = await started(dir)
    expect(context).toContain(SESSION_STATE_MODE_NOTICE)
    expect(context.split(SESSION_STATE_MODE_NOTICE)).toHaveLength(2)
  })

  test("the result of the first intent create carries the line while the mode is unset", async () => {
    const dir = await project()
    const first = await create(dir, "Ship it")
    expect(first.notice).toBe(CREATE_STATE_MODE_NOTICE)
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

  test("session start in branch mode names state sync until the clone has fetched the branch", async () => {
    const fresh = await project()
    await sh(fresh, ["git", "config", "holyagent.stateMode", "branch"])
    expect(await started(fresh)).toContain(absentStateNotice(BRANCH))
    const known = await fetched()
    await sh(known, ["git", "config", "holyagent.stateMode", "branch"])
    expect(await started(known)).not.toContain(absentStateNotice(BRANCH))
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
})
