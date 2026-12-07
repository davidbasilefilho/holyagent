import type { Thinking } from "../config/schema.ts"

/**
 * The reasoning levels from the least to the most; a record, so a level added to `Thinking` fails
 * the type-check here until it has a rank.
 */
export const THINKING_RANK: Readonly<Record<Thinking, number>> = {
  off: 0,
  minimal: 1,
  low: 2,
  medium: 3,
  high: 4,
  xhigh: 5,
  max: 6,
}

/**
 * The level one step below `thinking` among `levels` (a provider's selectable levels, from the
 * least to the most), or the lowest of them when `thinking` is already the lowest or is not listed
 * and nothing lies below it.
 */
export const stepDown = (thinking: Thinking, levels: ReadonlyArray<Thinking>): Thinking => {
  const below = levels.filter((level) => THINKING_RANK[level] < THINKING_RANK[thinking])
  return below.at(-1) ?? levels[0] ?? thinking
}
