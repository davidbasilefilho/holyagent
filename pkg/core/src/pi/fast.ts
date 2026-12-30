import type { PiProvider, RouteChoice, Thinking } from "../config/schema.ts"
import { type RoleTask, isReviewer } from "../domain/route.ts"
import { SOL } from "./codex/routes.ts"
import { KIMI_FLASH } from "./kimi/routes.ts"
import { MINIMAX_FLASH, MINIMAX_THINKING } from "./minimax/routes.ts"
import { GO_MINIMAX_FLASH, openCodeGoThinking } from "./opencode-go/routes.ts"
import { ROLE_CLASS } from "./role-class.ts"
import { stepDown, THINKING_RANK } from "./thinking.ts"
import { ZAI_FLASH, ZAI_THINKING } from "./zai/routes.ts"

const ASTRA_LEVELS: ReadonlyArray<Thinking> = ["medium", "high", "xhigh"]

/** What the `fast` profile knows about one provider's models. */
interface FastProfile {
  /** The provider's flash model; absent when every route runs one model (Codex) */
  readonly flash?: string
  /** The reasoning levels one of its models takes, from the least to the most. */
  readonly levels: (model: string) => ReadonlyArray<Thinking>
}

/**
 * The per-provider data of the reasoning floor and the `fast` profile, one entry per provider so a
 * provider added to `PiProvider` fails the type-check here until it has one: its flash model and
 * the levels each of its models may run at, under every profile. The floor is `low` for the model
 * of default work on Codex, `medium` elsewhere, and `high` for a model without a `medium` level
 * (both Kimi models and GLM, which Pi maps at low, high and max only). No route runs above `xhigh`
 * either: the profile only keeps or lowers a table row, so it keeps that ceiling.
 */
export const FAST_PROFILES: Readonly<Record<PiProvider, FastProfile>> = {
  "kimi-coding-global": { flash: KIMI_FLASH, levels: () => ["high", "max"] },
  "openai-codex": {
    levels: (model) => (model === SOL ? ["low", ...ASTRA_LEVELS] : ASTRA_LEVELS),
  },
  minimax: { flash: MINIMAX_FLASH, levels: () => MINIMAX_THINKING },
  zai: { flash: ZAI_FLASH, levels: () => ZAI_THINKING },
  "opencode-go": { flash: GO_MINIMAX_FLASH, levels: openCodeGoThinking },
}

/** The highest of `levels` that does not exceed `thinking`, or the lowest of them when all do. */
const clamp = (thinking: Thinking, levels: ReadonlyArray<Thinking>): Thinking =>
  levels.findLast((level) => THINKING_RANK[level] <= THINKING_RANK[thinking]) ??
  levels[0] ??
  thinking

/**
 * A role's route under the `fast` profile, from its row in the provider's table. Light and visual
 * roles keep their row. A heavy reviewer keeps its model at one level lower, so it stays on the
 * provider that is independent of the writers; every other heavy role moves to the provider's flash
 * model at the row's level (as far as the flash model takes it), or, where the provider has no
 * flash model, one level lower. The root is not a role and is never passed here.
 */
export const fastRoute = (provider: PiProvider, role: RoleTask, row: RouteChoice): RouteChoice => {
  if (ROLE_CLASS[role] !== "heavy") return row
  const { flash, levels } = FAST_PROFILES[provider]
  if (flash === undefined || isReviewer(role))
    return { ...row, thinking: stepDown(row.thinking, levels(row.model)) }
  return { ...row, model: flash, thinking: clamp(row.thinking, levels(flash)) }
}
