import { expect, test } from "bun:test"
import { join } from "node:path"

import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { commandOf, inProjects, make, root, type Side, start } from "./calls.ts"

// pkg/machine/tests holds what is found on a machine; here is how the command line tells it.
inProjects(await cliBundle("agent"))

test("the machine is told by the program, and only the screen without it", async () => {
  await make()
  const told = async (side: Side, ...words: ReadonlyArray<string>) => {
    const env = { PATH: join(root, "bin") }
    await Bun.write(join(root, "bin/t1omarchy"), "#!/bin/sh\n")
    await Bun.$`chmod +x ${join(root, "bin/t1omarchy")}`
    return start(commandOf(side), ["machine", ...words], { env })
  }
  const text = await told("Blood")
  expect(text.code).toBe(0)
  expect(text.stdout).toContain("Screen for agents: the commands of `t1omarchy screen`")
  const json = await told("Blood", "--json")
  expect(json.stdout).toContain("t1omarchy screen")
  expect(json.stdout).toContain("chromium")
  // A wrong call is for the JavaScript to refuse.
  expect((await told("Blood", "--all")).code).toBe(2)
  const without = await told("JavaScript")
  expect(without.code).not.toBe(0)
  expect(without.stdout).toContain("t1omarchy screen")
  expect((await told("JavaScript", "--help")).stdout).toContain("machine [--json]")
})
