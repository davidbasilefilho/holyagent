import { expect, test } from "bun:test"
import { statSync } from "node:fs"
import { join } from "node:path"

import { $ } from "bun"

const ROOT = join(import.meta.dir, "..")

/**
 * What named the launch guard that refused a subagent launch on the root's own model: the hook, its
 * code, the Pi gate, the record of the root's model and the exception line.
 */
const REMOVED = [
  "model-guard",
  "refuseSameModelLaunch",
  "recordSessionModel",
  "PostModelSwitch",
  "Same model because",
  "launch on it states why",
]

/** Files that hold no text to search: generated lockfiles, timings and binary assets. */
const SKIPPED = /(?:^|\/)(?:bun\.lock|test-timings\.json)$|\.(?:png|jpe?g|gif|ico|woff2?|zip|tgz)$/

/**
 * Whether a listed path is a file now: git lists a deleted file until it is staged, and a link to a
 * folder.
 */
const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile()
  } catch {
    return false
  }
}

test("no source, document or generated file refers to the removed same-model launch guard", async () => {
  // Tracked and untracked files that git does not ignore: sources, docs and the committed output.
  const listed = (await $`git ls-files -z --cached --others --exclude-standard`.cwd(ROOT).text())
    .split("\0")
    .filter(
      (path) =>
        path !== "" &&
        // The tests that assert the guard is gone name it, so they are the one place that may.
        !path.endsWith(".test.ts") &&
        !SKIPPED.test(path) &&
        isFile(join(ROOT, path)),
    )
  expect(listed.length).toBeGreaterThan(500)
  const found: Array<string> = []
  for (const path of listed) {
    const text = await Bun.file(join(ROOT, path)).text()
    for (const name of REMOVED) if (text.includes(name)) found.push(`${path}: ${name}`)
  }
  expect(found).toEqual([])
})

test("the plugin and the Pi package ship no hook, gate or command for it", async () => {
  const hooks = JSON.parse(
    await Bun.file(
      join(ROOT, "packages/integrations/claude/dist/holyagent/hooks/hooks.json"),
    ).text(),
  ) as { hooks: Record<string, unknown> }
  expect(JSON.stringify(hooks)).not.toContain("model-guard")
  expect(Object.keys(hooks.hooks)).not.toContain("PostModelSwitch")
  const gate = await import("../packages/integrations/pi/src/profile-gate.ts")
  expect(Object.keys(gate)).not.toContain("refuseSameModelLaunch")
})
