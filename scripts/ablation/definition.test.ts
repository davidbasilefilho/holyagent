import { describe, expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { parseDefinition } from "../../packages/core/src/domain/hillclimb-definition.ts"
import { REPOSITORY_ROOT } from "../benchmark/assets.ts"

const definition = Effect.runPromise(
  Effect.promise(() =>
    readFile(join(REPOSITORY_ROOT, "benchmark", "instructions-hillclimb.md"), "utf8"),
  ).pipe(Effect.flatMap(parseDefinition)),
)

describe("the umbrella hillclimb definition", () => {
  test("parses as a saved hillclimb that records under benchmark/ablation", async () => {
    const found = await definition
    expect(found.name).toBe("instructions")
    expect(found.record).toBe("benchmark/ablation")
    expect(found.stop.target).toContain("maintainer approves")
  })

  test("judges quality, speed, size and the maintainer's approval, each by a check the record lists", async () => {
    const found = await definition
    const named = (text: RegExp) => found.criteria.find((criterion) => text.test(criterion.text))
    for (const text of [/^Quality/, /^Speed/, /^Size/, /maintainer approves/])
      expect(named(text)?.checks.length).toBeGreaterThan(0)
    expect(named(/^Size/)?.checks).toEqual(["k4"])
  })

  test("calls the ablation's real commands, and an audit is two refs with the full filter", async () => {
    const found = await definition
    const commands = found.checks.flatMap((check) =>
      check.command === undefined ? [] : [check.command],
    )
    expect(commands.map((command) => command.split(" ").slice(0, 3).join(" "))).toEqual([
      "mise run ablation:verify",
      "mise run ablation:run",
      "mise run ablation:arms",
      "mise run ablation:report",
      "mise run verify",
    ])
    expect(found.objective).toContain("two arms")
    const sizing = commands.find((command) => command.includes("ablation:arms")) ?? ""
    expect(sizing).toContain("--arm before=full:<base ref>")
    expect(sizing).toContain("--arm after=full:<trial ref>")
    expect(found.levers.join(" ")).toContain("packages/runtime/src/instructions/requirements/")
    expect(found.frozen.join(" ")).toContain("registration")
  })
})
