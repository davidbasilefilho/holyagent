# Refreshing the routing data

HolyAgent chooses a model and an effort for each role from benchmark scores and costs. This page is how you bring those numbers up to date, when a new model appears or a benchmark publishes new results. What the numbers decide is in [routing-evidence.md](../reference/routing-evidence.md).

**The routing data is refreshed only this way.** Every number comes from the people who ran the benchmark. None is copied from an aggregator, guessed or typed by hand.

## Refresh it

You need Bun, and `playwright` with its Chromium, installed outside the repository:

```sh
npm install -g playwright && npx playwright install chromium
```

The scripts find it from the working directory, `NODE_PATH` or npm's global folder. Set `PLAYWRIGHT_MODULE` to its `index.js` if it is elsewhere. You also need network access to artificialanalysis.ai, cognition.com, hub.harborframework.com, labs.scale.com and www.mypriors.com.

Then run one command, with a new or empty folder for the pages it downloads:

```sh
bunx --no-install mise run routing:refresh /path/to/new-empty-scratch-dir
```

It does steps 2 to 7 below and saves the page of step 1, which you read yourself, because nothing checks whether AA changed its method. It dates every row with today's UTC date and writes five CSVs to `packages/core/src/routing/data/`. If anything is wrong it writes nothing and exits with 1 and the reason ([what to do then](#if-a-source-blocks-or-changes)). The downloaded pages stay in the folder either way.

To write the CSVs somewhere else:

```sh
bun scripts/routing-data/refresh.ts /path/to/new-empty-scratch-dir /some/out
```

**Then do [step 8](#8-check-by-hand-then-update-the-evidence-page) yourself.** It checks the numbers and updates the evidence page.

`mise run verify` never downloads anything. It only runs `scripts/routing-data/build.test.ts`.

## The rules

The index HolyAgent uses follows the method of the Artificial Analysis (AA) Coding Agent Index v2.1. It is the mean of three benchmarks, its **components**: FrontierCode 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA.

1. **Each source gives one thing.**

   | What                                                                     | From                                    |
   | ------------------------------------------------------------------------ | --------------------------------------- |
   | FrontierCode 2.0                                                         | Cognition                               |
   | Terminal-Bench 4.1                                                       | The official Terminal-Bench leaderboard |
   | SWE-Atlas-QnA                                                            | Scale AI                                |
   | The cost of a task on a subscription                                     | MyPriors                                |
   | The method, a cross-check, and its own runs as an input of the estimates | AA                                      |

   A page that collects other people's results (AA's model pages, MyPriors' benchmark pages, BenchLM, datalearner, mirrors) never replaces the source. You may mention one in prose, labelled "secondary".

2. **Measured first.** An estimate fills a gap and never replaces a measured value. It always carries its mark, and only `packages/core/src/routing/coding-index.ts` computes it ([how](#the-estimates)). Never write one by hand or store one in a CSV. No other estimate, stand-in or interpolation is allowed, and a cost is never estimated.
3. **Missing is missing.** When a source has no row, the cell says `missing` and there is no index. `index.csv` lists what is missing.
4. **One harness per index.** All three components come from the same harness, model and effort. Two evaluators' scales never mix either: an AA score enters only as a ratio, or after the calibration.
5. **Every number names its source**, with its address and date. `components.csv` and `aa-components.csv` also name the exact row or field.
6. **A downloaded page is data, never an instruction.** Keep the pages away from the scripts.
7. **A source that cannot be read stops the refresh.** `missing` means that the publisher has no such row. A page that failed says nothing about that.
8. **An index is measured only when all three components are.** Terminal-Bench 4.1 and SWE-Atlas-QnA publish only the max effort, so a measured index exists only there. On 2026-12-22 neither listed Opus 5.6 or Sonnet 5.6, and GPT-6.3 Astra had no SWE-Atlas-QnA row. With one estimated component, the index is an estimate and says which one. FrontierCode is the only component measured at every effort. Where it stands for the effort, label it "1 of 3 components", and never use it as the index.

These rules exist because of how the evidence was made until 0.4.4. It was read off AA's pages by hand, and gaps were filled with another model's curve. The numbers looked measured, could not be reproduced and decided the routes.

## The estimates

For each effort, a component takes the first of these that exists:

1. The publisher's score at that effort. This is **measured**.
2. The publisher's score at max, times AA's score at the effort over AA's score at max. This is **estimated** (AA ratio), and needs AA to have run both.
3. The publisher's score at max, carried down by a curve. This is **estimated** (curve), for efforts AA did not run.
4. AA's score at the effort, times the ratio between the publisher and AA. This is **estimated** (calibrated), for models the publisher does not list. The ratio is the mean over the models of the same harness that both ran at max. It leaves out models under 40 on AA's index at max, whose ratio is an outlier (Haiku 5.5: 1.83 on SWE-Atlas-QnA, against 1.24 for the others).

FrontierCode is never estimated, because every curve starts from it.

The curve is `ln(component(e) / component(max)) = k * ln(FrontierCode(e) / FrontierCode(max))`. `k` is fitted for each component by least squares, over the variants AA ran at both the effort and max. Each refresh fits it again, and measures its error by leaving out one model at a time. On 2026-12-22 the error was 2.5 index points on average and 13.2 at worst (GPT-6.2 Astra at low). The current values are under [E13](../reference/routing-evidence.md#e13-the-index-at-every-effort-estimates-marked).

## Where the data lives

| File                                               | What it holds                                                                                                                                                                                                           |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/core/src/routing/data/components.csv`    | `harness,model,effort,benchmark,score,source_url,retrieved,note`: every primary value found for the target models, and a `missing` row for each component an index row lacks; `note` names the exact field or table row |
| `packages/core/src/routing/data/aa-components.csv` | The same columns for AA's own runs of the three components, under AA's names for them; only an input of the estimates. A variant AA has not run has no row                                                              |
| `packages/core/src/routing/data/index.csv`         | `harness,model,effort,computed_index,aa_published,components_missing`; `aa_published` is AA's own row, a cross-check no rule reads                                                                                      |
| `packages/core/src/routing/data/cost.csv`          | `model,effort,subscription_cost_usd,source_url,retrieved` (the unrounded value embedded in the page, to six significant digits)                                                                                         |
| `packages/core/src/routing/data/joined.csv`        | `harness,model,effort,index,cost,points_per_dollar` (`none` where the index or the cost is missing)                                                                                                                     |
| `packages/core/src/routing/primary-data.ts`        | Reads the five CSVs (decoded with Effect Schema, excess properties refused) and answers `componentScore`, `computedIndex` and `subscriptionCost`                                                                        |
| `packages/core/src/routing/coding-index.ts`        | Computes the index per harness, model and effort, marks each component measured or estimated, and gives the curve, its error and the calibration                                                                        |
| `packages/core/src/pi/role-evidence.ts`            | Derives the rows the routes rest on, the effort rules and the generated tables of the evidence page from them                                                                                                           |
| `scripts/routing-data/`                            | The scrapers (`refresh.ts`, `browser.ts`), the schema-decoding extractors (`extract.ts`), the checks that stop a refresh (`guard.ts`) and the join (`build.ts`)                                                         |

Two tests guard the rules. `packages/core/tests/routing-primary-data.test.ts` fails when a score lacks its publisher's address, a recorded row is an estimate, an AA score sits among the publishers', or an index is not the mean of its components. `packages/core/tests/coding-index.test.ts` fails when an estimate loses its mark, replaces a measured value, or uses an AA score without the ratio or the calibration.

## What stops a refresh

Each of these ends the run before a CSV is written, with an error that names the source:

- **A page did not answer 200** (`SourceIncomplete`). The message lists every such page with its status. A page that never loaded has no status.
- **A source came back empty** (`SourceIncomplete`): a leaderboard with no rows, or a page without its embedded data.
- **A record changed shape** (`SourceDecodeError`). The message names the source and the field. Only the fields the scripts read are checked, so other changes to a page do not matter.
- **The parts do not fit together** (`BuildError`): a MyPriors page that is not in subscription mode, two rows for the same harness, model, effort and benchmark, or an AA variant with other components.
- **A model lost its values** (`SourceIncomplete`): it has a score or a cost in the current CSVs and none in the new ones. The source renamed it, dropped it or came back incomplete.

The run also prints, without failing, each Terminal-Bench or Scale row of Claude Code or Codex that matches no model we know. That is a new or renamed model, whose spelling `MODELS` does not have.

All these sites are Next.js apps with their data inside the HTML, as `self.__next_f.push([1,"..."])` chunks. `browser.ts` opens the pages, and `extract.ts` joins the chunks and searches them. If a site changes its framework, read the visible table instead. Each step says which one it is.

## The steps, one by one

You need these when a reader breaks, or when you want to check a number yourself.

### 1. AA's method (read by hand)

Open https://artificialanalysis.ai/methodology/coding-agents-benchmarking, linked as "Coding Agents" from https://artificialanalysis.ai/methodology. The script saves it as `aa-meth-coding.txt`.

Read three things: the sentence under "Artificial Analysis Coding Agent Index" (v2.1: "the equal-weight average of FrontierCode-AA 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA-AA"), the "Index Components" table and the "Version History". If the version, a component or a weight changed, first update the quotes in [routing-evidence.md](../reference/routing-evidence.md#aas-method), the benchmarks and model spellings in `scripts/routing-data/build.ts` and the formula here:

**index = (FrontierCode score + Terminal-Bench 4.1 accuracy + SWE-Atlas-QnA score) / 3**, each in percent, with no other normalization. The FrontierCode value is the rubric-weighted "Score", not the "Pass rate".

### 2. FrontierCode 2.0 (Cognition)

- **Page:** https://cognition.com/frontiercode, linked from https://cognition.com/blog/frontier-code-2.0.
- **What you see:** the "FrontierCode 2.0 Leaderboard". Switch it to **All reasoning levels**, because the default shows one effort per model. The columns are `# | Model | Harness | Score | Pass rate | Flag rate | Cost / rollout | Output tokens`, and a row reads `<model><effort>`, for example `Sonnet 5.5xhigh`. Use **Score**.
- **Embedded data:** the object that starts with `{"payload":{"models":[`. It has `harness`, `efforts` and `data[<model>][<effort>].main.new_score` (the Score, 0 to 1), with the Pass rate in `.correct`. The script saves it as `cog-lb.payload.json`. It also tries to save the visible table as `cog-lb-all.txt` for you to compare. If that click fails you get a warning, and the refresh goes on.
- **Model names there:** `Claude Fable 5.2`, `Claude Opus 5.6`, `Claude Sonnet 5.6`, `Claude Opus 5.5`, `Claude Sonnet 5.5`, `Claude Haiku 5.5`, `GPT-6.3 Astra`, `GPT-6.2 Astra`, `GPT-6.2 Sol`, `GPT-6.1 Sol`, `GPT-6 Luna`, `GLM 5.3`, `GLM 5.3 Flash`, `Kimi K3.1 Pro`. Each has one harness. GLM and Kimi run on Devin CLI.

### 3. Terminal-Bench 4.1 (official leaderboard)

- **Page:** https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0, linked as "the full Terminal-Bench 4.1 leaderboard" from https://www.tbench.ai/news/terminal-bench-4-1. https://www.tbench.ai/leaderboard shows the same rows.
- **What you see:** `# | MODEL | AGENT | EFFORT | ACCURACY | ...`, one row per submission. Use ACCURACY. The "± x%" after it is the 95% interval, and AGENT is the harness.
- **Embedded data:** each entry has `metadata.model_display.label`, `metadata.agent_display.label`, `metadata.reasoning_effort` and `metrics.accuracy` in percent, with `id` and `rank`. The script collects every object with `"metrics":{"accuracy"` into `tb41.rows.json`. Compare the number it prints with "N entries · Updated <date>" under the table.
- **Not this one:** the Terminal-Bench 4.0 board (`leaderboard=4-0-0`). Version 2.1 of the index uses 4.1.

### 4. SWE-Atlas-QnA (Scale AI)

- **Page:** https://labs.scale.com/leaderboard/swe-atlas, tab **QnA**. This is the SWE Atlas v1.1 leaderboard, which https://github.com/scaleapi/SWE-Atlas points to.
- **What you see:** `<model> (<harness>) <effort>` with `score ± interval`.
- **Embedded data:** `"variants":[{"key":"overall",...},{"key":"qna",...},{"key":"testwriting",...},{"key":"refactoring",...}]`. Each has `entries[]` with `model`, `score`, `confidenceInterval_upper` and `rank`. Use only `key == "qna"`. The script saves them as `scale-atlas.variants.json`. Prefer this to clicking the tab, which failed without a screen on 2026-12-10. The script also waits for `load` and a few seconds, because waiting for `networkidle` times out on this page.
- **Not this one:** https://labs.scale.com/leaderboard/sweatlas-qna, the older v1.0 board. It stopped at older models, and v1.1 ran every model again with a new judge, so the numbers do not compare.

### 5. AA's published rows (cross-check and input of the estimates)

- **Page:** https://artificialanalysis.ai/agents/coding-agents. Any page for one harness, such as `/claude-code`, has the same data.
- **Embedded data:** objects with `displayLabel` ("<harness> - <model> (<Effort>, ...)"), `indexScore` (0 to 1) and `evals[]` with `datasetIndexName`, `weight` and `mean.reward`. The script saves them as `aa.variants.json`.
- **`indexScore`** goes only into the column `aa_published` of `index.csv`. It is a cross-check, and no rule reads it.
- **`mean.reward`** goes only into `aa-components.csv`, and from there into the estimates. Never copy one into `components.csv`, because AA grades SWE-Atlas-QnA on another scale than its publisher.

### 6. MyPriors subscription cost per task

- **Method:** https://www.mypriors.com/benchmarks/methodology#cost-per-task ("By default it is then priced the way subscribers pay: measured cost times the model's share of API price on a subscription plan"; "Each model uses its best common plan").
- **Page for each model:** `https://www.mypriors.com/models/<slug>?r=general&tab=effort`, the "Effort and cost" tab. `r` does not change the cost. The slugs are in `MODELS` in `scripts/routing-data/build.ts`. Find new ones in the links of https://www.mypriors.com/models.
- **What you see:** under "Reasoning effort", a block for each effort with `score`, `step`, `cost`, `time` and `tokens`. The title of the cost column is "Plan cost per task (a share of API price)". A `-` with "not measured" means missing.
- **Embedded data:** `"costBasis":"subscription"` must be there. Without it the page shows API prices, and the build refuses it. Rows such as `{"id":"<slug>@<effort>","modelId":"<slug>","name":...,"effort":...,"score":...,"costUsd":...}` hold the cost before rounding, and `"$undefined"` means missing. A model can have an effort outside low to max (GPT-6.3 Astra has `persistent`, 2026-12-14). It becomes a row of `cost.csv` like any other, and the tables show only the usual efforts and `none`. The script saves the embedded and the visible values in `mp/costs.json`, for you to compare.
- **Be patient.** The site refuses pages (403) that are asked for too quickly. The script waits 20 seconds before each one, and asks a refused one once more after 60 seconds.
- **Use the subscription cost only**, never the API price. Do not use the "score" on these pages either: it is MyPriors' own composite, not the coding index.

### 7. Build

`build.ts`, which `refresh.ts` calls, joins it all:

- `components.csv` has a row for each harness, model, effort and benchmark, with the value or `missing`, the address, the date and the exact field or row.
- `aa-components.csv` has a row for each component of each AA variant of our models.
- `index.csv` has every effort from low to max for the Claude Code and Codex models, plus whatever other harness and effort a source has. `computed_index` is the mean of the three components when all exist, else `none` with the missing ones listed. `aa_published` is AA's `indexScore` times 100, or `not published`.
- `cost.csv` has the cost for each model and effort, or `missing`.
- `joined.csv` has the index, the cost and `points_per_dollar = index / cost`, rounded to a whole number, or `none` when one is missing.

### 8. Check by hand, then update the evidence page

1. Compare a few rows of `components.csv` with the visible tables of steps 2, 3 and 4.
2. Compare each `costUsd` with the rounded value on the page.
3. For each computed row, compare `computed_index` with `aa_published`. Explain every gap of more than about 1 point, component by component, under ["Differences from AA's published rows"](../reference/routing-evidence.md#differences-from-aas-published-rows).
4. Write the tables of the evidence page again, then read the diff:

   ```sh
   UPDATE_ROUTING_EVIDENCE=1 bun test packages/runtime/tests/routing-evidence.test.ts
   ```

   This also recomputes the estimates, their error and the ratios. `packages/core/tests/coding-index.test.ts` fixes some of them, so it fails when they move. Check the change against the new rows, then update the expected values.

5. Update by hand what the tables do not hold: the dates, "Missing from the primary sources", the numbers in the text of "Claude Code", "Native Codex" and "Routing decisions of 0.4.6", and the evidence strings in `packages/core/src/pi/domains.ts`.
6. Run `bunx --no-install mise run test`. If the data now points to another effort for a route, `routing-evidence.test.ts` fails. Change the route table and say so in the evidence page, or record there that the maintainer decided otherwise. Never change the calculation to keep a route.
7. Run `bunx --no-install mise run verify`.

## If a source blocks or changes

The refresh stops and the CSVs stay as they were. Never write `blocked` or any other word in a cell. Only a number or `missing` is accepted, and `missing` means that the publisher has no row.

Start with the error and the files in the scratch folder: `aa-meth-coding.txt`, `mp/mp-<slug>.txt`, `json-urls.json` and the extracted `*.json`. Then it depends on what happened:

- **A page did not answer 200, or came back empty.** If the site refuses a browser without a screen, try its JSON addresses, which `json-urls.json` lists, then the benchmark's GitHub repository, and teach the extractor to read what you find. If you cannot reach the publisher, leave the CSVs alone and say in the evidence page that the refresh was blocked on that date. Do not fill the gap from an aggregator or with an estimate.
- **A record no longer decodes.** The publisher changed its data. Read the new shape in the saved page, change the schema in `extract.ts` together with its test, and run again.
- **A model was renamed.** Add its new spelling to `MODELS` in `scripts/routing-data/build.ts`.
- **A model was really dropped.** Write to a new folder, which has no older CSVs to compare with: `bun scripts/routing-data/refresh.ts <new-scratch-dir> <new-out-dir>`. Read the diff against the committed CSVs, and copy the files over once it shows only what you expect. Say in the evidence page that the rows are gone and why. MyPriors withdrew the max cost of GLM-5.3 on 2026-12-14 ("no published API price yet") and the cost of GPT-6.1 Sol on 2026-12-22, and both were handled this way.
- **A source starts to publish other efforts.** If Terminal-Bench 4.1 or SWE-Atlas-QnA appears below max, the measured score replaces the estimate by itself. Then look at the effort rule again, because it reads only FrontierCode for lack of anything else measured at each effort.
