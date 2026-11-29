import { expect, test } from "bun:test"
import { join } from "node:path"

import { PI_ROOT_PROMPTS } from "../src/pi/root-prompt.ts"
import {
  CODEX_STARTUP_GUIDANCE,
  codexMarketplaceFiles,
  codexSkillFiles,
} from "../src/setup/codex/assets.ts"

const claude = join(import.meta.dir, "../../integrations/claude/dist/agents/holyagent.md")
const workflow = codexMarketplaceFiles().find(({ path }) =>
  path.endsWith("holyagent-workflow/SKILL.md"),
)

test("each root receives one recovery rule without giving it additional authority", async () => {
  const prompts = [
    await Bun.file(claude).text(),
    ...Object.values(PI_ROOT_PROMPTS),
    CODEX_STARTUP_GUIDANCE,
  ]
  for (const text of prompts) {
    expect(text.match(/^## Recover existing work$/gm)).toHaveLength(1)
    expect(text).toMatch(/accessible prior|existing, accessible|accessible past/i)
    expect(text).toContain("authorized destination")
    expect(text).toContain("Keep access, approval and sandbox boundaries")
  }
})

test("effective root guidance keeps independent work moving while rejecting overlapping authority", async () => {
  const prompts = [await Bun.file(claude).text(), ...Object.values(PI_ROOT_PROMPTS)]
  for (const text of prompts) {
    expect(text).toContain("Keep simultaneous edits on disjoint paths")
    expect(text).toContain("stop that dispatch")
    expect(text).toContain("Proceed with authorized direct or independent work")
    expect(text).toContain("Use native steering for a material correction or handoff")
    expect(text).not.toContain("no polling, steering")
    expect(text).toContain("Recheck head, approvals and checks before merging")
  }
  expect(workflow?.content).toContain("resolves ownership conflicts")
  expect(workflow?.content).toContain("Stop work whose authorization was withdrawn")
  expect(workflow?.content).toContain(
    "a missing required check or an unresolved review is not merge-ready",
  )
})

test("comparison and steering guidance reaches each root and the standalone Codex skill", async () => {
  const surfaces = {
    Claude: await Bun.file(claude).text(),
    ...PI_ROOT_PROMPTS,
    "Codex startup": CODEX_STARTUP_GUIDANCE,
    "Codex workflow skill": workflow?.content ?? "",
  }
  for (const [surface, text] of Object.entries(surfaces)) {
    const sections = text.split(/^## Evidence and steering$/m)
    expect(sections, surface).toHaveLength(2)
    const guidance = sections[1]?.split(/^## /m)[0] ?? ""
    expect(guidance, surface).toMatch(/question.*assertion/i)
    expect(guidance, surface).toMatch(/participant.*organizer/i)
    const comparison =
      guidance.split("\n").find((line) => /comparison.*does not authorize/i.test(line)) ?? ""
    expect(comparison, surface).toMatch(/evidence.*per option/i)
    expect(comparison, surface).toMatch(/this turn/i)
    expect(comparison, surface).toMatch(/(?:cannot|could not) (?:be verified|verify).*why/i)
    expect(comparison, surface).toMatch(/(?:status|state) (?:report|recap).*promise/i)
    expect(comparison, surface).toMatch(/leave the (?:state|settings)|state unchanged|no changes/i)
    expect(guidance, surface).toMatch(/missing.*keep.*current state/i)
    expect(guidance, surface).toMatch(/condition.*exception/i)
    expect(guidance, surface).toMatch(/each.*before changing/i)
    expect(guidance, surface).toMatch(/repeat.*original wording/i)
    expect(guidance, surface).toMatch(/["“]no["”].*stop.*scope/i)
  }
})

test("repo-scoped Codex skills match the plugin at the same source revision", async () => {
  for (const { path, content } of codexSkillFiles) {
    const repoSkill = Bun.file(join(import.meta.dir, "../../../.agents", path))
    expect(await repoSkill.text(), repoSkill.name).toBe(content)
  }
})
