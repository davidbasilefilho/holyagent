import { afterAll, describe, expect, test } from "bun:test"
import { chmod, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { chooseForm, detectForm, screenExecution } from "@holyagent/core/setup/form.ts"

const home = await mkdtemp(join(tmpdir(), "holyagent-form-"))
afterAll(() => rm(home, { recursive: true, force: true }))
await writeFile(join(home, "t1omarchy"), "#!/bin/sh\n")
await chmod(join(home, "t1omarchy"), 0o755)

describe("form detection", () => {
  test.each([
    ["linux", {}, "headless"],
    ["linux", { DISPLAY: "" }, "headless"],
    ["linux", { DISPLAY: ":0" }, "normal"],
    ["linux", { WAYLAND_DISPLAY: "wayland-0" }, "normal"],
    ["freebsd", {}, "headless"],
    // macOS has a graphical session without these variables.
    ["darwin", {}, "normal"],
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

  test("a screen that the system gives agents comes before the display, CI and the cloud", () => {
    const own = { HOME: home, PATH: home }
    for (const env of [{}, { DISPLAY: ":0" }, { CI: "1" }, { CLAUDE_CODE_REMOTE: "true" }]) {
      expect(detectForm({ ...own, ...env }, "linux", "/")).toEqual({
        form: "system",
        source: "detected",
        reason: "agents have a screen of their own: the commands of `t1omarchy screen`",
      })
      expect(screenExecution({ ...own, ...env }, "/", "linux")).toEqual({
        screenForm: "system",
        systemScreen: { kind: "command", command: "t1omarchy screen" },
      })
    }
    expect(chooseForm(own, "normal", "linux", "/").form).toBe("normal")
  })
})
