import type { RoleTask } from "../domain/route.ts"
import { ROLE_DOMAIN } from "./domains.ts"

/**
 * How demanding a role is, which decides how the `fast` profile moves it:
 *
 * - `light`: lookups, maps, mechanical edits, command procedures and gate runs; the provider's flash
 *   model at a medium level.
 * - `heavy`: tracing, research, implementation, integration, debugging and every non-visual review;
 *   the provider's strong model at a high or max level.
 * - `visual`: the two visual roles; a strong model that takes image input.
 */
export type RoleClass = "light" | "heavy" | "visual"

/** The class of every role, derived from its domain (`domains.ts`), so the two cannot disagree. */
export const ROLE_CLASS: Readonly<Record<RoleTask, RoleClass>> = Object.fromEntries(
  Object.entries(ROLE_DOMAIN).map(([role, domain]) => [
    role,
    domain === "light" ? "light" : domain === "visual" ? "visual" : "heavy",
  ]),
) as Record<RoleTask, RoleClass>
