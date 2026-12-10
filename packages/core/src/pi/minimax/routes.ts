import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"

/** Pi's provider id for MiniMax's Token Plan (M Plan) endpoint, the `<provider>` of `--model`. */
export const MINIMAX_PROVIDER_ID = "minimax"

/** MiniMax-M4, the strong model: 1M context, thinking always on, depth set by the effort level. */
export const MINIMAX_STRONG = "MiniMax-M4"
/** MiniMax-M3.1-Flash, the flash model: 1M context, tunable thinking. */
export const MINIMAX_FLASH = "MiniMax-M3.1-Flash"

/**
 * The levels MiniMax's models run at, from the least to the most. M4's thinking cannot be turned
 * off, and no Pi route runs below `medium`, so `off`, `minimal` and `low` are not offered. No route
 * runs above `xhigh` either (the maintainer's standing ceiling), so a table row never names `max`.
 */
export const MINIMAX_THINKING: ReadonlyArray<Thinking> = ["medium", "high", "xhigh", "max"]

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the MiniMax provider, with only its strong and flash models: the root
 * on M4 at high; the light specialists (map, lookup, mechanical, operations, validation) on M3.1
 * Flash at medium; the heavy ones (trace, research, implementation, integration, debugging and the
 * non-visual reviews) on M4 at high or xhigh, the ceiling of every route; the visual ones on M4,
 * which takes images.
 */
export const MINIMAX_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: choice(MINIMAX_STRONG, "high"),
  // reads and reports the layout
  "Explorer.map": choice(MINIMAX_FLASH, "medium"),
  // answers a narrow question from files
  "Explorer.lookup": choice(MINIMAX_FLASH, "medium"),
  // follows one flow through the code
  "Explorer.trace": choice(MINIMAX_STRONG, "high"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(MINIMAX_FLASH, "medium"),
  // gathers and compares sources
  "Librarian.research": choice(MINIMAX_STRONG, "high"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(MINIMAX_FLASH, "medium"),
  // writes the change that gets merged
  "Worker.implementation": choice(MINIMAX_STRONG, "xhigh"),
  // spans several systems and contracts
  "Worker.integration": choice(MINIMAX_STRONG, "xhigh"),
  // runs commands along a documented procedure
  "Worker.operations": choice(MINIMAX_FLASH, "medium"),
  // runs the gates and reports their output
  "Worker.validation": choice(MINIMAX_FLASH, "medium"),
  // root-cause work needs the deepest reasoning
  "Worker.debugging": choice(MINIMAX_STRONG, "xhigh"),
  // visual work needs a model with image input
  "Worker.visual": choice(MINIMAX_STRONG, "medium"),
  // visual work needs a model with image input
  "Reviewer.visual": choice(MINIMAX_STRONG, "medium"),
  // a missed defect costs more than the tokens
  "Reviewer.code": choice(MINIMAX_STRONG, "xhigh"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(MINIMAX_STRONG, "high"),
  // checks records against evidence
  "Reviewer.audit": choice(MINIMAX_STRONG, "high"),
  // judges trust boundaries
  "Reviewer.security": choice(MINIMAX_STRONG, "xhigh"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(MINIMAX_STRONG, "high"),
}
