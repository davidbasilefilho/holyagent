import { describe, expect, test } from "bun:test"

import { chooseForm, detectForm } from "@holyagent/core/setup/form.ts"

describe("form detection", () => {
  test.each([
    ["linux", {}, "headless"],
    ["linux", { DISPLAY: "" }, "headless"],
    ["linux", { DISPLAY: ":0" }, "normal"],
    ["linux", { WAYLAND_DISPLAY: "wayland-0" }, "normal"],
    ["freebsd", {}, "headless"],
    // macOS and Windows have a graphical session without these variables.
    ["darwin", {}, "normal"],
    ["win32", {}, "normal"],
    // A cloud session and CI are headless whatever the display says.
    ["linux", { CLAUDE_CODE_REMOTE: "true", DISPLAY: ":0" }, "headless"],
    ["darwin", { CI: "true" }, "headless"],
    ["linux", { CI: "1", DISPLAY: ":0" }, "headless"],
    ["darwin", { CI: "" }, "normal"],
    ["darwin", { CI: " " }, "normal"],
    ["darwin", { CI: "0" }, "normal"],
    ["darwin", { CI: "no" }, "normal"],
    ["darwin", { CI: "off" }, "normal"],
    ["darwin", { CI: "False" }, "normal"],
  ] as const)("%s with %j is the %s form", (platform, env, form) => {
    expect(detectForm(env, platform)).toMatchObject({ form, source: "detected" })
  })

  test("the flag overrides the detection in both directions", () => {
    expect(chooseForm({ DISPLAY: ":0" }, "headless", "linux")).toEqual({
      form: "headless",
      source: "flag",
      reason: "--form headless",
    })
    expect(chooseForm({}, "normal", "linux")).toMatchObject({ form: "normal", source: "flag" })
    expect(chooseForm({}, undefined, "linux")).toEqual(detectForm({}, "linux"))
  })
})
