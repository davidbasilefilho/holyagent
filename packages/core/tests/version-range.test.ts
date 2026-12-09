import { describe, expect, test } from "bun:test"

import { commandSpecifier, inRange, npmSourceInRange } from "../src/config/version-range.ts"
import { listsAtPin } from "../src/setup/pi-check.ts"

describe("commandSpecifier", () => {
  test.each([
    ["^2.0.0", "2"],
    ["^2026.0.0", "2026"],
    ["^0.6.0", "0.6"],
    ["^0.12.0", "0.12"],
    ["^0.0.5", "0.0.5"],
  ])(
    "%s is written %s, which npm, npx, bunx, mise and Pi read as the same interval",
    (range, specifier) => {
      expect(commandSpecifier(range)).toBe(specifier)
    },
  )

  test.each(["^1.2.3", "^0.6.2", "~1.0.0", ">=1.0.0", "1.2.3", "latest", ""])(
    "%s is not a zeroed caret and is left as it is",
    (range) => {
      expect(commandSpecifier(range)).toBe(range)
    },
  )

  test("no spelling holds a caret, which cmd.exe reads as its escape character", () => {
    for (const range of ["^2.0.0", "^0.6.0", "^0.0.5"])
      expect(commandSpecifier(range)).not.toContain("^")
  })
})

describe("inRange", () => {
  test.each([
    ["2.0.0", "^2.0.0"],
    ["2.17.3", "^2.0.0"],
    ["0.6.0", "^0.6.0"],
    ["0.6.14", "^0.6.0"],
    ["0.0.5", "^0.0.5"],
    ["2.17.3", "2"],
    ["0.6.14", "0.6"],
    ["0.0.5", "0.0.5"],
  ])("%s is inside %s", (version, range) => {
    expect(inRange(version, range)).toBe(true)
  })

  test.each([
    ["3.0.0", "^2.0.0"],
    ["1.99.0", "^2.0.0"],
    ["0.7.0", "^0.6.0"],
    ["0.5.9", "^0.6.0"],
    ["1.6.0", "^0.6.0"],
    ["0.0.6", "^0.0.5"],
    ["0.0.4", "^0.0.5"],
    ["0.7.0", "0.6"],
    ["3.0.0", "2"],
    ["0.0.6", "0.0.5"],
    // Not a plain release, or not a range of this repository's shapes.
    ["0.6.14-rc.1", "^0.6.0"],
    ["0.6", "^0.6.0"],
    ["^0.6.0", "^0.6.0"],
    ["0.6.14", ">=0.6.0"],
    ["0.6.14", ""],
  ])("%s is outside %s", (version, range) => {
    expect(inRange(version, range)).toBe(false)
  })
})

describe("npmSourceInRange", () => {
  const range = "^0.26.0"
  const name = "@tintinweb/pi-subagents"

  test.each([
    `npm:${name}@0.26`,
    `npm:${name}@^0.26.0`,
    `npm:${name}@0.26.0`,
    `npm:${name}@0.26.9`,
  ])("%s names the package inside its range", (source) => {
    expect(npmSourceInRange(source, name, range)).toBe(true)
  })

  test.each([
    `npm:${name}@0.27.0`,
    `npm:${name}@0.25.9`,
    `npm:${name}@0.27`,
    `npm:${name}@^0.27.0`,
    `npm:${name}@latest`,
    `npm:${name}`,
    "npm:@tintinweb/pi-subagents-extra@0.26.1",
    "npm:other@0.26.1",
    `git:github.com/tintinweb/pi-subagents@0.26.1`,
    "./local/pi-subagents",
  ])("%s does not", (source) => {
    expect(npmSourceInRange(source, name, range)).toBe(false)
  })
})

describe("listsAtPin", () => {
  const wanted = "npm:@tintinweb/pi-subagents@0.26"

  test("is true for the wanted range, its caret spelling and an exact release inside it", () => {
    for (const listed of [
      "npm:@tintinweb/pi-subagents@0.26",
      "npm:@tintinweb/pi-subagents@^0.26.0",
      "npm:@tintinweb/pi-subagents@0.26.3",
    ])
      expect(listsAtPin(["npm:other@1.0.0", listed], wanted)).toBe(true)
  })

  test("is false for another line, another package, no version or nothing listed", () => {
    for (const listed of [
      "npm:@tintinweb/pi-subagents@0.27.0",
      "npm:@tintinweb/pi-subagents@0.25.9",
      "npm:@tintinweb/pi-subagents@0.27",
      "npm:@tintinweb/pi-subagents@latest",
      "npm:@tintinweb/pi-subagents",
      "npm:@tintinweb/other@0.26.3",
      "git:github.com/tintinweb/pi-subagents@0.26.3",
    ])
      expect(listsAtPin([listed], wanted)).toBe(false)
    expect(listsAtPin([], wanted)).toBe(false)
  })

  test("is false for a wanted source that names no version", () => {
    expect(listsAtPin(["npm:pi-web-kit"], "npm:pi-web-kit")).toBe(false)
  })
})
