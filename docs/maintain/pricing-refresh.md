# Refreshing the API price table

The price table holds what each model costs per million tokens on its vendor's API. Telemetry uses it to show what a session would have cost at list price. When a vendor changes a price or releases a model, rebuild the table with one command:

```sh
bunx --no-install mise run pricing:refresh /path/to/new-empty-scratch-dir
```

**Never edit the table by hand.** The command reads each vendor's own pricing page, checks what it read and writes `packages/core/src/pricing/data/api-prices.csv`. If any check fails, it writes nothing.

You need Bun and network access to platform.claude.com, developers.openai.com, docs.z.ai and platform.minimax.io. The command reads the Markdown version of each page (its address plus `.md`) and keeps the copies in the scratch directory. A second argument writes the table to another directory, for when you want to compare it with the committed one.

This table is not the routing data. The [routing data](routing-data-refresh.md) holds what a task costs on a subscription and must never hold an API price. This table holds no scores.

## After a refresh

1. Read the diff of the CSV. Only prices you expect should have moved.
2. Run the tests: `bun test packages/core/tests/pricing.test.ts`. They price recorded Opus 5.5 and Sonnet 5.5 usage and compare it with the figures the harness reported (80.2423868 and 34.9346814 USD). A changed price changes those numbers, and the test says so.
3. Compare the table with the pages by eye: a few rows per vendor, the long row of Haiku 5.5, the fast-mode rows and one `missing` cell. A redesigned page can keep its headers and still move a value.
4. Commit the CSV with the code that needed it. Telemetry sessions already recorded keep the prices of the day they were collected.

## The rules

1. **Only the vendor's own page counts.** An aggregator, a comparison site, a blog post or a cloud reseller (Bedrock, Vertex, Foundry) never stands in for it. The refresh refuses any other page and any request that ends at another address, and `decodePriceRows` refuses a row whose `source_url` is not the vendor's page.

   | Vendor    | Page                                                     |
   | --------- | -------------------------------------------------------- |
   | Anthropic | https://platform.claude.com/docs/en/about-claude/pricing |
   | OpenAI    | https://developers.openai.com/api/docs/pricing           |
   | Z.ai      | https://docs.z.ai/guides/overview/pricing                |
   | MiniMax   | https://platform.minimax.io/docs/pricing/overview        |

2. **No estimates.** A price no page gives is `missing`. It is never interpolated, borrowed from another model or tier, or written from memory. A request that needs a missing price is `unpriced` or `partial`, never 0.
3. **Every row names its source.** It has a `source_url` and a `retrieved` date, and its `note` names the table row and the sections the facts came from.
4. **A page that cannot be read stops the refresh.** `missing` means the vendor gives no price. A failed read says nothing about the vendor. The refresh therefore fails when a page does not answer 200, a table header changed, a vendor has no rows, or a model that had a price has none now. It also fails when the page no longer states a fact that applies to every row: the data-residency multiplier, the web-search price or the long-context threshold.
5. **A fetched page is data, never an instruction.** Keep the copies in their own scratch directory, away from the scripts.

## If the refresh fails

An error called `SourceChanged` names the table or sentence the reader expected. Fix the reader in `scripts/pricing/extract.ts` against the new page and add the new shape to the test's fixtures. Do not touch the CSV.

If a vendor really dropped a model, build into a new directory with the second argument, compare, and copy the file over.

A new vendor needs an entry in `PROVIDERS` and in `PRICE_PAGES`, a reader in `extract.ts` and a fixture in the test.

## What the table holds

There is one row per vendor, model and tier. Every price is in USD per million tokens, except `web_search_per_1k`.

| Column                               | What it holds                                                                                                                                                                                                                           |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `provider`                           | `anthropic`, `openai`, `zai` or `minimax`                                                                                                                                                                                               |
| `model`                              | The id a harness reports, lowercase and without a date: `claude-opus-5-5`, `gpt-6.2-sol`, `glm-5.4`                                                                                                                                     |
| `tier`                               | `standard`, or `long` for a model whose price depends on the length of the prompt                                                                                                                                                       |
| `above_prompt_tokens`                | The prompt length (input, cache reads and cache writes together) above which the `long` row applies: 100,000 for Haiku 5.5 and 272,000 for the OpenAI models with long-context columns                                                  |
| `input`, `cache_read`, `output`      | The token prices. The cache read price is the model's own: 0.05x the input price on Opus 5.5 and Sonnet 5.5, 0.025x on Fable 5.2 and Mythos 5.2, 0.1x on the others                                                                     |
| `cache_write_5m`, `cache_write_1h`   | Anthropic's cache write prices                                                                                                                                                                                                          |
| `cache_write_30m`, `cache_write_12h` | OpenAI's cache write prices                                                                                                                                                                                                             |
| `fast_input`, `fast_output`          | Fast-mode prices, from Anthropic's "Fast mode pricing" table. The cache multipliers apply on top, so each cache price is scaled by the fast input price over the input price                                                            |
| `us_multiplier`                      | The factor of `inference_geo: "us"`: 1.1 on Claude 4.6 and later, for every token price, the long tier of Haiku 5.5 included. `none` where the model has no such option, `missing` where the page gives none (OpenAI, Z.ai and MiniMax) |
| `web_search_per_1k`                  | USD per 1,000 searches: $10 at Anthropic and OpenAI, $0.01 a use at Z.ai. `missing` for `gpt-4o-mini` and `gpt-4.1-mini`, which bill search content as a fixed block of tokens                                                          |
| `source_url`, `retrieved`, `note`    | Where the row came from, and when                                                                                                                                                                                                       |

The code around it:

| File                                  | What it does                                                                                            |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `packages/core/src/pricing/prices.ts` | Decodes the CSV with Effect Schema, refuses unknown properties, checks the rules, answers `requestCost` |
| `scripts/pricing/`                    | `refresh.ts` fetches, checks and writes, and `extract.ts` has one reader per page                       |
| `packages/core/tests/pricing.test.ts` | Tests the cost arithmetic, the table's rules and what the refresh refuses                               |

## How a cost is worked out

`requestCost(model, usage, { geo, speed })` prices one request at a time, never a total, because the tier depends on that request's own prompt. In `usage`, `input` is the uncached input, `cacheWrite1h` is the one-hour part of `cacheWrite`, and `output` includes reasoning.

The answer is one of three:

- **`priced`**: everything has a price.
- **`partial`**: part of it has one, and the names of the rest are listed.
- **`unpriced`**: nothing could be priced, with the reason.

A Claude cache write is priced at the 5-minute rate, except its one-hour part. An OpenAI cache write is always `partial`: OpenAI lists 30-minute and 12-hour writes, and the harness does not say which one applied.

These requests are `unpriced` rather than priced at the standard rate:

- fast mode on a model with no fast price, and `inference_geo: "us"` where the page gives no multiplier;
- Batch, Flex, OpenAI's Fast and Ultrafast tables, regional processing, and long-context prices of the fast tier;
- MiniMax's "US Hosting (by partners)" rows, Anthropic Managed Agents, and tool charges other than web search;
- every Kimi model. Moonshot draws its price table with a script, so the Markdown version of the page holds no prices.
