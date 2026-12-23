import { afterAll, afterEach, expect, setDefaultTimeout, test } from "bun:test"
import { basename, join } from "node:path"

import { cleanup, identify, initRepo, preparedRepos, put, seed, sh } from "./vcs-fixtures.ts"

// Tests that run git processes: process creation on Windows is slow enough on the CI runner to pass
// Bun's 5 second default, and a slow test there is not a hung one. Linux and macOS keep the default.
if (process.platform === "win32") setDefaultTimeout(60_000)
afterAll(() => setDefaultTimeout(30_000))

afterEach(cleanup)

// A fixture repository names github.com as its origin so that `vcs pr` finds an owner and a
// repository, and any command that fetches the state branch then reaches for the network. Through
// a sandbox proxy that fetch took 1 to 57 seconds (the state fetch is cut off at 8), far past the
// 5 second test timeout, so a different test timed out in each full run.
test("the hermetic git environment refuses a fetch over the network, so no test waits for it", async () => {
  const dir = await initRepo()
  await sh(dir, ["git", "remote", "add", "origin", "https://github.com/octo/project.git"])

  const refused = await sh(dir, ["git", "ls-remote", "origin"]).then(
    () => "",
    (error: { stderr?: { toString: () => string } }) => String(error.stderr?.toString()),
  )

  expect(refused).toContain("not allowed")
})

const identity = { name: "Fixture", email: "fixture@example.com" }
const fixtures = preparedRepos(async (template) => {
  await sh(template, ["git", "init", "-q", "-b", "main", "."])
  await identify(template, identity)
  await seed(template, { "a.txt": "a\n" })
  await sh(template, ["git", "worktree", "add", "-q", "-b", "state", ".git/state"])
  return { template: basename(template) }
})
afterAll(fixtures.dispose)

test("copied fixtures have independent objects, index, configuration, working files and inner worktree", async () => {
  const { dir: first, template } = await fixtures.create()
  const { dir: sibling } = await fixtures.create()
  const original = (await sh(sibling, ["git", "rev-parse", "HEAD"])).trim()
  expect(await sh(first, ["git", "status", "--porcelain"])).toBe("")
  expect(await sh(sibling, ["git", "status", "--porcelain"])).toBe("")
  expect(await sh(first, ["git", "branch", "--show-current"])).toBe("main\n")
  expect(await sh(first, ["git", "config", "--local", "user.email"])).toBe(identity.email + "\n")

  await sh(first, ["git", "config", "--local", "user.email", "different@example.com"])
  const unique = await seed(first, { "a.txt": "changed\n" })
  await put(first, { "b.txt": "staged only in the first fixture\n" })
  await sh(first, ["git", "add", "b.txt"])

  // A copy whose worktree still named the template's would write there, for every later copy to get.
  expect(await sh(first, ["git", "worktree", "list"])).not.toContain(template)
  const inner = join(first, ".git", "state")
  await sh(inner, ["git", "commit", "-q", "--allow-empty", "-m", "in the copy"])
  expect(await sh(first, ["git", "log", "-1", "--format=%s", "state"])).toBe("in the copy\n")

  const { dir: later } = await fixtures.create()
  for (const isolated of [sibling, later]) {
    expect(await sh(isolated, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(isolated, ["git", "rev-parse", "HEAD"])).toBe(original + "\n")
    expect(await sh(isolated, ["git", "rev-parse", "state"])).toBe(original + "\n")
    expect(await sh(isolated, ["git", "config", "--local", "user.email"])).toBe(
      identity.email + "\n",
    )
    expect(await sh(isolated, ["git", "show", "HEAD:a.txt"])).toBe("a\n")
    expect(await sh(isolated, ["git", "cat-file", "-t", unique]).catch(() => "absent")).toBe(
      "absent",
    )
  }
})
