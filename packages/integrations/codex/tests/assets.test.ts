import { expect, test } from "bun:test"

import { BASE_AGENTS } from "../../../core/src/domain/route.ts"
import { SKILL_CATEGORIES } from "../../../runtime/src/instructions/skills.ts"
import { CODEX_T3_WORDS, t3Rules } from "../../../runtime/src/instructions/t3-code.ts"
import { CODEX_ROOT_TEXT, codexMarketplaceFiles, codexRoleFiles } from "../src/assets.ts"

/** The words of the controls the other hosts have and Codex lacks, which no Codex text may offer. */
const OTHER_HOST_CONTROLS =
  /Workflow|subagent_workflow|SendMessage|Agent tool|holyagent_|codemode|\bFFF\b|\bPi\b|\bT3\b|SessionStart|Stop reminder|PreToolUse|HOLYAGENT_PI_ROOT|wait_for_agents|get_subagent_result|TaskCreate|TodoWrite|AskUserQuestion|CLAUDE_PLUGIN_ROOT|\bagent\(|\bpipeline\(|first-pass|agent-device|reviewer without a shell|Without a shell, review/

test("no Codex text offers a control only another host has", () => {
  // T3 Code runs Codex too, and the profile holds the T3 rules with the condition in the text.
  const t3 = t3Rules(CODEX_T3_WORDS)
  expect(CODEX_ROOT_TEXT.split(t3)).toHaveLength(2)
  expect(t3).toContain("Follow this section only in a T3 Code thread")
  expect(CODEX_ROOT_TEXT.replace(t3, "")).not.toMatch(OTHER_HOST_CONTROLS)
  for (const { path, content } of codexRoleFiles())
    expect(content, path).not.toMatch(OTHER_HOST_CONTROLS)
})

test("a reader's or inspector's developer_instructions says it inspects and reports without editing project files", () => {
  // A Codex profile cannot restrict a tool or the sandbox, so the agent's own text is the only thing
  // that keeps a read-only one from editing the tree it shares with a running writer.
  const rule = "Inspect and report without editing project files;"
  const instructions = new Map(
    codexRoleFiles().map(({ path, content }) => [
      path,
      (Bun.TOML.parse(content) as Record<string, string>).developer_instructions ?? "",
    ]),
  )
  for (const { name, kind } of BASE_AGENTS) {
    // It stands in the opening line. A writer edits inside its ownership paths, so it is not its.
    const [opening = ""] = (instructions.get(`agents/holyagent-${name}.toml`) ?? "").split("\n")
    expect(opening.includes(rule), name).toBe(kind === "reader" || kind === "inspector")
  }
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
