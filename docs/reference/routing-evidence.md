# Routing evidence

How HolyAgent chooses a provider, model and effort for each role, on which sources, and where the maintainer's ranking departs from them. Pi uses [per-domain provider orders](#per-domain-provider-orders); every harness has a [per-role record](#per-role-records) of the model and effort it runs with the quality row, the cost row and the arithmetic. [Claude Code](#claude-code) and [native Codex](#native-codex) are reviewed against the same data. [routing.md](../guide/routing.md) describes the mechanism, [pi/providers.md](../pi/providers.md) the providers, and [routing-data-refresh.md](../maintain/routing-data-refresh.md) the only way the data below is refreshed.

## Why the data was rebuilt

The index rows (E1) and the effort curves used until 0.4.4 came from AA's rendered pages. AA ran Fable 5.2, GPT-6.2 Astra and GPT-6.2 Sol at every effort, but published Sonnet 5.5, Haiku 5.5 and the other models only at max. The effort of those models was then estimated by scaling the max row with a proxy curve (another model's, or the mean of two of AA's model-page components), and the proxy values were what the Claude Code derivation read. Those values were not marked as estimates, and they could not be reproduced from a source.

The data below replaces both. A score counts as measured only when the publisher of the benchmark gives it. The index is computed by AA's current method, and the cost is MyPriors' subscription cost per task. From 2026-12-22 a gap in the index may be estimated, by one fixed computation over recorded data. An estimate always carries its mark, never replaces a measured value and is never written by hand. Three consequences shape everything else:

- The index is measured only at max. Terminal-Bench 4.1 and SWE-Atlas-QnA publish max only, for every model, so no lower effort has all three components from their publishers.
- FrontierCode 2.0 is the only component measured at every level. It is one of the index's three components, so it is labelled "1 of 3 components" wherever it is shown, and it is the signal for the effort, never a stand-in for the index.
- The index at every effort is in [E13](#e13-the-index-at-every-effort-estimates-marked), beside the cost per task. The rules that derive a route do not read it: they still use the measured index at max and FrontierCode per level.

Retrieved on 2026-12-22 (Opus 5.6 and Sonnet 5.6 added; every row restated): Cognition, the Terminal-Bench leaderboard, Scale AI, AA and MyPriors with a headless Chromium on rendered pages (`scripts/routing-data/`). The arena.ai boards and plan subsidies (E3, E5 to E11) were read on 2026-12-07, arena.ai through Claude in Chrome on the maintainer's computer (the leaderboards answer a bot check to headless browsers). The routing dataset is versioned in the repository: the five CSVs in `packages/core/src/routing/data/` hold the scores and costs with their source URL and retrieval date, `packages/core/src/routing/primary-data.ts` reads them, `packages/core/src/routing/coding-index.ts` computes the index per effort and marks its estimates, and `packages/core/src/pi/role-evidence.ts` derives the rows the routes rest on. A test keeps the generated tables in this page equal to them. Rows are labelled E1 to E13 so a code comment can cite one.

## Sources

| Label | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Used for                                                                                                                                   | Status                                                                                                                                                                                                                                |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1    | The [AA Coding Agent Index v2.1 method](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) over the three primary sources below: the equal-weight mean of FrontierCode 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA from one harness, model and effort                                                                                                                                                                                    | Which model a role runs: coding quality by harness and model, at max                                                                       | Measured for 8 variants at max (four Claude Code, four Codex). No other effort has a measured index                                                                                                                                   |
| E12   | [Cognition's FrontierCode 2.0 leaderboard](https://cognition.com/frontiercode), toggle "All reasoning levels", column Score (the rubric-weighted score, not the pass rate). The page publishes every effort for Fable 5.2, Opus 5.6, Sonnet 5.6, Opus 5.5, Sonnet 5.5, Haiku 5.5 (Claude Code) and GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol, GPT-6 Luna (Codex); GLM 5.3, GLM 5.3 Flash and Kimi K3.1 Pro at low, high and max on Devin CLI | Which effort a role runs, crossed with E2. 1 of 3 components of E1                                                                         | Read. No GPT-6.1 Terra and no MiniMax M4 at any effort                                                                                                                                                                                |
| E1b   | [The Terminal-Bench 4.1 leaderboard](https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0) (Harbor hub, 74 entries, read Dec 22, 2026; the same rows are on [tbench.ai](https://www.tbench.ai/leaderboard)), column Accuracy                                                                                                                                                                        | Component of E1                                                                                                                            | Read. Max only for every target model; no Opus 5.6 or Sonnet 5.6                                                                                                                                                                      |
| E1c   | [Scale AI's SWE Atlas v1.1 leaderboard](https://labs.scale.com/leaderboard/swe-atlas), QnA tab                                                                                                                                                                                                                                                                                                                                                            | Component of E1                                                                                                                            | Read. Max only for every target model; no Opus 5.6, Sonnet 5.6 or GPT-6.3 Astra. Scale's v1.1 grading differs from AA's, see [the differences](#differences-from-aas-published-rows)                                                  |
| E2    | [MyPriors subscription cost per task](https://www.mypriors.com/benchmarks/methodology#cost-per-task), model pages `https://www.mypriors.com/models/<slug>?r=general&tab=effort`                                                                                                                                                                                                                                                                           | Subscription cost per task and effort, cost only                                                                                           | Read for 16 models, three of them without any cost (GPT-6.1 Sol, GLM-5.3, Kimi K3.1 Pro). The method multiplies the measured cost by the model's share of API price on a subscription plan; it is not an API bill or an account quota |
| E3    | [MyPriors plan subsidies](https://www.mypriors.com/subsidies)                                                                                                                                                                                                                                                                                                                                                                                             | Plan value, API value per subscription dollar                                                                                              | Read 2026-12-07                                                                                                                                                                                                                       |
| E4    | E1 divided by E2 (at max), and E12 divided by E2 (per level)                                                                                                                                                                                                                                                                                                                                                                                              | Points per subscription dollar                                                                                                             | Derived                                                                                                                                                                                                                               |
| E13   | E1's method at every effort: the publishers' scores where they exist, else an estimate from AA's own runs or from the fitted curve, joined with E2                                                                                                                                                                                                                                                                                                        | The index per cost and effort, shown beside the rules, which do not read it                                                                | Computed. Every estimate is marked                                                                                                                                                                                                    |
| E5    | [arena.ai WebDev](https://arena.ai/leaderboard/code/webdev), Dec 4, 2026 (168 models)                                                                                                                                                                                                                                                                                                                                                                     | Visual and frontend quality                                                                                                                | Read 2026-12-07                                                                                                                                                                                                                       |
| E6    | [arena.ai WebDev 3D](https://arena.ai/leaderboard/code/webdev/3d), Dec 4, 2026 (97 models)                                                                                                                                                                                                                                                                                                                                                                | Visual quality                                                                                                                             | Read 2026-12-07                                                                                                                                                                                                                       |
| E7    | [arena.ai Agent Task Outcome Index](https://arena.ai/leaderboard/agent/task-feedback), Dec 3, 2026 (78 models)                                                                                                                                                                                                                                                                                                                                            | Root and orchestration                                                                                                                     | Read 2026-12-07                                                                                                                                                                                                                       |
| E8    | [arena.ai Agent Steering Index](https://arena.ai/leaderboard/agent/steerability), Dec 3, 2026                                                                                                                                                                                                                                                                                                                                                             | Root and orchestration                                                                                                                     | Read 2026-12-07                                                                                                                                                                                                                       |
| E9    | [arena.ai Vision](https://arena.ai/leaderboard/chat/vision), Nov 25, 2026 (style control)                                                                                                                                                                                                                                                                                                                                                                 | Visual quality                                                                                                                             | Read 2026-12-07                                                                                                                                                                                                                       |
| E10   | [arena.ai Text, Creative Writing](https://arena.ai/leaderboard/chat/text/creative-writing), Nov 22, 2026 (style control)                                                                                                                                                                                                                                                                                                                                  | Writing                                                                                                                                    | Read 2026-12-07                                                                                                                                                                                                                       |
| E11   | [arena.ai Text, Coding](https://arena.ai/leaderboard/chat/text/coding), Nov 22, 2026 (style control)                                                                                                                                                                                                                                                                                                                                                      | Code work                                                                                                                                  | Read 2026-12-07                                                                                                                                                                                                                       |
| none  | [AA's Coding Agent Index page](https://artificialanalysis.ai/agents/coding-agents) and its model pages                                                                                                                                                                                                                                                                                                                                                    | Secondary: the method (quoted below), a cross-check of the computed index, and AA's own component runs as an input of the estimates in E13 | Read, never a measured score. AA's published rows sit beside the computed ones in [the differences](#differences-from-aas-published-rows) and feed no rule                                                                            |
| none  | [whichai.dev rankings](https://whichai.dev/rankings)                                                                                                                                                                                                                                                                                                                                                                                                      | Frontend and taste                                                                                                                         | Read 2026-12-07, not used: undated, "not a formal benchmark", and it ranks Fable 5.1, Opus 5, Kimi K3, GLM 5.3 Flash, Gemini 3.8 Flash, Grok 4.6, GPT-5.6 Sol and Sonnet 5, none of which HolyAgent routes to; MiniMax is absent      |

A source is primary when it is the benchmark's own publisher. AA's pages, MyPriors' benchmark pages, BenchLM, datalearner and other aggregators or mirrors are secondary: they may appear in prose, labelled, and never replace a primary row. AA's own component runs also feed the estimates of E13, which are marked.

MyPriors also shows a general composite score per model and effort. It is not a coding-agent measure and c20 limits MyPriors to cost, so it is listed only [for reference](#reference-the-mypriors-composite) and never places a provider.

## AA's method

Retrieved 2026-12-10 and read again 2026-12-14 and 2026-12-22 (version, components and weights unchanged) from https://artificialanalysis.ai/methodology/coding-agents-benchmarking (M2), linked from https://artificialanalysis.ai/methodology (M1); the FAQ of https://artificialanalysis.ai/agents/coding-agents (M3). Quotes are verbatim.

M2, "Version History":

> Version 2.1
>
> November 2026 - current
>
> Upgraded Terminal-Bench 4.0 to Terminal-Bench 4.1: the same 66 tasks, scored with updated verifiers that improve reliability and resistance to reward hacking
> Replaced FrontierCode v1.1 with FrontierCode-AA 2.0, our implementation of Cognition's FrontierCode 2.0: 132 tasks, with Cognition's integrity scanner and LLM judge to detect reward hacking
> Aligned cost with our Intelligence Index evaluations: we combine provider-reported token counts with live measurements of each model's typical cache hit rate

M2, "Artificial Analysis Coding Agent Index":

> Artificial Analysis Coding Agent Index v2.1 is the equal-weight average of FrontierCode-AA 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA-AA.

M2, "Index Components":

> | Evaluation          | Field                | Tasks | Attempts per task | Response Type                   | Scoring                                               |
> | ------------------- | -------------------- | ----- | ----------------- | ------------------------------- | ----------------------------------------------------- |
> | FrontierCode-AA 2.0 | Software Engineering | 132   | 3                 | Code patch / repository changes | 0 if a blocking check fails, otherwise 70–100%        |
> | Terminal-Bench 4.1  | Agentic Terminal Use | 66    | 3                 | Terminal-based task execution   | Test suite pass/fail, pass@1                          |
> | SWE-Atlas-QnA-AA    | Repository Q&A       | 124   | 3                 | Open Answer                     | Scale AI Task Resolve Rate (binary pass/fail), pass@1 |

M3, FAQ "How is the overall index weighted?":

> The index is computed from FrontierCode-AA 2.0, Terminal-Bench 4.1, and SWE-Atlas-QnA-AA. For the current Artificial Analysis Coding Agent Index, the public methodology is a simple average across those benchmark scores.

The page's embedded data agrees: every agent variant carries `"weight":0.333333333333333` on each of the three components, and its `indexScore` equals the mean of the three `mean.reward` values (checked for all 109 variants on 2026-12-22; Claude Code, Claude Sonnet 5.5 (Max): (39.09 + 65.66 + 64.25) / 3 = 56.33).

M2, "What The Index Aggregates":

> For each agent variant we compute a score per benchmark, then average the three into the index. The score is pass@1 for Terminal-Bench 4.1 and SWE-Atlas-QnA-AA, and the mean score for FrontierCode-AA 2.0.

M2, "Per-Evaluation Scores":

> We average three attempt scores per task, then average across tasks so each task has equal weight.
>
> Attempts that error, exceed the task time limit or are blocked by a safety refusal score zero on every benchmark.

So **index = (FrontierCode score + Terminal-Bench accuracy + SWE-Atlas-QnA score) / 3**, each in percent, with no rescaling, z-score or per-benchmark normalization. The FrontierCode value is the rubric-weighted Score ("an attempt that fails a blocking check scores zero, and one that passes them all scores between 70% and 100%"), not the pass rate.

AA runs its own adaptation of two components. M2:

> FrontierCode-AA 2.0 uses the same 132 tasks, tests, rubrics and integrity checks as Cognition's FrontierCode 2.0. We use GPT-6 Luna (medium) as the LLM judge for the rubric and run three attempts per task. The tasks are not publicly released.

> SWE-Atlas-QnA-AA is Scale AI's SWE-Atlas-QnA with our adjustments to its grading: the same 124 tasks and 1,306 rubric criteria, 127 of them reworded for more consistent verdicts, GPT-6 Luna (xhigh) as the judge and five votes per criterion. We publish the dataset and judge configuration on Hugging Face.

and Terminal-Bench 4.1: "We score each attempt's saved output with the 4.1 verifiers, and an attempt keeps its 4.0 score when the 4.1 verifiers cannot grade it, or when its score change comes from variation between verifier runs." On reward hacking: "Terminal-Bench scores these attempts zero under its leaderboard integrity update, and we apply the same rule."

How harness and effort enter. The index is reported per agent variant. M2, "Agent Settings":

> Each public row is an agent variant, not a model. We report settings that change behavior, including reasoning settings, as separate rows.
>
> Benchmarking methodology may evolve as new evaluations and agent variants are added, but public comparisons are intended to reflect like-for-like agent variants within the published benchmark suite.

M3, FAQ "How realistic are these tasks, and what setup was used for each agent?":

> Results on this page reflect specific evaluated agent variants, not just generic product names: model choice, settings, and execution configuration can materially change outcomes, which is why a single agent family may appear in multiple variants in the results.

So the three components of one index row come from the same harness, model and effort, and the dataset follows that rule: a computed index never mixes harnesses. AA's cost is "average pay per token API cost per task, based on provider token pricing rather than consumer plans" (M2, "Efficiency Metrics"), which is why the cost here is MyPriors' subscription cost instead.

The consequence of using the publishers' numbers: Cognition's leaderboard, the Terminal-Bench leaderboard and Scale's leaderboard come from different runs, judges and attempt counts than AA's, so the computed index is AA's formula on the publishers' data, not a reproduction of AA's numbers ([the differences](#differences-from-aas-published-rows)).

## How a role's model and effort are chosen

The quality board of each role (`ROLE_BOARDS`): visual work is judged on E5, E6 and E9; writing on E10; the root and orchestration on E7 and E8; implementation, debugging, review, tracing and the light roles on E1 (the index at max) with E12 beside it for the effort, and E11 beside both for the code roles. The cost is E2 at the route's effort (never low and never above xhigh: xhigh, high or medium).

- **The model** is chosen by the full index, E1, computed at max: the best quality on the role's boards, where cost decides only a near-tie, E1 within 2 points or arena intervals that overlap. A model without an index (GPT-6.1 Terra has no FrontierCode row at any effort; GLM-5.3-Flash, Kimi K3.1 Pro and GLM-5.3 have their components on different harnesses; MiniMax M4 is on none of the three) takes no part in E1: it is judged on the role's other boards, and its E1 reads `none`.
- **The effort** is chosen by FrontierCode 2.0 per level (E12, 1 of 3 components) crossed with the MyPriors cost per task (E2). The candidates are medium, high and xhigh: `max` is priced but never chosen, because past xhigh the returns diminish and max takes away a model's room to think less on an easy step, at several times the cost. The maintainer's standing rule goes further: no route of any harness, provider or profile runs above xhigh, whether the data chooses its effort or not ([Thinking ceiling](#thinking-ceiling)).
  - **Heavy roles** (every role that is not light, the root included where the data is read for it): the cheapest candidate whose FrontierCode score is within 2 points of the model's best candidate. A board of the role where the model has arena rows at two or more priced efforts decides first, by interval (Sonnet 5.5's xhigh and high rows on E5 and E6).
  - **Light roles** (Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation): the model's index at max must reach a floor of 30 (Haiku 5.5 is 43.68, GPT-6 Luna 29.57, so Luna is out). The role starts at the cheapest candidate and steps up while each step's extra FrontierCode points per extra dollar are at least the best FrontierCode points per dollar of the heavy roles' model on the harness (Sonnet 5.5 for Haiku 5.5; Sol for itself on Codex): raising the cheap model's effort is then a cheaper way to buy quality than handing the work to the stronger model.
- **Held where the role's own boards cannot separate the efforts.** E12 alone would also move the root, Worker.visual and Reviewer.visual on Sol to medium (38.29 against 39.78 at xhigh). They stay at xhigh by the maintainer's decision of 2026-12-10: E12 is not on their boards, and the boards that judge them (E7 and E8 for the root, E5 and E6 for the visual roles) hold Sol's rows at max only, so no row of theirs separates one effort from another and "no data, no change" applies ([the 0.4.6 decisions](#routing-decisions-of-046)).
- **No data, no change.** A model with no FrontierCode level and cost at two candidate efforts (GPT-6.1 Terra, Kimi, GLM, MiniMax, OpenCode Go) has no derived effort, and its route keeps the table's value. Pi refuses GPT-6.1 Terra above xhigh.
- **Unknown cost.** MyPriors publishes no cost per task for GPT-6.1 Sol, Kimi K3.1 Pro (its page is "Kimi K3.1"), MiniMax M3.1 Flash (no page), MiniMax M4 at medium, high and xhigh, or any GLM-5.3 and GLM-5.3-Flash effort but max, and GLM-5.4's only figure on 2026-12-07 (2.1) was API pricing and is not in the rebuilt dataset, like MiniMax M3.1 Flash and Kimi's `kimi-for-coding`. Their cost is marked unknown and never estimated; their order and effort rest on the maintainer's ranking and on the quality rows, so their efforts are unchanged by cost.
- **The maintainer's ranking decides** where the data is missing or conflicts; each conflict is [listed](#conflicts-between-the-ranking-and-the-data).

## Data

### E1: the Coding Agent Index at max

The three components from their publishers, averaged. AA's own published row is beside it as a secondary cross-check; no rule reads it.

<!-- generated:index start -->

| Harness     | Model         | FrontierCode 2.0 | Terminal-Bench 4.1 | SWE-Atlas-QnA | Index (mean) | AA published (secondary) |
| ----------- | ------------- | ---------------- | ------------------ | ------------- | ------------ | ------------------------ |
| Claude Code | Fable 5.2     | 48.23            | 65.76              | 83.87         | 65.95        | 55.74                    |
| Claude Code | Opus 5.5      | 47.34            | 65.76              | 77.42         | 63.51        | 58.16                    |
| Claude Code | Sonnet 5.5    | 42.24            | 63.94              | 74.19         | 60.12        | 56.33                    |
| Claude Code | Haiku 5.5     | 28.93            | 40                 | 62.1          | 43.68        | 29.59                    |
| Codex       | GPT-6.2 Astra | 44.19            | 62.12              | 67.74         | 58.02        | 53.47                    |
| Codex       | GPT-6.2 Sol   | 43.76            | 61.52              | 61.29         | 55.52        | 48.62                    |
| Codex       | GPT-6.1 Sol   | 39.65            | 60.91              | 70.97         | 57.18        | 52.16                    |
| Codex       | GPT-6 Luna    | 22.74            | 15.15              | 50.81         | 29.57        | 25.89                    |

<!-- generated:index end -->

Every other effort of these models lacks Terminal-Bench 4.1 and SWE-Atlas-QnA, so it has no measured index (`none` in `index.csv`). Opus 5.6 and Sonnet 5.6 have FrontierCode only, so they have no measured index at max either. The estimates are in [E13](#e13-the-index-at-every-effort-estimates-marked). The index ranks the eight variants Fable 5.2 > Opus 5.5 > Sonnet 5.5 > GPT-6.2 Astra > GPT-6.1 Sol > GPT-6.2 Sol > Haiku 5.5 > GPT-6 Luna; AA's own rows rank them Opus 5.5 > Sonnet 5.5 > Fable 5.2 > GPT-6.2 Astra > GPT-6.1 Sol > GPT-6.2 Sol > Haiku 5.5 > GPT-6 Luna.

### E12: FrontierCode 2.0 per level (1 of 3 components)

Cognition's Score column at every reasoning level, and the same score per MyPriors subscription dollar. It is one third of the index, not the index, and the only per-level primary evidence. `-` is a level the publisher did not run or a cost MyPriors does not publish. Fable 5.2, Opus 5.6 and Sonnet 5.6 score lower at max than at xhigh, and GPT-6.1 Sol lower at xhigh than at high: the publisher's runs are not monotone, and the rules read only medium, high and xhigh.

<!-- generated:frontiercode start -->

#### FrontierCode 2.0 score per level (1 of 3 components)

| Harness     | Model         | low   | medium | high  | xhigh | max   |
| ----------- | ------------- | ----- | ------ | ----- | ----- | ----- |
| Claude Code | Fable 5.2     | 35.26 | 38.78  | 46.24 | 50.18 | 48.23 |
| Claude Code | Opus 5.6      | 56.21 | 55.99  | 55.74 | 57.6  | 56.04 |
| Claude Code | Sonnet 5.6    | 42.12 | 46.6   | 49.49 | 52.06 | 52.01 |
| Claude Code | Opus 5.5      | 14.85 | 31.43  | 36.27 | 44.72 | 47.34 |
| Claude Code | Sonnet 5.5    | 9.66  | 14.96  | 22.95 | 36.5  | 42.24 |
| Claude Code | Haiku 5.5     | 10.59 | 14.05  | 19.27 | 22.92 | 28.93 |
| Codex       | GPT-6.3 Astra | 18.29 | 35.3   | 39.34 | 43.9  | 44.12 |
| Codex       | GPT-6.2 Astra | 38.07 | 42.2   | 43.56 | 44.12 | 44.19 |
| Codex       | GPT-6.2 Sol   | 33.14 | 38.29  | 39.72 | 39.78 | 43.76 |
| Codex       | GPT-6.1 Sol   | 25.74 | 30.27  | 35.09 | 33.03 | 39.65 |
| Codex       | GPT-6 Luna    | 4.05  | 16.12  | 16.5  | 18.44 | 22.74 |
| Devin CLI   | GLM-5.3       | 14.36 | -      | 18.02 | -     | 20.15 |
| Devin CLI   | GLM-5.3-Flash | 8.01  | -      | 12.86 | -     | 14.95 |
| Devin CLI   | Kimi K3.1 Pro | 12.86 | -      | 17.51 | -     | 19.89 |

#### FrontierCode 2.0 points per MyPriors subscription dollar (1 of 3 components)

| Harness     | Model         | low    | medium | high  | xhigh | max   |
| ----------- | ------------- | ------ | ------ | ----- | ----- | ----- |
| Claude Code | Fable 5.2     | 464    | 414    | 207   | 135   | 73    |
| Claude Code | Opus 5.6      | 4,464  | 3,955  | 2,906 | 1,898 | 556   |
| Claude Code | Sonnet 5.6    | 6,377  | 5,295  | 2,925 | 1,549 | 555   |
| Claude Code | Opus 5.5      | 1,462  | 1,237  | 998   | 693   | 444   |
| Claude Code | Sonnet 5.5    | 1,294  | 1,338  | 976   | 619   | 290   |
| Claude Code | Haiku 5.5     | 5,363  | 2,837  | 2,152 | 1,611 | 1,185 |
| Codex       | GPT-6.3 Astra | 2,351  | 1,536  | 862   | 683   | 287   |
| Codex       | GPT-6.2 Astra | 1,018  | 462    | 372   | 310   | 196   |
| Codex       | GPT-6.2 Sol   | 3,372  | 1,811  | 1,372 | 1,216 | 858   |
| Codex       | GPT-6.1 Sol   | -      | -      | -     | -     | -     |
| Codex       | GPT-6 Luna    | 11,334 | 4,164  | 2,107 | 1,559 | 1,141 |
| Devin CLI   | GLM-5.3       | -      | -      | -     | -     | -     |
| Devin CLI   | GLM-5.3-Flash | -      | -      | -     | -     | 111   |
| Devin CLI   | Kimi K3.1 Pro | -      | -      | -     | -     | -     |

<!-- generated:frontiercode end -->

### E2: MyPriors subscription cost per task (USD)

Unrounded values embedded in each model page (the page shows two significant figures). `none` is MyPriors' own `none` effort, outside the low to max grid. `-` is a cost the page does not publish ("Not measured for Kimi K3.1: cost per task, time per task (no published API price yet)"; GPT-6.1 Sol and GLM-5.3 have no cost at any effort; MiniMax M4 has one at low and max only and GLM-5.3-Flash at max only).

<!-- generated:costs start -->

| Model         | low          | medium      | high        | xhigh      | max        | none       |
| ------------- | ------------ | ----------- | ----------- | ---------- | ---------- | ---------- |
| Fable 5.2     | $0.0760177   | $0.0937319  | $0.223639   | $0.371137  | $0.663203  | -          |
| Opus 5.6      | $0.012593    | $0.0141574  | $0.0191837  | $0.0303408 | $0.100854  | -          |
| Sonnet 5.6    | $0.00660548  | $0.00880005 | $0.0169188  | $0.0335988 | $0.0936603 | -          |
| Opus 5.5      | $0.0101598   | $0.0254075  | $0.036358   | $0.0645552 | $0.10665   | -          |
| Sonnet 5.5    | $0.00746325  | $0.0111784  | $0.0235106  | $0.0589502 | $0.145465  | -          |
| Haiku 5.5     | $0.00197456  | $0.00495257 | $0.00895561 | $0.0142277 | $0.0244179 | -          |
| GPT-6.3 Astra | $0.00778082  | $0.0229892  | $0.0456417  | $0.0642494 | $0.153907  | -          |
| GPT-6.2 Astra | $0.0373842   | $0.0913955  | $0.117169   | $0.142435  | $0.22587   | -          |
| GPT-6.2 Sol   | $0.00982668  | $0.0211445  | $0.0289432  | $0.0327062 | $0.0509864 | -          |
| GPT-6.1 Sol   | -            | -           | -           | -          | -          | -          |
| GPT-6.1 Terra | $0.00349424  | $0.00909235 | $0.0139315  | $0.0204994 | $0.0483197 | $0.0120266 |
| GPT-6 Luna    | $0.000357324 | $0.00387097 | $0.0078298  | $0.0118287 | $0.0199263 | $0.0118465 |
| GLM-5.3       | -            | -           | -           | -          | -          | -          |
| GLM-5.3-Flash | -            | -           | -           | -          | $0.134677  | -          |
| Kimi K3.1 Pro | -            | -           | -           | -          | -          | -          |
| MiniMax M4    | $0.995236    | -           | -           | -          | $1.27133   | -          |

<!-- generated:costs end -->

The plan behind each model is the one MyPriors names as its best common plan: Claude Ultra (Fable 5.2), Claude Max 5x (Opus 5.5, Sonnet 5.5, Haiku 5.5), ChatGPT Pro 10x (every GPT model), OpenCode Go (GLM-5.3, GLM-5.3-Flash, Kimi K3.1, MiniMax M4). MyPriors restates every model's cost between reads, so each refresh rewrites the whole cost table. Between 2026-12-14 and 2026-12-22:

- The plan costs of Fable 5.2, Opus 5.5 and Sonnet 5.5 rose about 2 to 4.6 times (Sonnet 5.5 xhigh from $0.0131 to $0.0590), and Haiku 5.5's rose 12 to 15 times (xhigh from $0.000964 to $0.0142). The page does not say why.
- GPT-6.1 Sol's cost is gone: its page shows none and says "Not measured for GPT-6.1 Sol: cost per task, output tokens per task (no published API price yet)".
- GPT-6 Luna max went from $0.00519 to $0.0199, GPT-6.1 Terra max from $0.0198 to $0.0483 and GLM-5.3-Flash max from $0.0210 to $0.135. MiniMax M4 has a cost for the first time: $0.995 at low and $1.27 at max.
- GPT-6.2 Sol fell at every effort (medium from $0.0228 to $0.0211).

On 2026-12-14 the worked example of MyPriors' methodology page (Fable 5.2 max: $26.54 at API price times 3.7% on Claude Ultra is $0.97) did not match the model page's own cost ($0.239 then, $0.663 now); the model page is the source the dataset holds, and the example was not traced further. The cost is measured on MyPriors' own task mix, not on the coding-agent benchmarks, so points per dollar ranks value and is not the cost of a benchmark run.

### E3: plan value (API value per subscription dollar)

Claude Ultra ($200 a month) 60x; ChatGPT Pro 10x ($100) 23x (19x on the Sol page); ChatGPT Plus ($20) 9.7x; Kimi Pro ($39) 7.8x; MiniMax Token Plan Plus Global ($22) 5.6x; GLM Coding Lite ($17.41) 4.9x; OpenCode Go ($10) 1.8x (the model pages show 1.5x for M4 and GLM-5.4, 2.0x for M3.1, and 6.0x as a promotion for Kimi K3.1).

### E4: points per subscription dollar

The index at max divided by the cost at max, as `joined.csv` records it for the rows that have an index. The two sources measure different task mixes, so the ratio ranks value; it is not the cost of an AA run. FrontierCode points per dollar at every level are in the second table of [E12](#e12-frontiercode-20-per-level-1-of-3-components).

<!-- generated:joined start -->

| Harness     | Model         | Effort | Index | Cost       | Points per dollar |
| ----------- | ------------- | ------ | ----- | ---------- | ----------------- |
| Claude Code | Fable 5.2     | max    | 65.95 | $0.663203  | 99                |
| Claude Code | Opus 5.5      | max    | 63.51 | $0.10665   | 595               |
| Claude Code | Sonnet 5.5    | max    | 60.12 | $0.145465  | 413               |
| Claude Code | Haiku 5.5     | max    | 43.68 | $0.0244179 | 1,789             |
| Codex       | GPT-6.2 Astra | max    | 58.02 | $0.22587   | 257               |
| Codex       | GPT-6.2 Sol   | max    | 55.52 | $0.0509864 | 1,089             |
| Codex       | GPT-6.1 Sol   | max    | 57.18 | -          | -                 |
| Codex       | GPT-6 Luna    | max    | 29.57 | $0.0199263 | 1,484             |

<!-- generated:joined end -->

### E13: the index at every effort, estimates marked

The equal-weight mean of the three components (E1's method) at each effort, beside MyPriors' plan cost per task. A plain number is measured by the benchmark's own publisher. A number with `est.` is an estimate, and an index is an estimate as soon as one of its components is.

Each component takes the first of these that exists:

1. **The publisher's score** at that effort. This is the only measured value.
2. **AA ratio.** The publisher has the model at max but not at this effort: its score at max, times AA's score at the effort over AA's score at max.
3. **Curve.** As 2, but AA has not run the effort: the publisher's score at max, carried down by the fitted curve below.
4. **Calibrated.** The publisher has no row for the model at max (Opus 5.6 and Sonnet 5.6 on Terminal-Bench and SWE-Atlas-QnA, GPT-6.3 Astra on SWE-Atlas-QnA): AA's score at the effort, times the mean of the publisher's score over AA's for the models of that harness that both ran at max.

AA's scores come from its [Coding Agent Index page](https://artificialanalysis.ai/agents/coding-agents) and are kept in `aa-components.csv`, apart from the publishers' rows. AA grades SWE-Atlas-QnA more strictly than Scale does, so an AA score never enters an index without step 2 or 4.

FrontierCode is never estimated. A model without it, such as GPT-6.1 Terra, has no row.

<!-- generated:effort-index start -->

| Harness     | Model         | Effort | FrontierCode 2.0 | Terminal-Bench 4.1 | SWE-Atlas-QnA | Index     | Estimated components                                        | Plan cost per task | Index points per dollar |
| ----------- | ------------- | ------ | ---------------- | ------------------ | ------------- | --------- | ----------------------------------------------------------- | ------------------ | ----------------------- |
| Claude Code | Fable 5.2     | low    | 35.26            | 55.2 est.          | 83.1 est.     | 57.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0760177         | 761 est.                |
| Claude Code | Fable 5.2     | medium | 38.78            | 62.1 est.          | 88.3 est.     | 63.1 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0937319         | 673 est.                |
| Claude Code | Fable 5.2     | high   | 46.24            | 66.8 est.          | 85.7 est.     | 66.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.223639          | 296 est.                |
| Claude Code | Fable 5.2     | xhigh  | 50.18            | 66.8 est.          | 86.1 est.     | 67.7 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.371137          | 182 est.                |
| Claude Code | Fable 5.2     | max    | 48.23            | 65.76              | 83.87         | 65.95     | none                                                        | $0.663203          | 99                      |
| Claude Code | Opus 5.6      | low    | 56.21            | 59.2 est.          | 74.3 est.     | 63.2 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.012593          | 5,022 est.              |
| Claude Code | Opus 5.6      | medium | 55.99            | 63.3 est.          | 70.9 est.     | 63.4 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0141574         | 4,479 est.              |
| Claude Code | Opus 5.6      | high   | 55.74            | 65.4 est.          | 71.6 est.     | 64.2 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0191837         | 3,348 est.              |
| Claude Code | Opus 5.6      | xhigh  | 57.6             | 67.4 est.          | 71.9 est.     | 65.6 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0303408         | 2,164 est.              |
| Claude Code | Opus 5.6      | max    | 56.04            | 69.4 est.          | 71.3 est.     | 65.6 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.100854          | 650 est.                |
| Claude Code | Sonnet 5.6    | low    | 42.12            | 54.6 est.          | 60.0 est.     | 52.2 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.00660548        | 7,908 est.              |
| Claude Code | Sonnet 5.6    | medium | 46.6             | 57.2 est.          | 63.6 est.     | 55.8 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.00880005        | 6,341 est.              |
| Claude Code | Sonnet 5.6    | high   | 49.49            | 58.7 est.          | 63.9 est.     | 57.4 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0169188         | 3,392 est.              |
| Claude Code | Sonnet 5.6    | xhigh  | 52.06            | 65.4 est.          | 68.9 est.     | 62.1 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0335988         | 1,849 est.              |
| Claude Code | Sonnet 5.6    | max    | 52.01            | 68.4 est.          | 67.3 est.     | 62.6 est. | Terminal-Bench 4.1 (calibrated), SWE-Atlas-QnA (calibrated) | $0.0936603         | 668 est.                |
| Claude Code | Opus 5.5      | low    | 14.85            | 32.7 est.          | 46.9 est.     | 31.5 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0101598         | 3,098 est.              |
| Claude Code | Opus 5.5      | medium | 31.43            | 55.0 est.          | 71.1 est.     | 52.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0254075         | 2,066 est.              |
| Claude Code | Opus 5.5      | high   | 36.27            | 56.0 est.          | 69.0 est.     | 53.8 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.036358          | 1,479 est.              |
| Claude Code | Opus 5.5      | xhigh  | 44.72            | 63.5 est.          | 75.5 est.     | 61.3 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0645552         | 949 est.                |
| Claude Code | Opus 5.5      | max    | 47.34            | 65.76              | 77.42         | 63.51     | none                                                        | $0.10665           | 595                     |
| Claude Code | Sonnet 5.5    | low    | 9.66             | 26.3 est.          | 39.2 est.     | 25.0 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.00746325        | 3,355 est.              |
| Claude Code | Sonnet 5.5    | medium | 14.96            | 33.0 est.          | 49.0 est.     | 32.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0111784         | 2,891 est.              |
| Claude Code | Sonnet 5.5    | high   | 22.95            | 44.3 est.          | 57.0 est.     | 41.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0235106         | 1,761 est.              |
| Claude Code | Sonnet 5.5    | xhigh  | 36.5             | 58.6 est.          | 69.6 est.     | 54.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0589502         | 931 est.                |
| Claude Code | Sonnet 5.5    | max    | 42.24            | 63.94              | 74.19         | 60.12     | none                                                        | $0.145465          | 413                     |
| Claude Code | Haiku 5.5     | low    | 10.59            | 21.8 est.          | 40.2 est.     | 24.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.00197456        | 12,259 est.             |
| Claude Code | Haiku 5.5     | medium | 14.05            | 25.9 est.          | 45.4 est.     | 28.5 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.00495257        | 5,746 est.              |
| Claude Code | Haiku 5.5     | high   | 19.27            | 31.3 est.          | 52.1 est.     | 34.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.00895561        | 3,821 est.              |
| Claude Code | Haiku 5.5     | xhigh  | 22.92            | 34.8 est.          | 56.1 est.     | 37.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0142277         | 2,667 est.              |
| Claude Code | Haiku 5.5     | max    | 28.93            | 40                 | 62.1          | 43.68     | none                                                        | $0.0244179         | 1,789                   |
| Codex       | GPT-6.3 Astra | low    | 18.29            | 45.3 est.          | 38.9 est.     | 34.1 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated)   | $0.00778082        | 4,388 est.              |
| Codex       | GPT-6.3 Astra | medium | 35.3             | 65.1 est.          | 55.4 est.     | 51.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated)   | $0.0229892         | 2,258 est.              |
| Codex       | GPT-6.3 Astra | high   | 39.34            | 69.2 est.          | 58.9 est.     | 55.8 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated)   | $0.0456417         | 1,223 est.              |
| Codex       | GPT-6.3 Astra | xhigh  | 43.9             | 67.7 est.          | 62.1 est.     | 57.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated)   | $0.0642494         | 901 est.                |
| Codex       | GPT-6.3 Astra | max    | 44.12            | 68.18              | 65.3 est.     | 59.2 est. | SWE-Atlas-QnA (calibrated)                                  | $0.153907          | 385 est.                |
| Codex       | GPT-6.2 Astra | low    | 38.07            | 42.9 est.          | 44.6 est.     | 41.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0373842         | 1,120 est.              |
| Codex       | GPT-6.2 Astra | medium | 42.2             | 52.3 est.          | 66.1 est.     | 53.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0913955         | 586 est.                |
| Codex       | GPT-6.2 Astra | high   | 43.56            | 58.7 est.          | 67.1 est.     | 56.4 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.117169          | 482 est.                |
| Codex       | GPT-6.2 Astra | xhigh  | 44.12            | 60.6 est.          | 66.1 est.     | 56.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.142435          | 400 est.                |
| Codex       | GPT-6.2 Astra | max    | 44.19            | 62.12              | 67.74         | 58.02     | none                                                        | $0.22587           | 257                     |
| Codex       | GPT-6.2 Sol   | low    | 33.14            | 43.3 est.          | 56.3 est.     | 44.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.00982668        | 4,504 est.              |
| Codex       | GPT-6.2 Sol   | medium | 38.29            | 52.4 est.          | 66.6 est.     | 52.4 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0211445         | 2,480 est.              |
| Codex       | GPT-6.2 Sol   | high   | 39.72            | 56.7 est.          | 67.0 est.     | 54.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0289432         | 1,882 est.              |
| Codex       | GPT-6.2 Sol   | xhigh  | 39.78            | 61.0 est.          | 68.0 est.     | 56.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)     | $0.0327062         | 1,721 est.              |
| Codex       | GPT-6.2 Sol   | max    | 43.76            | 61.52              | 61.29         | 55.52     | none                                                        | $0.0509864         | 1,089                   |
| Codex       | GPT-6.1 Sol   | low    | 25.74            | 47.0 est.          | 58.9 est.     | 43.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | -                  | -                       |
| Codex       | GPT-6.1 Sol   | medium | 30.27            | 51.8 est.          | 63.1 est.     | 48.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | -                  | -                       |
| Codex       | GPT-6.1 Sol   | high   | 35.09            | 56.6 est.          | 67.3 est.     | 53.0 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | -                  | -                       |
| Codex       | GPT-6.1 Sol   | xhigh  | 33.03            | 54.6 est.          | 65.6 est.     | 51.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | -                  | -                       |
| Codex       | GPT-6.1 Sol   | max    | 39.65            | 60.91              | 70.97         | 57.18     | none                                                        | -                  | -                       |
| Codex       | GPT-6 Luna    | low    | 4.05             | 5.4 est.           | 24.1 est.     | 11.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.000357324       | 31,232 est.             |
| Codex       | GPT-6 Luna    | medium | 16.12            | 12.3 est.          | 43.8 est.     | 24.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.00387097        | 6,218 est.              |
| Codex       | GPT-6 Luna    | high   | 16.5             | 12.5 est.          | 44.2 est.     | 24.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0078298         | 3,117 est.              |
| Codex       | GPT-6 Luna    | xhigh  | 18.44            | 13.4 est.          | 46.4 est.     | 26.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)           | $0.0118287         | 2,204 est.              |
| Codex       | GPT-6 Luna    | max    | 22.74            | 15.15              | 50.81         | 29.57     | none                                                        | $0.0199263         | 1,484                   |

<!-- generated:effort-index end -->

#### What the estimates rest on

The curve is `ln(component(effort) / component(max)) = k * ln(FrontierCode(effort) / FrontierCode(max))`. FrontierCode comes from Cognition, and `k` is fitted per component by least squares over the variants AA ran both at the effort and at max. The error says how far the curve lands from the index AA measured. It is on AA's scale, because no publisher has scores below max to compare with. It covers the curve only: the calibration adds an error of its own, which the spread of its ratios shows.

A model enters the calibration only if AA's index for it at max is at least 40. That leaves out Haiku 5.5 and GPT-6 Luna. Haiku is an outlier: Scale scores it 1.83 times higher than AA on SWE-Atlas-QnA.

<!-- generated:estimates start -->

The curve, fitted on 26 variants:

| Component                               | k    |
| --------------------------------------- | ---- |
| FrontierCode 2.0                        | 0.96 |
| Terminal-Bench 4.1                      | 0.60 |
| SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane) | 0.43 |

Its error in index points, each model left out of the fit in turn:

| What the curve carries                                       | Mean | Worst                                                      |
| ------------------------------------------------------------ | ---- | ---------------------------------------------------------- |
| All three components                                         | 2.5  | 13.2 (GPT-6.2 Astra at low: 35.6 run, 48.8 from the curve) |
| Terminal-Bench and SWE-Atlas-QnA, as the table above uses it | 2.0  | 10.0 (GPT-6.2 Astra at low: 35.6 run, 45.6 from the curve) |

The calibration, the publisher's score over AA's at max:

| Harness     | Component                               | Mean ratio | Models                                                                                         |
| ----------- | --------------------------------------- | ---------- | ---------------------------------------------------------------------------------------------- |
| Claude Code | Terminal-Bench 4.1                      | 1.01       | Fable 5.2 1.04, Opus 5.5 1.02, Sonnet 5.5 0.97                                                 |
| Claude Code | SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane) | 1.24       | Fable 5.2 1.39, Opus 5.5 1.18, Sonnet 5.5 1.15                                                 |
| Codex       | Terminal-Bench 4.1                      | 1.05       | GPT-6.3 Astra 1.03, GPT-6.2 Astra 0.98, GPT-6.2 Sol 1.06, GPT-6.1 Sol 1.13, GPT-6.1 Terra 1.06 |
| Codex       | SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane) | 1.18       | GPT-6.2 Astra 1.23, GPT-6.2 Sol 1.33, GPT-6.1 Sol 1.18, GPT-6.1 Terra 1.00                     |

<!-- generated:estimates end -->

Output tokens per task, which Cognition publishes per model and effort, were tried as a second predictor on 2026-12-22 and left out, because the error did not drop: the mean went from 2.54 to 2.60 index points with all three components on the curve, and from 2.04 to 2.08 with FrontierCode measured.

### Reference: the MyPriors composite

Not used to place a provider (it is neither a coding-agent index nor a cost). It shows how the models sit on a general score: GPT-6.2 Sol 57.2, GPT-6.1 Terra 51.3, MiniMax M4 46.7, Kimi K3.1 46.5, GLM-5.4 41.7, GPT-6 Luna 27.8, GLM-5.3-Flash 27.6; for Claude, Opus 58.9, Sonnet 54.7, Haiku 36.5 (read 2026-12-07).

### E5 to E11: quality boards

Rows of the routed models, and of GPT-6.1 Sol, which the conflicts cite; the boards list more models (Opus 5.5, Fable 5.2, GPT-6.2 Astra and others HolyAgent does not route to) above these. MiniMax M4 is on E5, E7 and E8 only and is an AutoEval row, unranked, on E5 (697 votes); the boards give MiniMax and the GLM models no effort, so their efforts show `default`. E8 shows the ± the board publishes, converted to an interval.

<!-- generated:boards start -->

#### E5: arena.ai WebDev

https://arena.ai/leaderboard/code/webdev, dated 2026-12-04, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| Claude Sonnet 5.5  | xhigh   | 1772  | 1764 to 1781 |
| GPT-6.2 Sol        | max     | 1752  | 1740 to 1764 |
| GPT-6.1 Sol        | max     | 1747  | 1738 to 1756 |
| MiniMax-M4         | default | 1731  | 1713 to 1748 |
| Claude Sonnet 5.5  | high    | 1713  | 1706 to 1721 |
| GPT-6.1 Terra      | max     | 1691  | 1682 to 1699 |
| GLM-5.4            | max     | 1691  | 1676 to 1707 |
| Kimi K3.1 Pro      | max     | 1681  | 1672 to 1689 |
| GLM-5.3-Flash      | default | 1613  | 1607 to 1619 |
| Claude Haiku 5.5   | high    | 1593  | 1586 to 1601 |
| MiniMax-M3.1-Flash | default | 1584  | 1576 to 1593 |
| GPT-6 Luna         | max     | 1578  | 1572 to 1583 |

#### E6: arena.ai WebDev 3D

https://arena.ai/leaderboard/code/webdev/3d, dated 2026-12-04, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| GPT-6.2 Sol        | max     | 1865  | 1840 to 1890 |
| Claude Sonnet 5.5  | xhigh   | 1863  | 1843 to 1882 |
| Claude Sonnet 5.5  | high    | 1818  | 1803 to 1834 |
| GPT-6.1 Sol        | max     | 1805  | 1787 to 1822 |
| GPT-6.1 Terra      | max     | 1742  | 1725 to 1759 |
| GLM-5.4            | max     | 1731  | 1698 to 1763 |
| Kimi K3.1 Pro      | max     | 1706  | 1690 to 1721 |
| Claude Haiku 5.5   | high    | 1631  | 1617 to 1644 |
| GLM-5.3-Flash      | default | 1607  | 1598 to 1616 |
| MiniMax-M3.1-Flash | default | 1595  | 1579 to 1611 |
| GPT-6 Luna         | max     | 1585  | 1577 to 1593 |

#### E7: arena.ai Agent Task Outcome Index

https://arena.ai/leaderboard/agent/task-feedback, dated 2026-12-03, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| Claude Sonnet 5.5  | max     | 1321  | 1257 to 1386 |
| GPT-6.1 Sol        | max     | 1282  | 1257 to 1307 |
| GPT-6.2 Sol        | max     | 1244  | 1185 to 1303 |
| GPT-6.1 Terra      | max     | 1240  | 1216 to 1263 |
| MiniMax-M4         | default | 1226  | 1187 to 1264 |
| GPT-6.1 Sol        | medium  | 1222  | 1201 to 1243 |
| Claude Sonnet 5.5  | high    | 1203  | 1160 to 1245 |
| GLM-5.4            | max     | 1170  | 1127 to 1213 |
| Kimi K3.1 Pro      | max     | 1153  | 1130 to 1176 |
| GPT-6.1 Terra      | medium  | 1119  | 1107 to 1130 |
| Claude Haiku 5.5   | high    | 1088  | 1066 to 1110 |
| GLM-5.3-Flash      | default | 1078  | 1062 to 1094 |
| GPT-6 Luna         | max     | 1072  | 1062 to 1081 |
| MiniMax-M3.1-Flash | default | 1038  | 1011 to 1066 |
| GPT-6 Luna         | medium  | 1024  | 1016 to 1032 |

#### E8: arena.ai Agent Steering Index

https://arena.ai/leaderboard/agent/steerability, dated 2026-12-03, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| Claude Sonnet 5.5  | max     | 1229  | 1203 to 1255 |
| GPT-6.1 Terra      | max     | 1219  | 1207 to 1231 |
| GPT-6.2 Sol        | max     | 1208  | 1180 to 1236 |
| MiniMax-M4         | default | 1207  | 1188 to 1226 |
| GPT-6.1 Sol        | medium  | 1205  | 1195 to 1215 |
| GPT-6.1 Sol        | max     | 1194  | 1181 to 1207 |
| GPT-6.1 Terra      | medium  | 1193  | 1187 to 1199 |
| Claude Sonnet 5.5  | high    | 1185  | 1166 to 1204 |
| GLM-5.4            | max     | 1153  | 1128 to 1178 |
| Kimi K3.1 Pro      | max     | 1132  | 1118 to 1146 |
| GPT-6 Luna         | max     | 1116  | 1110 to 1122 |
| Claude Haiku 5.5   | high    | 1103  | 1090 to 1116 |
| GPT-6 Luna         | medium  | 1091  | 1086 to 1096 |
| MiniMax-M3.1-Flash | default | 1056  | 1037 to 1075 |
| GLM-5.3-Flash      | default | 1030  | 1017 to 1042 |

#### E9: arena.ai Vision (style control)

https://arena.ai/leaderboard/chat/vision, dated 2026-11-25, read 2026-12-07.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| GPT-6.1 Sol       | max     | 1289  | 1280 to 1299 |
| GLM-5.3-Flash     | default | 1274  | 1269 to 1279 |
| GPT-6.1 Terra     | max     | 1266  | 1254 to 1278 |
| Claude Sonnet 5.5 | xhigh   | 1264  | 1254 to 1273 |
| GPT-6 Luna        | max     | 1235  | 1227 to 1244 |

#### E10: arena.ai Text, Creative Writing (style control)

https://arena.ai/leaderboard/chat/text/creative-writing, dated 2026-11-22, read 2026-12-07.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| Claude Sonnet 5.5 | xhigh   | 1461  | 1451 to 1472 |
| GPT-6.1 Sol       | max     | 1452  | 1441 to 1464 |
| Kimi K3.1 Pro     | max     | 1451  | 1435 to 1466 |
| GPT-6.1 Terra     | max     | 1450  | 1435 to 1465 |
| GLM-5.3-Flash     | default | 1437  | 1430 to 1444 |
| GPT-6.2 Sol       | max     | 1436  | 1417 to 1455 |
| GPT-6 Luna        | max     | 1409  | 1403 to 1415 |
| Claude Haiku 5.5  | high    | 1360  | 1349 to 1370 |

#### E11: arena.ai Text, Coding (style control)

https://arena.ai/leaderboard/chat/text/coding, dated 2026-11-22, read 2026-12-07.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| GPT-6.1 Sol       | max     | 1544  | 1533 to 1556 |
| GPT-6.1 Terra     | max     | 1541  | 1526 to 1555 |
| Kimi K3.1 Pro     | max     | 1535  | 1520 to 1550 |
| GLM-5.3-Flash     | default | 1527  | 1521 to 1533 |
| Claude Sonnet 5.5 | xhigh   | 1516  | 1506 to 1526 |
| GPT-6.2 Sol       | max     | 1514  | 1497 to 1531 |
| GPT-6 Luna        | max     | 1504  | 1498 to 1510 |
| Claude Haiku 5.5  | high    | 1488  | 1478 to 1498 |

<!-- generated:boards end -->

## Differences from AA's published rows

Every computed index is higher than AA's, by 3.7 to 14.1 points. Per component at max, the publisher's value against AA's own component value (secondary, read from the embedded data of AA's page on 2026-12-10):

| Variant                     | Computed | AA    | Gap    | FrontierCode (primary / AA) | Terminal-Bench 4.1 (primary / AA) | SWE-Atlas-QnA (primary / AA) |
| --------------------------- | -------- | ----- | ------ | --------------------------- | --------------------------------- | ---------------------------- |
| Claude Code, Fable 5.2 max  | 65.95    | 55.74 | +10.21 | 48.23 / 43.60 (+4.63)       | 65.76 / 63.13 (+2.63)             | 83.87 / 60.48 (+23.39)       |
| Claude Code, Opus 5.5 max   | 63.51    | 58.16 | +5.35  | 47.34 / 43.97 (+3.37)       | 65.76 / 64.65 (+1.11)             | 77.42 / 65.86 (+11.56)       |
| Claude Code, Sonnet 5.5 max | 60.12    | 56.33 | +3.79  | 42.24 / 39.09 (+3.15)       | 63.94 / 65.66 (-1.72)             | 74.19 / 64.25 (+9.94)        |
| Claude Code, Haiku 5.5 max  | 43.68    | 29.59 | +14.09 | 28.93 / 23.08 (+5.85)       | 40.00 / 31.82 (+8.18)             | 62.10 / 33.87 (+28.23)       |
| Codex, GPT-6.2 Astra max    | 58.02    | 53.47 | +4.55  | 44.19 / 41.67 (+2.52)       | 62.12 / 63.64 (-1.52)             | 67.74 / 55.11 (+12.63)       |
| Codex, GPT-6.2 Sol max      | 55.52    | 48.62 | +6.90  | 43.76 / 41.53 (+2.23)       | 61.52 / 58.08 (+3.44)             | 61.29 / 46.24 (+15.05)       |
| Codex, GPT-6.1 Sol max      | 57.18    | 52.16 | +5.02  | 39.65 / 42.49 (-2.84)       | 60.91 / 54.04 (+6.87)             | 70.97 / 59.95 (+11.02)       |
| Codex, GPT-6 Luna max       | 29.57    | 25.89 | +3.68  | 22.74 / 24.09 (-1.35)       | 15.15 / 15.15 (0.00)              | 50.81 / 38.44 (+12.37)       |

Why, component by component. Each reason is what the sources state about their own runs; which reason accounts for how much of a gap is not published, so the attribution is inference.

- **SWE-Atlas-QnA is the main cause** (+9.9 to +28.2): the two are different gradings of the same 124 tasks. AA's SWE-Atlas-QnA-AA uses GPT-6 Luna (xhigh) as the judge, five votes per criterion and 127 reworded criteria (AA's method, above). Scale's SWE Atlas v1.1 re-ran every model with GPT-6.1 Sol (high) as the judge, a majority of 3 votes, refined criteria and restricted network access, and says "v1.1 scores aren't directly comparable to v1.0" (https://github.com/scaleapi/SWE-Atlas, README). The runs are separate too (Scale: claude-code 2.1.293 and codex 0.142.1 at max, web tools off, 3 attempts per task). Scale's v1.1 scores sit above AA's for every model, most for Haiku 5.5 (62.10 against 33.87) and Fable 5.2 (83.87 against 60.48).
- **FrontierCode** (-2.8 to +5.9): AA runs "FrontierCode-AA 2.0", its own implementation with GPT-6 Luna (medium) as the rubric judge and three attempts per task; Cognition's leaderboard is Cognition's own runs. Same tasks and rubrics, different runs and judge.
- **Terminal-Bench 4.1** (-1.7 to +8.2): AA runs each variant itself (three attempts per task, its own reward-hacking judge); the leaderboard row is the submitter's run (330 trials, five per task) regraded with the 4.1 verifiers. Five of the eight gaps are inside the leaderboard row's own 95% interval (±2.3 to ±3.6 points); Haiku 5.5 (+8.18 against ±3.61), GPT-6.1 Sol (+6.87 against ±2.97) and GPT-6.2 Sol (+3.44 against ±2.75) are not.

So the computed index is AA's formula on the publishers' numbers. It ranks the eight variants almost as AA does; Fable 5.2 at max moves from third to first because Scale's QnA scores it 83.87. Where FrontierCode exists per level on both sides (Fable 5.2, GPT-6.2 Astra, GPT-6.2 Sol), Cognition and AA agree within about 5 points except GPT-6.2 Astra low (38.07 against 26.51).

The old E1 table (read 2026-12-07) was AA's published rows (Fable 5.2 low 48 to xhigh 58, Sonnet 5.5 max 56, Haiku 5.5 max 30, GPT-6.2 Sol medium 45 to xhigh 50, GPT-6.1 Terra max 49, among others). It is retired: those rows were AA's own runs of all three components, which the publishers have not run below max.

## Missing from the primary sources

Every page answered in headless Chromium on 2026-12-22. MyPriors no longer publishes a cost for GPT-6.1 Sol, which the refresh's guard treats as a lost value, so the CSVs were built into a new output directory, compared with the committed ones and copied over, as [the refresh procedure](../maintain/routing-data-refresh.md#if-a-source-blocks-or-changes) says. The visible text of the Opus 5.5 page showed an error, so its costs come from the data embedded in the page and could not be compared with the rounded values by eye.

- **Opus 5.6 and Sonnet 5.6** on Terminal-Bench 4.1 and SWE-Atlas-QnA at every effort: neither publisher lists them yet.
- **Terminal-Bench 4.1 below max** for every target model, Claude Code included (each appears at most once, at max; GLM-5.3-Flash also at `none`). The 4.0 board has no extra efforts for these models either.
- **SWE-Atlas-QnA below max** for every target model (Scale's v1.1 QnA tab has one entry per model, at max). The v1.0 board (https://labs.scale.com/leaderboard/sweatlas-qna) has none of the target models and is not comparable.
- **FrontierCode 2.0**: GPT-6.1 Terra and MiniMax M4 at any effort; GLM 5.3, GLM 5.3 Flash and Kimi K3.1 Pro at medium and xhigh (run at low, high and max only).
- **MiniMax M4** is absent from all three sources, so it has no index on any harness.
- **GLM-5.3, GLM-5.3-Flash and Kimi K3.1 Pro**: each component exists, on three different harnesses (FrontierCode on Devin CLI, Terminal-Bench on Claude Code, SWE-Atlas-QnA on mini-swe-agent or Kimi Code CLI). No harness has all three, so no index is computed; AA reports each harness separately and mixing them is not its method.
- **MyPriors cost**: Kimi K3.1 Pro (the page `kimi-k3.1` has no separate Pro page) has none; GPT-6.1 Sol has none (it had one at every effort on 2026-12-14); MiniMax M4 has low ($0.995) and max ($1.27) only; GLM-5.3 has none (it showed $0.0397 at max on 2026-12-10, a value the source has since withdrawn); GLM-5.3-Flash has max only ($0.135); GPT-6.3 Astra `persistent` has none.
- **GPT-6.3 Astra** (see [GPT-6.3 Astra](#gpt-63-astra)): Terminal-Bench 4.1 below max and SWE-Atlas-QnA at every effort, so it has no measured index at any effort.

Where the data allows it, [E13](#e13-the-index-at-every-effort-estimates-marked) estimates these gaps and marks each estimate. The CSVs keep them as `missing`.

## GPT-6.3 Astra

GPT-6.3 Astra (`gpt-6.3-astra`, released 2026-12-11, the only tier of 6.3; GPT-6.2 Sol, GPT-6.1 Terra and GPT-6 Luna remain the other tiers) is in the dataset on the Codex harness. Its rows come from the refresh of 2026-12-22 and from nothing else:

- **FrontierCode 2.0** (Cognition, harness Codex) at every level: 18.29 low, 35.30 medium, 39.34 high, 43.90 xhigh, 44.12 max (E12, 1 of 3 components).
- **Terminal-Bench 4.1** (Harbor leaderboard, rank 2) at max only: 68.18 (330 trials). Low to xhigh are `missing`.
- **SWE-Atlas-QnA** (Scale): no GPT-6.3 Astra entry at any effort, so `missing` at every effort.
- **Cost** (MyPriors, subscription): $0.00778082 low, $0.0229892 medium, $0.0456417 high, $0.0642494 xhigh and $0.153907 max. `persistent`, an effort outside the grid (persistent reasoning, up to 24 hours per turn) that the tables do not show and no route uses, had a cost on 2026-12-14 and has none now.
- **AA's published row** (secondary): 34.36 low to 55.29 max, from AA's own runs of all three components. The index is a cross-check (`aa_published`), and the component scores are an input of the estimates in E13.

The measured index (E1) therefore does not exist at any effort: AA's formula needs all three components, and the publishers have given two at max and one below. [E13](#e13-the-index-at-every-effort-estimates-marked) estimates it at 57.9 at `xhigh` and 59.2 at max. The rows that need an index have no GPT-6.3 Astra entry; once Scale publishes a QnA row, the refresh computes the index at max by itself.

**The root and the heavy tier run it.** The data does not make this choice: the rules choose a model by the index at max, E1 has no GPT-6.3 Astra index, and the arena boards (E5 to E11) have not been read for it (they need the maintainer's Chrome, see [Not readable or missing](#not-readable-or-missing)). It is the maintainer's ranking, as Sol over GPT-6.2 Astra was: GPT-6.3 Astra is the model of the root and of the eight engineering and review roles (`Explorer.trace`, `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.testing`, `Reviewer.audit`, `Reviewer.security`), the heavy tier of Pi's `openai-codex` provider and of native Codex (`CODEX_ROUTES`). The light roles stay on Sol at medium, the two visual roles on Sol at `xhigh` and the two writing roles on Terra at `xhigh`. The effort is the heavy rule over FrontierCode 2.0 (1 of 3 components): 35.30 at medium, 39.34 at high and 43.90 at `xhigh`, so the cheapest candidate within 2 points of the best one is `xhigh` itself, at $0.0642494 per task. The root stays at `xhigh`, as before. Against Sol medium on FrontierCode alone, Astra 6.3 medium (35.30, $0.0229892) is worse than Sol medium (38.29, $0.0211445) on both, so the heavy tier buys its FrontierCode gain (43.90 against 38.29) with about 3 times the cost per task (Sol medium to Astra `xhigh`), a choice of quality over cost. Terminal-Bench at max is 68.18 against Sol's 61.52, one run each. Against GPT-6.2 Astra it is cheaper at max ($0.153907 against $0.22587) and higher on Terminal-Bench (68.18 against 62.12), with the same FrontierCode at max (44.12 against 44.19).

**Using it.** Pi runs the model with the GPT-6.2 instruction family (`gpt-6.2`, whose text applies to Astra and Sol; [providers.md](../pi/providers.md#codex-openai-codex)), and native Codex writes the GPT-6.2 root text for its root. Pi lists the model from 1.10.0 (`@earendil-works/pi-ai` 1.10.0); the 1.8.0 catalog lacks it and the launch-time catalog check then reports the missing model, which a user fixes by refreshing Pi or by overriding the role's model in `pi.routes`. Native Codex needs Codex CLI 0.177.0 or later for it (its `minimal_client_version`), because the role files `agents/holyagent-*.toml` name it. The optional root-only mode stays on GPT-6.2 Sol until its 0.172.0 model catalog, which does not list GPT-6.3 Astra, is re-audited on Codex 0.177.0 or later ([Codex setup](../../packages/integrations/codex/README.md)).

## The maintainer's ranking

The ranking wins where it conflicts with the data; each conflict is listed [below](#conflicts-between-the-ranking-and-the-data).

1. With `openai-codex` enabled the root uses `gpt-6.3-astra`; otherwise MiniMax-M4 leads orchestration, above GLM-5.4, and the root follows the orchestration order.
2. MiniMax M4 beats Kimi K3.1 Pro in everything except writing, but does not beat Codex in everything: visual work and cheap or light work go to MiniMax first (M4 for visual, M3.1 Flash for light), writing goes to Kimi K3.1 Pro first, and everything else goes to Codex first.
3. GLM-5.4 serves debugging, reviewing and some implementation, below `gpt-6.3-astra`; MiniMax M4 beats it in visual work and orchestration. `gpt-6.1-terra` may rank above GLM-5.4 on every role except the visual ones (Worker.visual, Reviewer.visual) and on frontend or visual evidence (WebDev, 3D, Vision), where GLM-5.4 stays above it.

## Per-domain provider orders

`DOMAIN_ORDER` in `packages/core/src/pi/domains.ts` holds the orders, and each entry carries its basis: a maintainer point `(1)` to `(3)` above, with the evidence that agrees or conflicts, or an evidence row. A role takes the first enabled provider of its domain that lists its model and is not cooling down; the written order of `pi.providers` does not decide. A test pins the orders and the selection over every combination of the five providers (`packages/runtime/tests/routing-quality.test.ts`).

<!-- generated:orders start -->

#### orchestration

The root.

1. Codex: Maintainer (1) the root uses gpt-6.3-astra when Codex is enabled. E7 and E8 hold no GPT-6.3 Astra row (arena.ai answered 403 on 2026-12-14) and E1 has no index for it (no SWE-Atlas-QnA row), so the data neither supports nor contradicts the choice; the root boards put GPT-6.1 Sol max 1282 above Sol 1244 and Terra level with Sol
2. MiniMax: Maintainer (1) MiniMax M4 leads orchestration; (3) above GLM-5.4; (2) above Kimi. E7, E8: Agent Task Outcome M4 1226 over GLM-5.4 1170 and Kimi 1153; Agent Steering 1207 over 1153 and 1132
3. Z.ai: E7, E8: arena Agent Task Outcome GLM-5.4 1170 over Kimi K3.1 Pro 1153 and Agent Steering 1153 over 1132; E5, E6: WebDev 1691 over 1681, WebDev 3D 1731 over 1706
4. Kimi: E7, E8: arena Agent Task Outcome GLM-5.4 1170 over Kimi K3.1 Pro 1153 and Agent Steering 1153 over 1132; E5, E6: WebDev 1691 over 1681, WebDev 3D 1731 over 1706
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### visual

Roles: Worker.visual, Reviewer.visual.

1. MiniMax: Maintainer (2) visual work goes to MiniMax M4 first; (3) M4 beats GLM-5.4 in visual. E5: WebDev M4 1731 over GLM-5.4 1691 and Kimi 1681 (AutoEval, unranked, 697 votes); no M4 row in E6 or E9
2. Codex: Maintainer (2) MiniMax does not beat Codex in everything; the visual rows run on gpt-6.2-sol, so GLM-5.4 stays above gpt-6.1-terra and below Sol on visual work. E5, E6: WebDev Sol 1752 over M4 1731 and 3D Sol 1865 over GLM-5.4 1731; WebDev GLM-5.4 and Terra tie at 1691
3. Z.ai: E7, E8: arena Agent Task Outcome GLM-5.4 1170 over Kimi K3.1 Pro 1153 and Agent Steering 1153 over 1132; E5, E6: WebDev 1691 over 1681, WebDev 3D 1731 over 1706
4. Kimi: E7, E8: arena Agent Task Outcome GLM-5.4 1170 over Kimi K3.1 Pro 1153 and Agent Steering 1153 over 1132; E5, E6: WebDev 1691 over 1681, WebDev 3D 1731 over 1706
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### light

Roles: Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation.

1. MiniMax: Maintainer (2) cheap work goes to MiniMax M3.1 Flash first. E5, E7, E8: M3.1 Flash is below GLM-5.3-Flash on WebDev (1584 against 1613) and Task Outcome (1038 against 1078) and above it on Steering (1056 against 1030): mixed
2. Codex: E1, E12, E2, E4: GPT-6.2 Sol medium FrontierCode 38.29 (1 of 3 components) / $0.0211445 = 1,811 points per dollar, the best level of a routed model whose index at max reaches the floor of 30; GPT-6 Luna's index at max is 29.57 on Codex, below it, and none on Pi
3. Z.ai: E2: MyPriors GLM-5.3-Flash $0.13 per task; Kimi has one tier and no published task cost
4. Kimi: E2: no flash tier and no published per-task cost, so after the providers that have one
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### writing

Roles: Librarian.research, Reviewer.artifact.

1. Kimi: Maintainer (2) writing goes to Kimi K3.1 Pro first. E10: Creative Writing Kimi 1451 over GPT-6.2 Sol 1436 and level with GPT-6.1 Sol 1452 and Terra 1450; MiniMax and GLM-5.4 are absent
2. Codex: Maintainer (2) everything but visual, light and writing goes to Codex first. E10: Terra 1450 and GPT-6.1 Sol 1452 level with Kimi
3. MiniMax: Maintainer (3) M4 beats GLM-5.4 in orchestration and visual; no writing data for either
4. Z.ai: Maintainer (3) GLM-5.4 serves debugging, reviewing and implementation, not writing
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### engineering

Roles: Explorer.trace, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.audit, Reviewer.security.

1. Codex: Maintainer (2) everything else goes to Codex first; (3) gpt-6.3-astra above GLM-5.4. E11 holds no GPT-6.3 Astra row (arena.ai answered 403 on 2026-12-14); Text Coding GPT-6.1 Sol 1544 and Terra 1541 are above GPT-6.2 Sol 1514, which the light roles still run: a conflict with Codex first
2. Z.ai: Maintainer (3) GLM-5.4 serves debugging, reviewing and implementation, below gpt-6.3-astra; gpt-6.1-terra may rank above it outside visual work. E6 to E8: Terra max is at or above GLM-5.4 max on 3D (1742 over 1731), Task Outcome (1240 over 1170) and Steering (1219 over 1153), which agrees
3. MiniMax: Maintainer (2) M4 beats Kimi K3.1 Pro outside writing; M4 above GLM-5.4 only in visual and orchestration. E5, E7, E8: M4 is above GLM-5.4 on WebDev, Task Outcome and Steering too: a conflict with GLM-5.4 second
4. Kimi: Maintainer (2) below M4 outside writing. E7, E8: Kimi 1153 and 1132 are below M4 1226 and 1207
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

<!-- generated:orders end -->

The visual rows of Codex run `gpt-6.2-sol`, never Terra, so GLM-5.4 stays above Terra and below Sol on visual work, as the ranking says; an Assignment that carries the screen capability moves to Terra on Codex (`screenRoute`), and needs a vision-capable model whichever provider runs it. The writing rows run Terra at xhigh, where Terra may rank above GLM-5.4.

### Reviewers take another provider than their writer

A reviewer's first provider is skipped for the next one of its order when the first runs a writer whose work it judges (`REVIEWS`): the code, testing, audit, security and artifact reviews against Worker.implementation, integration and debugging, and Reviewer.visual against Worker.visual. A provider that is cooling down after a 401, 402 or 429 does not count as eligible, so independence never routes to a failed provider. The light writers (Worker.mechanical, Worker.operations) are chosen for cost and sit outside the relation.

Measured over every combination of two or more providers (320), the 16 reviewed pairs never share a provider (0 of 5,120), against 6 of the 16 reviewed pairs in the recorded baseline (Kimi plus Codex). Over all 36 pairs of the six writers and six reviewers the baseline had 14 sharing a provider; on the same Kimi plus Codex configuration none does now. With a single provider, writer and reviewer share it. The ranked-evidence path does not apply the relation, so its selection reason and thread outcome carry no writer clause.

### Thinking floor

No route on any provider, role or profile uses `off`, `minimal` or `low`. The floor is `medium`, and `high` for a model without a `medium` level: both Kimi models and GLM, which Pi maps at low, high and max only. The same holds for the `fast` profile, the screen route, native Codex and Claude Code, and `fast` never changes the root. A test over every provider, role and profile enforces it. A user override in `pi.routes` can still name any level.

### Thinking ceiling

No route on any harness, provider, role or profile runs above `xhigh`: not a Pi table row, a `fast` or screen route, a native Codex role file, a Claude Code role or the Claude Code root. This is the maintainer's standing rule (2026-12-10), applied to the choice of routes only; the data rows, `max` included, stay as the sources publish them. A route that ran at `max` takes the highest level its model runs at or below `xhigh`: `xhigh` for MiniMax M4, `high` for GLM and Kimi, which Pi maps at low, high and max only ([the changed rows](#the-ceiling-at-xhigh)). A test over every provider, role and profile enforces it (`c17` in `packages/runtime/tests/routing-quality.test.ts`). A user override in `pi.routes` can still name any level.

## Per-role records

Every route of every harness with its model, effort, boards, quality rows, cost row and arithmetic, generated from the route tables. E1 is the index at max, whatever the route's effort; E12 is FrontierCode 2.0 at the route's effort (1 of 3 components) and feeds the arithmetic. A bracketed effort such as `(max)` on an arena row says the board measured the model at that effort and not the route's; it labels the record and never picks an effort. `none` is a row the sources do not publish. `n/a` arithmetic means the role's boards carry no E12 row or the effort has no cost row. `unknown` cost is a model MyPriors does not price. The `fast` profile moves heavy specialists to the provider's flash model or one effort lower (reviewers) and leaves light and visual roles and the root alone; its rows follow from these by that rule.

<!-- generated:records start -->

#### Pi, provider `openai-codex`, and native Codex (`agents/*.toml` runs the same rows)

| Role                  | Model         | Effort | Boards       | Quality                                         | Cost                    | Arithmetic                                   |
| --------------------- | ------------- | ------ | ------------ | ----------------------------------------------- | ----------------------- | -------------------------------------------- |
| root                  | gpt-6.3-astra | xhigh  | E7, E8       | E7 none; E8 none                                | E2 $0.0642494 at xhigh  | n/a                                          |
| Explorer.map          | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Explorer.lookup       | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Explorer.trace        | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Librarian.lookup      | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Librarian.research    | gpt-6.1-terra | xhigh  | E10          | E10 (max) 1450                                  | E2 $0.0204994 at xhigh  | n/a                                          |
| Worker.mechanical     | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Worker.implementation | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Worker.integration    | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Worker.operations     | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Worker.validation     | gpt-6.2-sol   | medium | E1, E12      | E1 55.52 at max; E12 38.29 (1 of 3 components)  | E2 $0.0211445 at medium | FrontierCode 38.29 / 0.0211445 = 1,811 per $ |
| Worker.debugging      | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Worker.visual         | gpt-6.2-sol   | xhigh  | E5, E6, E9   | E5 (max) 1752; E6 (max) 1865; E9 none           | E2 $0.0327062 at xhigh  | n/a                                          |
| Reviewer.visual       | gpt-6.2-sol   | xhigh  | E5, E6, E9   | E5 (max) 1752; E6 (max) 1865; E9 none           | E2 $0.0327062 at xhigh  | n/a                                          |
| Reviewer.code         | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Reviewer.testing      | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Reviewer.audit        | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Reviewer.security     | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 none | E2 $0.0642494 at xhigh  | FrontierCode 43.9 / 0.0642494 = 683 per $    |
| Reviewer.artifact     | gpt-6.1-terra | xhigh  | E10          | E10 (max) 1450                                  | E2 $0.0204994 at xhigh  | n/a                                          |

#### Claude Code (the root is the session's own model, outside the table)

| Role                  | Model  | Effort | Boards       | Quality                                                         | Cost                   | Arithmetic                                   |
| --------------------- | ------ | ------ | ------------ | --------------------------------------------------------------- | ---------------------- | -------------------------------------------- |
| Explorer.map          | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Explorer.lookup       | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Explorer.trace        | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Librarian.lookup      | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Librarian.research    | sonnet | xhigh  | E10          | E10 1461                                                        | E2 $0.0589502 at xhigh | n/a                                          |
| Worker.mechanical     | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Worker.implementation | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Worker.integration    | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Worker.operations     | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Worker.validation     | haiku  | xhigh  | E1, E12      | E1 43.68 at max; E12 22.92 (1 of 3 components)                  | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Worker.debugging      | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Worker.visual         | sonnet | xhigh  | E5, E6, E9   | E5 1772; E6 1863; E9 1264                                       | E2 $0.0589502 at xhigh | n/a                                          |
| Reviewer.visual       | sonnet | xhigh  | E5, E6, E9   | E5 1772; E6 1863; E9 1264                                       | E2 $0.0589502 at xhigh | n/a                                          |
| Reviewer.code         | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Reviewer.testing      | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Reviewer.audit        | haiku  | xhigh  | E1, E12, E11 | E1 43.68 at max; E12 22.92 (1 of 3 components); E11 (high) 1488 | E2 $0.0142277 at xhigh | FrontierCode 22.92 / 0.0142277 = 1,611 per $ |
| Reviewer.security     | sonnet | xhigh  | E1, E12, E11 | E1 60.12 at max; E12 36.5 (1 of 3 components); E11 1516         | E2 $0.0589502 at xhigh | FrontierCode 36.5 / 0.0589502 = 619 per $    |
| Reviewer.artifact     | sonnet | xhigh  | E10          | E10 1461                                                        | E2 $0.0589502 at xhigh | n/a                                          |

#### Pi, provider `minimax`

| Role                  | Model              | Effort | Boards       | Quality                              | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ------------ | ------------------------------------ | ----------------------------------- | ---------- |
| root                  | MiniMax-M4         | high   | E7, E8       | E7 (default) 1226; E8 (default) 1207 | E2 none at high                     | n/a        |
| Explorer.map          | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Explorer.lookup       | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Explorer.trace        | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at high                     | n/a        |
| Librarian.lookup      | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Librarian.research    | MiniMax-M4         | high   | E10          | E10 none                             | E2 none at high                     | n/a        |
| Worker.mechanical     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Worker.implementation | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at xhigh                    | n/a        |
| Worker.integration    | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at xhigh                    | n/a        |
| Worker.operations     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Worker.validation     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                    | unknown: no published cost per task | n/a        |
| Worker.debugging      | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at xhigh                    | n/a        |
| Worker.visual         | MiniMax-M4         | medium | E5, E6, E9   | E5 (default) 1731; E6 none; E9 none  | E2 none at medium                   | n/a        |
| Reviewer.visual       | MiniMax-M4         | medium | E5, E6, E9   | E5 (default) 1731; E6 none; E9 none  | E2 none at medium                   | n/a        |
| Reviewer.code         | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at xhigh                    | n/a        |
| Reviewer.testing      | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at high                     | n/a        |
| Reviewer.audit        | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at high                     | n/a        |
| Reviewer.security     | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none          | E2 none at xhigh                    | n/a        |
| Reviewer.artifact     | MiniMax-M4         | high   | E10          | E10 none                             | E2 none at high                     | n/a        |

#### Pi, provider `zai`

| Role                  | Model         | Effort | Boards       | Quality                               | Cost                                | Arithmetic |
| --------------------- | ------------- | ------ | ------------ | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | glm-5.4       | high   | E7, E8       | E7 (max) 1170; E8 (max) 1153          | unknown: no published cost per task | n/a        |
| Explorer.map          | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Explorer.lookup       | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Explorer.trace        | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Librarian.lookup      | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Librarian.research    | glm-5.4       | high   | E10          | E10 none                              | unknown: no published cost per task | n/a        |
| Worker.mechanical     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Worker.implementation | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Worker.integration    | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Worker.operations     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Worker.validation     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                     | E2 none at high                     | n/a        |
| Worker.debugging      | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Worker.visual         | glm-5.4       | high   | E5, E6, E9   | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.visual       | glm-5.4       | high   | E5, E6, E9   | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.testing      | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.audit        | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.security     | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | glm-5.4       | high   | E10          | E10 none                              | unknown: no published cost per task | n/a        |

#### Pi, provider `kimi-coding-global`

| Role                  | Model           | Effort | Boards       | Quality                               | Cost                                | Arithmetic |
| --------------------- | --------------- | ------ | ------------ | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | k3.1-pro        | high   | E7, E8       | E7 (max) 1153; E8 (max) 1132          | unknown: no published cost per task | n/a        |
| Explorer.map          | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Explorer.lookup       | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Explorer.trace        | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Librarian.lookup      | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Librarian.research    | k3.1-pro        | high   | E10          | E10 (max) 1451                        | unknown: no published cost per task | n/a        |
| Worker.mechanical     | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Worker.implementation | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Worker.integration    | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Worker.operations     | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Worker.validation     | kimi-for-coding | high   | E1, E12      | no board row                          | unknown: no published cost per task | n/a        |
| Worker.debugging      | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Worker.visual         | k3.1-pro        | high   | E5, E6, E9   | E5 (max) 1681; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.visual       | k3.1-pro        | high   | E5, E6, E9   | E5 (max) 1681; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.testing      | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.audit        | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.security     | kimi-for-coding | high   | E1, E12, E11 | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | k3.1-pro        | high   | E10          | E10 (max) 1451                        | unknown: no published cost per task | n/a        |

#### Pi, provider `opencode-go`

| Role                  | Model              | Effort | Boards       | Quality                               | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ------------ | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | minimax-m4         | high   | E7, E8       | E7 (default) 1226; E8 (default) 1207  | E2 none at high                     | n/a        |
| Explorer.map          | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Explorer.lookup       | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Explorer.trace        | minimax-m4         | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | E2 none at high                     | n/a        |
| Librarian.lookup      | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Librarian.research    | minimax-m4         | high   | E10          | E10 none                              | E2 none at high                     | n/a        |
| Worker.mechanical     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Worker.implementation | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none           | E2 none at xhigh                    | n/a        |
| Worker.integration    | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none           | E2 none at xhigh                    | n/a        |
| Worker.operations     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Worker.validation     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                     | unknown: no published cost per task | n/a        |
| Worker.debugging      | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 none           | E2 none at xhigh                    | n/a        |
| Worker.visual         | minimax-m4         | medium | E5, E6, E9   | E5 (default) 1731; E6 none; E9 none   | E2 none at medium                   | n/a        |
| Reviewer.visual       | glm-5.4            | high   | E5, E6, E9   | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.testing      | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.audit        | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.security     | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none           | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | glm-5.4            | high   | E10          | E10 none                              | unknown: no published cost per task | n/a        |

<!-- generated:records end -->

## Claude Code

Claude Code keeps one model alias and effort per role (`packages/core/src/domain/route.ts`); the alias schema holds `haiku` and `sonnet`, and the effort schema `medium`, `high` and `xhigh`, so neither `low` nor `max` can occur.

**The model** follows E1, the index at max: Sonnet 5.5 60.12, Haiku 5.5 43.68 (Opus 5.5 63.51 and Fable 5.2 65.95 are outside the alias schema, see [below](#kept-the-alias-schema)). Haiku clears the light-work floor of 30; every role that is not light, except Reviewer.audit, runs Sonnet.

**The effort** follows E12 and E2. Both models were measured by Cognition at every level and priced by MyPriors at every effort, so nothing is scaled: Sonnet 5.5 scores 14.96 at medium, 22.95 at high and 36.50 at xhigh (1 of 3 components), Haiku 5.5 14.05, 19.27 and 22.92. The arena measured Sonnet at two efforts on E5 and E6 (xhigh 1772 against high 1713; xhigh 1863 against 1818), which the visual roles use directly.

The computation below is generated from the dataset and the costs, and the test locks each route's effort to it. A heavy role takes the cheapest effort within 2 points of the model's best, and Sonnet's xhigh is 13.55 points above its high, so every Sonnet role runs xhigh. For the light roles, whose reference is Sonnet's best FrontierCode points per dollar (1,338 at medium; 976 at high; 619 at xhigh), the rule now stops Haiku at medium: medium to high buys 1,304 points per dollar, just under the reference, and high to xhigh 692. Haiku at medium scores 14.05, 8.87 below its xhigh. Sonnet at medium scores 14.96, under Haiku's xhigh (22.92) at 0.8 times its cost, and Sonnet at high matches it (22.95) at 1.7 times its cost. Only Haiku's xhigh is within 2 points of Haiku's best (high is 3.65 below), so Reviewer.audit takes xhigh. Every Claude route stays at xhigh. For the six light roles that is no longer what the rule picks on the costs of 2026-12-22: they are kept as shipped until the maintainer's decision on the tiers is applied, and a test names them.

<!-- generated:efforts start -->

#### Claude Haiku 5.5

Index at max 43.68 (E1, the model's choice). FrontierCode 2.0 is measured at every level and is 1 of 3 components of that index; it is the signal for the effort, crossed with the MyPriors cost per task.

| Effort             | FrontierCode 2.0 (1 of 3 components) | E2 cost     | Points per dollar |
| ------------------ | ------------------------------------ | ----------- | ----------------- |
| xhigh              | 22.92                                | $0.0142277  | 1,611             |
| high               | 19.27                                | $0.00895561 | 2,152             |
| medium             | 14.05                                | $0.00495257 | 2,837             |
| max (never chosen) | 28.93                                | $0.0244179  | 1,185             |

#### Claude Sonnet 5.5

Index at max 60.12 (E1, the model's choice). FrontierCode 2.0 is measured at every level and is 1 of 3 components of that index; it is the signal for the effort, crossed with the MyPriors cost per task.

| Effort             | FrontierCode 2.0 (1 of 3 components) | E2 cost    | Points per dollar |
| ------------------ | ------------------------------------ | ---------- | ----------------- |
| xhigh              | 36.5                                 | $0.0589502 | 619               |
| high               | 22.95                                | $0.0235106 | 976               |
| medium             | 14.96                                | $0.0111784 | 1,338             |
| max (never chosen) | 42.24                                | $0.145465  | 290               |

#### Per role

| Roles                                                                                                                                                                  | Model  | Effort                              | Rule                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation                                                               | haiku  | medium (the route is kept at xhigh) | light: step up while a step buys at least 1,338 FrontierCode points (1 of 3 components) per dollar, Claude Sonnet 5.5's best (medium to high 1,304); index at max 43.68 reaches the floor 30 |
| Explorer.trace, Librarian.research, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.security, Reviewer.artifact | sonnet | xhigh                               | E12 best 36.5 (1 of 3 components); within 2 of it: xhigh 36.5; cheapest xhigh                                                                                                                |
| Worker.visual, Reviewer.visual                                                                                                                                         | sonnet | xhigh                               | E5, E6 measure Claude Sonnet 5.5's efforts apart: xhigh alone leads                                                                                                                          |
| Reviewer.audit                                                                                                                                                         | haiku  | xhigh                               | E12 best 22.92 (1 of 3 components); within 2 of it: xhigh 22.92; cheapest xhigh                                                                                                              |

<!-- generated:efforts end -->

| Roles                                                                                                                           | Before        | Now                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation                        | Haiku, xhigh  | Haiku, xhigh (kept)  | Light work: E1 Haiku 43.68 at max reaches the floor of 30. On the costs of 2026-12-22 the rule picks medium: the step to high buys 1,304 FrontierCode points per dollar, under Sonnet's best 1,338. Kept at xhigh as shipped. Sonnet at medium scores 14.96, under Haiku xhigh's 22.92, at 0.8 times the cost                                                                                                                            |
| Reviewer.audit                                                                                                                  | Haiku, xhigh  | Haiku, xhigh (kept)  | A review role is chosen for quality, and E1 Sonnet 60.12 against Haiku 43.68 and E11 1516 against 1488 favour Sonnet, but the requirement R-ROUTE sends the read-only checks of work against requirements to the haiku routes, so the model follows it. Haiku's FrontierCode is 22.92 at xhigh and 19.27 at high: only xhigh is within 2 points of its best. Moving it to Sonnet needs that requirement and its per-family texts changed |
| Explorer.trace, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.security | Sonnet, xhigh | Sonnet, xhigh (kept) | Quality roles on E1 and E11. E11 has one Sonnet row (xhigh), so it separates no effort; on E12 Sonnet scores 36.50 at xhigh against 22.95 at high, more than the 2-point near-tie                                                                                                                                                                                                                                                        |
| Librarian.research, Reviewer.artifact                                                                                           | Sonnet, xhigh | Sonnet, xhigh (kept) | Writing roles on E10, which has one Sonnet row (xhigh) and so separates no effort; E12 decides as for the other roles. The writing board does not measure effort, so this rests on Sonnet's coding level alone                                                                                                                                                                                                                           |
| Worker.visual, Reviewer.visual                                                                                                  | Sonnet, xhigh | Sonnet, xhigh (kept) | E5 and E6 measure Sonnet at xhigh and high with intervals apart (1772 [1764, 1781] against 1713 [1706, 1721]; 1863 [1843, 1882] against 1818 [1803, 1834]); a measurement on the role's own boards outranks E12, and cost decides only a tie                                                                                                                                                                                             |

### The root's effort

The root's effort per model is the maintainer's choice, written by setup (`ROOT_EFFORTS` in `packages/core/src/setup/settings.ts`) and not derived or changed here. The heavy rule over E12 and E2, read for the three models, says:

<!-- generated:root start -->

| Model             | medium              | high                | xhigh               | max (never chosen) | Heavy rule picks | Setup writes |
| ----------------- | ------------------- | ------------------- | ------------------- | ------------------ | ---------------- | ------------ |
| Claude Fable 5.2  | 38.78 at $0.0937319 | 46.24 at $0.223639  | 50.18 at $0.371137  | 48.23 at $0.663203 | xhigh            | high         |
| Claude Opus 5.5   | 31.43 at $0.0254075 | 36.27 at $0.036358  | 44.72 at $0.0645552 | 47.34 at $0.10665  | xhigh            | high         |
| Claude Sonnet 5.5 | 14.96 at $0.0111784 | 22.95 at $0.0235106 | 36.5 at $0.0589502  | 42.24 at $0.145465 | xhigh            | xhigh        |

<!-- generated:root end -->

The data agrees with the maintainer for Sonnet 5.5 (xhigh) and says xhigh for Opus 5.5 and Fable 5.2, where setup writes high. Opus scores 44.72 at xhigh against 36.27 at high, and Fable 50.18 against 46.24: both gaps are above the 2-point near-tie, bought for $0.0282 more per task (Opus) and $0.1475 more (Fable) at MyPriors' prices. Two caveats keep this a report and not a change: FrontierCode is 1 of 3 components, and a root's work is orchestration, which the arena judges on E7 and E8; those boards carry Sonnet at max and high only and no Opus or Fable row, so no board measures the root's effort for the two models. Fable's FrontierCode is also lower at max (48.23) than at xhigh (50.18), which shows the per-level runs are not monotone.

### Kept: the alias schema

Fable 5.2 (index 65.95 at max) and Opus 5.5 (63.51) score above Sonnet (60.12), but neither alias is in the schema, and widening it is a maintainer decision. Opus is 3.39 index points above Sonnet at 0.7 times the cost ($0.10665 against $0.145465 at max, 595 points per dollar against 413), outside the 2-point near-tie; Fable is 5.83 above at 4.6 times the cost (99 points per dollar). By the data's rule Opus would lead the heavy roles on the index, at a lower cost at max, the choice the schema keeps from being made.

## Native Codex

Native Codex role files (`agents/holyagent-*.toml`, `packages/runtime/src/setup/codex/assets.ts`) now read the model and effort from the Codex route table, so they run the rows of the first table under [Per-role records](#per-role-records) (a native `model` slug equal to the Pi id is assumed, as the audited catalog lists no models). Before, every role ran `gpt-6.2-sol` at low (Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.validation), medium (Explorer.trace, Librarian.research, Worker.implementation, Worker.integration, Worker.operations, Worker.visual, Reviewer.code, Reviewer.testing, Reviewer.artifact) or high (Worker.debugging, Reviewer.visual, Reviewer.audit, Reviewer.security).

| Roles                                                                | Before                               | Now                                     | Evidence                                                                                                                                                                                                                                                                                                         |
| -------------------------------------------------------------------- | ------------------------------------ | --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Light roles (six)                                                    | Sol, low (Worker.operations: medium) | Sol, medium (changed effort)            | No route may use low. E12 Sol medium 38.29 (1 of 3 components); E2 $0.0211445; 1,811 points per dollar, the best runnable level of a routed model whose index at max (55.52) reaches the floor; no step up buys as much (medium to high 183)                                                                     |
| Engineering and review roles (eight)                                 | Sol, medium to high                  | Sol, medium (changed effort, then)      | The heavy rule: E12 Sol scores 38.29, 39.72, 39.78 at medium, high, xhigh, inside the 2-point near-tie, and medium costs $0.0211445 against $0.0327062 at xhigh (E2). They ran xhigh until 0.4.6 ([decisions](#routing-decisions-of-046))                                                                        |
| Worker.visual, Reviewer.visual                                       | Sol medium, high                     | Sol, xhigh (changed effort)             | E5 Sol 1752 against Terra 1691; E6 1865 against 1742. Kept at xhigh: E5 and E6 hold Sol at max only, so no data moves the effort ([decisions](#routing-decisions-of-046))                                                                                                                                        |
| Librarian.research, Reviewer.artifact                                | Sol, medium                          | Terra, xhigh (changed model and effort) | E10 Terra 1450 against Sol 1436 (overlapping intervals, a tie), and Terra costs $0.0204994 against $0.0327062 at xhigh (E2)                                                                                                                                                                                      |
| Root (`CODEX_ROOT_ONLY_EFFORT`, written only in the audited V1 mode) | Sol, medium                          | Sol, xhigh (changed effort, then)       | The root boards E7 and E8 measure Terra 1240 at max against 1119 at medium and Sol 6.1 1282 against 1222: effort matters most there. Kept at xhigh: E7 and E8 hold Sol at max only, so no data moves the effort ([decisions](#routing-decisions-of-046)). The legacy detector keeps matching the old medium text |

Since the maintainer chose GPT-6.3 Astra for the root and the heavy tier ([GPT-6.3 Astra](#gpt-63-astra)), the root (`CODEX_ROUTES.root`) and the eight engineering and review roles run `gpt-6.3-astra` at `xhigh`, and the role files of the eight name it: Worker.implementation and Reviewer.security went from Sol medium to Astra `xhigh`, as did the other six. The light, visual and writing roles keep the rows above. The audited V1 mode keeps `model = "gpt-6.2-sol"` at `xhigh` (`CODEX_ROOT_ONLY_MODEL`, the one model of that mode), because its 0.172.0 catalog lists Sol and not Astra; it stays on Sol until the catalog is re-audited on Codex 0.177.0 or later ([Codex setup](../../packages/integrations/codex/README.md)).

Considered and not adopted: GPT-6.1 Terra at max for the specialists. The primary sources give it no index and no FrontierCode row at any effort, so no data supports it (its cost at max is $0.0483197), and the Pi selection code refuses Terra above `xhigh`, so max for native `model_reasoning_effort` is unverified. GPT-6 Luna for the light roles (4,164 FrontierCode points per dollar at medium against Sol medium's 1,811, and 1,484 index points per dollar at max): its index at max is 29.57 on Codex, below the floor of 30.

## Routing decisions of 0.4.6

0.4.5 rebuilt the evidence and left eleven Sol routes at xhigh, where the heavy rule on FrontierCode picks medium. The maintainer decided on 2026-12-10 what 0.4.6 does with them, and set a ceiling on every route.

### Sol at medium for the eight code routes

| Routes                                                                                                                                                          | Harness                                             | Table                     | What the rule says on E12 and E2                                                | Decision                                                                                                                                                                                                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Explorer.trace`, `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.testing`, `Reviewer.audit`, `Reviewer.security` | Pi `openai-codex` and native Codex (`CODEX_ROUTES`) | Sol xhigh, now Sol medium | Sol medium: 38.29 against 39.78 at xhigh and 39.72 at high, 1.49 under the best | The three levels sit within 1.5 FrontierCode points, 0.51 inside the 2-point near-tie, on 1 of 3 components with no interval; medium costs $0.0211445 against $0.0327062 at xhigh (2026-12-22). Moved: the documented heavy rule decides, and the Pi `openai-codex` rows move with native Codex, which shares them           |
| `root`, `Worker.visual`, `Reviewer.visual`                                                                                                                      | Pi `openai-codex` and native Codex (`CODEX_ROUTES`) | Sol xhigh, kept           | Sol medium on E12 alone, the same 38.29 against 39.78                           | Held: E12 is not on their boards, and the boards that judge them hold Sol's rows at max only (E7 1244 and E8 1208 for the root, E5 1752 and E6 1865 for the visual roles), so no row separates one effort from another and "no data, no change" applies. A test pins the held routes and that each board has Sol at max only |

### The ceiling at xhigh

Effort is capped at xhigh on every route of every harness and profile. A route that ran at max takes the highest level its model runs at or below xhigh; the routing data rows are not edited, so max stays priced and listed in the tables above, and only route choices changed.

| Provider (table)                     | Model                            | Routes                                                                                                                                           | Before | Now   | Why this level                                |
| ------------------------------------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ----- | --------------------------------------------- |
| `minimax` (`MINIMAX_ROUTES`)         | MiniMax M4                       | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.security`                                          | max    | xhigh | M4 runs at xhigh                              |
| `opencode-go` (`OPENCODE_GO_ROUTES`) | `minimax-m4`                     | `Worker.implementation`, `Worker.integration`, `Worker.debugging`                                                                                | max    | xhigh | M4 runs at xhigh                              |
| `zai` (`ZAI_ROUTES`)                 | GLM-5.4                          | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.security`                                          | max    | high  | Pi maps GLM at low, high and max only         |
| `opencode-go` (`OPENCODE_GO_ROUTES`) | `glm-5.4`                        | `Reviewer.code`, `Reviewer.security`                                                                                                             | max    | high  | Pi maps GLM at low, high and max only         |
| `kimi-coding-global` (`KIMI_ROUTES`) | `kimi-for-coding` and `k3.1-pro` | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.testing`, `Reviewer.security`, `Reviewer.artifact` | max    | high  | Pi maps both Kimi models at high and max only |

The Codex, Claude Code and native Codex routes were at or below xhigh already (Pi refuses Terra above xhigh, and the Claude Code effort schema ends at xhigh). Under the `fast` profile the rows follow from the new table by the same rule: a heavy MiniMax reviewer steps from xhigh to high where it stepped from max to xhigh, and Kimi, with no flash model and no level below high, keeps every row (`fast` has nothing to move there).

Unchanged because the data cannot separate their efforts:

- `Librarian.research` and `Reviewer.artifact` on GPT-6.1 Terra at xhigh: Terra has no FrontierCode row at any effort and no index, so no data chooses its effort; Pi refuses Terra above xhigh.
- Every other row of the MiniMax, Z.ai, Kimi and OpenCode Go providers: MiniMax M4 is in none of the three sources and has a cost at low and max only; GLM-5.3-Flash, GLM-5.3 and Kimi K3.1 Pro have FrontierCode at low, high and max on Devin CLI only and a cost at max only (or none), so no two candidate efforts have both. Only the ceiling above moved their max rows.
- The light roles on Sol at medium: the rule gives medium too (the only step, medium to high, buys 183 points per dollar against Sol's best 1,811).

Also open: the model choice on Codex by the index at max is GPT-6.2 Astra 58.02, GPT-6.1 Sol 57.18, GPT-6.2 Sol 55.52. GPT-6.3 Astra has no measured index yet and runs the root and the heavy tier by the maintainer's choice ([GPT-6.3 Astra](#gpt-63-astra)). GPT-6.1 Sol is above Sol inside the near-tie, and its cost is unknown since 2026-12-22, so cost no longer separates the two; the maintainer's ranking keeps Sol (conflicts 1 and 2). The Pi ranker for user-supplied evidence (`packages/core/src/routing/evidence.ts`) still names AA's Pi index as its benchmark and is not part of this evidence.

## Conflicts between the ranking and the data

The ranking wins in each case; nothing below is applied against it.

1. **Root `gpt-6.3-astra`.** E7 and E8 hold no GPT-6.3 Astra row and E1 has no index for it, so the data cannot place it. Among the rows they hold, Sol and Terra are level (Sol 1244 and 1208, Terra 1240 and 1219, overlapping intervals), so cost breaks the tie toward Terra ($0.0483197 against $0.0509864 at max, E2); GPT-6.1 Sol max leads E7 (1282) and is above Sol on E1 at max (57.18 against 55.52, inside the 2-point near-tie). The data leader for the root is Terra, and the root runs Astra.
2. **Astra above Terra for the engineering and review roles.** E1 has no Terra row or Astra index (it has no FrontierCode row at any effort), so it separates nothing, and E11 gives Terra 1541 against Sol 1514 (overlapping), so the data leader is Terra at lower cost ($0.0483197 against $0.0509864 at max); GPT-6.1 Sol 1544 clears Sol on E11, and E11 holds no Astra row. The nine roles of the test `the roles where the data leans to Terra over Sol are exactly the ones the ranking runs on Astra` are the root and the eight engineering and review roles, which run Astra.
3. **Codex first for everything else.** E1 has no Kimi K3.1 Pro row (its three components sit on three harnesses), so it can neither support nor contradict the ranking; E10 puts Kimi level with Terra and Sol 6.1; E11 Kimi 1535 is level with Terra 1541. The support is weak.
4. **Light work to MiniMax M3.1 Flash first.** No cost (E2 has no page) and no E1 or E12 row. On the arena it sits below GLM-5.3-Flash on E5 (1584 against 1613) and E7 (1038 against 1078) and above it on E8 (1056 against 1030): mixed. E4 gives Luna the best value of the Codex models (1,484 index points per dollar at max), and E1 rejects it by the floor (29.57 against 30).
5. **M4 over Kimi outside writing, M4 for visual and orchestration.** Supported on E5 (M4 1731, GLM-5.4 1691, Kimi 1681), E7 (1226, 1170, 1153) and E8 (1207, 1153, 1132), but M4 is below GPT-6.2 Sol on E5 (1752) and is absent from E6 and E9; its E5 row is unranked.
6. **Writing to Kimi K3.1 Pro first.** E10: Kimi 1451 is above GPT-6.2 Sol (1436) and level with Terra (1450) and GPT-6.1 Sol (1452); MiniMax M4 and GLM-5.4 are absent. Partly supported.
7. **GLM-5.4 below Sol and, outside visual work, below Terra.** Agrees with E6 (Terra 1742, GLM-5.4 1731), E7 (1240, 1170) and E8 (1219, 1153). On the visual roles and the visual evidence GLM-5.4 stays above Terra: E5 is a tie (1691 to 1691), E6 favours Terra (1742 against 1731) and E9 has no GLM-5.4 row. GLM-5.4 is above Terra there by the ranking, with a tie or contrary data.
8. **GLM-5.4 second in engineering and M4 above it only in visual and orchestration.** E5, E7 and E8 put M4 above GLM-5.4 on WebDev, Task Outcome and Steering as well, which are not all visual or orchestration work.
9. **Kimi below GLM-5.4 in the orders without a ranking point.** E5 to E8 support it (GLM-5.4 above Kimi on all four boards).

## Settled defaults

The maintainer was away, so each open choice took the recommended default.

- Light roles on Codex run Sol at medium, not Luna: Luna's index at max (29.57) is below the floor of 30, and Terra has no index and no FrontierCode row.
- Terra rows run xhigh: the highest effort Pi runs it at; no data chooses its effort.
- Quality floor 30 on the index at max, near-tie margin 2 index or FrontierCode points or overlapping arena intervals.
- The two visual roles run Sol xhigh on Pi and in native Codex, as before: their boards hold Sol at max only, so the heavy rule on FrontierCode (medium) is not applied to them. The root and the eight engineering and review roles run GPT-6.3 Astra at xhigh, the maintainer's choice, with the effort from the heavy rule over Astra's FrontierCode ([GPT-6.3 Astra](#gpt-63-astra)); before it, the eight ran Sol at medium ([the 0.4.6 decisions](#routing-decisions-of-046)).
- No route runs above xhigh on any harness, provider or profile; a route that ran at max takes the highest level its model runs at or below xhigh ([Thinking ceiling](#thinking-ceiling)).
- The Claude Code root's effort per model (`ROOT_EFFORTS`) is the maintainer's choice and is not derived; the data's reading is reported in [the root's effort](#the-roots-effort).
- Evidence is refreshed only by [the documented procedure](../maintain/routing-data-refresh.md), measured first, from primary sources. Only a gap may be estimated, by the computation of [E13](#e13-the-index-at-every-effort-estimates-marked), always marked and never by hand.
- Providers with no cost at the efforts their routes run (MiniMax, Kimi, Z.ai, OpenCode Go) keep their efforts, apart from the ceiling at xhigh; the Kimi `kimi-for-coding` model has no board row and stays by decision.
- The `fast` profile keeps Luna as Codex's flash model for heavy specialists although Luna is below the floor: `fast` trades quality for speed by design.
- The screen route keeps Terra, whose image input is the verified one (E9 has no GPT-6.2 Sol row).
- Claude Code light roles and Reviewer.audit stay on haiku, at xhigh; Reviewer.audit stays on haiku by the requirement R-ROUTE although the data favours Sonnet.
- The MyPriors composite never places a provider.

## Not readable or missing

- **arena.ai** boards are read; MiniMax M4 is absent from E6, E9, E10 and E11, MiniMax M3.1 Flash from E9 to E11, GLM-5.4 from E9 to E11, GPT-6.2 Sol from E9 and Kimi from E9. The M4 E5 row is unranked (AutoEval). GPT-6.3 Astra (released 2026-12-11) has no row on any board: they date from 2026-12-03 and 2026-12-04, and arena.ai answers 403 to the headless fetch used on 2026-12-14, so its rows there are unknown, not estimated.
- **whichai.dev.** The only page read is an undated taste ranking of models HolyAgent does not route to.
- **Primary sources.** What they do not publish is in [Missing from the primary sources](#missing-from-the-primary-sources). AA's own pages are secondary and no measured score is read from them; they have no entry for MiniMax M4, M3.1 Flash, GLM-5.4 or `kimi-for-coding`.
- **MyPriors.** No cost per task for GPT-6.1 Sol or Kimi K3.1; MiniMax M4 at low and max only; GLM-5.3 none (no published API price) and GLM-5.3-Flash at max only; no page read for M3.1 Flash or GLM-5.4 (its 2026-12-07 figure was API pricing, not a subscription share). Their cost is unknown, not estimated.
- **Pi catalog.** `MiniMax-M4` and OpenCode Go's `minimax-m4` are absent from the Pi 1.5.0 and 1.8.0 catalogs checked; the ids come from MiniMax's and OpenCode's documentation ([providers.md](../pi/providers.md#minimax)), and dispatch fails over to the next provider while the catalog lacks them.
