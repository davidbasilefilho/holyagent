import type { RouteChoice, RouteKey, Thinking } from "../../config/schema.ts"

/** Kimi K3.1 Pro as Kimi Code names it: the model of the root and of visual and written work. */
export const KIMI_STRONG = "k3.1-pro"
/**
 * Kimi K3.2 Flash as Kimi Code names it: the model of every other specialist. Pi lists it from
 * `@earendil-works/pi-ai` 1.12.0.
 */
export const KIMI_FLASH = "k3.2-flash"

const kimi = (model: string, thinking: Thinking): RouteChoice => ({ model, thinking })

/**
 * The default route table, the Kimi table of `docs/guide/pi-providers.md`: the root, the two visual
 * and the two writing specialists (research and artifact review) on Kimi K3.1 Pro, the maintainer's
 * pick for writing; every other specialist on Kimi K3.2 Flash. Every row runs at high: neither
 * model has a medium level, Pi maps only low, high and max for them, and no route runs at low or
 * above `xhigh` (the maintainer's standing ceiling), so high is the only level a row can take.
 */
export const KIMI_ROUTES: Readonly<Record<RouteKey, RouteChoice>> = {
  // plans, decides and makes the final pass
  root: kimi(KIMI_STRONG, "high"),
  // reads and reports the layout
  "Explorer.map": kimi(KIMI_FLASH, "high"),
  // answers a narrow question from files
  "Explorer.lookup": kimi(KIMI_FLASH, "high"),
  // follows one flow through the code
  "Explorer.trace": kimi(KIMI_FLASH, "high"),
  // fetches one fact from documentation
  "Librarian.lookup": kimi(KIMI_FLASH, "high"),
  // gathers and compares sources: writing goes to Kimi K3.1 Pro first
  "Librarian.research": kimi(KIMI_STRONG, "high"),
  // bounded edits with a known recipe
  "Worker.mechanical": kimi(KIMI_FLASH, "high"),
  // writes the change that gets merged
  "Worker.implementation": kimi(KIMI_FLASH, "high"),
  // spans several systems and contracts
  "Worker.integration": kimi(KIMI_FLASH, "high"),
  // runs commands along a documented procedure
  "Worker.operations": kimi(KIMI_FLASH, "high"),
  // runs the gates and reports their output
  "Worker.validation": kimi(KIMI_FLASH, "high"),
  // root-cause work
  "Worker.debugging": kimi(KIMI_FLASH, "high"),
  // the root makes the final visual pass
  "Worker.visual": kimi(KIMI_STRONG, "high"),
  // the root makes the final visual pass
  "Reviewer.visual": kimi(KIMI_STRONG, "high"),
  // finds defects in the change
  "Reviewer.code": kimi(KIMI_FLASH, "high"),
  // judges whether the tests prove the behavior
  "Reviewer.testing": kimi(KIMI_FLASH, "high"),
  // checks records against evidence
  "Reviewer.audit": kimi(KIMI_FLASH, "high"),
  // judges trust boundaries
  "Reviewer.security": kimi(KIMI_FLASH, "high"),
  // judges instruction text against its requirements: writing goes to Kimi K3.1 Pro first
  "Reviewer.artifact": kimi(KIMI_STRONG, "high"),
}
