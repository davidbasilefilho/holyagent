import { describe, expect, test } from "bun:test"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"
import { piPackageSource } from "@holyagent/core/config/pi-packages.ts"

import piPins from "../../../core/src/config/pi-packages.json" with { type: "json" }
import { subagentEventsKnown } from "../src/host-features.ts"

const hostWith = (getAllTools: () => unknown) => ({ getAllTools }) as unknown as ExtensionAPI

const SUBAGENTS = "@tintinweb/pi-subagents"
const floorOf = (name: keyof typeof piPins): string => piPins[name].slice(1)
const nextLineOf = (name: keyof typeof piPins): string => {
  const [major = 0, minor = 0, patch = 0] = floorOf(name).split(".").map(Number)
  return major > 0 ? `${major + 1}.0.0` : minor > 0 ? `0.${minor + 1}.0` : `0.0.${patch + 1}`
}

describe("the Pi features the extension asks for", () => {
  test("subagent events are known for the package at any release inside its range, and unknown outside it", () => {
    const known = (source: string) =>
      subagentEventsKnown(
        hostWith(() => [{ name: "Agent", sourceInfo: { origin: "package", source } }]),
      )
    // The range as setup writes it, and an exact release inside it that an earlier install left.
    for (const source of [
      piPackageSource(SUBAGENTS),
      `npm:${SUBAGENTS}@${piPins[SUBAGENTS]}`,
      `npm:${SUBAGENTS}@${floorOf(SUBAGENTS)}`,
    ])
      expect(known(source)).toBe(true)
    // The next line, an unversioned source, another package and a git source.
    for (const source of [
      `npm:${SUBAGENTS}@${nextLineOf(SUBAGENTS)}`,
      `npm:${SUBAGENTS}`,
      `npm:${SUBAGENTS}@latest`,
      `npm:@ff-labs/pi-fff@${floorOf("@ff-labs/pi-fff")}`,
      `git:github.com/tintinweb/pi-subagents@${floorOf(SUBAGENTS)}`,
    ])
      expect(known(source)).toBe(false)
  })
})
