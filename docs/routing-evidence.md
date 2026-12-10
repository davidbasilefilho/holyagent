# Routing evidence

How HolyAgent chooses a provider, model and effort for each role, on which sources, and where the maintainer's ranking departs from them. Pi uses [per-domain provider orders](#per-domain-provider-orders); every harness has a [per-role record](#per-role-records) of the model and effort it runs with the quality row, the cost row and the arithmetic. [Claude Code](#claude-code) and [native Codex](#native-codex) are reviewed against the same data. [routing.md](routing.md) describes the mechanism, [pi/providers.md](pi/providers.md) the providers.

Retrieved on 2026-12-07: AA, MyPriors and whichai.dev with a headless Chromium on rendered pages, arena.ai through Claude in Chrome on the maintainer's computer (the leaderboards answer a bot check to headless browsers). The raw page dumps are not in the repository, so a number below is a reading of the page on that date, not a pinned dataset. Rows are labelled E1 to E11 so a code comment can cite one; `packages/core/src/pi/role-evidence.ts` holds the rows the routes rest on, and a test keeps the generated tables in this page equal to it.

## Sources

| Label | Source                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Used for                                                                                      | Status                                                                                                                                                                                                                |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1    | [Artificial Analysis Coding Agent Index v2.1](https://artificialanalysis.ai/agents/coding-agents), all 67 entries; per-harness pages for [Claude Code](https://artificialanalysis.ai/agents/coding-agents/claude-code), [Codex](https://artificialanalysis.ai/agents/coding-agents/codex), [Kimi Code CLI](https://artificialanalysis.ai/agents/coding-agents/kimi-code-cli), [OpenCode](https://artificialanalysis.ai/agents/coding-agents/opencode), [Pi](https://artificialanalysis.ai/agents/coding-agents/pi) | Coding quality by harness, model and effort; implementation, debugging, review and light work | Read                                                                                                                                                                                                                  |
| E2    | [MyPriors subscription cost per task](https://www.mypriors.com/benchmarks/methodology#cost-per-task), model pages `https://www.mypriors.com/models/<slug>`                                                                                                                                                                                                                                                                                                                                                         | Subscription cost per task and effort, cost only                                              | Read for 12 models. The method multiplies the measured cost by the model's share of API price on a subscription plan; it is not an API bill or an account quota                                                       |
| E3    | [MyPriors plan subsidies](https://www.mypriors.com/subsidies)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Plan value, API value per subscription dollar                                                 | Read                                                                                                                                                                                                                  |
| E4    | E1 divided by E2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | AA index per subscription dollar                                                              | Derived                                                                                                                                                                                                               |
| E5    | [arena.ai WebDev](https://arena.ai/leaderboard/code/webdev), Dec 4, 2026 (168 models)                                                                                                                                                                                                                                                                                                                                                                                                                              | Visual and frontend quality                                                                   | Read                                                                                                                                                                                                                  |
| E6    | [arena.ai WebDev 3D](https://arena.ai/leaderboard/code/webdev/3d), Dec 4, 2026 (97 models)                                                                                                                                                                                                                                                                                                                                                                                                                         | Visual quality                                                                                | Read                                                                                                                                                                                                                  |
| E7    | [arena.ai Agent Task Outcome Index](https://arena.ai/leaderboard/agent/task-feedback), Dec 3, 2026 (78 models)                                                                                                                                                                                                                                                                                                                                                                                                     | Root and orchestration                                                                        | Read                                                                                                                                                                                                                  |
| E8    | [arena.ai Agent Steering Index](https://arena.ai/leaderboard/agent/steerability), Dec 3, 2026                                                                                                                                                                                                                                                                                                                                                                                                                      | Root and orchestration                                                                        | Read                                                                                                                                                                                                                  |
| E9    | [arena.ai Vision](https://arena.ai/leaderboard/chat/vision), Nov 25, 2026 (style control)                                                                                                                                                                                                                                                                                                                                                                                                                          | Visual quality                                                                                | Read                                                                                                                                                                                                                  |
| E10   | [arena.ai Text, Creative Writing](https://arena.ai/leaderboard/chat/text/creative-writing), Nov 22, 2026 (style control)                                                                                                                                                                                                                                                                                                                                                                                           | Writing                                                                                       | Read                                                                                                                                                                                                                  |
| E11   | [arena.ai Text, Coding](https://arena.ai/leaderboard/chat/text/coding), Nov 22, 2026 (style control)                                                                                                                                                                                                                                                                                                                                                                                                               | Code work                                                                                     | Read                                                                                                                                                                                                                  |
| none  | [whichai.dev rankings](https://whichai.dev/rankings)                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Frontend and taste                                                                            | Read, not used: undated, "not a formal benchmark", and it ranks Fable 5.1, Opus 5, Kimi K3, GLM 5.3 Flash, Gemini 3.8 Flash, Grok 4.6, GPT-5.6 Sol and Sonnet 5, none of which HolyAgent routes to; MiniMax is absent |

MyPriors also shows a general composite score per model and effort. It is not a coding-agent measure and c20 limits MyPriors to cost, so it is listed only [for reference](#reference-the-mypriors-composite) and never places a provider.

## How a role's model and effort are chosen

The quality board of each role (`ROLE_BOARDS`): visual work is judged on E5, E6 and E9; writing on E10; the root and orchestration on E7 and E8; implementation, debugging, review, tracing and the light roles on E1, with E11 beside it for the code roles. The cost is E2 at the route's effort (never low; max, xhigh, high or medium).

- **Light roles** (Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation): the best E1 points per E2 dollar among the candidates whose best E1 row reaches a quality floor of 30, the lowest index a routed model has on its harness (Haiku 5.5 and GLM-5.3-Flash on Pi both score 30). A candidate needs an E1 row and a cost at the effort it would run.
- **Heavy and review roles, the root and the writing and visual roles**: the best quality on the role's boards; cost decides only a near-tie, where E1 is within 2 points or the arena intervals overlap.
- **Effort**: chosen per role and model from E1 and E2 by the role's own rule. The candidates are medium, high and xhigh: `max` is priced but never chosen, because past xhigh the returns diminish and max takes away a model's room to think less on an easy step, at several times the cost. A light role, whose model's best measured E1 row reaches the floor of 30, starts at the cheapest effort and steps up while each step's extra E1 points per extra E2 dollar are at least the best points per dollar of the heavy roles' model on the harness (Sonnet 5.5 for Haiku 5.5; Sol for itself on Codex): raising the cheap model's effort is then a cheaper way to buy quality than handing the work to the stronger model. Every other role takes the cheapest effort whose E1 score is within 2 points of the model's best. A board of the role where the model has arena rows at two or more efforts decides first, by interval (Sonnet 5.5's xhigh and high rows on E5 and E6). GPT-6.2 Sol measures 45 at medium, 47 at high and 50 at xhigh (49 at max), so a heavy Sol role runs xhigh. A model whose E1 row exists only at max takes its other efforts from its own curve where AA publishes one: the mean of FrontierCode 2.0 and Terminal-Bench 4.1, two of the index's three equally weighted components, which AA runs at every effort on the model's page (SWE-Atlas-QnA, the third, only at max). Claude Sonnet 5.5 and Haiku 5.5 have one. Without it, a model borrows the measured curve of the same vendor on the same harness, when exactly one exists. The score at an effort is the model's max row times the curve at that effort over the curve at max, and it is a proxy, marked `(proxy)` in the tables below as the `(max)` mark does for a row from another effort. Codex has two curves that disagree (GPT-6.2 Sol and GPT-6.2 Astra), and Kimi, GLM and MiniMax have none, so a model measured only at max there (the arena rows, GPT-6.1 Terra's E1) keeps the older rule: it runs the highest effort the harness runs it at, with the max row shown as a proxy `(max)`. Pi refuses GPT-6.1 Terra above xhigh. No Pi route changes from the curves: `packages/runtime/tests/routing-evidence.test.ts` derives each Pi route's effort and finds a curve only for Claude.
- **Unknown cost.** MyPriors publishes no cost per task for MiniMax M4, MiniMax M3.1 Flash, Kimi K3.1 Pro and GLM-5.4 (its single GLM-5.4 figure is API pricing), and has no page for M3.1 Flash. Their cost is marked unknown and never estimated; their order and effort rest on the maintainer's ranking and on the quality rows, so their efforts are unchanged by cost.
- **The maintainer's ranking decides** where the data is missing or conflicts; each conflict is [listed](#conflicts-between-the-ranking-and-the-data).

## Data

### E1: AA Coding Agent Index v2.1

| Harness                                 | Model         | Effort: index                                |
| --------------------------------------- | ------------- | -------------------------------------------- |
| Claude Code                             | Fable 5.2     | xhigh 58, high 58, max 56, medium 53, low 48 |
| Claude Code                             | Opus 5.5      | max 58                                       |
| Claude Code                             | Sonnet 5.5    | max 56                                       |
| Claude Code                             | Haiku 5.5     | max 30                                       |
| Codex                                   | GPT-6.2 Astra | max 53, xhigh 53, high 52, medium 49, low 36 |
| Codex                                   | GPT-6.1 Sol   | max 52                                       |
| Codex                                   | GPT-6.2 Sol   | xhigh 50, max 49, high 47, medium 45, low 37 |
| Codex                                   | GPT-6.1 Terra | max 49                                       |
| Codex                                   | GPT-6 Luna    | max 26                                       |
| Kimi Code CLI                           | Kimi K3.1 Pro | 49 (effort not stated)                       |
| OpenCode                                | GLM-5.3       | max 40                                       |
| Claude Code, OpenCode, ZCode, Pi, Codex | GLM-5.3-Flash | max 39, 39, 37, 30, 28                       |
| Pi                                      | GPT-6 Luna    | max 21                                       |

Absent from AA: MiniMax M4, MiniMax M3.1 Flash, GLM-5.4 and `kimi-for-coding`. Pi lists only GLM-5.3-Flash and Luna.

### E2: MyPriors subscription cost per task (USD)

| Model         | max            | xhigh   | high    | medium  |
| ------------- | -------------- | ------- | ------- | ------- |
| GPT-6.2 Astra | 0.30           | 0.15    | 0.095   | 0.054   |
| GPT-6.2 Sol   | 0.053          | 0.038   | 0.032   | 0.020   |
| GPT-6.1 Sol   | 0.034          | 0.025   | 0.018   | 0.011   |
| GPT-6.1 Terra | 0.019          | 0.011   | 0.0065  | 0.0057  |
| GPT-6 Luna    | 0.0050         | 0.0046  | 0.0025  | 0.0019  |
| Fable 5.2     | 0.16           | 0.078   | 0.050   | 0.030   |
| Opus 5.5      | 0.030          | 0.016   | 0.011   | 0.0084  |
| Sonnet 5.5    | 0.016          | 0.0091  | 0.0057  | 0.0034  |
| Haiku 5.5     | 0.0014         | 0.00060 | 0.00042 | 0.00027 |
| GLM-5.3-Flash | 0.02           | -       | -       | -       |
| GLM-5.4       | 2.1 (max only) | -       | -       | -       |

MiniMax M4, Kimi K3.1 and MiniMax M3.1 publish no cost per task, and MiniMax M3.1 Flash has no MyPriors page. The GLM-5.4 figure looks like API pricing, not a subscription share, so it is not compared.

### E3: plan value (API value per subscription dollar)

Claude Ultra ($200 a month) 60x; ChatGPT Pro 10x ($100) 23x (19x on the Sol page); ChatGPT Plus ($20) 9.7x; Kimi Pro ($39) 7.8x; MiniMax Token Plan Plus Global ($22) 5.6x; GLM Coding Lite ($17.41) 4.9x; OpenCode Go ($10) 1.8x (the model pages show 1.5x for M4 and GLM-5.4, 2.0x for M3.1, and 6.0x as a promotion for Kimi K3.1).

### E4: AA index per subscription dollar

The AA index of a model and effort divided by its E2 cost. The two sources measure different task mixes, so the ratio ranks value; it is not the cost of an AA run.

| Model, effort                          | Points per dollar | Model, effort                 | Points per dollar |
| -------------------------------------- | ----------------- | ----------------------------- | ----------------- |
| Haiku 5.5 max (30 / 0.0014)            | 21,429            | GPT-6.2 Sol high (47 / 0.032) | 1,469             |
| GPT-6 Luna max (26 / 0.0050)           | 5,200             | GPT-6.2 Sol xhigh             | 1,316             |
| Sonnet 5.5 max (56 / 0.016)            | 3,500             | Fable 5.2 high                | 1,160             |
| GPT-6.1 Terra max (49 / 0.019)         | 2,579             | GPT-6.2 Sol max               | 925               |
| GPT-6.2 Sol medium (45 / 0.020)        | 2,250             | GPT-6.2 Astra medium          | 907               |
| GLM-5.3-Flash max, Claude Code harness | 1,950             | GPT-6.2 Astra max             | 177               |
| Opus 5.5 max (58 / 0.030)              | 1,933             | GLM-5.3-Flash max, Pi harness | 1,500             |
| GPT-6.1 Sol max (52 / 0.034)           | 1,529             | Fable 5.2 medium (53 / 0.030) | 1,767             |

### Reference: the MyPriors composite

Not used to place a provider (it is neither a coding-agent index nor a cost). It shows how the models sit on a general score: GPT-6.2 Sol 57.2, GPT-6.1 Terra 51.3, MiniMax M4 46.7, Kimi K3.1 46.5, GLM-5.4 41.7, GPT-6 Luna 27.8, GLM-5.3-Flash 27.6; for Claude, Opus 58.9, Sonnet 54.7, Haiku 36.5.

### E5 to E11: quality boards

Rows of the routed models, and of GPT-6.1 Sol, which the conflicts cite; the boards list more models (Opus 5.5, Fable 5.2, GPT-6.2 Astra and others HolyAgent does not route to) above these. MiniMax M4 is on E5, E7 and E8 only and is an AutoEval row, unranked, on E5 (697 votes); the boards give MiniMax and the GLM models no effort, so their efforts show `default`. E8 shows the ± the board publishes, converted to an interval.

<!-- generated:boards start -->

#### E1: AA Coding Agent Index v2.1

https://artificialanalysis.ai/agents/coding-agents, dated 2026-12-07, read 2026-12-07.

| Model             | Effort | Score | Interval |
| ----------------- | ------ | ----- | -------- |
| Claude Sonnet 5.5 | max    | 56    | none     |
| GPT-6.1 Sol       | max    | 52    | none     |
| GPT-6.2 Sol       | xhigh  | 50    | none     |
| GPT-6.2 Sol       | max    | 49    | none     |
| GPT-6.1 Terra     | max    | 49    | none     |
| GPT-6.2 Sol       | high   | 47    | none     |
| GPT-6.2 Sol       | medium | 45    | none     |
| Claude Haiku 5.5  | max    | 30    | none     |
| GLM-5.3-Flash     | max    | 30    | none     |
| GPT-6 Luna        | max    | 26    | none     |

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

## The maintainer's ranking

The ranking wins where it conflicts with the data; each conflict is listed [below](#conflicts-between-the-ranking-and-the-data).

1. With `openai-codex` enabled the root uses `gpt-6.2-sol`; otherwise MiniMax-M4 leads orchestration, above GLM-5.4, and the root follows the orchestration order.
2. MiniMax M4 beats Kimi K3.1 Pro in everything except writing, but does not beat Codex in everything: visual work and cheap or light work go to MiniMax first (M4 for visual, M3.1 Flash for light), writing goes to Kimi K3.1 Pro first, and everything else goes to Codex first.
3. GLM-5.4 serves debugging, reviewing and some implementation, below `gpt-6.2-sol`; MiniMax M4 beats it in visual work and orchestration. `gpt-6.1-terra` may rank above GLM-5.4 on every role except the visual ones (Worker.visual, Reviewer.visual) and on frontend or visual evidence (WebDev, 3D, Vision), where GLM-5.4 stays above it.

## Per-domain provider orders

`DOMAIN_ORDER` in `packages/core/src/pi/domains.ts` holds the orders, and each entry carries its basis: a maintainer point `(1)` to `(3)` above, with the evidence that agrees or conflicts, or an evidence row. A role takes the first enabled provider of its domain that lists its model and is not cooling down; the written order of `pi.providers` does not decide. A test pins the orders and the selection over every combination of the five providers (`packages/runtime/tests/routing-quality.test.ts`).

<!-- generated:orders start -->

#### orchestration

The root.

1. Codex: Maintainer (1) the root uses gpt-6.2-sol when Codex is enabled. E7: GPT-6.1 Sol max 1282 is above Sol 1244 on Agent Task Outcome, and E1 has GPT-6.1 Sol 52 above Sol xhigh 50: a conflict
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
2. Codex: E1, E2, E4: GPT-6.2 Sol medium 45 / 0.020 = 2,250 points per dollar, the best measured runnable row above the quality floor of 30; GPT-6 Luna scores 26 (Codex) or 21 (Pi), below it
3. Z.ai: E2: MyPriors GLM-5.3-Flash $0.02 per task; Kimi has one tier and no published task cost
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

1. Codex: Maintainer (2) everything else goes to Codex first; (3) gpt-6.2-sol above GLM-5.4. E11: Text Coding GPT-6.1 Sol 1544 and Terra 1541 are above GPT-6.2 Sol 1514: a conflict with Sol first
2. Z.ai: Maintainer (3) GLM-5.4 serves debugging, reviewing and implementation, below gpt-6.2-sol; gpt-6.1-terra may rank above it outside visual work. E6 to E8: Terra max is at or above GLM-5.4 max on 3D (1742 over 1731), Task Outcome (1240 over 1170) and Steering (1219 over 1153), which agrees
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

## Per-role records

Every route of every harness with its model, effort, boards, quality rows, cost row and arithmetic, generated from the route tables. A `(max)` or `(max row)` mark is a proxy: the board measured the model at its highest effort only. `n/a` arithmetic means the role's boards carry no E1 row or the effort has no cost row. `unknown` cost is a model MyPriors does not price. The `fast` profile moves heavy specialists to the provider's flash model or one effort lower (reviewers) and leaves light and visual roles and the root alone; its rows follow from these by that rule.

<!-- generated:records start -->

#### Pi, provider `openai-codex`, and native Codex (`agents/*.toml` runs the same rows)

| Role                  | Model         | Effort | Boards     | Quality                               | Cost               | Arithmetic               |
| --------------------- | ------------- | ------ | ---------- | ------------------------------------- | ------------------ | ------------------------ |
| root                  | gpt-6.2-sol   | xhigh  | E7, E8     | E7 (max) 1244; E8 (max) 1208          | E2 $0.038 at xhigh | n/a                      |
| Explorer.map          | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Explorer.lookup       | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Explorer.trace        | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Librarian.lookup      | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Librarian.research    | gpt-6.1-terra | xhigh  | E10        | E10 (max) 1450                        | E2 $0.011 at xhigh | n/a                      |
| Worker.mechanical     | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Worker.implementation | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Worker.integration    | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Worker.operations     | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Worker.validation     | gpt-6.2-sol   | medium | E1         | E1 45                                 | E2 $0.02 at medium | 45 / 0.02 = 2,250 per $  |
| Worker.debugging      | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Worker.visual         | gpt-6.2-sol   | xhigh  | E5, E6, E9 | E5 (max) 1752; E6 (max) 1865; E9 none | E2 $0.038 at xhigh | n/a                      |
| Reviewer.visual       | gpt-6.2-sol   | xhigh  | E5, E6, E9 | E5 (max) 1752; E6 (max) 1865; E9 none | E2 $0.038 at xhigh | n/a                      |
| Reviewer.code         | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Reviewer.testing      | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Reviewer.audit        | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Reviewer.security     | gpt-6.2-sol   | xhigh  | E1, E11    | E1 50; E11 (max) 1514                 | E2 $0.038 at xhigh | 50 / 0.038 = 1,316 per $ |
| Reviewer.artifact     | gpt-6.1-terra | xhigh  | E10        | E10 (max) 1450                        | E2 $0.011 at xhigh | n/a                      |

#### Claude Code (the root is the session's own model, outside the table)

| Role                  | Model  | Effort | Boards     | Quality                           | Cost                | Arithmetic                            |
| --------------------- | ------ | ------ | ---------- | --------------------------------- | ------------------- | ------------------------------------- |
| Explorer.map          | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Explorer.lookup       | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Explorer.trace        | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Librarian.lookup      | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Librarian.research    | sonnet | xhigh  | E10        | E10 1461                          | E2 $0.0091 at xhigh | n/a                                   |
| Worker.mechanical     | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Worker.implementation | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Worker.integration    | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Worker.operations     | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Worker.validation     | haiku  | xhigh  | E1         | E1 (proxy) 25.82                  | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Worker.debugging      | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Worker.visual         | sonnet | xhigh  | E5, E6, E9 | E5 1772; E6 1863; E9 1264         | E2 $0.0091 at xhigh | n/a                                   |
| Reviewer.visual       | sonnet | xhigh  | E5, E6, E9 | E5 1772; E6 1863; E9 1264         | E2 $0.0091 at xhigh | n/a                                   |
| Reviewer.code         | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Reviewer.testing      | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Reviewer.audit        | haiku  | xhigh  | E1, E11    | E1 (proxy) 25.82; E11 (high) 1488 | E2 $0.0006 at xhigh | (proxy) 25.82 / 0.0006 = 43,035 per $ |
| Reviewer.security     | sonnet | xhigh  | E1, E11    | E1 (proxy) 48.21; E11 1516        | E2 $0.0091 at xhigh | (proxy) 48.21 / 0.0091 = 5,298 per $  |
| Reviewer.artifact     | sonnet | xhigh  | E10        | E10 1461                          | E2 $0.0091 at xhigh | n/a                                   |

#### Pi, provider `minimax`

| Role                  | Model              | Effort | Boards     | Quality                              | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ---------- | ------------------------------------ | ----------------------------------- | ---------- |
| root                  | MiniMax-M4         | high   | E7, E8     | E7 (default) 1226; E8 (default) 1207 | unknown: no published cost per task | n/a        |
| Explorer.map          | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Explorer.lookup       | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Explorer.trace        | MiniMax-M4         | high   | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Librarian.lookup      | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Librarian.research    | MiniMax-M4         | high   | E10        | E10 none                             | unknown: no published cost per task | n/a        |
| Worker.mechanical     | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Worker.implementation | MiniMax-M4         | max    | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Worker.integration    | MiniMax-M4         | max    | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Worker.operations     | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Worker.validation     | MiniMax-M3.1-Flash | medium | E1         | E1 none                              | unknown: no published cost per task | n/a        |
| Worker.debugging      | MiniMax-M4         | max    | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Worker.visual         | MiniMax-M4         | medium | E5, E6, E9 | E5 (default) 1731; E6 none; E9 none  | unknown: no published cost per task | n/a        |
| Reviewer.visual       | MiniMax-M4         | medium | E5, E6, E9 | E5 (default) 1731; E6 none; E9 none  | unknown: no published cost per task | n/a        |
| Reviewer.code         | MiniMax-M4         | max    | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Reviewer.testing      | MiniMax-M4         | high   | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Reviewer.audit        | MiniMax-M4         | high   | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Reviewer.security     | MiniMax-M4         | max    | E1, E11    | E1 none; E11 none                    | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | MiniMax-M4         | high   | E10        | E10 none                             | unknown: no published cost per task | n/a        |

#### Pi, provider `zai`

| Role                  | Model         | Effort | Boards     | Quality                               | Cost                                | Arithmetic                        |
| --------------------- | ------------- | ------ | ---------- | ------------------------------------- | ----------------------------------- | --------------------------------- |
| root                  | glm-5.4       | high   | E7, E8     | E7 (max) 1170; E8 (max) 1153          | unknown: no published cost per task | n/a                               |
| Explorer.map          | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Explorer.lookup       | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Explorer.trace        | glm-5.4       | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Librarian.lookup      | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Librarian.research    | glm-5.4       | high   | E10        | E10 none                              | unknown: no published cost per task | n/a                               |
| Worker.mechanical     | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Worker.implementation | glm-5.4       | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Worker.integration    | glm-5.4       | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Worker.operations     | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Worker.validation     | glm-5.3-flash | high   | E1         | E1 (max) 30                           | E2 none at high                     | (max row) 30 / 0.02 = 1,500 per $ |
| Worker.debugging      | glm-5.4       | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Worker.visual         | glm-5.4       | high   | E5, E6, E9 | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a                               |
| Reviewer.visual       | glm-5.4       | high   | E5, E6, E9 | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a                               |
| Reviewer.code         | glm-5.4       | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Reviewer.testing      | glm-5.4       | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Reviewer.audit        | glm-5.4       | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Reviewer.security     | glm-5.4       | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a                               |
| Reviewer.artifact     | glm-5.4       | high   | E10        | E10 none                              | unknown: no published cost per task | n/a                               |

#### Pi, provider `kimi-coding-global`

| Role                  | Model           | Effort | Boards     | Quality                               | Cost                                | Arithmetic |
| --------------------- | --------------- | ------ | ---------- | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | k3.1-pro        | high   | E7, E8     | E7 (max) 1153; E8 (max) 1132          | unknown: no published cost per task | n/a        |
| Explorer.map          | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Explorer.lookup       | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Explorer.trace        | kimi-for-coding | high   | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Librarian.lookup      | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Librarian.research    | k3.1-pro        | high   | E10        | E10 (max) 1451                        | unknown: no published cost per task | n/a        |
| Worker.mechanical     | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Worker.implementation | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Worker.integration    | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Worker.operations     | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Worker.validation     | kimi-for-coding | high   | E1         | no board row                          | unknown: no published cost per task | n/a        |
| Worker.debugging      | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Worker.visual         | k3.1-pro        | high   | E5, E6, E9 | E5 (max) 1681; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.visual       | k3.1-pro        | high   | E5, E6, E9 | E5 (max) 1681; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.testing      | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.audit        | kimi-for-coding | high   | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.security     | kimi-for-coding | max    | E1, E11    | no board row                          | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | k3.1-pro        | max    | E10        | E10 1451                              | unknown: no published cost per task | n/a        |

#### Pi, provider `opencode-go`

| Role                  | Model              | Effort | Boards     | Quality                               | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ---------- | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | minimax-m4         | high   | E7, E8     | E7 (default) 1226; E8 (default) 1207  | unknown: no published cost per task | n/a        |
| Explorer.map          | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Explorer.lookup       | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Explorer.trace        | minimax-m4         | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Librarian.lookup      | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Librarian.research    | minimax-m4         | high   | E10        | E10 none                              | unknown: no published cost per task | n/a        |
| Worker.mechanical     | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Worker.implementation | minimax-m4         | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Worker.integration    | minimax-m4         | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Worker.operations     | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Worker.validation     | minimax-m3.1-flash | medium | E1         | E1 none                               | unknown: no published cost per task | n/a        |
| Worker.debugging      | minimax-m4         | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Worker.visual         | minimax-m4         | medium | E5, E6, E9 | E5 (default) 1731; E6 none; E9 none   | unknown: no published cost per task | n/a        |
| Reviewer.visual       | glm-5.4            | high   | E5, E6, E9 | E5 (max) 1691; E6 (max) 1731; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | glm-5.4            | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Reviewer.testing      | glm-5.4            | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Reviewer.audit        | glm-5.4            | high   | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Reviewer.security     | glm-5.4            | max    | E1, E11    | E1 none; E11 none                     | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | glm-5.4            | high   | E10        | E10 none                              | unknown: no published cost per task | n/a        |

<!-- generated:records end -->

## Claude Code

Claude Code keeps one model alias and effort per role (`packages/core/src/domain/route.ts`); the alias schema holds `haiku` and `sonnet`, and the effort schema `medium`, `high` and `xhigh`, so neither `low` nor `max` can occur. AA measured Haiku 5.5 (30) and Sonnet 5.5 (56) on the Claude Code harness only at max, so their E1 values at the other efforts are proxies: the max row scaled by the model's own curve, the mean of the two index components AA ran at every effort, FrontierCode 2.0 and Terminal-Bench 4.1 (the model's AA page; SWE-Atlas-QnA, the third component, is published at max only). E2 prices each effort (Haiku $0.00027 at medium to $0.0014 at max; Sonnet $0.0034 to $0.016). The arena measured Sonnet at two efforts on E5 and E6 (xhigh 1772 against high 1713; xhigh 1863 against 1818), which the visual roles use directly.

The computation below is generated from the rows, the curves and the costs, and the test locks each route's effort to it. Both curves rise steeply: Sonnet's mean is 46.1 at xhigh, 34.7 at high and 20.65 at medium against 53.55 at max, so its E1 scales to 48.21, 36.29 and 21.59; Haiku's is 29.35, 22.95 and 15.65 against 34.1, scaling to 25.82, 20.19 and 13.77. Sonnet's best runnable points per dollar is 6,366 (high). Haiku's step from medium to high buys 42,815 points per dollar and from high to xhigh 31,281, both above it, so the light roles step up to xhigh: each step is a cheaper way to buy quality than moving the work to Sonnet. Haiku at medium returns the most points per dollar (50,994) but at 13.77, about half its xhigh score. Sonnet at medium scales to 21.59, under Haiku's xhigh (25.82) at more than five times its cost, so the light roles stay on Haiku. No other runnable effort is within 2 points of either model's xhigh, so the quality roles and Reviewer.audit take xhigh. Every Claude route is therefore xhigh, as before this derivation; the derivation now shows why. The root stays `effort: high`; Claude Code ignores that field on the main thread, so the root's level comes from the settings.

<!-- generated:efforts start -->

#### Claude Haiku 5.5

E1 measured at max only; the other efforts scale its max row by the model's own curve, the mean of FrontierCode 2.0 and Terminal-Bench 4.1 that AA ran at each effort (https://artificialanalysis.ai/models/claude-haiku-5-5: max 34.9 and 33.3, mean 34.1; xhigh 29.9 and 28.8, mean 29.35; high 23.2 and 22.7, mean 22.95; medium 16.1 and 15.2, mean 15.65; low 8 and 12.6, mean 10.3): score = max row × mean[effort] / mean[max]. SWE-Atlas-QnA, the third component, is published at max only. Proxy values are marked.

| Effort | E1 score      | E2 cost  | Points per dollar |
| ------ | ------------- | -------- | ----------------- |
| xhigh  | (proxy) 25.82 | $0.0006  | 43,035            |
| high   | (proxy) 20.19 | $0.00042 | 48,073            |
| medium | (proxy) 13.77 | $0.00027 | 50,994            |

#### Claude Sonnet 5.5

E1 measured at max only; the other efforts scale its max row by the model's own curve, the mean of FrontierCode 2.0 and Terminal-Bench 4.1 that AA ran at each effort (https://artificialanalysis.ai/models/claude-sonnet-5-5: max 41.9 and 65.2, mean 53.55; xhigh 35.6 and 56.6, mean 46.1; high 25.5 and 43.9, mean 34.7; medium 11 and 30.3, mean 20.65; low 7.1 and 20.2, mean 13.65): score = max row × mean[effort] / mean[max]. SWE-Atlas-QnA, the third component, is published at max only. Proxy values are marked.

| Effort | E1 score      | E2 cost | Points per dollar |
| ------ | ------------- | ------- | ----------------- |
| xhigh  | (proxy) 48.21 | $0.0091 | 5,298             |
| high   | (proxy) 36.29 | $0.0057 | 6,366             |
| medium | (proxy) 21.59 | $0.0034 | 6,351             |

#### Per role

| Roles                                                                                                                                                                  | Model  | Effort | Rule                                                                                                                                                                                 |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation                                                               | haiku  | xhigh  | light: step up while a step buys at least 6,366 points per dollar, Claude Sonnet 5.5's best (medium to high 42,815, high to xhigh 31,281); best measured row 30 reaches the floor 30 |
| Explorer.trace, Librarian.research, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.security, Reviewer.artifact | sonnet | xhigh  | E1 best 48.21; within 2 of it: xhigh 48.21; cheapest xhigh                                                                                                                           |
| Worker.visual, Reviewer.visual                                                                                                                                         | sonnet | xhigh  | E5, E6 measure Claude Sonnet 5.5's efforts apart: xhigh alone leads                                                                                                                  |
| Reviewer.audit                                                                                                                                                         | haiku  | xhigh  | E1 best 25.82; within 2 of it: xhigh 25.82; cheapest xhigh                                                                                                                           |

<!-- generated:efforts end -->

| Roles                                                                                                                           | Before        | Now                  | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------- | ------------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation                        | Haiku, xhigh  | Haiku, xhigh (kept)  | Light work: from medium, each step up buys more points per dollar than Sonnet's best runnable 6,366 (medium to high 42,815, high to xhigh 31,281), so Haiku steps to xhigh. Sonnet at medium scales to 21.59, under Haiku xhigh's 25.82                                                                                                                                                                                                         |
| Reviewer.audit                                                                                                                  | Haiku, xhigh  | Haiku, xhigh (kept)  | A review role is chosen for quality, and E1 Sonnet 56 against Haiku 30 and E11 1516 against 1488 favour Sonnet, but the requirement R-ROUTE sends the read-only checks of work against requirements to the haiku routes, so the model follows it. Haiku's own curve scales to xhigh 25.82 and high 20.19: only xhigh is within 2 points of the best runnable score. Moving it to Sonnet needs that requirement and its per-family texts changed |
| Explorer.trace, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.security | Sonnet, xhigh | Sonnet, xhigh (kept) | Quality roles on E1 and E11. E11 has one Sonnet row (xhigh), so it separates no effort; on Sonnet's own curve xhigh scores 48.21 against 36.29 at high, more than the 2-point near-tie                                                                                                                                                                                                                                                          |
| Librarian.research, Reviewer.artifact                                                                                           | Sonnet, xhigh | Sonnet, xhigh (kept) | Writing roles on E10, which has one Sonnet row (xhigh) and so separates no effort; the E1 curve decides as for the other roles. The writing board does not measure effort, so this rests on Sonnet's own coding curve alone                                                                                                                                                                                                                     |
| Worker.visual, Reviewer.visual                                                                                                  | Sonnet, xhigh | Sonnet, xhigh (kept) | E5 and E6 measure Sonnet at xhigh and high with intervals apart (1772 [1764, 1781] against 1713 [1706, 1721]; 1863 [1843, 1882] against 1818 [1803, 1834]); a measurement on the role's own boards outranks the proxy, and cost decides only a tie                                                                                                                                                                                              |

Before the derivation every Claude role already ran xhigh, Haiku included, as a fallback: the data held no effort contrast for a max-only model, so the highest effort the schema runs was taken. The models' own curves now supply that contrast, and every route stays xhigh on the evidence rather than by fallback.

Kept: the alias schema. Fable 5.2 (E1 58 at high) and Opus 5.5 (E1 58 at max, E2 $0.0084 at medium) score above Sonnet, but neither alias is in the schema, and widening it is a maintainer decision.

## Native Codex

Native Codex role files (`agents/holyagent-*.toml`, `packages/runtime/src/setup/codex/assets.ts`) now read the model and effort from the Codex route table, so they run the rows of the first table under [Per-role records](#per-role-records) (a native `model` slug equal to the Pi id is assumed, as the audited catalog lists no models). Before, every role ran `gpt-6.2-sol` at low (Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.validation), medium (Explorer.trace, Librarian.research, Worker.implementation, Worker.integration, Worker.operations, Worker.visual, Reviewer.code, Reviewer.testing, Reviewer.artifact) or high (Worker.debugging, Reviewer.visual, Reviewer.audit, Reviewer.security).

| Roles                                                              | Before                               | Now                                     | Evidence                                                                                                                                                                                    |
| ------------------------------------------------------------------ | ------------------------------------ | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Light roles (six)                                                  | Sol, low (Worker.operations: medium) | Sol, medium (changed effort)            | No route may use low. E1 Sol low 37, medium 45; E2 $0.020; E4 2,250 per dollar, the best measured runnable row above the floor                                                              |
| Engineering and review roles (eight)                               | Sol, medium to high                  | Sol, xhigh (changed effort)             | E1 Sol 45, 47, 50 at medium, high, xhigh: xhigh is 3 points over high, more than the 2-point near-tie, for $0.006 more (E2)                                                                 |
| Worker.visual, Reviewer.visual                                     | Sol medium, high                     | Sol, xhigh (changed effort)             | E5 Sol 1752 against Terra 1691; E6 1865 against 1742                                                                                                                                        |
| Librarian.research, Reviewer.artifact                              | Sol, medium                          | Terra, xhigh (changed model and effort) | E10 Terra 1450 against Sol 1436 (overlapping intervals, a tie), and Terra costs $0.011 against $0.038 at xhigh (E2)                                                                         |
| Root (`CODEX_DEFAULT_EFFORT`, written only in the audited V1 mode) | Sol, medium                          | Sol, xhigh (changed effort)             | The root boards E7 and E8 measure Terra 1240 at max against 1119 at medium and Sol 6.1 1282 against 1222: effort matters most there. The legacy detector keeps matching the old medium text |

Considered and not adopted: GPT-6.1 Terra at max for the specialists. It scores 49 on E1 at $0.019, above Sol xhigh's value, but the Pi selection code refuses Terra above `xhigh`, so max for native `model_reasoning_effort` is unverified; the first change to make once it is verified. GPT-6 Luna for the light roles (E4 5,200 per dollar at max): E1 gives it 26 on Codex and 21 on Pi, below the floor of 30.

## Conflicts between the ranking and the data

The ranking wins in each case; nothing below is applied against it.

1. **Root `gpt-6.2-sol`.** E7 and E8 put Sol and Terra level (Sol 1244 and 1208, Terra 1240 and 1219, overlapping intervals), so cost breaks the tie toward Terra ($0.019 against $0.053 at max, E2); GPT-6.1 Sol max leads E7 (1282) and E1 (52 against Sol xhigh 50). The data leader for the root is Terra, and the root stays on Sol.
2. **Sol above Terra for the engineering and review roles.** E1 Sol max 49 is level with Terra max 49 and E11 gives Terra 1541 against Sol 1514 (overlapping), so the data leader is Terra at lower cost; GPT-6.1 Sol 1544 clears Sol on E11. The nine roles of the test `the roles where the data leans to Terra are exactly the ones the ranking overrides` run Sol.
3. **Codex first for everything else.** E1: Kimi K3.1 Pro (49 in the Kimi Code CLI) ties Sol max and Terra max; E10 puts Kimi level with Terra and Sol 6.1; E11 Kimi 1535 is level with Terra 1541. Only GPT-6.1 Sol, Sol xhigh and Astra score above it on E1, so the support is weak.
4. **Light work to MiniMax M3.1 Flash first.** No cost (E2 has no page) and no E1 row. On the arena it sits below GLM-5.3-Flash on E5 (1584 against 1613) and E7 (1038 against 1078) and above it on E8 (1056 against 1030): mixed. E4 gives Luna the best value of the light models, and E1 rejects it by the floor.
5. **M4 over Kimi outside writing, M4 for visual and orchestration.** Supported on E5 (M4 1731, GLM-5.4 1691, Kimi 1681), E7 (1226, 1170, 1153) and E8 (1207, 1153, 1132), but M4 is below GPT-6.2 Sol on E5 (1752) and is absent from E6 and E9; its E5 row is unranked.
6. **Writing to Kimi K3.1 Pro first.** E10: Kimi 1451 is above GPT-6.2 Sol (1436) and level with Terra (1450) and GPT-6.1 Sol (1452); MiniMax M4 and GLM-5.4 are absent. Partly supported.
7. **GLM-5.4 below Sol and, outside visual work, below Terra.** Agrees with E6 (Terra 1742, GLM-5.4 1731), E7 (1240, 1170) and E8 (1219, 1153). On the visual roles and the visual evidence GLM-5.4 stays above Terra: E5 is a tie (1691 to 1691), E6 favours Terra (1742 against 1731) and E9 has no GLM-5.4 row. GLM-5.4 is above Terra there by the ranking, with a tie or contrary data.
8. **GLM-5.4 second in engineering and M4 above it only in visual and orchestration.** E5, E7 and E8 put M4 above GLM-5.4 on WebDev, Task Outcome and Steering as well, which are not all visual or orchestration work.
9. **Kimi below GLM-5.4 in the orders without a ranking point.** E5 to E8 support it (GLM-5.4 above Kimi on all four boards).

## Settled defaults

The maintainer was away, so each open choice took the recommended default.

- Light roles on Codex run Sol at medium, not Luna: Luna is below the floor of 30, and Terra's better E4 value is at max, which Pi refuses.
- Terra rows run xhigh: the highest effort Pi runs it at; its max rows are proxies.
- Quality floor 30, near-tie margin 2 AA points or overlapping arena intervals.
- The root effort follows the heavy rule (Sol xhigh), on Pi and in native Codex.
- Providers with unknown cost (MiniMax, Kimi, Z.ai, OpenCode Go) keep their efforts; the Kimi `kimi-for-coding` model has no board row and stays by decision.
- The `fast` profile keeps Luna as Codex's flash model for heavy specialists although Luna is below the floor: `fast` trades quality for speed by design.
- The screen route keeps Terra, whose image input is the verified one (E9 has no GPT-6.2 Sol row).
- Claude Code light roles and Reviewer.audit stay on haiku, at xhigh; Reviewer.audit stays on haiku by the requirement R-ROUTE although the data favours Sonnet.
- The MyPriors composite never places a provider.

## Not readable or missing

- **arena.ai** boards are read; MiniMax M4 is absent from E6, E9, E10 and E11, MiniMax M3.1 Flash from E9 to E11, GLM-5.4 from E9 to E11, GPT-6.2 Sol from E9 and Kimi from E9. The M4 E5 row is unranked (AutoEval).
- **whichai.dev.** The only page read is an undated taste ranking of models HolyAgent does not route to.
- **AA.** No entry for MiniMax M4, M3.1 Flash, GLM-5.4 or `kimi-for-coding`; Pi lists two entries.
- **MyPriors.** No cost per task for M4, Kimi K3.1 or M3.1; no page for M3.1 Flash; the GLM-5.4 cost is not a subscription share. Their cost is unknown, not estimated.
- **Pi catalog.** `MiniMax-M4` and OpenCode Go's `minimax-m4` are absent from the Pi 1.5.0 and 1.8.0 catalogs checked; the ids come from MiniMax's and OpenCode's documentation ([providers.md](pi/providers.md#minimax)), and dispatch fails over to the next provider while the catalog lacks them.
