/**
 * The rounds the site marks as deprecated: still viewable, but no longer the round to read or
 * evaluate. This is the one list. A later round becomes the current one by adding the round before
 * it here; the round list and the round pages read nothing else.
 */
export const DEPRECATED_ROUNDS: ReadonlyArray<string> = [
  "2026-12-web-1",
  "2026-12-web-2",
  "2026-12-web-3",
  "2026-12-web-4",
  "2026-12-web-5",
  "2026-12-web-6",
  "2026-12-web-7",
  "2026-12-web-8",
  "2026-12-web-9",
  "2026-12-web-10",
  "2026-12-web-11",
  "2026-12-web-12",
  "2026-12-web-13",
  "2026-12-web-14",
  "2026-12-web-15",
  "2026-12-web-16",
  "2026-12-web-17",
  "2026-12-web-18",
  "2026-12-web-19",
  "2026-12-web-20",
]

/** Whether the round with this id is deprecated; a repeat (`2026-12-web-5-r2`) goes with its round. */
export const isDeprecated = (id: string): boolean =>
  DEPRECATED_ROUNDS.includes(id.replace(/-r\d+$/, ""))
