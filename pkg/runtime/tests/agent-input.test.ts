import { describe, expect, test } from "bun:test"

import { Effect } from "effect"

import { adaptAgentInput } from "../src/cli/agent-input.ts"

const input = (path: string, ...args: string[]) =>
  Effect.runSync(adaptAgentInput(path.split(" "), args))
const invalid = (path: string, ...args: string[]) =>
  Effect.runSync(Effect.flip(adaptAgentInput(path.split(" "), args)))

describe("agent typed flags", () => {
  test("creates and updates an Intent without reading a JSON payload", () => {
    expect(
      input(
        "intent create",
        "--objective",
        "Ship",
        "--requirement",
        "first",
        "--requirement=second",
      ),
    ).toEqual({ argv: [], input: { objective: "Ship", requirements: ["first", "second"] } })
    expect(input("intent update", "--material", "--clear-requirements")).toEqual({
      argv: ["--material"],
      input: { requirements: [] },
    })
    expect(input("intent update", "--objective=Clarify")).toEqual({
      argv: [],
      input: { objective: "Clarify" },
    })
  })

  test("maps every assignment draft flag to canonical typed fields", () => {
    const draft = input(
      "assignment create",
      "--role-task=Worker.implementation",
      "--objective=Implement the release gate",
      "--scope=the CLI",
      "--scope=its tests",
      "--constraint=Preserve state",
      "--criterion=blocking:behavior:Structured output: TOON only",
      "--criterion",
      "advisory:style:Use existing helpers\nPreserve readability",
      "--evidence=checks",
      "--ownership-path=src/cli.ts",
      "--operational-path=/tmp/holyagent scratch",
      "--dependency=assignment-base",
      "--independent-from=assignment-writer",
      "--follow-up-of=assignment-first",
      "--intent-id=intent-release",
      "--intent-revision=2",
      "--screen",
    )
    expect(draft).toEqual({
      argv: [],
      input: {
        roleTask: "Worker.implementation",
        objective: "Implement the release gate",
        scope: ["the CLI", "its tests"],
        constraints: ["Preserve state"],
        criteria: [
          { blocking: true, dimension: "behavior", text: "Structured output: TOON only" },
          {
            blocking: false,
            dimension: "style",
            text: "Use existing helpers\nPreserve readability",
          },
        ],
        evidence: ["checks"],
        ownershipPaths: ["src/cli.ts"],
        operationalResources: [{ kind: "local-path", target: "/tmp/holyagent scratch" }],
        dependencies: ["assignment-base"],
        independentFrom: ["assignment-writer"],
        followUpOf: "assignment-first",
        intentId: "intent-release",
        intentRevision: 2,
        screen: true,
      },
    })
  })

  test("uses only explicit report files for close and accept", () => {
    expect(
      input(
        "assignment close",
        "assignment-run",
        "--outcome=success",
        "--report-file",
        "logs/report me.md",
      ),
    ).toEqual({
      argv: ["assignment-run", "--outcome=success"],
      reportFile: "logs/report me.md",
    })
    expect(input("assignment close", "assignment-run", "--outcome=interrupted")).toEqual({
      argv: ["assignment-run", "--outcome=interrupted"],
    })
    expect(
      input(
        "assignment accept",
        "assignment-run",
        "--rationale=Evidence holds",
        "--report-file=report.md",
      ),
    ).toEqual({
      argv: ["assignment-run", "--rationale=Evidence holds", "--report"],
      reportFile: "report.md",
    })
    expect(invalid("assignment close", "assignment-run", "--outcome=success").message).toContain(
      "--report-file",
    )
    expect(invalid("assignment close", "assignment-run", "--outcome=finished")._tag).toBe("Usage")
    // A word that means an outcome is read as it, and the hint says so.
    expect(input("assignment close", "assignment-run", "--outcome=failed")).toEqual({
      argv: ["assignment-run", "--outcome=failure"],
      hints: ["--outcome failed was read as failure"],
    })
    expect(
      invalid("assignment close", "assignment-run", "--outcome=stopped", "--report-json").message,
    ).toContain("--report-file")
    expect(
      invalid("assignment accept", "assignment-run", "--rationale=Proof", "--report-file=-")
        .message,
    ).toContain("local file")
    expect(
      invalid("assignment accept", "assignment-run", "--rationale=Proof", "--report").message,
    ).toContain("Unknown flag")
  })

  test("accepts --decides only on a new assignment dispatch draft", () => {
    expect(
      input(
        "assignment dispatch",
        "--role-task=Worker.implementation",
        "--objective=Build it",
        "--decides=how to lay it out",
        "--criterion=blocking:behavior:works",
        "--ownership-path=src/a.ts",
      ),
    ).toMatchObject({
      argv: [],
      input: {
        roleTask: "Worker.implementation",
        decides: "how to lay it out",
      },
    })
    expect(
      invalid(
        "assignment create",
        "--role-task=Worker.implementation",
        "--objective=Build it",
        "--decides=how to lay it out",
        "--criterion=blocking:behavior:works",
        "--ownership-path=src/a.ts",
      ).message,
    ).toContain("Unknown flag")
    expect(invalid("assignment dispatch", "--id=assignment-a", "--decides=choice")._tag).toBe(
      "Usage",
    )
  })
})
