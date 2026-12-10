import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"

/** Pi's provider id for the Z.ai Coding Plan (global endpoint), the `<provider>` of `--model`. */
export const ZAI_PROVIDER_ID = "zai"

/** GLM-5.4, the strong model: 1M context, reasoning with low, high and max levels. */
export const ZAI_STRONG = "glm-5.4"
/** GLM-5.3-Flash, the flash model: 1M context, the same reasoning levels at a fraction of the cost. */
export const ZAI_FLASH = "glm-5.3-flash"

/**
 * The levels the GLM models run at, from the least to the most. Pi's catalog maps `low`, `high` and
 * `max` for them (`medium` and `xhigh` have no mapping). No Pi route runs below `medium`, so the
 * floor is `high`, and none runs above `xhigh` (the maintainer's standing ceiling), so `high` is
 * also the only level a table row takes.
 */
export const ZAI_THINKING: ReadonlyArray<Thinking> = ["high", "max"]

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the Z.ai provider, with only its strong and flash models: the root on
 * GLM-5.4 at high; the light specialists on GLM-5.3-Flash at high, the floor, since GLM has no
 * medium level; the heavy ones on GLM-5.4 at high, the highest level at or below `xhigh` that Pi
 * maps for it; the visual ones on GLM-5.4, which takes images.
 */
export const ZAI_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: choice(ZAI_STRONG, "high"),
  // reads and reports the layout
  "Explorer.map": choice(ZAI_FLASH, "high"),
  // answers a narrow question from files
  "Explorer.lookup": choice(ZAI_FLASH, "high"),
  // follows one flow through the code
  "Explorer.trace": choice(ZAI_STRONG, "high"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(ZAI_FLASH, "high"),
  // gathers and compares sources
  "Librarian.research": choice(ZAI_STRONG, "high"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(ZAI_FLASH, "high"),
  // writes the change that gets merged
  "Worker.implementation": choice(ZAI_STRONG, "high"),
  // spans several systems and contracts
  "Worker.integration": choice(ZAI_STRONG, "high"),
  // runs commands along a documented procedure
  "Worker.operations": choice(ZAI_FLASH, "high"),
  // runs the gates and reports their output
  "Worker.validation": choice(ZAI_FLASH, "high"),
  // root-cause work needs the deepest reasoning
  "Worker.debugging": choice(ZAI_STRONG, "high"),
  // visual work needs a model with image input
  "Worker.visual": choice(ZAI_STRONG, "high"),
  // visual work needs a model with image input
  "Reviewer.visual": choice(ZAI_STRONG, "high"),
  // a missed defect costs more than the tokens
  "Reviewer.code": choice(ZAI_STRONG, "high"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(ZAI_STRONG, "high"),
  // checks records against evidence
  "Reviewer.audit": choice(ZAI_STRONG, "high"),
  // judges trust boundaries
  "Reviewer.security": choice(ZAI_STRONG, "high"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(ZAI_STRONG, "high"),
}
