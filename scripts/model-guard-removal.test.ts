import { expect, test } from "bun:test"
import { statSync } from "node:fs"
import { join } from "node:path"

import { $ } from "bun"
import { Schema } from "effect"

const ROOT = join(import.meta.dir, "..")

/** The files of the launch guard that refused a subagent launch on the root's own model. */
const REMOVED_FILES = [
  "packages/runtime/src/cli/model-guard.ts",
  "packages/runtime/tests/model-guard.test.ts",
]

/** The two lines of the guard's exception: the refusal's reason and the way to pass a justification. */
const EXCEPTION_TEXT = ["Same model because", "launch on it states why"]

/** Files that hold no text to search: generated lockfiles, timings and binary assets. */
const SKIPPED =
  /(?:^|\/)(?:bun\.lock|test-timings(?:-windows)?\.json)$|\.(?:png|jpe?g|gif|ico|woff2?|zip|tgz)$/

/** The hook registry of the plugin: the events and the hook groups each one runs. */
const HooksFile = Schema.Struct({
  hooks: Schema.Record(
    Schema.String,
    Schema.Array(
      Schema.Struct({
        matcher: Schema.optionalKey(Schema.String),
        hooks: Schema.Array(Schema.Unknown),
      }),
    ),
  ),
})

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

test("the files of the launch guard are gone", () => {
  for (const path of REMOVED_FILES)
    expect({ path, present: isFile(join(ROOT, path)) }).toEqual({ path, present: false })
})

test("the plugin registers no hook for the guard, and the Pi package exports no gate for it", async () => {
  const registry = Schema.decodeUnknownSync(HooksFile)(
    JSON.parse(
      await Bun.file(
        join(ROOT, "packages/integrations/claude/dist/holyagent/hooks/hooks.json"),
      ).text(),
    ),
    { onExcessProperty: "error" },
  )
  const commands = JSON.stringify(registry.hooks)
  expect(commands).not.toContain("model-guard")
  expect(Object.keys(registry.hooks)).not.toContain("PostModelSwitch")
  const gate = await import("../packages/integrations/pi/src/profile-gate.ts")
  expect(Object.keys(gate)).not.toContain("refuseSameModelLaunch")
})

test("no source, document or generated file carries the guard's exception text", async () => {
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
    for (const phrase of EXCEPTION_TEXT) if (text.includes(phrase)) found.push(`${path}: ${phrase}`)
  }
  expect(found).toEqual([])
})
