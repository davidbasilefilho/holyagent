import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import type { ExtensionAPI } from "@earendil-works/pi-coding-agent"

import piPins from "../../../core/src/config/pi-packages.json" with { type: "json" }
import { piPackageSource } from "../../../runtime/src/config/pi-packages.ts"
import { reportsToolExposure, subagentEventsKnown } from "../src/host-features.ts"

const hostWith = (getAllTools: () => unknown) => ({ getAllTools }) as unknown as ExtensionAPI

const SUBAGENTS = "@tintinweb/pi-subagents"
const floorOf = (name: keyof typeof piPins): string => piPins[name].slice(1)
const nextLineOf = (name: keyof typeof piPins): string => {
  const [major = 0, minor = 0, patch = 0] = floorOf(name).split(".").map(Number)
  return major > 0 ? `${major + 1}.0.0` : minor > 0 ? `0.${minor + 1}.0` : `0.0.${patch + 1}`
}

describe("the Pi features the extension asks for", () => {
  test("tool exposure is reported by a host whose tools carry one, and by no other", () => {
    expect(reportsToolExposure(hostWith(() => [{ name: "read", exposure: "direct" }]))).toBe(true)
    expect(reportsToolExposure(hostWith(() => [{ name: "read" }]))).toBe(false)
    expect(reportsToolExposure(hostWith(() => []))).toBe(false)
    expect(
      reportsToolExposure(
        hostWith(() => {
          throw new Error("not bound yet")
        }),
      ),
    ).toBe(false)
  })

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

  test("subagent events are known with no Agent tool or the package's, and unknown otherwise", () => {
    const agent = (source: string, origin = "package") => ({
      name: "Agent",
      sourceInfo: { origin, source },
    })
    expect(subagentEventsKnown(hostWith(() => []))).toBe(true)
    expect(
      subagentEventsKnown(hostWith(() => [agent(piPackageSource("@tintinweb/pi-subagents"))])),
    ).toBe(true)
    expect(subagentEventsKnown(hostWith(() => [agent("npm:@tintinweb/pi-subagents@0.0.1")]))).toBe(
      false,
    )
    expect(subagentEventsKnown(hostWith(() => [agent("./local-agent", "top-level")]))).toBe(false)
    expect(subagentEventsKnown(hostWith(() => [{ name: "Agent" }]))).toBe(false)
  })
})

describe("no exact Pi version check", () => {
  test("no source of the Pi integration reads Pi's VERSION", () => {
    // A version comparison fails closed on every Pi but one, and nothing fails when Pi moves; the
    // extension asks the host for each feature instead (host-features.ts).
    const folder = join(import.meta.dir, "..", "src")
    for (const name of readdirSync(folder).filter((file) => file.endsWith(".ts"))) {
      const text = readFileSync(join(folder, name), "utf8")
      expect({
        name,
        importsVersion: /import\s*\{[^}]*\bVERSION\b[^}]*\}\s*from\s*"@earendil/.test(text),
      }).toEqual({
        name,
        importsVersion: false,
      })
    }
  })
})
