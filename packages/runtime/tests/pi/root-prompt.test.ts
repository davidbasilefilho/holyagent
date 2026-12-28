import { expect, test } from "bun:test"

import { piRootText } from "../../src/hooks/pi-context.ts"
import { PI_ROOT_PROMPTS } from "../../src/pi/root-prompt.ts"

test("every CLI command in the root text of a Pi family runs the installed package's CLI", () => {
  for (const family of Object.keys(PI_ROOT_PROMPTS) as ReadonlyArray<keyof typeof PI_ROOT_PROMPTS>)
    expect({
      family,
      bare: /`holyagent-cli [a-z]+/.exec(piRootText("/opt/holyagent", family))?.[0],
    }).toEqual({ family, bare: undefined })
})
