import { describe, expect, test } from "bun:test"
import { readFileSync } from "node:fs"
import { readdir } from "node:fs/promises"
import { join } from "node:path"

import { Effect } from "effect"

import { ROOT_SECTIONS } from "../../../integrations/claude/src/agents.ts"
import { PI_ROOT_CORE, PI_ROOT_PLACEHOLDER } from "../../src/hooks/pi-context.ts"
import { forVariant, INSTRUCTIONS_PATH } from "../../src/instructions/skills.ts"
import { CAPABILITIES, inventory } from "../../src/native/catalog.ts"
import { PI_ROOT_PROMPT, PI_ROOT_PROMPTS, PI_ROOT_SECTIONS } from "../../src/pi/root-prompt.ts"

const ROOT_FOLDER = join(import.meta.dir, "../../..", "..", INSTRUCTIONS_PATH, "kimi-k3.1", "root")

describe("the Pi root prompt", () => {
  test("has the sections of the Claude root agent, in its order", () => {
    expect(PI_ROOT_SECTIONS).toEqual(ROOT_SECTIONS)
  })

  test("names every file of the Kimi root folder, so none is left out of the prompt", async () => {
    const own = PI_ROOT_SECTIONS.filter((file) => !file.startsWith("../"))
    expect([...own].toSorted()).toEqual((await readdir(ROOT_FOLDER)).toSorted())
  })

  test("opens with the core of the root rules and holds the placeholder for the package folder", () => {
    expect(PI_ROOT_PROMPT.startsWith(PI_ROOT_CORE)).toBe(true)
    expect(PI_ROOT_PROMPT).toContain(PI_ROOT_PLACEHOLDER)
  })

  test("the assembled prompt offers bounded direct work and material independent review in every Pi family", () => {
    for (const [family, prompt] of Object.entries(PI_ROOT_PROMPTS)) {
      expect(prompt).toContain("Delegate when the work splits into independent pieces")
      expect(prompt).toMatch(/otherwise work directly/i)
      expect(prompt).toContain("Use an independent reviewer when task complexity, material risk")
      expect(prompt).toMatch(
        /address optional changes only when materially useful and within scope/i,
      )
      // Commit staging moved to the root-internal version-control skill the root loads first.
      expect(prompt).toContain(
        "`version-control` skill before the first branch or worktree, commit",
      )
      // The source carries both the HolyAgent and the standalone copy, so read the HolyAgent one.
      const source = join(ROOT_FOLDER, "..", "..", family, "skills", "version-control", "SKILL.md")
      expect(
        Effect.runSync(forVariant(readFileSync(source, "utf8"), "holyagent", source)),
      ).toContain("exact paths for authorized direct edits or accepted Assignments")
      expect(prompt).toContain("A validated vulnerability introduced or worsened")
      expect(prompt).not.toMatch(
        /Workflows run all new work|one-entry workflow|Run no gates|one more repair round|paid for on each call|cap it at|run all work through an Intent|leave implementation to specialists/i,
      )
    }
  })

  test("the assembled prompt of every Pi family loads skills proactively, not on demand", () => {
    for (const prompt of Object.values(PI_ROOT_PROMPTS)) {
      expect(prompt).toContain("without waiting for the user to name it")
      expect(prompt).toContain("specialist's brief")
      expect(prompt).not.toMatch(/skill file on demand|by name on demand/i)
    }
  })

  test("the assembled prompt of every Pi family names the package tools in Pi's snake_case scheme", () => {
    for (const [family, prompt] of Object.entries(PI_ROOT_PROMPTS)) {
      expect({
        family,
        original: /SubagentWorkflow|fff-multi-grep|`Agent`|Agent tool/.test(prompt),
      }).toEqual({
        family,
        original: false,
      })
      expect({ family, snake: prompt.includes("`fff_multi_grep`") }).toEqual({
        family,
        snake: true,
      })
    }
    for (const family of ["kimi-k3.1", "glm-5.4", "minimax-m4"] as const) {
      const prompt = PI_ROOT_PROMPTS[family]
      expect(prompt).toContain("`subagent_workflow`")
      expect(prompt).toContain("`agent`")
    }
  })

  test("the assembled prompt of every Pi family prefers the native tools and keeps the CLI for what they lack", () => {
    const tools = new Set(inventory(true).map((name) => `holyagent_${name.replaceAll(" ", "_")}`))
    for (const [family, prompt] of Object.entries(PI_ROOT_PROMPTS)) {
      expect({ family, dispatch: prompt.includes("`holyagent_assignment_dispatch`") }).toEqual({
        family,
        dispatch: true,
      })
      // Every native name the text gives is one the extension registers.
      const named = [...prompt.matchAll(/`(holyagent_[a-z_]+)(?:\(|`)/g)].map((match) => match[1])
      expect(named.length).toBeGreaterThan(0)
      for (const name of named)
        expect({ family, name, known: tools.has(name ?? "") }).toEqual({
          family,
          name,
          known: true,
        })
      // The CLI stays the route without them and for the commands that have no native tool.
      expect(prompt).toContain("holyagent-cli")
      expect(prompt).toMatch(/`vcs`, `lease`, reminder controls, telemetry, setup and doctor/)
    }
    for (const command of [
      "vcs pr",
      "vcs commit",
      "lease run",
      "intent snooze",
      "intent park",
      "doctor",
      "setup",
    ])
      expect({ command, native: CAPABILITIES[command]?.kind }).toEqual({
        command,
        native: "unsupported",
      })
  })

  test("has no maintainers' notes and the history rules continue the version-control bullets", () => {
    expect(PI_ROOT_PROMPT).not.toContain("<!--")
    expect(PI_ROOT_PROMPT).toMatch(/\n- Never bypass hooks or signing/)
    expect(PI_ROOT_PROMPT).not.toMatch(/\n\n- Never bypass hooks or signing/)
  })
})
