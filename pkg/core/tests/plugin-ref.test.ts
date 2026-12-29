import { describe, expect, test } from "bun:test"

import { pluginRef, releaseCore } from "../src/setup/channel.ts"

describe("pluginRef", () => {
  test("dev loads the plugin from the dev branch and an exact version from its release tag", () => {
    expect(pluginRef("dev")).toBe("dev")
    expect(pluginRef("0.5.0")).toBe("holyagent-0.5.0")
    expect(pluginRef("0.5.1-dev.20261212.ab12cd3")).toBe("holyagent-0.5.1-dev.20261212.ab12cd3")
  })

  test("latest, and no channel, leave the plugin to claude.ai's sync", () => {
    expect(pluginRef("latest")).toBeUndefined()
    expect(pluginRef(undefined)).toBeUndefined()
  })
})

describe("releaseCore", () => {
  test("drops a prerelease, so a dev build and its plugin compare as one release", () => {
    expect(releaseCore("0.5.1-dev.20261212.ab12cd3")).toBe("0.5.1")
    expect(releaseCore("0.5.1")).toBe("0.5.1")
    expect(releaseCore("0.10.0")).toBe("0.10.0")
  })

  test("is undefined for text that is no version", () => {
    for (const text of ["", "dev", "0.5", "v0.5.1", "0.5.1+build", "0.5.1 "])
      expect(releaseCore(text)).toBeUndefined()
  })
})
