import { expect, test } from "bun:test"

import { pluginFindings } from "./plugin-report.ts"

const report = (warnings: ReadonlyArray<object>, errors: ReadonlyArray<object> = []) =>
  JSON.stringify({
    success: false,
    manifest: { file: "plugin.json", type: "plugin", errors: [], warnings, notes: [] },
    contents: [{ file: "hooks.json", type: "hooks", errors, warnings: [] }],
  })
const NO_VERSION = "No version specified. Consider adding a version following semver"

test("a plugin with no version is sound, and any other error or warning is not", () => {
  const missing = [
    { path: "version", message: NO_VERSION, code: null },
    { path: "plugins[0] plugin.json → version", message: NO_VERSION, code: null },
  ]
  expect(pluginFindings(report(missing))).toEqual([])
  expect(
    pluginFindings(
      report(
        [...missing, { path: "version", message: "Not semver" }, { path: "x", message: "Unknown" }],
        [{ path: "hooks", message: "Invalid" }],
      ),
    ),
  ).toEqual([
    "plugin.json: version: Not semver",
    "plugin.json: x: Unknown",
    "hooks.json: hooks: Invalid",
  ])
  // An output that is not the report is a failure, never a pass.
  expect(() => pluginFindings("Validation passed")).toThrow()
})
