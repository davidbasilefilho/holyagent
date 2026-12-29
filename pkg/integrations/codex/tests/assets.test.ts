import { expect, test } from "bun:test"

import { SKILL_CATEGORIES } from "../../../runtime/src/instructions/skills.ts"
import { CODEX_ROOT_TEXT, codexMarketplaceFiles, codexRoleFiles } from "../src/assets.ts"

/** The words of the controls the other hosts have and Codex lacks, which no Codex text may offer. */
const OTHER_HOST_CONTROLS =
  /Workflow|subagent_workflow|SendMessage|Agent tool|holyagent_|codemode|\bFFF\b|\bPi\b|\bT3\b|SessionStart|Stop reminder|PreToolUse|HOLYAGENT_PI_ROOT|wait_for_agents|get_subagent_result|TaskCreate|TodoWrite|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\bagent\(|\bpipeline\(|first-pass|agent-device|reviewer without a shell|Without a shell, review/

test("no Codex text offers a control only another host has", () => {
  expect(CODEX_ROOT_TEXT).not.toMatch(OTHER_HOST_CONTROLS)
  for (const { path, content } of codexRoleFiles())
    expect(content, path).not.toMatch(OTHER_HOST_CONTROLS)
})

// Codex renews its copy of a plugin from a local marketplace only when the plugin's version differs.
test("every plugin of the local marketplace carries the version of the installed package", () => {
  const build = "9.9.9-dev.2026-12-24.19-20-46.gabcdef0"
  const manifests = codexMarketplaceFiles(build).filter(({ path }) =>
    path.endsWith("/.codex-plugin/plugin.json"),
  )
  expect(manifests).toHaveLength(1 + SKILL_CATEGORIES.length)
  for (const { content } of manifests) expect(JSON.parse(content).version).toBe(build)
})
