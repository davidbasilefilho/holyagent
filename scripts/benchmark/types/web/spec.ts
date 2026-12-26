import { renderRubric, CRITERIA, WEB_RUBRIC } from "../../rubrics/web-v1.ts"
import { renderWebGroupRubric, WEB_RUBRIC_V2 } from "../../rubrics/web-v2.ts"
import { CRITERIA_V3, renderWebV3GroupRubric, WEB_RUBRIC_V3 } from "../../rubrics/web-v3.ts"
import { CRITERIA_V4, renderWebV4GroupRubric, WEB_RUBRIC_V4 } from "../../rubrics/web-v4.ts"
import { CRITERIA_V5, renderWebV5GroupRubric, WEB_RUBRIC_V5 } from "../../rubrics/web-v5.ts"
import { CRITERIA_V6, renderWebV6GroupRubric, WEB_RUBRIC_V6 } from "../../rubrics/web-v6.ts"
import { CRITERIA_V7, renderWebV7GroupRubric, WEB_RUBRIC_V7 } from "../../rubrics/web-v7.ts"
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
 * The web type: a Next.js app with five routes, captured in Chromium at three widths. The prompts
 * of rounds 1 to 3 (`tide-v1`, `judge-web-v1`) stay pinned and loadable, so their records keep
 * reading as web runs; new rounds run `tide-v3` on the starter `web-v3` (it only makes the browser
 * launch error name its cause; `web-v2`, `tide-v2`, which first carried the vision briefs, and
 * `web-v1` stay for earlier rounds), and are judged on `web-v7` by `judge-web-v9`, which adds what
 * the maintainer's grades of web-11 showed (Layout on the phone too, a page that scrolls sideways,
 * how a view scrolls). `web-v6` and `judge-web-v8` stay for the rounds judged that way; they add
 * what the web-10 human evaluation noted and the judge had not looked at (a phone view stacked into
 * one long page, actions that read as links, a selected tab that outshines the main action,
 * movement with no spring). `web-v5` and `judge-web-v7` stay for the rounds judged that way; the
 * prompt is `judge-web-v6` with one change: the judge writes its observations to `judge/notes.md`
 * and the benchmark composes `judge/report.md` with the figures (`report.ts`). Both score the five
 * groups a person scores, uses the person's whole scale and scores Layout by content density
 * (sparseness at 100 to 300, an empty area beside a dense panel a minor point), where the web-4
 * human evaluation still parted from `web-v4` (see
 * `benchmark/rounds/2026-12-web-4/rejudge-web-v4/`). `web-v4` and `judge-web-v5` (a cap on a sparse
 * or narrow desktop at 1280 px), `web-v3` and `judge-web-v4` (empty bands and sparse desktop views,
 * the design system's character, the route entry transition) and `web-v2` and `judge-web-v3` score
 * the same groups and stay for the rounds judged that way, as do `web-v1` and the judge prompts
 * `judge-web-v1` and `judge-web-v2`, which score the 15 criteria.
 */
export const web = {
  id: "web",
  label: "Web app",
  promptVersion: "tide-v4",
  briefsVersion: "visions-v4",
  starterVersion: "web-v3",
  judgePromptVersion: "judge-web-v9",
  rubric: {
    version: WEB_RUBRIC_V7,
    scoredBy: "group",
    criteria: CRITERIA_V7,
    render: renderWebV7GroupRubric,
  },
  earlierRubrics: [
    {
      version: WEB_RUBRIC_V6,
      scoredBy: "group",
      criteria: CRITERIA_V6,
      render: renderWebV6GroupRubric,
    },
    {
      version: WEB_RUBRIC_V5,
      scoredBy: "group",
      criteria: CRITERIA_V5,
      render: renderWebV5GroupRubric,
    },
    {
      version: WEB_RUBRIC_V4,
      scoredBy: "group",
      criteria: CRITERIA_V4,
      render: renderWebV4GroupRubric,
    },
    {
      version: WEB_RUBRIC_V3,
      scoredBy: "group",
      criteria: CRITERIA_V3,
      render: renderWebV3GroupRubric,
    },
    {
      version: WEB_RUBRIC_V2,
      scoredBy: "group",
      criteria: CRITERIA,
      render: renderWebGroupRubric,
    },
    { version: WEB_RUBRIC, scoredBy: "criterion", criteria: CRITERIA, render: renderRubric },
  ],
  pinnedHashes: {
    "tide-v1": "89b7be16c5b82e325fdf414307a7dff20ab19fdd0a6fd6bc2856d81fade52674",
    "web-v1": "d9f3d3688bd6e9914154574a2c98270813787c9ca5520292f957d2f6765a609e",
    "judge-web-v1": "93db971a532a2e4c987571f713a0fab8b378589e56704bbd5b86b06d20101625",
    "tide-v2": "6c23f06cee7a42f24fc7b6bc55d1b0cf5c4ca3a5afe15b9d4a411197b9f51995",
    "judge-web-v2": "970a2a1a57ecc90f1ada5ec6d3a8c5f7c3d63d47129fc7b3f1bbc05fc9d76a0f",
    "judge-web-v3": "a3ef5dff3d20d98059cfe6dac72ab3f49e00fed91521b8f8eee5e49471782606",
    "judge-web-v4": "244dddc4de7a3bb42a3ad214a99c6b7dc85a0047b2d25d316150461f226df4d9",
    "judge-web-v5": "af9e521a64ce6e27265b93e3dd069fd939a6d28d5860edb9109c1876cda6df63",
    "judge-web-v6": "cfb40416705573059a7b91f56168a223bb0da4ba9ae8cd702dc3f8ce724db734",
    "judge-web-v7": "f29d447a2888c63c241eb24db8360716fbe50acd9045ff0821978dd8938fd55a",
    "judge-web-v8": "cbc4c5ef157057938801de7a5e8d32774aa1fbb42ad6493b77b9d99959f66045",
    "judge-web-v9": "fa7fcb284cf6b944179ce06ea97ec30fbe97fd0b764f29b81882c9c59a920f61",
    "tide-v3": "101b8ef049b6325b62a2e07b89046158bb76390950ffe278ad77d2d23fbe3503",
    "tide-v4": "ef624530f520b5167f926a626753abc834a4ecdf5745d9fa984f87455d23ae4a",
    "web-v2": "211c84ccb62e5efa1061a4d39b2bcd033fd26a9198df69eb8338b01697ecdbd8",
    "web-v3": "e40c6d899ec55e68d676189725eb0d303fcb54af9de9cc5c48a0c0bb2f111c61",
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
