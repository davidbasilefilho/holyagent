const MARKER = /^\[(?:non-)?blocking\]\s*/i
const DIMENSION = /\s*\((?:behavior|regressions|tests|scope|style|repo-standards)\)$/i
const TRAILING = /[\s.,;:!?*_`]+$/
/** Emphasis marks and list markers (bullets, numbers, checkboxes, quotes) before a key. */
const LEADING = /^(?:[\s*_`>•+-]+|\d+[.)]\s+|\[[ xX]\](?=\s))+/

/**
 * A criterion or label as it is compared: case, spacing, hyphens and underscores (which read as
 * spaces: `agent-effort` is `Agent effort`), trailing punctuation, emphasis marks, a leading list
 * marker or `[blocking]` marker and a trailing `(dimension)` do not matter, so the prompt's own
 * form of a criterion (`[blocking] text (behavior)`) matches the bare text. Acceptance matches
 * report lines to criteria by it, and a goal refuses criteria that are the same by it.
 */
export const normalizedKey = (text: string): string =>
  text
    .replace(LEADING, "")
    .replace(MARKER, "")
    .replace(/\s+/g, " ")
    .replace(TRAILING, "")
    .replace(DIMENSION, "")
    .replace(TRAILING, "")
    .replace(/[-_\s]+/g, " ")
    .toLowerCase()
