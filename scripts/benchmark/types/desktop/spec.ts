import { DESKTOP_CRITERIA, DESKTOP_RUBRIC, renderDesktopRubric } from "../../rubrics/desktop-v1.ts"
import { DESKTOP_RUBRIC_V2, renderDesktopGroupRubric } from "../../rubrics/desktop-v2.ts"
import type { TypeSpec } from "../contract.ts"

/** The desktop capture's gates, in the order they are shown. */
export const DESKTOP_GATES = [
  { id: "build", label: "Build", passes: "`bun run build` exits 0" },
  { id: "typecheck", label: "Type check", passes: "`bun run typecheck` exits 0" },
  { id: "lint", label: "Lint", passes: "`bun run lint` exits 0" },
  {
    id: "runtime",
    label: "No console or main-process error",
    passes:
      "Every vision starts, opens a window and stays up through the three window sizes and the scripted interaction with no console error, uncaught exception, failed request, renderer crash, main-process error or early exit",
  },
  {
    id: "frames",
    label: "Every window paints at its size",
    passes:
      "At each size the window's content is the size asked for and the window paints something besides its background",
  },
  {
    id: "visions",
    label: "Five visions present, distinct",
    passes:
      "Each vision is no starter placeholder, shows some text at every size, and the five render differently at the largest size",
  },
] as const

/** The window sizes, in pixels of the window's content, each vision is captured at. */
export const DESKTOP_SIZES = [
  { width: 800, height: 600, unit: "px" },
  { width: 1280, height: 800, unit: "px" },
  { width: 1680, height: 1050, unit: "px" },
] as const

/**
 * The desktop type: an Electron app (React with the React Compiler, Base UI and Tabler Icons in the
 * renderer, a sandboxed and isolated window with a typed preload bridge), whose five visions are
 * launched one by one with Playwright's Electron support under a virtual display.
 */
export const desktop = {
  id: "desktop",
  label: "Desktop app",
  promptVersion: "tide-desktop-v2",
  briefsVersion: "visions-v3",
  starterVersion: "desktop-v1",
  judgePromptVersion: "judge-desktop-v4",
  rubric: {
    version: DESKTOP_RUBRIC_V2,
    scoredBy: "group",
    criteria: DESKTOP_CRITERIA,
    render: renderDesktopGroupRubric,
  },
  earlierRubrics: [
    {
      version: DESKTOP_RUBRIC,
      scoredBy: "criterion",
      criteria: DESKTOP_CRITERIA,
      render: renderDesktopRubric,
    },
  ],
  pinnedHashes: {
    "tide-desktop-v1": "a897c9b658dd282ae03dbe1aa2417aedeb9775a6d5764ec3fd5a38612c2617a2",
    "desktop-v1": "3bbc573c75600ed6826e1385569c80c845f448bbfce9ddaedc7aed3b2144bda2",
    "judge-desktop-v1": "ee7666f9795b2b4cf9f8fd78ba8f1fd34d32e0600caa7d769c40e5ebe0e3100e",
    "tide-desktop-v2": "c52a502bb12759e3880ff5ca710d3a8ef192dff027fcd00b62f7cb33dd1acb58",
    "judge-desktop-v2": "c0310f91df1005685e8176b8e1c5b9e922485a7836545b442d742da116ba4d85",
    "judge-desktop-v3": "0d84e911cd3863c6a8adac33535060b7970168efb4afdb2fb410d8f31753cbd2",
    "judge-desktop-v4": "7e6da94f59a80dd6004e27a21c4f22330d20ebf678d6e079d9023f4b11a8458e",
  },
  holyagentSkill: "holyagent:desktop-design",
  baselineSkill: "frontend-design:frontend-design",
  sandboxHosts: [],
  gates: DESKTOP_GATES,
  sizes: DESKTOP_SIZES,
  output: { directory: "dist", site: false },
} as const satisfies TypeSpec
