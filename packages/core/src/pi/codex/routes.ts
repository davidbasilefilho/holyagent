import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"
import { THINKING_RANK } from "../thinking.ts"

/** Pi's provider id for the ChatGPT-subscription Codex backend, the `<provider>` of `--model`. */
export const CODEX_PROVIDER_ID = "openai-codex"

/**
 * GPT-6.2 Sol, the model of the root, the engineering, visual and light specialists
 * (docs/routing-evidence.md).
 */
export const SOL = "gpt-6.2-sol"
/** GPT-6.1 Terra, the model of the specialists that write prose, and of screen Assignments. */
export const TERRA = "gpt-6.1-terra"
/** GPT-6 Luna, the flash model of the `fast` profile; it never runs at `xhigh`. */
export const LUNA = "gpt-6-luna"

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the Codex provider, from the per-role records of
 * docs/routing-evidence.md: the engineering and review specialists (trace, implementation,
 * integration, debugging, code, testing, audit and security) and the light specialists on Sol at
 * medium; the root and the two visual specialists on Sol at `xhigh`; the writing specialists on
 * Terra at `xhigh`, the highest level Pi runs it at. Medium is what the heavy rule gives over
 * FrontierCode 2.0 (1 of the Coding Agent Index's 3 components): 38.29 against 39.78 at `xhigh`,
 * inside the 2-point near-tie, at $0.0199695 against $0.0379498 per task. The light specialists
 * take the best points per subscription dollar among the runnable levels of a model whose index at
 * max reaches the quality floor (Luna is below it). The root and the visual specialists stay at
 * `xhigh` because the boards that judge them (E7 and E8, E5 and E6) hold Sol's rows at max only, so
 * no data moves them ("Routing decisions of 0.4.6" in docs/routing-evidence.md). No row runs at low
 * or above `xhigh`. Luna remains the flash model of the `fast` profile. An Assignment that carries
 * the screen capability runs on Terra at medium or above ({@link screenRoute}).
 */
export const CODEX_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass; the root boards measure Sol at max only
  root: choice(SOL, "xhigh"),
  // reads and reports the layout
  "Explorer.map": choice(SOL, "medium"),
  // answers a narrow question from files
  "Explorer.lookup": choice(SOL, "medium"),
  // follows one flow through the code
  "Explorer.trace": choice(SOL, "medium"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(SOL, "medium"),
  // gathers and compares sources
  "Librarian.research": choice(TERRA, "xhigh"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(SOL, "medium"),
  // writes the change that gets merged
  "Worker.implementation": choice(SOL, "medium"),
  // spans several systems and contracts
  "Worker.integration": choice(SOL, "medium"),
  // runs commands along a documented procedure
  "Worker.operations": choice(SOL, "medium"),
  // runs the gates and reports their output
  "Worker.validation": choice(SOL, "medium"),
  // root-cause work
  "Worker.debugging": choice(SOL, "medium"),
  // visual work: Sol leads Terra on WebDev and 3D; the visual boards measure Sol at max only
  "Worker.visual": choice(SOL, "xhigh"),
  // visual work: Sol leads Terra on WebDev and 3D; the visual boards measure Sol at max only
  "Reviewer.visual": choice(SOL, "xhigh"),
  // finds defects in the change
  "Reviewer.code": choice(SOL, "medium"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(SOL, "medium"),
  // checks records against evidence
  "Reviewer.audit": choice(SOL, "medium"),
  // judges trust boundaries
  "Reviewer.security": choice(SOL, "medium"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(TERRA, "xhigh"),
}

/** The lowest reasoning level a screen Assignment runs at under Codex. */
export const SCREEN_MINIMUM_THINKING: Thinking = "medium"

/**
 * The route of an Assignment that carries the screen capability, from the route-table row of its
 * role: GPT-6.1 Terra whatever the role (it sees the screen; the light specialists' Luna does not
 * run these Assignments), at the row's reasoning level or {@link SCREEN_MINIMUM_THINKING}, the
 * higher of the two.
 */
export const screenRoute = (row: RouteChoice): RouteChoice => {
  const higher =
    THINKING_RANK[row.thinking] >= THINKING_RANK[SCREEN_MINIMUM_THINKING]
      ? row.thinking
      : SCREEN_MINIMUM_THINKING
  return choice(TERRA, higher)
}
