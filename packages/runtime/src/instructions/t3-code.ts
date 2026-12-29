import source from "./t3-code.md" with { type: "text" }

/** The T3 Code rules, which every host but Pi gets whole and only inside a T3 Code thread. */
export const T3_RULES: string = source.trim()

/** How each part of the rules that holds under Pi opens, in order. */
const PI_PARTS = [
  "# T3 Code",
  "You are working inside",
  "## Visuals",
  "Show a drawn or interactive",
  "- **Browser and devices**",
]

/**
 * The T3 Code rules of a Pi root. HolyAgent keeps T3 Code's tools off there but for the ones that
 * show something (`isDeactivatedT3Tool`), so only the parts on those apply. A part that is gone
 * from the source fails at load, so the tests and the build catch it.
 */
export const PI_T3_RULES: string = PI_PARTS.map((opening) => {
  const part = T3_RULES.split(/\n+/).find((line) => line.startsWith(opening))
  if (part === undefined) throw new Error(`t3-code.md: no part opens with "${opening}"`)
  return part
}).join("\n\n")
