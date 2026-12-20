import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join, relative } from "node:path"

import { FAMILIES } from "../src/instructions/families.ts"

const INSTRUCTIONS = join(import.meta.dir, "../src/instructions")
const CLAUDE_SOURCES = join(import.meta.dir, "../../integrations/claude/src")

/** Every Markdown file under `directory`, recursively. */
const markdown = (directory: string): ReadonlyArray<string> =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory()
      ? markdown(join(directory, entry.name))
      : entry.name.endsWith(".md")
        ? [join(directory, entry.name)]
        : [],
  )

/**
 * The text a model reads at run time: each family's instruction set (its authoring `guide.md`,
 * written for whoever translates the requirements, is left out), the shared skill sources and the
 * Claude integration's own skill text. The requirements tree describes behavior for maintainers and
 * names the patterns below on purpose, so it is not scanned.
 */
const MODEL_FACING = [
  ...FAMILIES.flatMap((family) =>
    markdown(join(INSTRUCTIONS, family)).filter((path) => !path.endsWith("/guide.md")),
  ),
  ...readdirSync(INSTRUCTIONS)
    .filter((name) => name.endsWith(".md"))
    .map((name) => join(INSTRUCTIONS, name)),
  ...markdown(CLAUDE_SOURCES),
]

/**
 * Wording that makes an agent manage words, tokens or usage while it works, or that pushes it with
 * a booster. A length cap on a report makes a reviewer drop findings, counting tokens or watching
 * usage spends attention on the counting, and boosters push models to overreach; a budget the
 * harness really imposes is enforced by the harness, outside the agent's context. Asking a model to
 * think harder or use maximum effort does not change its effort, which the route or request sets.
 */
const FRICTION: ReadonlyArray<readonly [string, RegExp]> = [
  [
    "a length cap in words, tokens or sentences",
    /\b(?:at most|no more than|under|fewer than|maximum of)\s+\d[\d,]*\s+(?:words|tokens|sentences)\b/i,
  ],
  [
    "tracking its own tokens, words or usage",
    /\b(?:track|watch|monitor|count|check)(?:s|ing)?\s+(?:your|its|their)\s+(?:own\s+)?(?:tokens?|words?|usage|context(?: window)?)\b/i,
  ],
  ["a word or token budget", /\b(?:word|token)\s+(?:budget|limit|cap)s?\b/i],
  ["a capitalized booster", /\b(?:MUST|IMPORTANT|CRITICAL)\b/],
  ["a carefulness booster", /\b(?:be (?:extra |very |especially )?careful|double-check)\b/i],
  ["a request to think harder", /\bthink(?:ing)?\s+(?:hard|harder|carefully|deeply)\b/i],
  ["a request for maximum effort", /\b(?:maximum|max)\s+effort\b/i],
]

/** A line without its quoted spans: a rule may quote the wording it rules out. */
const unquoted = (line: string): string => line.replaceAll(/"[^"]*"|`[^`]*`/g, "")

describe("model-facing instructions", () => {
  test("cover every family, the shared skills and the Claude integration's skills", () => {
    for (const family of FAMILIES)
      expect(MODEL_FACING.some((path) => path.includes(`/instructions/${family}/`))).toBe(true)
    expect(MODEL_FACING.some((path) => path.endsWith("babysit.md"))).toBe(true)
    expect(MODEL_FACING.some((path) => path.endsWith("setup-skill.md"))).toBe(true)
  })

  test("hold no length cap, usage tracking, booster or effort wording", () => {
    const found = MODEL_FACING.flatMap((path) =>
      readFileSync(path, "utf8")
        .split("\n")
        .flatMap((line, index) =>
          FRICTION.filter(([, pattern]) => pattern.test(unquoted(line))).map(
            ([kind]) => `${relative(INSTRUCTIONS, path)}:${index + 1}: ${kind}`,
          ),
        ),
    )
    expect(found).toEqual([])
  })

  test("the patterns catch the wording they guard against", () => {
    for (const [sentence, kind] of [
      ["Keep the report to at most 300 words.", "a length cap in words, tokens or sentences"],
      ["Check your token usage after each step.", "tracking its own tokens, words or usage"],
      ["Stay within the token budget.", "a word or token budget"],
      ["You MUST run the tests.", "a capitalized booster"],
      ["Be extra careful with migrations.", "a carefulness booster"],
      ["Think carefully before you answer.", "a request to think harder"],
      ["Think harder about the edge cases.", "a request to think harder"],
      ["Use maximum effort on this review.", "a request for maximum effort"],
      ["Run at max effort.", "a request for maximum effort"],
    ] as const)
      expect(
        FRICTION.filter(([, pattern]) => pattern.test(sentence)).map(([name]) => name),
      ).toContain(kind)
  })
})
