import { describe, expect, test } from "bun:test"

import { CONTEXT_BUDGET } from "../../../runtime/src/cli/sessioncontext.ts"
import { piContext, piRootText } from "../../../runtime/src/hooks/pi-context.ts"
import { PI_ROOT_PROMPTS } from "../../../runtime/src/pi/root-prompt.ts"

describe("a plain session of every Pi family, whose context holds the core and the status", () => {
  // A package folder deep in a home, and a Bun a desktop-started Pi finds by its full path only.
  const root = "/home/someone/.local/share/pi/agent/packages/holyagent-install-folder"
  const runtime = { bun: "/home/someone/.bun/bin/bun" }
  const families = Object.keys(PI_ROOT_PROMPTS) as ReadonlyArray<keyof typeof PI_ROOT_PROMPTS>
  const intent = (at: number) => ({
    id: `intent-0mg8k2x1a-${at}`,
    revision: 3,
    objective: "Ship the parser and keep the printer stable",
  })

  test.each(families)("%s shows the status row in full within the budget", (family) => {
    const state = { status: { intents: [intent(0)], inUse: intent(0).id } }
    const text = piContext("session", root, state, family, [], runtime) ?? ""
    expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
    expect(text).toStartWith(piRootText(root, family, undefined, runtime.bun))
    expect(text).toContain(intent(0).objective)
  })

  test.each(families)("%s keeps a status row however many Intents are open", (family) => {
    const state = { status: { intents: Array.from({ length: 300 }, (_, at) => intent(at)) } }
    const text = piContext("session", root, state, family, [], runtime) ?? ""
    expect(text.length).toBeLessThanOrEqual(CONTEXT_BUDGET)
    expect(text).toContain(intent(0).id)
    expect(text).toContain("more intents")
  })
})
