import { afterAll, afterEach, expect, setDefaultTimeout, test } from "bun:test"

import { cleanup, initRepo, put, seed, seededRepos, sh } from "./vcs-fixtures.ts"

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
const fixtures = seededRepos(identity, { "a.txt": "a\n" })
afterAll(fixtures.dispose)

test("seeded fixtures have independent objects, index, configuration and working files", async () => {
  const first = await fixtures.create()
  const sibling = await fixtures.create()
  const original = (await sh(sibling, ["git", "rev-parse", "HEAD"])).trim()
  expect(await sh(first, ["git", "status", "--porcelain"])).toBe("")
  expect(await sh(sibling, ["git", "status", "--porcelain"])).toBe("")
  expect(await sh(first, ["git", "branch", "--show-current"])).toBe("main\n")
  expect(await sh(first, ["git", "config", "--local", "user.email"])).toBe(identity.email + "\n")

  await sh(first, ["git", "config", "--local", "user.email", "different@example.com"])
  const unique = await seed(first, { "a.txt": "changed\n" })
  await put(first, { "b.txt": "staged only in the first fixture\n" })
  await sh(first, ["git", "add", "b.txt"])

  const later = await fixtures.create()
  for (const isolated of [sibling, later]) {
    expect(await sh(isolated, ["git", "status", "--porcelain"])).toBe("")
    expect(await sh(isolated, ["git", "rev-parse", "HEAD"])).toBe(original + "\n")
    expect(await sh(isolated, ["git", "config", "--local", "user.email"])).toBe(
      identity.email + "\n",
    )
    expect(await sh(isolated, ["git", "show", "HEAD:a.txt"])).toBe("a\n")
    expect(await sh(isolated, ["git", "cat-file", "-t", unique]).catch(() => "absent")).toBe(
      "absent",
    )
  }
})
