import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"
import { THINKING_RANK } from "../thinking.ts"

/** Pi's provider id for the ChatGPT-subscription Codex backend, the `<provider>` of `--model`. */
export const CODEX_PROVIDER_ID = "openai-codex"

/**
 * GPT-6.3 Astra, the model of the root and of heavy work: the maintainer's choice, which the data
 * does not make (docs/reference/routing-evidence.md, "GPT-6.3 Astra"). Codex runs it from CLI
 * 0.177.0, and Pi from `@earendil-works/pi-ai` 1.10.0.
 */
export const ASTRA = "gpt-6.3-astra"

/**
 * GPT-6.2 Sol, the model of default work. At `low` it has 33.1 on FrontierCode 2.0 for $0.0098 a
 * task on a subscription, where Astra has 18.3 for $0.0078 and needs `medium` and $0.0230 for
 * 35.3.
 */
export const SOL = "gpt-6.2-sol"

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the Codex provider, the maintainer's choice of 2026-12-29: {@link SOL}
 * at `low` for the roles of the default tier and {@link ASTRA} at `medium` for those of the heavy
 * one. Astra at `xhigh`, which ran the heavy roles before, has 43.9 on FrontierCode 2.0 for $0.0644
 * a task against 35.3 for $0.0230. The root stays there.
 */
export const CODEX_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: choice(ASTRA, "xhigh"),
  // reads and reports the layout
  "Explorer.map": choice(SOL, "low"),
  // answers a narrow question from files
  "Explorer.lookup": choice(SOL, "low"),
  // follows one flow through the code
  "Explorer.trace": choice(ASTRA, "medium"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(SOL, "low"),
  // gathers and compares sources
  "Librarian.research": choice(SOL, "low"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(SOL, "low"),
  // writes the change that gets merged
  "Worker.implementation": choice(ASTRA, "medium"),
  // spans several systems and contracts
  "Worker.integration": choice(ASTRA, "medium"),
  // runs commands along a documented procedure
  "Worker.operations": choice(SOL, "low"),
  // runs the gates and reports their output
  "Worker.validation": choice(SOL, "low"),
  // root-cause work
  "Worker.debugging": choice(ASTRA, "medium"),
  // builds what a person sees and checks its render
  "Worker.visual": choice(ASTRA, "medium"),
  // judges a render
  "Reviewer.visual": choice(ASTRA, "medium"),
  // finds defects in the change
  "Reviewer.code": choice(ASTRA, "medium"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(ASTRA, "medium"),
  // checks records against evidence
  "Reviewer.audit": choice(SOL, "low"),
  // judges trust boundaries
  "Reviewer.security": choice(ASTRA, "medium"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(ASTRA, "medium"),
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
