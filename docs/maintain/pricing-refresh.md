# Refreshing the API price table

`pkg/core/src/pricing/data/api-prices.csv` stores vendor API list prices per million tokens for telemetry cost comparison (never mixed with subscription [routing data](routing-data-refresh.md)). **Never edit the CSV by hand.**

```sh
bunx --no-install mise run pricing:refresh /path/to/new-empty-scratch-dir [optional-out-dir]
```

## Sources and rules

1. **Vendor pages only** (fetches `.md` versions into the scratch dir; refuses redirects, aggregators, or cloud resellers):
   - Anthropic: `https://platform.claude.com/docs/en/about-claude/pricing`
   - OpenAI: `https://developers.openai.com/api/docs/pricing`
   - Z.ai: `https://docs.z.ai/guides/overview/pricing`
   - MiniMax: `https://platform.minimax.io/docs/pricing/overview`
   - Moonshot: `https://platform.kimi.ai/docs/guide/kimi-k3-2-flash-quickstart`, which states the price of Kimi K3.2 Flash alone. The price list itself draws its numbers with a script, so the other Kimi models have no row.
2. **No estimates:** unpublished prices stay `missing` (priced as `unpriced` or `partial`, never `0`).
3. **Fail closed:** non-200 responses, changed headers, missing global multipliers/thresholds, or lost model prices fail (`SourceChanged`) without writing the CSV. Fix `scripts/pricing/extract.ts` and test fixtures instead of hand-editing.
4. **Provenance:** every row records `source_url`, `retrieved`, and `note`.

## After a refresh

1. Inspect the CSV diff.
2. Run `bun test pkg/core/tests/pricing.test.ts` (checks arithmetic, schema rules, and recorded Opus 5.5 / Sonnet 5.5 fixtures: 80.2423868 and 34.9346814 USD).
3. Spot-check rows against vendor pages by eye (including Haiku 5.5 `long`, fast-mode rows, and `missing` cells).
4. Run `mise run build`, which writes the prices for the program in Blood into `pkg/usage/prices.blood`. `bun test pkg/usage/tests` fails while that file has other prices than the CSV.
5. Commit the CSV and what the build wrote.

## Schema and pricing behavior

Columns: `provider` (`anthropic`, `openai`, `zai`, `minimax`, `moonshot`), `model` (lowercase, undated), `tier` (`standard` or `long`), `above_prompt_tokens` (100,000 Haiku 5.5; 272,000 OpenAI long-context models), `input`, `cache_read`, `output`, `cache_write_5m`, `cache_write_1h`, `cache_write_30m`, `cache_write_12h`, `fast_input`, `fast_output`, `us_multiplier` (1.1 on Claude 4.6+), `web_search_per_1k`, `source_url`, `retrieved`, `note`.

`requestCost(model, usage, { geo, speed })` in `pkg/core/src/pricing/prices.ts` prices single requests as `priced`, `partial` (e.g. OpenAI cache writes where 30m vs 12h is unknown), or `unpriced` (fast mode without fast price, unsupported `us` geo, Batch/Flex, or a Kimi model other than K3.2 Flash).
