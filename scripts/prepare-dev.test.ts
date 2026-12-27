import { afterEach, describe, expect, test } from "bun:test"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { prepareDev } from "./prepare-dev.ts"
import { isLegacyHook } from "./prepare.ts"

const roots: string[] = []

const makeRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "prepare-dev-"))
  roots.push(root)
  return root
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })))
})

describe("the prepare script", () => {
  test("succeeds with a note and runs nothing when the dev toolchain is absent", async () => {
    expect(await prepareDev(await makeRoot())).toBe(0)
  })
})

test("recognizes only the corresponding old Lefthook launcher", () => {
  const legacy = [
    "#!/bin/sh",
    'if [ "$LEFTHOOK_VERBOSE" = "1" ]; then',
    "  set -x",
    "fi",
    'call_lefthook run "pre-commit" "$@"',
  ].join("\n")
  expect(isLegacyHook(legacy, "pre-commit")).toBe(true)
  expect(isLegacyHook(legacy, "commit-msg")).toBe(false)
  expect(isLegacyHook('#!/bin/sh\nexec mise x -- hk run pre-commit "$@"', "pre-commit")).toBe(false)
})
