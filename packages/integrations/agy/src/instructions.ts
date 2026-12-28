import { familyText } from "../../../runtime/src/instructions/text.ts"
import { specialistFiles } from "../../claude/src/agents.ts"

/**
 * The family of every agent of the plugin. The Claude models `agy` offers read it too: a plugin
 * holds one text for an agent.
 */
export const AGY_FAMILY = "gemini-4"

/** What only `agy` needs to know: its sandbox makes a command that needs more look missing. */
const SANDBOX_NOTE =
  "The sandbox hides the network and files outside the workspace, making `holyagent-cli` and remote Git or forge commands look missing—pass `BypassSandbox: true` to `run_command` for them."

/**
 * The generated instruction files of the plugin's agents, as paths below
 * `packages/runtime/src/setup/agy/instructions/`: `root.md` and one `<agent>.md` for each base
 * agent.
 */
export const agyInstructionFiles = (): ReadonlyArray<{
  readonly path: string
  readonly content: string
}> => [
  { path: "root.md", content: `${familyText(AGY_FAMILY, "root.md")}\n\n${SANDBOX_NOTE}\n` },
  ...specialistFiles({
    family: () => AGY_FAMILY,
    path: ({ name }) => `${name}.md`,
    head: () => "",
    appendix: () => [SANDBOX_NOTE],
  }).map(({ path, content }) => ({ path, content: `${content.trim()}\n` })),
]
