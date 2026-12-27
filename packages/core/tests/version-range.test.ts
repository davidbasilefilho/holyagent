import { expect, test } from "bun:test"

import { commandSpecifier, inRange, npmSourceInRange } from "../src/config/version-range.ts"
import { listsAtPin } from "../src/setup/pi-check.ts"

test("a zeroed caret is written as the shorter range every tool reads as the same interval", () => {
  for (const [range, specifier] of [
    ["^2.0.0", "2"],
    ["^0.12.0", "0.12"],
    ["^0.0.5", "0.0.5"],
    // Any other range would lose what it says.
    ["^1.2.3", "^1.2.3"],
    ["^0.6.2", "^0.6.2"],
    [">=1.0.0", ">=1.0.0"],
    ["latest", "latest"],
  ] as const)
    expect(commandSpecifier(range)).toBe(specifier)
})

test("a version is in a range up to the next breaking one", () => {
  for (const [version, range, inside] of [
    ["2.17.3", "^2.0.0", true],
    ["0.6.14", "^0.6.0", true],
    ["0.0.5", "^0.0.5", true],
    ["0.6.14", "0.6", true],
    ["3.0.0", "^2.0.0", false],
    ["1.99.0", "^2.0.0", false],
    ["0.7.0", "^0.6.0", false],
    ["0.0.6", "^0.0.5", false],
    ["3.0.0", "2", false],
    // Not a plain release, or not a range of this repository's shapes.
    ["0.6.14-rc.1", "^0.6.0", false],
    ["0.6.14", ">=0.6.0", false],
  ] as const)
    expect({ version, range, inside: inRange(version, range) }).toEqual({ version, range, inside })
})

test("an npm source is in range only for that package at a version inside it", () => {
  const name = "@tintinweb/pi-subagents"
  for (const [source, inside] of [
    [`npm:${name}@0.26`, true],
    [`npm:${name}@^0.26.0`, true],
    [`npm:${name}@0.26.9`, true],
    [`npm:${name}@0.27.0`, false],
    [`npm:${name}@latest`, false],
    [`npm:${name}`, false],
    ["npm:@tintinweb/pi-subagents-extra@0.26.1", false],
    ["git:github.com/tintinweb/pi-subagents@0.26.1", false],
  ] as const)
    expect({ source, inside: npmSourceInRange(source, name, "^0.26.0") }).toEqual({
      source,
      inside,
    })
})

test("the package Pi lists is at its pin whatever the spelling, and not at another version or package", () => {
  const name = "npm:@tintinweb/pi-subagents"
  for (const [listed, at] of [
    [`${name}@0.26`, true],
    [`${name}@^0.26.0`, true],
    [`${name}@0.26.3`, true],
    [`${name}@0.27.0`, false],
    [name, false],
    ["npm:@tintinweb/other@0.26.3", false],
  ] as const)
    expect({ listed, at: listsAtPin(["npm:other@1.0.0", listed], `${name}@0.26`) }).toEqual({
      listed,
      at,
    })
  expect(listsAtPin(["npm:pi-web-kit"], "npm:pi-web-kit")).toBe(false)
})
