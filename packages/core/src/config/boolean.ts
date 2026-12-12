// What 0.4.5 accepted for a boolean typed on a command line, kept so scripts and recorded setup
// lines that pass them still run. Only `true` and `false` are shown or documented.
const ALIASES: ReadonlyMap<string, boolean> = new Map([
  ["true", true],
  ["false", false],
  ["on", true],
  ["off", false],
  ["yes", true],
  ["no", false],
])

/**
 * Reads the text of a boolean setting or flag: `true` or `false`, and silently the `on`, `off`,
 * `yes` and `no` that 0.4.5 took, whatever their case and surrounding spaces. Any other text is
 * `undefined`, so the caller says what it takes (`true or false`).
 */
export const booleanFromText = (text: string): boolean | undefined =>
  ALIASES.get(text.trim().toLowerCase())
