/**
 * The rounds the site marks as deprecated: still viewable, but no longer the round to read or
 * evaluate. This is the one list. A later round becomes the current one by adding the round before
 * it here; the round list and the round pages read nothing else.
 */
export const DEPRECATED_ROUNDS: ReadonlyArray<string> = [
  "2026-12-web-1",
  "2026-12-web-2",
  "2026-12-web-3",
]

/** Whether the round with this id is deprecated. */
export const isDeprecated = (id: string): boolean => DEPRECATED_ROUNDS.includes(id)
