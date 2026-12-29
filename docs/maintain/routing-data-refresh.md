# Refreshing the routing data

HolyAgent's model and effort routing rests on six CSV files under `pkg/core/src/routing/data/`. **Never hand-edit these CSVs or copy scores from aggregators.** Refresh them from the primary publisher pages with one command:

```sh
npm install -g playwright && npx playwright install chromium   # once, outside the repo
bunx --no-install mise run routing:refresh /path/to/new-empty-scratch-dir [optional-out-dir]
```

If Playwright is installed outside `NODE_PATH` and the global npm folder, set `PLAYWRIGHT_MODULE` to its `index.js`. The refresh requires network access to `artificialanalysis.ai`, `cognition.com`, `hub.harborframework.com`, `labs.scale.com`, `www.mypriors.com`, and `datasets-server.huggingface.co`. `mise run verify` never touches the network and runs offline tests only (`scripts/routing-data/build.test.ts`).

## Rules

1. **Primary sources only:** pull FrontierCode 2.0 from Cognition, Terminal-Bench 4.1 from HarborFramework (`leaderboard=4-1-0`), SWE-Atlas-QnA v1.1 (`key == "qna"`) from Scale AI, subscription cost per task (`"costBasis":"subscription"`) from MyPriors, the arena.ai boards from the dataset arena.ai publishes on Hugging Face, and the index method, cross-check scores, and calibration inputs from Artificial Analysis (AA). Aggregators and mirrors never replace publishers.
2. **Measured first, marked estimates only:** when a publisher has no row, the CSV cell stays `missing`. Never guess a value or store an estimate in a CSV. Only `pkg/core/src/routing/coding-index.ts` computes estimates—marked as `AA ratio`, `curve` (`ln(c(e) / c(max)) = k * ln(FC(e) / FC(max))`), or `calibrated`—never replacing a measured value and never estimating costs.
3. **One harness per index, fail closed:** all three components of an index must share the same harness, model, and effort. Because Terminal-Bench 4.1 and SWE-Atlas-QnA publish only at `max`, measured indices exist only at `max`; below `max`, FrontierCode 2.0 is always labelled `"1 of 3 components"`. Any non-200 HTTP response, empty board, schema change, or disappeared model stops the refresh before any CSV is written (`SourceIncomplete`, `SourceDecodeError`, or `BuildError`).

## Files

- `pkg/core/src/routing/data/{components,aa-components,index,cost,joined,arena}.csv`: the generated dataset.
- `pkg/core/src/routing/{primary-data,coding-index}.ts` and `pkg/core/src/pi/role-evidence.ts`: strict CSV decoders, estimation formulas, and evidence table generators.
- `scripts/routing-data/{refresh,browser,extract,arena,guard,build}.ts`: Playwright fetcher, Next.js `__next_f` payload extractors, the reader of the arena.ai dataset, validation guards, and CSV builder.
- `pkg/core/tests/{routing-primary-data,coding-index}.test.ts`: tests enforcing source URLs, preventing uncalibrated AA mixing, and requiring estimate markers.

## Steps of a refresh

`mise run routing:refresh` runs steps 2 through 8 automatically and saves the methodology page for step 1 (`aa-meth-coding.txt`). You perform steps 1 and 9 by hand:

1. **Check AA's Coding Agent Index v2.1 method:** open `https://artificialanalysis.ai/methodology/coding-agents-benchmarking` (saved as `aa-meth-coding.txt`) and check the index definition, the "Index Components" table, and the "Version History". If the version, a component, or a weight changed, **first** update the quotes in [routing-evidence.md](../reference/routing-evidence.md#aas-method), the benchmarks and model spellings in `scripts/routing-data/build.ts`, and the formula below:

   **`index = (FrontierCode score + Terminal-Bench 4.1 accuracy + SWE-Atlas-QnA score) / 3`** (each in percent, with no other normalization; use FrontierCode's rubric-weighted "Score", not "Pass rate").

2. **FrontierCode 2.0 (Cognition):** fetches `https://cognition.com/frontiercode` under **All reasoning levels** into `cog-lb.payload.json` and extracts `new_score`.
3. **Terminal-Bench 4.1 (HarborFramework):** fetches `https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0` into `tb41.rows.json` and extracts `metrics.accuracy`. Do not use the older Terminal-Bench 4.0 leaderboard (`leaderboard=4-0-0`).
4. **SWE-Atlas-QnA v1.1 (Scale AI):** fetches `https://labs.scale.com/leaderboard/swe-atlas` into `scale-atlas.variants.json` and uses only `key == "qna"`. Do not use the older v1.0 board (`sweatlas-qna`).
5. **AA published rows:** fetches `https://artificialanalysis.ai/agents/coding-agents` into `aa.variants.json`. `indexScore` goes only into `aa_published` in `index.csv` as a cross-check, and `mean.reward` goes only into `aa-components.csv` as an estimation input—never into `components.csv`.
6. **MyPriors subscription cost:** fetches `https://www.mypriors.com/models/<slug>?r=general&tab=effort` (throttled 20 seconds between requests to avoid HTTP 403) into `mp/costs.json`. Requires `"costBasis":"subscription"`; never use API prices or MyPriors' composite score.
7. **arena.ai boards:** asks the [dataset](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset) (CC BY 4.0) for the rows of the target models on WebDev (E5), Agent Task Outcome (E7), Vision (E9), Creative Writing (E10) and Text Coding (E11), one request a board, into `arena.rows.json`. The dataset lacks WebDev 3D (E6) and the Agent Steering Index (E8): its `agent_steerability` is another measure. Those two keep the last reading by hand, in `pkg/core/src/pi/role-evidence.ts`.
8. **Build:** joins the scores and costs, computing `points_per_dollar = round(index / cost)` where both are present, and writes all six CSVs.
9. **Check by hand and update `routing-evidence.md`:**
   - Spot-check `components.csv` and `cost.csv` against the visible pages, and explain every gap greater than about 1 point between `computed_index` and `aa_published` under [Differences from AA's published rows](../reference/routing-evidence.md#differences-from-aas-published-rows).
   - Regenerate the evidence tables with `UPDATE_ROUTING_EVIDENCE=1 bun test pkg/runtime/tests/routing-evidence.test.ts`, and update any shifted calibration or error assertions in `pkg/core/tests/coding-index.test.ts` after checking the diff.
   - Update prose dates, missing-source notes, and evidence strings in `pkg/core/src/pi/domains.ts` by hand.
   - Run `bunx --no-install mise run test` and `bunx --no-install mise run verify`. If the refreshed data points to a different effort or route, update the route table or document the maintainer's override—never alter the math to keep an old route.

## If a source blocks or changes

When a source fails, the refresh stops before writing and leaves the committed CSVs untouched. Never write `"blocked"` or any placeholder word into a CSV cell; only a measured number or `missing` is valid. Inspect the error and the saved files in the scratch directory (`*.txt`, `json-urls.json`, and `*.json`):

- **Blocked or empty page:** check the JSON endpoints in `json-urls.json` or the benchmark's GitHub repository, and update `scripts/routing-data/extract.ts`. If the publisher cannot be reached, leave the CSVs unchanged and record the blocked refresh date in `routing-evidence.md`.
- **Schema change or renamed model:** update `scripts/routing-data/extract.ts` or add the new spelling to `MODELS` in `scripts/routing-data/build.ts` alongside its tests, then run the refresh again.
- **Dropped model:** write to a separate output directory (`bun scripts/routing-data/refresh.ts <new-scratch-dir> <new-out-dir>`), inspect the diff against the committed CSVs, copy the files over once verified, and document in `routing-evidence.md` why the rows disappeared.
