import { describe, expect, test } from "bun:test"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { CONTEXT_BUDGET } from "../../../runtime/src/cli/sessioncontext.ts"
import { PI_REMINDERS, piContext, piRootCore } from "../../../runtime/src/hooks/pi-context.ts"
import { enterProject } from "../../../runtime/src/hooks/pi-entry.ts"

describe("a plain session of every Pi family, whose context holds the core and the status", () => {
  // A package folder deep in a home, and a Bun a desktop-started Pi finds by its full path only.
  const root = "/home/someone/.local/share/pi/agent/packages/holyagent-install-folder"
  const runtime = { bun: "/home/someone/.bun/bin/bun" }
  const families = Object.keys(PI_REMINDERS) as ReadonlyArray<keyof typeof PI_REMINDERS>
  const intent = (at: number) => ({
    id: `intent-0mg8k2x1a-${at}`,
    revision: 3,
    objective: "Ship the parser and keep the printer stable",
  })

  test.each(families)("%s shows the status row in full within the budget", (family) => {
    const state = { status: { intents: [intent(0)], inUse: intent(0).id } }
    const text = piContext("session", root, state, family, [], runtime) ?? ""
    expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
    expect(text).toStartWith(piRootCore(root, family, undefined, runtime.bun))
    expect(text).toContain(intent(0).objective)
    expect(text).toEndWith(PI_REMINDERS[family])
  })

  test.each(families)("%s keeps a status row however many Intents are open", (family) => {
    const state = { status: { intents: Array.from({ length: 300 }, (_, at) => intent(at)) } }
    const text = piContext("session", root, state, family, [], runtime) ?? ""
    expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
    expect(text).toContain(intent(0).id)
    expect(text).toContain("more intents")
  })
})

describe("the project flag of the runtime bundle", () => {
  test("a folder that does not exist fails as a state error that names it", async () => {
    const missing = join(tmpdir(), "holyagent-pi-no-such-folder")
    const error = await Effect.runPromise(Effect.flip(enterProject(missing)))
    expect(error._tag).toBe("StateIo")
    expect(error.message).toContain(missing)
  })
})
