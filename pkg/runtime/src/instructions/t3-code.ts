import source from "./t3-code.md" with { type: "text" }

/** The T3 Code rules, which every host but Pi gets whole and only inside a T3 Code thread. */
export const T3_RULES: string = source.trim()

const [opening, visuals] = T3_RULES.split(/\n+(?=## )/)
if (opening === undefined || visuals === undefined || !/^## .*visuals/i.test(visuals))
  throw new Error("t3-code.md: the first section is not the one on visuals")

/**
 * The T3 Code rules of a Pi root. HolyAgent keeps T3 Code's tools off there but for the ones that
 * show something (`isDeactivatedT3Tool`), so only what opens the text and the section on visuals
 * apply.
 */
export const PI_T3_RULES: string = `${opening}\n\n${visuals}`
