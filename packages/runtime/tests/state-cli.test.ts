import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { chmod, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cleanup, GIT_ENV, scratch, seed, sh } from "./vcs-fixtures.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))
afterEach(cleanup, PROCESS_TIMEOUT_MS + 5_000)

const STATE = "holyagent/state"

/** The structured agent CLI (`holyagent-cli`) in a directory. */
const agent = (cwd: string, ...argv: Array<string>) =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd,
        env: { HOME: cwd, ...GIT_ENV },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      "agent",
    ),
  )

/** A repository on main with a bare remote as origin and the given state mode. */
const repo = async (mode: string | undefined) => {
  const remote = await scratch("holyagent-origin-")
  await sh(remote, ["git", "init", "--bare", "-q", "-b", "main", "."])
  const dir = await scratch("holyagent-clone-")
  await sh(dir, ["git", "clone", "-q", remote, "."])
  if (mode !== undefined) await sh(dir, ["git", "config", "holyagent.stateMode", mode])
  await sh(dir, ["git", "config", "user.name", "Octo"])
  await sh(dir, ["git", "config", "user.email", "42+octo@users.noreply.github.com"])
  await seed(dir, { "a.txt": "a\n" })
  await sh(dir, ["git", "push", "-q", "origin", "main"])
  return { dir, remote }
}

const data = (result: { stdout: string; stderr: string; code: number }) => {
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

describe("holyagent-cli state sync", () => {
  test("is listed in the help of the state commands, with its notes", async () => {
    const dir = await scratch()

    const help = await agent(dir, "state", "--help")
    const own = await agent(dir, "state", "sync", "--help")

    for (const result of [help, own]) {
      expect(result.code).toBe(0)
      expect(result.stdout).toContain("usage: state sync")
      expect(result.stdout).toContain("never forces")
    }
    expect(help.stdout).toContain("`state sync` carries that branch to and from the remote")
  })

  test("takes no arguments", async () => {
    const dir = await scratch()

    const result = await agent(dir, "state", "sync", "origin")

    expect(result.code).toBe(2)
    expect(result.stdout + result.stderr).toContain("Usage: holyagent-cli state sync")
  })

  test("the error of any command names holyagent-cli, and a wrong id shows what one looks like", async () => {
    const { dir } = await repo("branch")

    const closed = await agent(dir, "intent", "close")
    const listed = await agent(dir, "assignment", "list", "--kind", "other")
    const accepted = await agent(dir, "assignment", "accept", "nope", "--rationale", "x")

    expect(closed.stdout).toContain("Usage: holyagent-cli intent close --reason <text>")
    expect(listed.stdout).toContain("Usage: holyagent-cli assignment list")
    expect(accepted.stdout).toContain("such as assignment-0mg8k2x1a-7f3q")
  })

  test("branch mode prints what moved as TOON", async () => {
    const { dir, remote } = await repo("branch")
    expect((await agent(dir, "intent", "create", "--objective=Ship the parser")).code).toBe(0)

    const result = data(await agent(dir, "state", "sync"))

    expect(result).toMatchObject({
      mode: "branch",
      branch: STATE,
      remote: "origin",
      pulled: 0,
      pushed: 1,
      note: "pushed 1 commit",
    })
    expect(
      (await sh(remote, ["git", "rev-parse", STATE])).trim().startsWith(String(result["head"])),
    ).toBe(true)
  })

  for (const mode of ["work", "local"])
    test(`${mode} mode says there is nothing to carry and exits 0`, async () => {
      const { dir, remote } = await repo(mode)

      const result = data(await agent(dir, "state", "sync"))

      expect(result).toMatchObject({ mode, pulled: 0, pushed: 0 })
      expect(String(result["note"])).toMatch(/^nothing to carry/)
      expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")
    })

  test("a rejected push exits 3 with a line that names the remote's reason and a hint", async () => {
    const { dir, remote } = await repo("branch")
    await agent(dir, "intent", "create", "--objective=Ship the parser")
    const hook = join(remote, "hooks", "pre-receive")
    await writeFile(hook, "#!/bin/sh\necho 'no state here' >&2\nexit 1\n")
    await chmod(hook, 0o755)

    const result = await agent(dir, "state", "sync")

    expect(result.code).toBe(3)
    expect(result.stdout).toContain("tag: StateSyncRefused")
    expect(result.stdout).toContain("rejected the push")
    expect(result.stdout).toContain("no state here")
    expect(result.stdout).toContain("hint:")
    expect(result.stdout).toContain("state sync")
    expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")
  })

  test("a clone without origin exits 3", async () => {
    const dir = await scratch("holyagent-clone-")
    await sh(dir, ["git", "init", "-q", "-b", "main", "."])
    await sh(dir, ["git", "config", "holyagent.stateMode", "branch"])
    await sh(dir, ["git", "config", "user.name", "Octo"])
    await sh(dir, ["git", "config", "user.email", "42+octo@users.noreply.github.com"])
    await seed(dir, { "a.txt": "a\n" })
    await agent(dir, "intent", "create", "--objective=Ship the parser")

    const result = await agent(dir, "state", "sync")

    expect(result.code).toBe(3)
    expect(result.stdout).toContain("no remote named origin")
  })
})
