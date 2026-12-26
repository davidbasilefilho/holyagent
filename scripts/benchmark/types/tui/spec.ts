import { renderTuiRubric, TUI_CRITERIA, TUI_RUBRIC } from "../../rubrics/tui-v1.ts"
import { renderTuiGroupRubric, TUI_RUBRIC_V2 } from "../../rubrics/tui-v2.ts"
import type { TypeSpec } from "../contract.ts"

/** The terminal capture's gates, in the order they are shown. */
export const TUI_GATES = [
  { id: "build", label: "Build", passes: "`bun run build` exits 0" },
  { id: "typecheck", label: "Type check", passes: "`bun run typecheck` exits 0" },
  { id: "lint", label: "Lint", passes: "`bun run lint` exits 0" },
  {
    id: "runtime",
    label: "No crash or uncaught error",
    passes:
      "Every vision loads and renders at 80x24, 120x40 and 160x50 and through the scripted interaction with no thrown error, uncaught exception, unhandled rejection or `console.error`",
  },
  {
    id: "frames",
    label: "No garbage in a frame",
    passes:
      "Every frame is exactly its terminal's size and holds no control character, escape sequence, leaked SGR or mode code, or replacement character",
  },
  {
    id: "visions",
    label: "Five visions present, distinct",
    passes:
      "Each vision is no starter placeholder, shows some text at every size, and the five render differently at 160x50",
  },
] as const

/** The terminal sizes, in cells, each vision is rendered at. */
export const TUI_SIZES = [
  { width: 80, height: 24, unit: "cell" },
  { width: 120, height: 40, unit: "cell" },
  { width: 160, height: 50, unit: "cell" },
] as const

/**
 * The terminal type: an OpenTUI app with Solid, run with Bun, whose five visions are rendered
 * headless by OpenTUI's own test renderer and replayed in Geist Mono.
 */
export const tui = {
  id: "tui",
  label: "Terminal app",
  promptVersion: "tide-tui-v2",
  briefsVersion: "visions-v4",
  starterVersion: "tui-v1",
  judgePromptVersion: "judge-tui-v4",
  rubric: {
    version: TUI_RUBRIC_V2,
    scoredBy: "group",
    criteria: TUI_CRITERIA,
    render: renderTuiGroupRubric,
  },
  earlierRubrics: [
    { version: TUI_RUBRIC, scoredBy: "criterion", criteria: TUI_CRITERIA, render: renderTuiRubric },
  ],
  pinnedHashes: {
    "tide-tui-v1": "2e6d2036aef6813f288313f4391bdf453de464eaaea29ce1ef96b3b32812d0af",
    "tui-v1": "bbb4283d9d96566732e80afb633400219ea0d4bf56a4163d7cf8b06069dc83dc",
    "judge-tui-v1": "83c23945ab73f3b266de762c67965a2a61bc2a8d833ded516dab9e8714e24433",
    "tide-tui-v2": "2d0467ad27ffb384953b83f3b5c4b16c771e3dc2f6321af8f61f89398d47a76d",
    "judge-tui-v2": "530a6501c000c4c682c026f92c6b642ab33318258b76703128f483dea6e23cb5",
    "judge-tui-v3": "5704c8d079368124f83790b55e5757b55561091f37a231329882df2fa9edbeed",
    "judge-tui-v4": "2d21df58ac34fbcce4f92deeca430e64a097a18dfe4cf2153e4a77ec93d08c5b",
  },
  holyagentSkill: "holyagent:tui-design",
  baselineSkill: "frontend-design:frontend-design",
  sandboxHosts: [],
  gates: TUI_GATES,
  sizes: TUI_SIZES,
  output: { directory: "dist", site: false },
} as const satisfies TypeSpec
