import { join } from "node:path"

import { PRICE_ROWS, type PriceRow } from "@holyagent/core/pricing/prices.ts"

// The Blood program prices the calls of an agent by the table of the TypeScript, which it cannot
// read while it builds, so its copy of the prices it needs is written here.

/** A number as Blood writes an `f64`. */
const float = (value: number) => {
  if (/e/i.test(String(value))) throw new Error(`${value}: a price with an exponent`)
  return Number.isInteger(value) ? `${value}.0` : String(value)
}

/** The fields of `Prices` that the row gives; the others stay `.None`. */
const prices = (row: PriceRow) => {
  const fields = [
    ["input", row.input],
    ["cache_read", row.cacheRead],
    ["written", row.cacheWrite5m],
    ["written_for_an_hour", row.cacheWrite1h],
    ["output", row.output],
    ["fast_input", row.fastInput],
    ["fast_output", row.fastOutput],
    // A model without the choice always costs what is listed.
    ["in_us", row.usMultiplier === "none" ? 1 : row.usMultiplier],
  ] as const
  return `Prices { ${fields
    .flatMap(([name, value]) =>
      typeof value === "number" ? [`${name}: .Some(${float(value)})`] : [],
    )
    .join(", ")} }`
}

// As in `pricesOf`, the first row of a model counts, and the long tier of the same provider.
const standard = new Map<string, PriceRow>()
for (const row of PRICE_ROWS)
  if (row.tier === "standard" && !standard.has(row.model)) standard.set(row.model, row)

const listed = [...standard.values()].map((row) => {
  const long = PRICE_ROWS.find(
    ({ model, provider, tier }) =>
      model === row.model && provider === row.provider && tier === "long",
  )
  const more =
    long === undefined
      ? ""
      : `, long: .Some(LongPrices { above: ${long.abovePromptTokens}, prices: ${prices(long)} })`
  return `        ${JSON.stringify(row.model)} => .Some(Listed { retrieved: ${JSON.stringify(row.retrieved)}, usual: ${prices(row)}${more} })`
})

await Bun.write(
  join(import.meta.dir, "../../usage/prices.blood"),
  `/// The price lists. \`mise run build\` writes this file from pkg/core/src/pricing/data/api-prices.csv, which
/// \`mise run pricing:refresh\` writes from the pages of the vendors.
namespace usage

/// The prices of a model by the name that \`listed_name\` gives.
priv fn listed_prices(name: str) -> Option<Listed> {
    match name {
${listed.join("\n")}
        _ => .None
    }
}
`,
)
