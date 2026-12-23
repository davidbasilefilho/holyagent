import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { join } from "node:path"

/**
 * These tests evaluate the `if:` conditions and the concurrency group of validation.yml the way
 * GitHub does, for each kind of event, so the rules the workflow states in prose are checked as
 * behavior: which jobs run, and which are skipped (and so report as passed).
 */

type Value = string | number | boolean | null | Record<string, unknown>

const falsy = (value: Value) => value === null || value === false || value === 0 || value === ""

/** GitHub's loose equality: equal types compare directly (strings ignoring case), others as numbers. */
const asNumber = (value: Value): number => {
  if (value === null) return 0
  if (typeof value === "boolean") return value ? 1 : 0
  if (typeof value === "number") return value
  if (typeof value === "string") return value.trim() === "" ? 0 : Number(value)
  return Number.NaN
}
const same = (left: Value, right: Value): boolean => {
  if (typeof left === "string" && typeof right === "string")
    return left.toLowerCase() === right.toLowerCase()
  if (left === null && right === null) return true
  if (typeof left === "object" && left !== null) return left === right
  if (typeof left === typeof right) return left === right
  const [a, b] = [asNumber(left), asNumber(right)]
  return !Number.isNaN(a) && !Number.isNaN(b) && a === b
}

/** The subset of GitHub's expression language the workflow conditions use. */
const evaluate = (source: string, context: Record<string, unknown>, cancelled: boolean): Value => {
  const text = source
    .trim()
    .replace(/^\$\{\{\s*/, "")
    .replace(/\s*\}\}$/, "")
  const tokens = [
    ...text.matchAll(/\s*('(?:[^']|'')*'|&&|\|\||==|!=|!|\(|\)|[\w.-]+\(\)|[\w.-]+)/gy),
  ].map(([, token = ""]) => token)
  if (tokens.join("").length !== text.replace(/\s+/g, "").length)
    throw new Error(`Cannot tokenize ${text}`)
  let position = 0
  const next = () => tokens[position++]
  const peek = () => tokens[position]

  const primary = (): Value => {
    const token = next() ?? ""
    if (token === "(") {
      const inner = or()
      if (next() !== ")") throw new Error(`Missing ) in ${text}`)
      return inner
    }
    if (token.startsWith("'")) return token.slice(1, -1).replaceAll("''", "'")
    if (token === "null") return null
    if (token === "true") return true
    if (token === "false") return false
    if (token === "cancelled()") return cancelled
    if (token.endsWith("()")) throw new Error(`Unknown function ${token}`)
    let current: unknown = context
    for (const key of token.split(".")) {
      current =
        typeof current === "object" && current !== null
          ? (current as Record<string, unknown>)[key]
          : undefined
    }
    return (current ?? null) as Value
  }
  const unary = (): Value => {
    if (peek() === "!") {
      next()
      return falsy(unary())
    }
    return primary()
  }
  const equality = (): Value => {
    let left = unary()
    while (peek() === "==" || peek() === "!=") {
      const operator = next()
      const right = unary()
      left = operator === "==" ? same(left, right) : !same(left, right)
    }
    return left
  }
  const and = (): Value => {
    let left = equality()
    while (peek() === "&&") {
      next()
      const right = equality()
      left = falsy(left) ? left : right
    }
    return left
  }
  const or = (): Value => {
    let left = and()
    while (peek() === "||") {
      next()
      const right = and()
      left = falsy(left) ? right : left
    }
    return left
  }
  const result = or()
  if (position !== tokens.length) throw new Error(`Unexpected ${peek()} in ${text}`)
  return result
}

/** A string with embedded `${{ }}` expressions, rendered the way GitHub renders it. */
const render = (template: string, context: Record<string, unknown>) =>
  template.replace(/\$\{\{(.*?)\}\}/g, (_, expression: string) => {
    const value = evaluate(expression, context, false)
    if (typeof value === "object" && value !== null) throw new Error(`${expression} is an object`)
    return value === null ? "" : String(value)
  })

const sanity = (expression: string) => evaluate(expression, { a: { b: "X" } }, false)
describe("the expression evaluator", () => {
  test("follows GitHub's equality and boolean rules", () => {
    expect(sanity("a.b == 'x'")).toBe(true)
    expect(sanity("a.missing != null")).toBe(false)
    expect(sanity("a.b != null")).toBe(true)
    expect(sanity("a.missing.deeper != 'edited'")).toBe(true)
    expect(sanity("a.missing == ''")).toBe(true)
    expect(sanity("true && 'yes' || 'no'")).toBe("yes")
    expect(sanity("false && 'yes' || 'no'")).toBe("no")
    expect(sanity("!cancelled() && !(a.b == 'y')")).toBe(true)
    expect(() => sanity("always()")).toThrow()
  })
})

const read = (file: string) => readFileSync(join(import.meta.dir, "..", file), "utf8")
const validation = Bun.YAML.parse(read(".github/workflows/validation.yml")) as {
  concurrency: { group: string }
  jobs: Record<string, { if?: string; needs?: string | string[] }>
}

const REPOSITORY = "owner/repo"

interface Scenario {
  readonly event: "pull_request" | "push"
  readonly action?: string
  readonly base?: string
  readonly head?: string
  readonly headRepository?: string
  readonly changes?: Record<string, unknown>
  readonly ref?: string
  readonly protectedRef?: boolean
  /** What the `reuse` job answers if it runs: found a run, found none, or crashed. */
  readonly lookup?: "found" | "none" | "crashed"
  readonly cancelled?: boolean
}

const github = (scenario: Scenario) => ({
  event_name: scenario.event,
  ref: scenario.ref ?? (scenario.event === "push" ? "refs/heads/dev" : "refs/pull/1/merge"),
  ref_protected: scenario.protectedRef ?? scenario.event === "push",
  base_ref: scenario.event === "pull_request" ? (scenario.base ?? "dev") : "",
  repository: REPOSITORY,
  workflow: scenario.event === "push" ? "Dev" : "Validation",
  event: {
    action: scenario.action,
    changes: scenario.changes,
    pull_request:
      scenario.event === "pull_request"
        ? {
            head: {
              ref: scenario.head ?? "feature/x",
              repo: { full_name: scenario.headRepository ?? REPOSITORY },
            },
          }
        : undefined,
  },
})

/** The jobs of validation.yml that run for the scenario; the others are skipped. */
const running = (scenario: Scenario): string[] => {
  const context = { github: github(scenario), needs: {} as Record<string, unknown> }
  const decide = (id: string, needs?: Record<string, unknown>) => {
    const condition = validation.jobs[id]?.if
    if (condition === undefined) return true
    return !falsy(
      evaluate(String(condition), { ...context, needs: needs ?? {} }, !!scenario.cancelled),
    )
  }
  const ran = new Set<string>()
  const reuseRuns = decide("reuse")
  if (reuseRuns) ran.add("reuse")
  const output =
    scenario.lookup === "found" ? "true" : scenario.lookup === "none" ? "false" : undefined
  const needs = {
    reuse: {
      result: reuseRuns ? (scenario.lookup === "crashed" ? "failure" : "success") : "skipped",
      outputs: reuseRuns && output !== undefined ? { reuse: output } : {},
    },
  }
  for (const id of Object.keys(validation.jobs).filter((name) => name !== "reuse"))
    if (decide(id, [validation.jobs[id]?.needs].flat().includes("reuse") ? needs : undefined))
      ran.add(id)
  return [...ran].sort()
}

const FULL = ["check", "installers", "macos", "static", "tests", "windows", "windows-tests"]

describe("which jobs run", () => {
  test.each(["opened", "synchronize", "reopened"])(
    "a %s pull request into dev validates in full, with no lookup",
    (action) => {
      expect(running({ event: "pull_request", action })).toEqual(
        ["branch-model", ...FULL, "preview-evidence"].sort(),
      )
    },
  )

  describe("an edit that did not change the base", () => {
    const edit = (changes: Record<string, unknown>, over: Partial<Scenario> = {}) =>
      ({ event: "pull_request", action: "edited", changes, ...over }) as const

    test.each([
      ["title", { title: { from: "old" } }],
      ["description", { body: { from: "old" } }],
      ["title and description", { title: { from: "a" }, body: { from: "b" } }],
    ])(
      "of the %s skips check, windows, macos and installers only when the lookup finds a validated tree",
      (_, changes) => {
        expect(running(edit(changes, { lookup: "found" }))).toEqual(["branch-model", "reuse"])
      },
    )

    test.each(["none", "crashed"] as const)(
      "validates in full when the lookup finds nothing green or crashes (%s)",
      (lookup) => {
        // The earlier run failed, is still running, was cancelled or expired, or GitHub did not
        // answer: whatever the reason, the edit never reports jobs it did not run or look up.
        expect(running(edit({ title: { from: "old" } }, { lookup }))).toEqual(
          ["branch-model", ...FULL, "reuse"].sort(),
        )
      },
    )

    test("does not look for a fork's tree, and validates a fork's edit in full", () => {
      const ran = running(
        edit({ body: { from: "old" } }, { headRepository: "fork/repo", lookup: "found" }),
      )
      expect(ran).toEqual(["branch-model", ...FULL].sort())
    })

    test("looks up and runs branch-model for every base, and runs version for the release pull request", () => {
      for (const base of ["dev", "main", "feature/y"]) {
        const found = running(edit({ title: { from: "old" } }, { base, lookup: "found" }))
        expect(found, base).toEqual(
          base === "main" ? ["branch-model", "reuse", "version"] : ["branch-model", "reuse"],
        )
        const none = running(edit({ title: { from: "old" } }, { base, lookup: "none" }))
        expect(none, base).toEqual(
          (base === "main"
            ? ["branch-model", ...FULL, "reuse", "version"]
            : ["branch-model", ...FULL, "reuse"]
          ).sort(),
        )
      }
    })

    test("skips preview-evidence, which only a validated head needs a fresh receipt for", () => {
      for (const lookup of ["found", "none"] as const)
        expect(running(edit({ body: { from: "old" } }, { lookup }))).not.toContain(
          "preview-evidence",
        )
    })
  })

  test("an edit that changed the base validates in full again, with no lookup", () => {
    const changes = { base: { ref: { from: "dev" }, sha: { from: "a".repeat(40) } } }
    const edit = { event: "pull_request", action: "edited", changes, lookup: "found" } as const
    expect(running({ ...edit, base: "dev" })).toEqual(
      ["branch-model", ...FULL, "preview-evidence"].sort(),
    )
    expect(running({ ...edit, base: "main" })).toEqual(
      ["branch-model", ...FULL, "preview-evidence", "version"].sort(),
    )
    // Not even the release pull request looks for a validated tree after a retarget.
    expect(running({ ...edit, base: "main", head: "dev" })).toEqual(
      ["branch-model", ...FULL, "preview-evidence", "version"].sort(),
    )
  })

  describe("the release pull request from dev into main", () => {
    const release = { event: "pull_request", action: "opened", base: "main", head: "dev" } as const

    test("skips check, windows, macos and installers when the tree is already validated", () => {
      expect(running({ ...release, lookup: "found" })).toEqual([
        "branch-model",
        "preview-evidence",
        "reuse",
        "version",
      ])
    })

    test.each(["none", "crashed"] as const)(
      "validates in full when the lookup finds nothing or crashes (%s)",
      (lookup) => {
        expect(running({ ...release, lookup })).toEqual(
          ["branch-model", ...FULL, "preview-evidence", "reuse", "version"].sort(),
        )
      },
    )

    test("always runs branch-model and version, whatever the lookup says and for every event", () => {
      for (const lookup of ["found", "none", "crashed"] as const)
        for (const action of ["opened", "synchronize", "reopened", "edited"])
          expect(
            running({ ...release, action, changes: {}, lookup }),
            `${action} ${lookup}`,
          ).toEqual(expect.arrayContaining(["branch-model", "version"]))
    })

    test("does not look for a reused tree for a fork, another head branch or a work pull request", () => {
      for (const over of [
        { headRepository: "fork/repo" },
        { head: "feature/x" },
        { head: "DEV-fork", headRepository: "other/repo" },
        { base: "dev", head: "dev" },
      ]) {
        const ran = running({ ...release, ...over, lookup: "found" })
        expect(ran, JSON.stringify(over)).not.toContain("reuse")
        expect(ran, JSON.stringify(over)).toEqual(expect.arrayContaining(FULL))
      }
    })
  })

  describe("a push to dev or main, through stable.yml or dev.yml", () => {
    test.each(["refs/heads/dev", "refs/heads/main"])("%s skips the jobs when reused", (ref) => {
      expect(running({ event: "push", ref, lookup: "found" })).toEqual(["reuse"])
    })

    test.each(["refs/heads/dev", "refs/heads/main"])(
      "%s validates in full when nothing is found or the lookup crashes",
      (ref) => {
        for (const lookup of ["none", "crashed"] as const)
          expect(running({ event: "push", ref, lookup })).toEqual([...FULL, "reuse"].sort())
      },
    )

    test("never reuses on an unprotected or other ref, and never runs the pull request jobs", () => {
      for (const over of [{ protectedRef: false }, { ref: "refs/heads/feature/x" }]) {
        const ran = running({ event: "push", lookup: "found", ...over })
        expect(ran).toEqual(FULL)
      }
    })

    test("does not start a job after the run was cancelled", () => {
      expect(running({ event: "push", lookup: "none", cancelled: true })).toEqual(["reuse"])
    })
  })

  test("the run of an edit that did not change the base has a concurrency group of its own", () => {
    const group = (scenario: Scenario) =>
      render(validation.concurrency.group, { github: github(scenario) })
    const edited = group({
      event: "pull_request",
      action: "edited",
      changes: { title: { from: "a" } },
    })
    const full = group({ event: "pull_request", action: "synchronize" })
    expect(edited).toBe(`${full}-edited`)
    expect(group({ event: "pull_request", action: "opened" })).toBe(full)
    expect(
      group({
        event: "pull_request",
        action: "edited",
        changes: { base: { ref: { from: "dev" } } },
      }),
    ).toBe(full)
    expect(group({ event: "push" })).toBe("validation-Dev-refs/heads/dev")
  })
})
