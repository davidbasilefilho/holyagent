import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"
import { THINKING_RANK } from "../thinking.ts"

/** Pi's provider id for the ChatGPT-subscription Codex backend, the `<provider>` of `--model`. */
export const CODEX_PROVIDER_ID = "openai-codex"

/**
 * GPT-6.3 Astra, the model of every route: the maintainer's choice, which the data does not make
 * (docs/reference/routing-evidence.md, "GPT-6.3 Astra"). Codex runs it from CLI 0.177.0, and Pi
 * from `@earendil-works/pi-ai` 1.10.0.
 */
export const ASTRA = "gpt-6.3-astra"

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the Codex provider: GPT-6.3 Astra on every row, at the efforts the
 * per-role records of docs/reference/routing-evidence.md give. Every row but the light ones runs at
 * `xhigh`, which the heavy rule gives over Astra's FrontierCode 2.0 (1 of the Coding Agent Index's
 * 3 components): no lower level is inside the 2-point near-tie. The light rows run at `medium`, the
 * lowest level a route takes, since the step to `high` buys fewer points per subscription dollar
 * than `medium` itself gives.
 */
export const CODEX_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: choice(ASTRA, "xhigh"),
  // reads and reports the layout
  "Explorer.map": choice(ASTRA, "medium"),
  // answers a narrow question from files
  "Explorer.lookup": choice(ASTRA, "medium"),
  // follows one flow through the code
  "Explorer.trace": choice(ASTRA, "xhigh"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(ASTRA, "medium"),
  // gathers and compares sources
  "Librarian.research": choice(ASTRA, "xhigh"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(ASTRA, "medium"),
  // writes the change that gets merged
  "Worker.implementation": choice(ASTRA, "xhigh"),
  // spans several systems and contracts
  "Worker.integration": choice(ASTRA, "xhigh"),
  // runs commands along a documented procedure
  "Worker.operations": choice(ASTRA, "medium"),
  // runs the gates and reports their output
  "Worker.validation": choice(ASTRA, "medium"),
  // root-cause work
  "Worker.debugging": choice(ASTRA, "xhigh"),
  // builds what a person sees and checks its render
  "Worker.visual": choice(ASTRA, "xhigh"),
  // judges a render
  "Reviewer.visual": choice(ASTRA, "xhigh"),
  // finds defects in the change
  "Reviewer.code": choice(ASTRA, "xhigh"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(ASTRA, "xhigh"),
  // checks records against evidence
  "Reviewer.audit": choice(ASTRA, "xhigh"),
  // judges trust boundaries
  "Reviewer.security": choice(ASTRA, "xhigh"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(ASTRA, "xhigh"),
}

/** The lowest reasoning level a screen Assignment runs at under Codex. */
export const SCREEN_MINIMUM_THINKING: Thinking = "medium"

/**
 * The route of an Assignment that carries the screen capability, from the route-table row of its
 * role: GPT-6.3 Astra whatever the row's model (it sees the screen), at the row's reasoning level
 * or {@link SCREEN_MINIMUM_THINKING}, the higher of the two.
 */
export const screenRoute = (row: RouteChoice): RouteChoice => {
  const higher =
    THINKING_RANK[row.thinking] >= THINKING_RANK[SCREEN_MINIMUM_THINKING]
      ? row.thinking
      : SCREEN_MINIMUM_THINKING
  return choice(ASTRA, higher)
}
