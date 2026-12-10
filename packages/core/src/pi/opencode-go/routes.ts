import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"
import { MINIMAX_THINKING } from "../minimax/routes.ts"
import { ZAI_THINKING } from "../zai/routes.ts"

/** Pi's provider id for OpenCode Go's subscription, the `<provider>` of `--model`. */
export const OPENCODE_GO_PROVIDER_ID = "opencode-go"

/** MiniMax M4 as OpenCode Go names it: the strong model of the writers and explorers. */
export const GO_MINIMAX_STRONG = "minimax-m4"
/** MiniMax M3.1 Flash as OpenCode Go names it: the flash model of the light specialists. */
export const GO_MINIMAX_FLASH = "minimax-m3.1-flash"
/** GLM-5.4 as OpenCode Go names it: the strong model of the reviewers, a second model family. */
export const GO_GLM_STRONG = "glm-5.4"
/** GLM-5.3-Flash as OpenCode Go names it. */
export const GO_GLM_FLASH = "glm-5.3-flash"

/** The levels one OpenCode Go model takes: MiniMax's four, or the two GLM takes. */
export const openCodeGoThinking = (model: string): ReadonlyArray<Thinking> =>
  model.startsWith("glm-") ? ZAI_THINKING : MINIMAX_THINKING

const choice = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table of the OpenCode Go provider, with only MiniMax's and Z.ai's strong and
 * flash models that the subscription lists: the root, the heavy writers and explorers and the
 * visual writer on MiniMax M4; the light specialists on MiniMax M3.1 Flash; the reviewers on
 * GLM-5.4, so a change is judged by another model family than the one that wrote it. Pi maps only
 * `low`, `high` and `max` for GLM, and no route runs above `xhigh`, so GLM rows run at `high`; the
 * heavy MiniMax rows run at `xhigh`, the ceiling of every route.
 */
export const OPENCODE_GO_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: choice(GO_MINIMAX_STRONG, "high"),
  // reads and reports the layout
  "Explorer.map": choice(GO_MINIMAX_FLASH, "medium"),
  // answers a narrow question from files
  "Explorer.lookup": choice(GO_MINIMAX_FLASH, "medium"),
  // follows one flow through the code
  "Explorer.trace": choice(GO_MINIMAX_STRONG, "high"),
  // fetches one fact from documentation
  "Librarian.lookup": choice(GO_MINIMAX_FLASH, "medium"),
  // gathers and compares sources
  "Librarian.research": choice(GO_MINIMAX_STRONG, "high"),
  // bounded edits with a known recipe
  "Worker.mechanical": choice(GO_MINIMAX_FLASH, "medium"),
  // writes the change that gets merged
  "Worker.implementation": choice(GO_MINIMAX_STRONG, "xhigh"),
  // spans several systems and contracts
  "Worker.integration": choice(GO_MINIMAX_STRONG, "xhigh"),
  // runs commands along a documented procedure
  "Worker.operations": choice(GO_MINIMAX_FLASH, "medium"),
  // runs the gates and reports their output
  "Worker.validation": choice(GO_MINIMAX_FLASH, "medium"),
  // root-cause work needs the deepest reasoning
  "Worker.debugging": choice(GO_MINIMAX_STRONG, "xhigh"),
  // visual work needs a model with image input
  "Worker.visual": choice(GO_MINIMAX_STRONG, "medium"),
  // visual work needs a model with image input
  "Reviewer.visual": choice(GO_GLM_STRONG, "high"),
  // a missed defect costs more than the tokens
  "Reviewer.code": choice(GO_GLM_STRONG, "high"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": choice(GO_GLM_STRONG, "high"),
  // checks records against evidence
  "Reviewer.audit": choice(GO_GLM_STRONG, "high"),
  // judges trust boundaries
  "Reviewer.security": choice(GO_GLM_STRONG, "high"),
  // judges instruction text against its requirements
  "Reviewer.artifact": choice(GO_GLM_STRONG, "high"),
}
