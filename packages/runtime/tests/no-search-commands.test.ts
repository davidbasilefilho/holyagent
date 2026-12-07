import { expect, test } from "bun:test"

import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"

const cli = (argv: ReadonlyArray<string>, surface: "host" | "agent") =>
  Effect.runPromise(
    run(
      argv,
      {
        cwd: process.cwd(),
        env: { HOME: process.cwd(), PATH: process.env.PATH ?? "" },
        stdin: Effect.fail(new StdinMissing({ reason: "no stdin in this test" })),
      },
      surface,
    ),
  )

test("holyagent-cli offers no rg or fd command, so agents search with what the platform provides", async () => {
  for (const surface of ["host", "agent"] as const) {
    const help = await cli(["--help"], surface)
    expect(help.stdout).not.toMatch(/\b(?:rg|fd)\b/)
    for (const tool of ["rg", "fd"]) {
      const result = await cli([tool, "needle", "."], surface)
      expect(result.code).not.toBe(0)
      const output = surface === "agent" ? JSON.stringify(decode(result.stdout)) : result.stderr
      expect(output).toMatch(/unknown command/i)
      expect(output).toContain(tool)
    }
  }
})
