import { afterAll, afterEach, describe, expect, setDefaultTimeout, test } from "bun:test"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { cleanup, fakeGitHub, initRepo, scratch, seed, sh, toon, vcs } from "./vcs-fixtures.ts"

// Tests that run git processes: see state-mode.test.ts for why Windows gets a longer limit.
// Git-heavy tests run close to the 5 second default on the macOS runner too; slow is not hung.
setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

afterEach(cleanup)

const OWNER = { name: "Octo", email: "42+octo@users.noreply.github.com" }
const STATE = "holyagent/state"

const holy = (dir: string, argv: ReadonlyArray<string>, stdin?: unknown) =>
  vcs(dir, argv, fakeGitHub().layer, stdin)

const createIntent = async (dir: string, objective = "Ship the parser") =>
  String(toon(await holy(dir, ["intent", "create"], { objective })).id)

const stateFolder = (dir: string) => readdir(join(dir, ".holyagent")).catch(() => [])

/** A bare remote and a clone of it with a seed commit pushed to `main`. */
const cloneWithRemote = async () => {
  const remote = await scratch("holyagent-origin-")
  await sh(remote, ["git", "init", "--bare", "-q", "-b", "main", "."])
  const dir = await scratch("holyagent-clone-")
  await sh(dir, ["git", "clone", "-q", remote, "."])
  await sh(dir, ["git", "config", "user.name", OWNER.name])
  await sh(dir, ["git", "config", "user.email", OWNER.email])
  await seed(dir, { "a.txt": "a\n" })
  await sh(dir, ["git", "push", "-q", "origin", "main"])
  return { remote, dir }
}

describe("the state branch is made only with the user's consent", () => {
  test("a clone with no mode set keeps state local and never makes or pushes the state branch", async () => {
    const { remote, dir } = await cloneWithRemote()

    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: false,
    })
    const intent = await createIntent(dir)
    const listed = toon(await holy(dir, ["intent", "list"])) as { intents: Array<{ id: string }> }

    expect(listed.intents.map((row) => row.id)).toEqual([intent])
    expect(await stateFolder(dir)).toContain("intents")
    expect(await sh(dir, ["git", "branch", "--all", "--list", `*${STATE}`])).toBe("")
    expect(
      await sh(dir, ["git", "worktree", "list"]).then((text) => text.trim().split("\n")),
    ).toHaveLength(1)
    expect(await sh(remote, ["git", "branch", "--list", STATE])).toBe("")
    expect((await sh(dir, ["git", "status", "--porcelain"])).trim()).toBe("")
  })

  test("a clone with no mode set ignores a state branch it already has: nothing is discovered", async () => {
    const dir = await initRepo(OWNER)
    await seed(dir, { "a.txt": "a\n" })
    await sh(dir, ["git", "branch", STATE, "main"])

    expect(toon(await holy(dir, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: false,
      source: "unset",
    })
    await createIntent(dir)

    expect(await stateFolder(dir)).toContain("intents")
    expect((await sh(dir, ["git", "worktree", "list"])).trim().split("\n")).toHaveLength(1)
    expect((await sh(dir, ["git", "rev-parse", STATE])).trim()).toBe(
      (await sh(dir, ["git", "rev-parse", "main"])).trim(),
    )
  })

  test("a clone with no mode set does not fetch the state branch the remote has", async () => {
    const first = await cloneWithRemote()
    await sh(first.dir, ["git", "config", "holyagent.stateMode", "branch"])
    await createIntent(first.dir, "Ship the parser")
    await sh(first.dir, ["git", "push", "-q", "origin", STATE])

    const second = await scratch("holyagent-clone-")
    await sh(second, ["git", "clone", "-q", first.remote, "."])
    await sh(second, ["git", "config", "user.name", OWNER.name])
    await sh(second, ["git", "config", "user.email", OWNER.email])
    await sh(second, ["git", "update-ref", "-d", `refs/remotes/origin/${STATE}`])

    const added = await createIntent(second, "Ship the printer")
    const listed = toon(await holy(second, ["intent", "list"])) as {
      intents: Array<{ id: string }>
    }

    expect(listed.intents.map((row) => row.id)).toEqual([added])
    expect(toon(await holy(second, ["state", "mode"]))).toMatchObject({
      mode: "local",
      configured: false,
    })
    expect(await sh(second, ["git", "branch", "--all", "--list", `*${STATE}`])).toBe("")
  })

  test("an explicit opt-in makes the state branch and moves the records already kept locally", async () => {
    const dir = await initRepo(OWNER)
    await seed(dir, { "a.txt": "a\n" })
    const intent = await createIntent(dir)
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")

    expect(toon(await holy(dir, ["state", "mode", "branch", "--scope", "clone"]))).toMatchObject({
      mode: "branch",
      configured: true,
    })
    const listed = toon(await holy(dir, ["intent", "list"])) as { intents: Array<{ id: string }> }

    expect(listed.intents.map((row) => row.id)).toEqual([intent])
    expect(await sh(dir, ["git", "branch", "--list", STATE])).not.toBe("")
    expect(await stateFolder(dir)).not.toContain("intents")
  })

  test("an explicit opt-in before the first Intent makes the state branch with it", async () => {
    const dir = await initRepo(OWNER)
    await seed(dir, { "a.txt": "a\n" })
    toon(await holy(dir, ["state", "mode", "branch", "--scope", "clone"]))
    expect(await sh(dir, ["git", "branch", "--list", STATE])).toBe("")

    await createIntent(dir)

    expect(await sh(dir, ["git", "branch", "--list", STATE])).not.toBe("")
    expect(await stateFolder(dir)).toEqual([])
  })
})
