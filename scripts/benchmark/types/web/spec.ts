import { renderRubric, CRITERIA, WEB_RUBRIC } from "../../rubrics/web-v1.ts"
import type { TypeSpec } from "../contract.ts"

/**
 * The web capture's gates, in the order they are shown; `capture.json` of a web run holds these
 * six.
 */
export const WEB_GATES = [
  {
    id: "build",
    label: "Build",
    passes: "`bun run build` exits 0",
  },
  {
    id: "typecheck",
    label: "Type check",
    passes: "`bun run typecheck` exits 0",
  },
  {
    id: "lint",
    label: "Lint",
    passes: "`bun run lint` exits 0",
  },
  {
    id: "console",
    label: "No console errors",
    passes:
      "No console error, uncaught exception or failed request on any vision at any width, or during the video",
  },
  {
    id: "axe",
    label: "No serious axe violation",
    passes: "axe finds no `serious` or `critical` violation on any vision at any width",
  },
  {
    id: "visions",
    label: "Five visions present, each renders",
    passes:
      "Each vision is no starter placeholder, shows some text, throws nothing at three widths, and the five look different at 1280 px",
  },
] as const

/**
 * The web type: a Next.js app with five routes, captured in Chromium at three widths. Its versions
 * are the ones rounds 1 to 3 ran, so their records keep reading as web runs.
 */
export const web = {
  id: "web",
  label: "Web app",
  promptVersion: "tide-v1",
  starterVersion: "web-v1",
  judgePromptVersion: "judge-web-v1",
  rubric: { version: WEB_RUBRIC, criteria: CRITERIA, render: renderRubric },
  pinnedHashes: {
    "tide-v1": "89b7be16c5b82e325fdf414307a7dff20ab19fdd0a6fd6bc2856d81fade52674",
    "web-v1": "d9f3d3688bd6e9914154574a2c98270813787c9ca5520292f957d2f6765a609e",
    "judge-web-v1": "93db971a532a2e4c987571f713a0fab8b378589e56704bbd5b86b06d20101625",
  },
  holyagentSkill: "holyagent:web-design",
  baselineSkill: "frontend-design:frontend-design",
  sandboxHosts: [],
  gates: WEB_GATES,
  sizes: [
    { width: 375, unit: "px" },
    { width: 768, unit: "px" },
    { width: 1280, unit: "px" },
  ],
  output: { directory: "out", site: true },
} as const satisfies TypeSpec
