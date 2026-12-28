import { expect, test } from "bun:test"

import { piRootText } from "../../src/hooks/pi-context.ts"
import { PI_ROOT_PROMPTS } from "../../src/pi/root-prompt.ts"

test("the root text of a Pi family says first how its CLI commands reach the installed package", () => {
  for (const family of Object.keys(PI_ROOT_PROMPTS) as ReadonlyArray<keyof typeof PI_ROOT_PROMPTS>)
    expect(piRootText("/opt/holyagent", family).split("\n", 1)[0]).toContain(
      `PKG='/opt/holyagent'; bun --no-env-file --config="$PKG/scripts/empty-bunfig.toml" "$PKG/scripts/holyagent-cli.js" <command>`,
    )
})
