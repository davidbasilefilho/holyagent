# Routing evidence

This page shows why each agent runs the model it runs. HolyAgent picks a model and an effort for every kind of work, and here you find the benchmark scores, the costs and the arithmetic behind each pick, together with the places where the maintainer decided against the data.

**Effort** is how hard a model thinks: `low`, `medium`, `high`, `xhigh` or `max`. A **role** is a kind of work, such as `Worker.implementation` or `Reviewer.code`. A **route** is the provider, model and effort a role runs on.

- To change a model, read [routing](../guide/routing.md).
- To set up providers on Pi, read [providers](../guide/pi-providers.md).
- To update the data on this page, follow [refresh the routing data](../maintain/routing-data-refresh.md). It is the only way: no score or cost here is edited by hand.

## The picks at a glance

| Where                   | Work                               | Model and effort                                 | Decided by                                                                               |
| ----------------------- | ---------------------------------- | ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| Claude Code             | light, default and heavy tiers     | Sonnet 5.6 low, Opus 5.6 low, Opus 5.6 medium    | The maintainer, on [estimated scores and plan cost](#claude-code)                        |
| Codex, native and on Pi | Every role but the light ones      | GPT-6.3 Astra xhigh                              | [The maintainer](#gpt-63-astra). The effort comes from the data                          |
| Codex, native and on Pi | Light roles                        | GPT-6.3 Astra medium                             | The maintainer. The effort comes from the data and the [thinking floor](#thinking-floor) |
| Pi with Kimi            | The root, visual and writing roles | Kimi K3.1 Pro high                               | The maintainer                                                                           |
| Pi with Kimi            | Every other role                   | Kimi K3.2 Flash high                             | [The maintainer](#kimi-k32-flash)                                                        |
| Pi with other providers | Every role                         | [One table for each provider](#per-role-records) | The ranking, with the data where it exists                                               |

**Three things to know before you read a number:**

- **Only `max` has a complete score.** The Coding Agent Index is the mean of three benchmarks, and two of them publish `max` only. FrontierCode 2.0 is the one measured at every effort. It says which effort to run, is always labelled "1 of 3 components" and never stands for the index.
- **An estimate is always marked `est.`** The gaps below `max` are filled by one fixed computation in [E13](#e13-the-index-at-every-effort-estimates-marked). An estimate never replaces a measured score. Only the Claude Code tiers rest on them.
- **The cost is a share of a subscription, not an API bill.** It is measured on another mix of tasks than the benchmarks. Points per dollar therefore rank value, and do not price a benchmark run.

Rows are labelled E1 to E13, so that code comments can cite them. Most were read on 2026-12-29. Two of the arena.ai boards (E6 and E8) and the plan values date from 2026-12-07.

## How a role's model and effort are chosen

These are the rules for Pi and Codex. Claude Code has [its own](#claude-code).

**1. Take the boards that measure the role's work.**

| Work                                                      | Boards                                                               |
| --------------------------------------------------------- | -------------------------------------------------------------------- |
| Visual                                                    | E5, E6 and E9                                                        |
| Writing                                                   | E10                                                                  |
| The root and orchestration                                | E7 and E8                                                            |
| Implementation, debugging, review, tracing and light work | E1 for the model and E12 for the effort. The code roles also use E11 |

**2. The model is the best one on those boards.** Cost decides only a near-tie: an index within 2 points, or arena intervals that overlap. A model with no index is judged on the role's other boards, and its E1 says `none`. That is so for GPT-6.3 Astra (no SWE-Atlas-QnA score), for GPT-6.1 Terra (no FrontierCode score), for GLM-5.3-Flash, Kimi K3.1 Pro and GLM-5.3 (their three scores come from different harnesses) and for MiniMax M4 and Kimi K3.2 Flash (none of the three).

**3. The effort comes from FrontierCode and the cost.** The candidates are medium, high and xhigh.

- **Heavy roles**, which are all that are not light, take the cheapest effort within 2 FrontierCode points of the model's best. If one of the role's own boards has rows for two or more priced efforts, that board decides first. No routed model has such rows now: E7 has Astra at max and medium, and max is never a candidate.
- **Light roles** (`Explorer.map`, `Explorer.lookup`, `Librarian.lookup`, `Worker.mechanical`, `Worker.operations` and `Worker.validation`) need a model with an index of at least 30 at max. GPT-6.3 Astra has no index yet, but its two published components alone put it at 37.43 or more, counting the missing one as zero. GPT-6 Luna has 29.57, so it is out. The role starts at the cheapest effort and steps up while each extra dollar still buys as many points as the model's best rate. Astra stops at medium: the step to high buys 178 points per dollar, and medium itself gives 1,536.

**4. No data, no change.** Without a score and a cost at two efforts, the route keeps the effort it has. That covers Kimi, GLM, MiniMax and OpenCode Go. An unknown cost stays unknown and is never guessed.

The two visual roles and the root run Astra too. Their own boards have it at no two efforts a route may run, so FrontierCode decides there as well, and gives xhigh.

**5. The maintainer's ranking decides the rest.** It wins where data is missing or disagrees, and [each conflict is listed](#conflicts-between-the-ranking-and-the-data).

### Thinking floor

No route of Pi or Codex uses `off`, `minimal` or `low`. The floor is `medium`, or `high` for the Kimi and GLM models, which have no `medium` on Pi. The same goes for the `fast` profile, the screen route and native Codex, and `fast` never changes the root.

Only Claude Code uses `low`, for its light and default tiers. A test checks every provider, role and profile. The floor matters for the light roles on Codex: Astra at low gives 2,351 FrontierCode points per dollar against 1,536 at medium, but scores 18.29 against 35.30, close to GPT-6 Luna at medium (16.12). Your own `pi.routes` can still name any level.

### Thinking ceiling

**Nothing runs above `xhigh`**, on any harness, provider, role or profile. Past it the gains shrink, the cost is several times higher, and the model loses room to think less on an easy step. The maintainer made this a standing rule on 2026-12-10.

A model without `xhigh` takes the highest level below it. That is `high` for GLM and Kimi, which Pi maps at low, high and max only. MiniMax M4 runs at `xhigh`. The scores at `max` stay in the tables, because the rule is about routes and not data. A test checks this one too, and `pi.routes` can still name any level.

### Reviewers take another provider than their writer

On Pi, a review should not come from the provider that wrote the work. So a reviewer skips its first provider when that one runs a writer it judges. This holds for the code, testing, audit, security and artifact reviews against `Worker.implementation`, `Worker.integration` and `Worker.debugging`, and for `Reviewer.visual` against `Worker.visual`.

- A provider that is cooling down after a 401, 402 or 429 is not used for this.
- `Worker.mechanical` and `Worker.operations` are chosen for cost and are left out.
- With one provider, writer and reviewer share it.
- A launch ranked by your own evidence does not apply the rule.

Over all 320 combinations of two or more providers, the 16 reviewed pairs never share one (0 of 5,120). Before the rule, 6 of the 16 did with Kimi and Codex enabled.

## The maintainer's ranking

Where this ranking and the data disagree, the ranking wins.

1. With `openai-codex` enabled the root uses `gpt-6.3-astra`. Otherwise MiniMax-M4 leads orchestration, above GLM-5.4, and the root follows that order.
2. MiniMax M4 beats Kimi K3.1 Pro in everything except writing, but does not beat Codex in everything. Visual and light work go to MiniMax first (M4 for visual, M3.1 Flash for light), writing goes to Kimi K3.1 Pro first, and everything else goes to Codex first.
3. GLM-5.4 serves debugging, reviewing and some implementation, below `gpt-6.3-astra`. MiniMax M4 beats it in visual work and orchestration.

## Claude Code

Claude Code sets a model and an effort for each tier, and a role takes those of its tier. They are `TIER_MODELS` and `TIER_EFFORTS` in `pkg/core/src/domain/route.ts`. The maintainer decided them on 2026-12-22, and moved heavy from high to the root's effort on 2026-12-26:

| Tier    | Model and effort | Index (E13) | Plan cost per task (E2) |
| ------- | ---------------- | ----------- | ----------------------- |
| light   | Sonnet 5.6, low  | 52.5 est.   | $0.0066                 |
| default | Opus 5.6, low    | 63.5 est.   | $0.0124                 |
| heavy   | Opus 5.6, medium | 63.7 est.   | $0.0139                 |

**Why these models.** Haiku 5.5 left the tiers. At xhigh, its best effort below max, it has an estimated 37.9 for $0.0142, so Sonnet 5.6 at low is 14.6 points better for less than half the cost. Opus 5.6 at low is 1.1 points above Sonnet 5.6 at xhigh (62.4 for $0.0337) at 0.4 times the cost, so the default tier runs Opus too. Default and heavy differ only in effort.

**Why these efforts.** Light and default start at the cheapest effort and step up only while a step buys at least the model's best rate of points per dollar. That gives low for both. A test holds these two to the computation below.

**Heavy follows the root.** It runs at the effort setup writes for the root on the same model, so the two move together. The rule for it, the cheapest effort within 2 points of the best, would pick high: Opus has 65.9 at xhigh, 64.5 at high and 63.7 at medium. The maintainer took medium, because it costs 26% less a task than high for 0.8 points of an estimated index.

**How far to trust this:**

- **The index is estimated.** The 5.6 models have a published Terminal-Bench score at max only and no SWE-Atlas-QnA score, so both are filled in from AA's scores, brought to the publishers' scale ([E13](#e13-the-index-at-every-effort-estimates-marked)). FrontierCode is measured at every effort.
- **Haiku's cost moved.** It rose 12 to 15 times between 2026-12-14 and 2026-12-22, and the page gives no reason. At API prices Haiku still costs about half of what Sonnet at low does for a FrontierCode task. The comparison holds on a plan, not on an API bill.
- **The arena boards have few 5.6 rows.** Opus 5.6 is at high on WebDev (1861) and Task Outcome (1469) and at medium on the two text boards. Sonnet 5.6 is at max on Task Outcome (1395) and at medium on the text boards. None is at the effort the light and default tiers run, so the tiers rest on the coding index and not on these boards.

<!-- generated:efforts start -->

#### Claude Sonnet 5.6

| Effort             | Index (E13) | E2 cost     | Index points per dollar |
| ------------------ | ----------- | ----------- | ----------------------- |
| low                | 52.5 est.   | $0.00660548 | 7,947 est.              |
| medium             | 56.1 est.   | $0.00880005 | 6,372 est.              |
| high               | 57.7 est.   | $0.0169188  | 3,408 est.              |
| xhigh              | 62.4 est.   | $0.0337495  | 1,850 est.              |
| max (never chosen) | 62.9 est.   | $0.0945586  | 665 est.                |

#### Claude Opus 5.6

| Effort             | Index (E13) | E2 cost    | Index points per dollar |
| ------------------ | ----------- | ---------- | ----------------------- |
| low                | 63.5 est.   | $0.0123537 | 5,139 est.              |
| medium             | 63.7 est.   | $0.0138883 | 4,585 est.              |
| high               | 64.5 est.   | $0.0188191 | 3,428 est.              |
| xhigh              | 65.9 est.   | $0.0297595 | 2,215 est.              |
| max (never chosen) | 65.9 est.   | $0.0987475 | 667 est.                |

#### Per tier

| Tier    | Model  | Effort | Derived | Rule                                                                                                         |
| ------- | ------ | ------ | ------- | ------------------------------------------------------------------------------------------------------------ |
| light   | sonnet | low    | low     | step up while a step buys at least 7,947 index points per dollar, the model's own best (low to medium 1,630) |
| default | opus   | low    | low     | step up while a step buys at least 5,139 index points per dollar, the model's own best (low to medium 126)   |
| heavy   | opus   | medium | high    | index best 65.9 est.; within 2 of it: high 64.5 est., xhigh 65.9 est.; cheapest high                         |

| Tier    | Roles                                                                                                                                                                               |
| ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| light   | Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation, Reviewer.audit                                                            |
| default | Explorer.trace, Librarian.research, Worker.implementation, Worker.integration, Worker.debugging, Worker.visual, Reviewer.visual, Reviewer.code, Reviewer.testing, Reviewer.artifact |
| heavy   | Reviewer.security                                                                                                                                                                   |

<!-- generated:efforts end -->

`Reviewer.audit` is on light, because read-only checks against stated requirements are bounded work. `Reviewer.security` is on heavy, because a miss costs the most. Otherwise the root picks heavy for work that is open-ended, where a miss is costly or where an attempt fell short.

### The root's effort

You choose the root's model, and setup writes an effort for each (`ROOT_EFFORTS` in `pkg/core/src/domain/route.ts`). That is the maintainer's choice, not a result of the data. For comparison, this is what the rule of the heavy tier says:

<!-- generated:root start -->

| Model             | low                      | medium                   | high                    | xhigh                   | max (never chosen)      | Heavy rule picks | Setup writes |
| ----------------- | ------------------------ | ------------------------ | ----------------------- | ----------------------- | ----------------------- | ---------------- | ------------ |
| Claude Fable 5.2  | 57.9 est. at $0.0760177  | 63.1 est. at $0.092987   | 66.3 est. at $0.223639  | 67.7 est. at $0.370382  | 65.95 at $0.664039      | high             | high         |
| Claude Opus 5.6   | 63.5 est. at $0.0123537  | 63.7 est. at $0.0138883  | 64.5 est. at $0.0188191 | 65.9 est. at $0.0297595 | 65.9 est. at $0.0987475 | high             | medium       |
| Claude Sonnet 5.6 | 52.5 est. at $0.00660548 | 56.1 est. at $0.00880005 | 57.7 est. at $0.0169188 | 62.4 est. at $0.0337495 | 62.9 est. at $0.0945586 | xhigh            | xhigh        |
| Claude Opus 5.5   | 31.5 est. at $0.0101598  | 52.5 est. at $0.0254075  | 53.8 est. at $0.036358  | 61.3 est. at $0.0645552 | 63.51 at $0.10665       | xhigh            | high         |
| Claude Sonnet 5.5 | 25.0 est. at $0.00746325 | 32.3 est. at $0.0111784  | 41.4 est. at $0.0235106 | 54.9 est. at $0.0586832 | 60.12 at $0.145414      | xhigh            | xhigh        |

<!-- generated:root end -->

The rule agrees for Fable 5.2 (high) and for both Sonnets (xhigh). It says high for Opus 5.6, where setup writes medium, and xhigh for Opus 5.5, where setup writes high: 61.3 against 53.8, for $0.0282 more a task.

That is reported and not applied, for two reasons. Every index below max is an estimate. And a root orchestrates, which E7 and E8 judge: E7 has Opus 5.6 at high only and Sonnet 5.6 at max only, and no Fable. E8 has Sonnet 5.5 alone. No board measures the root's effort.

**Opus 5.6 is at medium by our own measurement.** On 2026-12-24 the behavior suite ran with the root on Opus 5.6 at both levels, three times for each of its 13 cases:

| Effort | Runs passed | Cost of a run | Time of a run |
| ------ | ----------- | ------------- | ------------- |
| medium | 36 of 39    | $0.65         | 62 s          |
| high   | 36 of 39    | $0.72         | 73 s          |

The two levels failed on different cases, one run each, and both failed two runs of `ask-license-choice`. These tasks are small and check whether the root follows its rules, not how good a long piece of work is. Every designbench round so far ran at high.

## Native Codex

On native Codex the file of an agent (`agents/holyagent-<tier>-<kind>.toml`) fixes its model and effort, and one file serves several roles. So each agent runs the row of one role in the first table of the [per-role records](#per-role-records): the role that makes up most of its work. No number here is new. The files use the model names of Pi, on the assumption that Codex has the same ones, because the catalog we checked lists no models.

| Agents                                               | Model and effort | Row used                                                                                                            | Why                                                                                                                       |
| ---------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `light-reader`, `light-writer`                       | Astra, medium    | `Explorer.lookup`, `Worker.mechanical`                                                                              | 35.30 on FrontierCode for $0.0229892, which is 1,536 points per dollar. No step up buys as much (medium to high buys 178) |
| The `default` and `heavy` readers and writers        | Astra, xhigh     | `Reviewer.code` and `Reviewer.security` for the readers, `Worker.implementation` and `Worker.debugging` for writers | [The maintainer's choice](#gpt-63-astra), with the effort from FrontierCode                                               |
| The `default` and `heavy` visual ones and inspectors | Astra, xhigh     | `Worker.visual`, `Reviewer.visual`                                                                                  | The best routed model on E5 (1936) and E9 (1361), with the effort from FrontierCode                                       |

**`default` and `heavy` run the same on Codex for now.** The table has nothing above `xhigh`, because `max` is never chosen, so there is no stronger row for `heavy` to take. The two names stay apart, so that `heavy` can move when the evidence separates them.

**One role runs on another row than on Pi.** `Reviewer.audit` goes to `light-reader`, as on Claude Code, and so to Astra at medium. On Pi each launch names its model and effort, so it keeps its own row there.

**The root-only mode is different.** This optional mode (`CODEX_ROOT_ONLY_MODEL` and `CODEX_ROOT_ONLY_EFFORT`) runs `gpt-6.1-sol` at `xhigh`. Its audited catalog, 0.172.0, lists GPT-6.1 Sol and not Astra, and the catalog shipped with 0.177.0 is the same file. The one shipped with 0.180.0 lists Astra, so the mode can move to it once that release is audited ([Codex setup](../../pkg/integrations/codex/README.md)). GPT-6.1 Sol has an index of 57.18 at max, the best of the models that catalog lists and that have one.

**Considered and left out:**

- **GPT-6.1 Terra for writing and light work.** It has no index and no FrontierCode score. On E10 Astra is clear of it (1547 against 1453).
- **GPT-6 Luna for the light roles.** It has better value, with 4,164 FrontierCode points per dollar at medium and 1,484 index points per dollar at max. But its index of 29.57 is below the floor of 30.

## GPT-6.3 Astra

GPT-6.3 Astra (`gpt-6.3-astra`, released 2026-12-11) runs every role on Codex: the root and all specialists on Pi's `openai-codex` provider, and every agent on [native Codex](#native-codex). It is the only tier of 6.3.

**One model is the maintainer's choice.** The rules need an index at max, and Astra has none, because Scale has not published its SWE-Atlas-QnA score. The arena boards support the choice: at max, Astra leads every routed model on WebDev (1936), Task Outcome (1503), Vision (1361), Creative Writing (1547) and Text Coding (1584). On Task Outcome its interval overlaps that of Opus 5.6.

**The effort is the data's.** FrontierCode gives 35.30 at medium, 39.34 at high and 43.90 at xhigh.

- **Every role but the light ones runs at xhigh.** The cheapest effort within 2 points of the best is xhigh itself.
- **The light roles run at medium.** It is the best value of the efforts a route may run. Astra at low costs about a third of that, less than Terra at medium ($0.00778082 against $0.00909235), but the [thinking floor](#thinking-floor) excludes it.

What is known about it, all from the refresh of 2026-12-29:

| Source                               | low         | medium     | high      | xhigh      | max       |
| ------------------------------------ | ----------- | ---------- | --------- | ---------- | --------- |
| FrontierCode 2.0 (1 of 3 components) | 18.29       | 35.30      | 39.34     | 43.90      | 44.12     |
| Terminal-Bench 4.1                   | missing     | missing    | missing   | missing    | 68.18     |
| SWE-Atlas-QnA                        | missing     | missing    | missing   | missing    | missing   |
| Subscription cost of a task          | $0.00778082 | $0.0229892 | $0.045675 | $0.0644184 | $0.166128 |

[E13](#e13-the-index-at-every-effort-estimates-marked) estimates its index at 57.9 at xhigh and 59.2 at max. AA's own runs, which are secondary, go from 34.36 at low to 55.29 at max. When Scale publishes a score, the next refresh computes the index at max by itself. Astra also has an effort called `persistent`, which thinks for up to 24 hours a turn. No route uses it.

**What you need to run it:**

- **Pi 1.10.0 or later.** The 1.8.0 catalog does not list it, and the check at launch then says the model is missing. Update Pi, or name another model for the role in `pi.routes`.
- **Codex CLI 0.177.0 or later** for native Codex, because the agent files name the model.

It gets the instructions of the `gpt-6.3` family. A `pi.routes` row that still names a GPT-6.2 model runs Astra.

## Kimi K3.2 Flash

Kimi K3.2 Flash (`k3.2-flash`) runs every role that ran `kimi-for-coding`. Kimi K3.1 Pro keeps the root, the visual roles and the writing roles. Both choices are the maintainer's.

- **The effort is high**, the only level left between the floor and the ceiling, since Pi maps the model at low, high and max. Moonshot recommends high for everyday work and warns that the model overthinks at max.
- **The boards have it at max only.** It is above K3.1 Pro on WebDev (1773 against 1683) and Task Outcome (1273 against 1169), and level with it on Creative Writing (1426 against 1453) and Text Coding (1507 against 1542).
- **No coding component has it yet**: neither Cognition, nor HarborFramework, nor Scale. So it has no index and no FrontierCode score.
- **It is not cheap on MyPriors**: $0.53 a task at high and $1.09 at max. Its API price is low ($0.30 a million tokens in, $1.20 out), and the cost here is a share of a subscription.

Moonshot itself says that K3.1 Pro stays stronger for planning and code review. The code, testing, audit and security reviews run on K3.2 Flash all the same, because `kimi-for-coding` ran them before.

It needs Pi 1.12.0 or later. A `pi.routes` row that still names `kimi-for-coding` runs it.

## Per-domain provider orders

T3 Code uses these orders to choose the provider of each specialist (`pkg/core/src/domain/t3-room.ts`), and a Pi session uses `orchestrationOrder` to choose its default provider when `pi.providers` lists several. The orders are `DOMAIN_ORDER` in `pkg/core/src/pi/domains.ts`.

Each entry below gives its basis: a point `(1)` to `(3)` of [the maintainer's ranking](#the-maintainers-ranking), or a row of evidence.

<!-- generated:orders start -->

#### orchestration

The root.

1. Codex: Maintainer (1) the root uses gpt-6.3-astra when Codex is enabled. E7: Agent Task Outcome Astra max 1503 leads every routed model, ahead of Claude Opus 5.6 high 1469 with overlapping intervals; no Astra row in E8, and no E1 index for it (no SWE-Atlas-QnA row)
2. MiniMax: Maintainer (1) MiniMax M4 leads orchestration; (3) above GLM-5.4; (2) above Kimi. E7, E8: Agent Task Outcome M4 1264 over Kimi 1169 and GLM-5.4 1151; Agent Steering 1207 over GLM-5.4 1153 and Kimi 1132
3. Z.ai: E8, E6: arena Agent Steering GLM-5.4 1153 over Kimi K3.1 Pro 1132 and WebDev 3D 1731 over 1706; E7, E5: level, with overlapping intervals, on Task Outcome (1151 against 1169) and WebDev (1694 against 1683)
4. Kimi: E8, E6: arena Agent Steering GLM-5.4 1153 over Kimi K3.1 Pro 1132 and WebDev 3D 1731 over 1706; E7, E5: level, with overlapping intervals, on Task Outcome (1151 against 1169) and WebDev (1694 against 1683)
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### visual

Roles: Worker.visual, Reviewer.visual.

1. MiniMax: Maintainer (2) visual work goes to MiniMax M4 first; (3) M4 beats GLM-5.4 in visual. E5: WebDev M4 1735 over GLM-5.4 1694 and Kimi 1683; E9: Vision M4 1253 below GLM-5.4 1275, a conflict; no M4 row in E6
2. Codex: Maintainer (2) visual work goes to MiniMax M4 first, then Codex; (3) gpt-6.3-astra above GLM-5.4. E5, E9: WebDev Astra 1936 over M4 1735 and GLM-5.4 1694, Vision 1361 over 1253 and 1275: a conflict with MiniMax first; no Astra row in E6
3. Z.ai: E8, E6: arena Agent Steering GLM-5.4 1153 over Kimi K3.1 Pro 1132 and WebDev 3D 1731 over 1706; E7, E5: level, with overlapping intervals, on Task Outcome (1151 against 1169) and WebDev (1694 against 1683)
4. Kimi: E8, E6: arena Agent Steering GLM-5.4 1153 over Kimi K3.1 Pro 1132 and WebDev 3D 1731 over 1706; E7, E5: level, with overlapping intervals, on Task Outcome (1151 against 1169) and WebDev (1694 against 1683)
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### light

Roles: Explorer.map, Explorer.lookup, Librarian.lookup, Worker.mechanical, Worker.operations, Worker.validation.

1. MiniMax: Maintainer (2) cheap work goes to MiniMax M3.1 Flash first. E5, E7, E8: M3.1 Flash is below GLM-5.3-Flash on WebDev (1582 against 1612) and Task Outcome (1048 against 1077) and above it on Steering (1056 against 1030): mixed
2. Codex: E12, E2, E4: GPT-6.3 Astra medium FrontierCode 35.3 (1 of 3 components) / $0.0229892 = 1,536 points per dollar, the best level a route may run; E1: its two published components alone put its index at max at 37.43 or more, over the floor of 30, and GPT-6 Luna's is 29.57, below it
3. Z.ai: E2: MyPriors GLM-5.3-Flash $0.21 per task at max against Kimi K3.2 Flash $1.09
4. Kimi: E2: MyPriors Kimi K3.2 Flash $0.53 per task at high, the level its rows run at, the dearest flash model with a published cost
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### writing

Roles: Librarian.research, Reviewer.artifact.

1. Kimi: Maintainer (2) writing goes to Kimi K3.1 Pro first. E10: Creative Writing Kimi K3.1 Pro 1453 over MiniMax M4 1419, but below GPT-6.3 Astra 1547: a conflict with Kimi first; GLM-5.4 is absent
2. Codex: Maintainer (2) everything but visual, light and writing goes to Codex first. E10: Creative Writing Astra 1547 is the best of the routed models
3. MiniMax: Maintainer (3) M4 beats GLM-5.4 in orchestration and visual. E10: Creative Writing M4 1419; GLM-5.4 is absent
4. Z.ai: Maintainer (3) GLM-5.4 serves debugging, reviewing and implementation, not writing
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

#### engineering

Roles: Explorer.trace, Worker.implementation, Worker.integration, Worker.debugging, Reviewer.code, Reviewer.testing, Reviewer.audit, Reviewer.security.

1. Codex: Maintainer (2) everything else goes to Codex first; (3) gpt-6.3-astra above GLM-5.4. E11: Text Coding Astra 1584 over Kimi K3.1 Pro 1542 and M4 1511; GLM-5.4 is absent
2. Z.ai: Maintainer (3) GLM-5.4 serves debugging, reviewing and implementation, below gpt-6.3-astra. E5, E7, E9: Astra max is above GLM-5.4 max on WebDev (1936 over 1694), Task Outcome (1503 over 1151) and Vision (1361 over 1275), which agrees
3. MiniMax: Maintainer (2) M4 beats Kimi K3.1 Pro outside writing; M4 above GLM-5.4 only in visual and orchestration. E5, E7, E8: M4 is above GLM-5.4 on WebDev, Task Outcome and Steering too: a conflict with GLM-5.4 second
4. Kimi: Maintainer (2) below M4 outside writing. E7, E11: Kimi K3.2 Flash, which runs these roles, is level with M4 on Task Outcome (1273 against 1264) and Text Coding (1507 against 1511), so the data does not separate them
5. OpenCode Go: E3: MyPriors plan value, OpenCode Go 1.8x against Token Plan Plus 5.6x and Kimi Pro 7.8x, with the same models behind it

<!-- generated:orders end -->

An Assignment that needs the screen needs a model that can see, whichever provider runs it. On Codex that is Astra, as for every role (`screenRoute`).

## Per-role records

These tables list every route of every harness, with the scores and the arithmetic behind it. They are generated from the route tables. To read a row:

- **E1** is the index at max, whatever effort the route runs. **E12** is FrontierCode at the route's own effort (1 of 3 components), and is what the arithmetic uses.
- **An effort in brackets**, such as `(max)`, is the one the board measured, not the route's.
- **`none`** is a score no source publishes. **`unknown`** is a cost MyPriors does not publish.
- **`n/a`** means there is nothing to compute, because the role's boards have no E12 row or the effort has no cost.

The `fast` profile follows from these rows. It moves heavy specialists to the provider's flash model, and reviewers one effort down. Codex runs one model, so there every heavy specialist goes one effort down. Light and visual roles and the root stay.

<!-- generated:records start -->

#### Pi, provider `openai-codex`, whose rows native Codex's profiles run too, one for each base agent

| Role                  | Model         | Effort | Boards       | Quality                                               | Cost                    | Arithmetic                                  |
| --------------------- | ------------- | ------ | ------------ | ----------------------------------------------------- | ----------------------- | ------------------------------------------- |
| root                  | gpt-6.3-astra | xhigh  | E7, E8       | E7 (max) 1503; E8 none                                | E2 $0.0644184 at xhigh  | n/a                                         |
| Explorer.map          | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Explorer.lookup       | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Explorer.trace        | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Librarian.lookup      | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Librarian.research    | gpt-6.3-astra | xhigh  | E10          | E10 (max) 1547                                        | E2 $0.0644184 at xhigh  | n/a                                         |
| Worker.mechanical     | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Worker.implementation | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Worker.integration    | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Worker.operations     | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Worker.validation     | gpt-6.3-astra | medium | E1, E12      | E1 none; E12 35.3 (1 of 3 components)                 | E2 $0.0229892 at medium | FrontierCode 35.3 / 0.0229892 = 1,536 per $ |
| Worker.debugging      | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Worker.visual         | gpt-6.3-astra | xhigh  | E5, E6, E9   | E5 (max) 1936; E6 none; E9 (max) 1361                 | E2 $0.0644184 at xhigh  | n/a                                         |
| Reviewer.visual       | gpt-6.3-astra | xhigh  | E5, E6, E9   | E5 (max) 1936; E6 none; E9 (max) 1361                 | E2 $0.0644184 at xhigh  | n/a                                         |
| Reviewer.code         | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Reviewer.testing      | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Reviewer.audit        | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Reviewer.security     | gpt-6.3-astra | xhigh  | E1, E12, E11 | E1 none; E12 43.9 (1 of 3 components); E11 (max) 1584 | E2 $0.0644184 at xhigh  | FrontierCode 43.9 / 0.0644184 = 681 per $   |
| Reviewer.artifact     | gpt-6.3-astra | xhigh  | E10          | E10 (max) 1547                                        | E2 $0.0644184 at xhigh  | n/a                                         |

#### Claude Code (the root is the session's own model, outside the table)

| Role                  | Model  | Effort | Boards | Quality       | Cost                    | Arithmetic                                      |
| --------------------- | ------ | ------ | ------ | ------------- | ----------------------- | ----------------------------------------------- |
| Explorer.map          | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Explorer.lookup       | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Explorer.trace        | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Librarian.lookup      | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Librarian.research    | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Worker.mechanical     | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Worker.implementation | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Worker.integration    | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Worker.operations     | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Worker.validation     | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Worker.debugging      | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Worker.visual         | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Reviewer.visual       | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Reviewer.code         | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Reviewer.testing      | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |
| Reviewer.audit        | sonnet | low    | E13    | E13 52.5 est. | E2 $0.00660548 at low   | Index 52.5 est. / 0.00660548 = 7,947 est. per $ |
| Reviewer.security     | opus   | medium | E13    | E13 63.7 est. | E2 $0.0138883 at medium | Index 63.7 est. / 0.0138883 = 4,585 est. per $  |
| Reviewer.artifact     | opus   | low    | E13    | E13 63.5 est. | E2 $0.0123537 at low    | Index 63.5 est. / 0.0123537 = 5,139 est. per $  |

#### Pi, provider `minimax`

| Role                  | Model              | Effort | Boards       | Quality                                       | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ------------ | --------------------------------------------- | ----------------------------------- | ---------- |
| root                  | MiniMax-M4         | high   | E7, E8       | E7 (default) 1264; E8 (default) 1207          | E2 none at high                     | n/a        |
| Explorer.map          | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Explorer.lookup       | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Explorer.trace        | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at high                     | n/a        |
| Librarian.lookup      | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Librarian.research    | MiniMax-M4         | high   | E10          | E10 (default) 1419                            | E2 none at high                     | n/a        |
| Worker.mechanical     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.implementation | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.integration    | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.operations     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.validation     | MiniMax-M3.1-Flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.debugging      | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.visual         | MiniMax-M4         | medium | E5, E6, E9   | E5 (default) 1735; E6 none; E9 (default) 1253 | E2 none at medium                   | n/a        |
| Reviewer.visual       | MiniMax-M4         | medium | E5, E6, E9   | E5 (default) 1735; E6 none; E9 (default) 1253 | E2 none at medium                   | n/a        |
| Reviewer.code         | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Reviewer.testing      | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at high                     | n/a        |
| Reviewer.audit        | MiniMax-M4         | high   | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at high                     | n/a        |
| Reviewer.security     | MiniMax-M4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Reviewer.artifact     | MiniMax-M4         | high   | E10          | E10 (default) 1419                            | E2 none at high                     | n/a        |

#### Pi, provider `zai`

| Role                  | Model         | Effort | Boards       | Quality                                     | Cost                                | Arithmetic |
| --------------------- | ------------- | ------ | ------------ | ------------------------------------------- | ----------------------------------- | ---------- |
| root                  | glm-5.4       | high   | E7, E8       | E7 (max) 1151; E8 (max) 1153                | unknown: no published cost per task | n/a        |
| Explorer.map          | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Explorer.lookup       | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Explorer.trace        | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Librarian.lookup      | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Librarian.research    | glm-5.4       | high   | E10          | E10 none                                    | unknown: no published cost per task | n/a        |
| Worker.mechanical     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Worker.implementation | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Worker.integration    | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Worker.operations     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Worker.validation     | glm-5.3-flash | high   | E1, E12      | E1 none; E12 none                           | E2 none at high                     | n/a        |
| Worker.debugging      | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Worker.visual         | glm-5.4       | high   | E5, E6, E9   | E5 (max) 1694; E6 (max) 1731; E9 (max) 1275 | unknown: no published cost per task | n/a        |
| Reviewer.visual       | glm-5.4       | high   | E5, E6, E9   | E5 (max) 1694; E6 (max) 1731; E9 (max) 1275 | unknown: no published cost per task | n/a        |
| Reviewer.code         | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Reviewer.testing      | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Reviewer.audit        | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Reviewer.security     | glm-5.4       | high   | E1, E12, E11 | E1 none; E12 none; E11 none                 | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | glm-5.4       | high   | E10          | E10 none                                    | unknown: no published cost per task | n/a        |

#### Pi, provider `kimi-coding-global`

| Role                  | Model      | Effort | Boards       | Quality                               | Cost                                | Arithmetic |
| --------------------- | ---------- | ------ | ------------ | ------------------------------------- | ----------------------------------- | ---------- |
| root                  | k3.1-pro   | high   | E7, E8       | E7 (max) 1169; E8 (max) 1132          | unknown: no published cost per task | n/a        |
| Explorer.map          | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Explorer.lookup       | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Explorer.trace        | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Librarian.lookup      | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Librarian.research    | k3.1-pro   | high   | E10          | E10 (max) 1453                        | unknown: no published cost per task | n/a        |
| Worker.mechanical     | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Worker.implementation | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Worker.integration    | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Worker.operations     | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Worker.validation     | k3.2-flash | high   | E1, E12      | E1 none; E12 none                     | E2 $0.533263 at high                | n/a        |
| Worker.debugging      | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Worker.visual         | k3.1-pro   | high   | E5, E6, E9   | E5 (max) 1683; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.visual       | k3.1-pro   | high   | E5, E6, E9   | E5 (max) 1683; E6 (max) 1706; E9 none | unknown: no published cost per task | n/a        |
| Reviewer.code         | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Reviewer.testing      | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Reviewer.audit        | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Reviewer.security     | k3.2-flash | high   | E1, E12, E11 | E1 none; E12 none; E11 (max) 1507     | E2 $0.533263 at high                | n/a        |
| Reviewer.artifact     | k3.1-pro   | high   | E10          | E10 (max) 1453                        | unknown: no published cost per task | n/a        |

#### Pi, provider `opencode-go`

| Role                  | Model              | Effort | Boards       | Quality                                       | Cost                                | Arithmetic |
| --------------------- | ------------------ | ------ | ------------ | --------------------------------------------- | ----------------------------------- | ---------- |
| root                  | minimax-m4         | high   | E7, E8       | E7 (default) 1264; E8 (default) 1207          | E2 none at high                     | n/a        |
| Explorer.map          | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Explorer.lookup       | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Explorer.trace        | minimax-m4         | high   | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at high                     | n/a        |
| Librarian.lookup      | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Librarian.research    | minimax-m4         | high   | E10          | E10 (default) 1419                            | E2 none at high                     | n/a        |
| Worker.mechanical     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.implementation | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.integration    | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.operations     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.validation     | minimax-m3.1-flash | medium | E1, E12      | E1 none; E12 none                             | unknown: no published cost per task | n/a        |
| Worker.debugging      | minimax-m4         | xhigh  | E1, E12, E11 | E1 none; E12 none; E11 (default) 1511         | E2 none at xhigh                    | n/a        |
| Worker.visual         | minimax-m4         | medium | E5, E6, E9   | E5 (default) 1735; E6 none; E9 (default) 1253 | E2 none at medium                   | n/a        |
| Reviewer.visual       | glm-5.4            | high   | E5, E6, E9   | E5 (max) 1694; E6 (max) 1731; E9 (max) 1275   | unknown: no published cost per task | n/a        |
| Reviewer.code         | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none                   | unknown: no published cost per task | n/a        |
| Reviewer.testing      | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none                   | unknown: no published cost per task | n/a        |
| Reviewer.audit        | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none                   | unknown: no published cost per task | n/a        |
| Reviewer.security     | glm-5.4            | high   | E1, E12, E11 | E1 none; E12 none; E11 none                   | unknown: no published cost per task | n/a        |
| Reviewer.artifact     | glm-5.4            | high   | E10          | E10 none                                      | unknown: no published cost per task | n/a        |

<!-- generated:records end -->

## Conflicts between the ranking and the data

The ranking wins in each of these. They are listed so you can see where the data points elsewhere, or says nothing.

1. **Visual work to MiniMax M4 before Codex.** The boards put Astra far ahead: 1936 against 1735 on E5, and 1361 against 1253 on E9.
2. **Writing to Kimi K3.1 Pro before Codex.** On E10 Astra has 1547 and Kimi 1453, with intervals that do not overlap. Against M4 (1419) the data supports Kimi. GLM-5.4 is not there.
3. **Light work to MiniMax M3.1 Flash first.** It has no cost and no E1 or E12 score. Against GLM-5.3-Flash the arena is mixed: below on E5 (1582 against 1612) and E7 (1048 against 1077), above on E8 (1056 against 1030). On Codex, Luna is the best value (1,460 index points per dollar at max), and the floor rejects it.
4. **M4 over Kimi outside writing.** Supported for K3.1 Pro on E5 (1735 against 1683), E7 (1264 against 1169) and E8 (1207 against 1132). K3.2 Flash, which runs the engineering and light roles, is above M4 on E5 (1773) and level with it on E7 (1273) and E11 (1507 against 1511).
5. **M4 above GLM-5.4 for visual work.** Supported on E5 (1735 against 1694). E9 says the opposite: GLM-5.4 has 1275 and M4 1253. M4 is not on E6.
6. **GLM-5.4 second in engineering, with M4 above it only in visual work and orchestration.** E5, E7 and E8 put M4 above GLM-5.4, and not all of what they measure is visual or orchestration.
7. **Kimi below GLM-5.4 where the ranking says nothing.** For K3.1 Pro, E6 and E8 agree, and E5 and E7 are level. K3.2 Flash is above GLM-5.4 on E5 and E7, so for the engineering roles the data would put Kimi first.
8. **K3.1 Pro for visual work on Kimi.** K3.2 Flash is above it on WebDev (1773 against 1683). E9 has only K3.2 Flash, and E6 only K3.1 Pro.

**Also open.** On Codex, the best measured index at max is GPT-6.2 Astra with 58.02, then GPT-6.1 Sol with 57.18. No route runs GPT-6.2: its rows stay because the estimates of E13 are fitted on them.

## Settled defaults

These choices were open, and the recommended option was taken for each:

- **The numbers of the rules:** a floor of 30 on the index at max, and a near-tie of 2 points of index or FrontierCode, or arena intervals that overlap.
- **Light roles on Codex run Astra at medium**, not Luna, which is below the floor.
- **MiniMax, Kimi, Z.ai and OpenCode Go keep their efforts**, up to the ceiling, because no cost is published for them.
- **`fast` has no flash model on Codex.** Heavy specialists stay on Astra, one effort down, because one model runs all work there.
- **The screen route uses Astra** on Codex. Pi's catalog lists its image input, and E9 has it first.
- **MyPriors' general score never places a provider.**

## The ceiling at xhigh

On 2026-12-10 the maintainer capped every route at xhigh. Routes that ran at max took the highest level their model has at or below it:

| Provider (table)                     | Model            | Routes                                                                                                                                           | Before | Now   | Why this level                                |
| ------------------------------------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ------ | ----- | --------------------------------------------- |
| `minimax` (`MINIMAX_ROUTES`)         | MiniMax M4       | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.security`                                          | max    | xhigh | M4 runs at xhigh                              |
| `opencode-go` (`OPENCODE_GO_ROUTES`) | `minimax-m4`     | `Worker.implementation`, `Worker.integration`, `Worker.debugging`                                                                                | max    | xhigh | M4 runs at xhigh                              |
| `zai` (`ZAI_ROUTES`)                 | GLM-5.4          | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.security`                                          | max    | high  | Pi maps GLM at low, high and max only         |
| `opencode-go` (`OPENCODE_GO_ROUTES`) | `glm-5.4`        | `Reviewer.code`, `Reviewer.security`                                                                                                             | max    | high  | Pi maps GLM at low, high and max only         |
| `kimi-coding-global` (`KIMI_ROUTES`) | Both Kimi models | `Worker.implementation`, `Worker.integration`, `Worker.debugging`, `Reviewer.code`, `Reviewer.testing`, `Reviewer.security`, `Reviewer.artifact` | max    | high  | Pi maps both Kimi models at high and max only |

The Codex and Claude Code routes were already within it. Under `fast`, a heavy MiniMax reviewer steps from xhigh to high. On Kimi, `fast` moves `Librarian.research` to K3.2 Flash and changes nothing else: the other heavy rows run K3.2 Flash already, and nothing is below high.

## Sources

A source is **primary** when it is the benchmark's own publisher, and only a primary source gives a measured score. AA (Artificial Analysis), MyPriors' benchmark pages, BenchLM, datalearner and other sites that repeat results are secondary. They may be quoted, with a label, and never replace a primary row. AA's own runs also feed the estimates of E13.

| Label | Source                                                                                                                                                                                                                                               | Used for                                                                     | Status                                                                                                                                                                                                                                                                                                                        |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| E1    | The [AA Coding Agent Index v2.1 method](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) over the three primary sources below, for one harness, model and effort                                                                | Which model a role runs, at max                                              | Measured for 8 variants at max: four on Claude Code, four on Codex                                                                                                                                                                                                                                                            |
| E12   | [Cognition's FrontierCode 2.0 leaderboard](https://cognition.com/frontiercode), with "All reasoning levels" on, column Score (not the pass rate)                                                                                                     | Which effort a role runs, with E2. 1 of 3 components of E1                   | Read. Every effort for Fable 5.2, Opus 5.6, Sonnet 5.6, Opus 5.5, Sonnet 5.5 and Haiku 5.5 on Claude Code and for GPT-6.3 Astra, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Sol and GPT-6 Luna on Codex. GLM 5.3, GLM 5.3 Flash and Kimi K3.1 Pro at low, high and max on Devin CLI. No GPT-6.1 Terra, MiniMax M4 or Kimi K3.2 Flash |
| E1b   | [The Terminal-Bench 4.1 leaderboard](https://hub.harborframework.com/datasets/terminal-bench/terminal-bench/5?tab=leaderboard&leaderboard=4-1-0) (76 entries on 2026-12-29, also on [tbench.ai](https://www.tbench.ai/leaderboard)), column Accuracy | Component of E1                                                              | Read. Max only. No Kimi K3.2 Flash                                                                                                                                                                                                                                                                                            |
| E1c   | [Scale AI's SWE Atlas v1.1 leaderboard](https://labs.scale.com/leaderboard/swe-atlas), QnA tab                                                                                                                                                       | Component of E1                                                              | Read. Max only. No Opus 5.6, Sonnet 5.6, GPT-6.3 Astra or Kimi K3.2 Flash. Graded differently from AA ([how](#differences-from-aas-published-rows))                                                                                                                                                                           |
| E2    | [MyPriors subscription cost per task](https://www.mypriors.com/benchmarks/methodology#cost-per-task), on the model pages `https://www.mypriors.com/models/<slug>?r=general&tab=effort`                                                               | Cost of a task at each effort, and nothing else                              | Read for 17 models. GPT-6.1 Sol, GLM-5.3 and Kimi K3.1 Pro have no cost. It is the measured cost times the model's share of API price on a plan                                                                                                                                                                               |
| E3    | [MyPriors plan subsidies](https://www.mypriors.com/subsidies)                                                                                                                                                                                        | Plan value, API value per subscription dollar                                | Read 2026-12-07                                                                                                                                                                                                                                                                                                               |
| E4    | E1 divided by E2 at max, and E12 divided by E2 at each effort                                                                                                                                                                                        | Points per subscription dollar                                               | Derived                                                                                                                                                                                                                                                                                                                       |
| E13   | E1's method at every effort, with estimates where a publisher has no score, joined with E2                                                                                                                                                           | The efforts of the Claude Code tiers, and the comparison for the root        | Computed. Every estimate is marked                                                                                                                                                                                                                                                                                            |
| E5    | [arena.ai WebDev](https://arena.ai/leaderboard/code/webdev), Dec 28, 2026                                                                                                                                                                            | Visual and frontend quality                                                  | Read 2026-12-29 in the [dataset of arena.ai](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)                                                                                                                                                                                                                  |
| E6    | [arena.ai WebDev 3D](https://arena.ai/leaderboard/code/webdev/3d), Dec 4, 2026 (97 models)                                                                                                                                                           | Visual quality                                                               | Read by hand 2026-12-07. Not in the dataset                                                                                                                                                                                                                                                                                   |
| E7    | [arena.ai Agent Task Outcome Index](https://arena.ai/leaderboard/agent/task-feedback), Dec 28, 2026                                                                                                                                                  | Root and orchestration                                                       | Read 2026-12-29 in the [dataset of arena.ai](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)                                                                                                                                                                                                                  |
| E8    | [arena.ai Agent Steering Index](https://arena.ai/leaderboard/agent/steerability), Dec 3, 2026                                                                                                                                                        | Root and orchestration                                                       | Read by hand 2026-12-07. Not in the dataset                                                                                                                                                                                                                                                                                   |
| E9    | [arena.ai Vision](https://arena.ai/leaderboard/chat/vision), Dec 28, 2026 (style control)                                                                                                                                                            | Visual quality                                                               | Read 2026-12-29 in the [dataset of arena.ai](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)                                                                                                                                                                                                                  |
| E10   | [arena.ai Text, Creative Writing](https://arena.ai/leaderboard/chat/text/creative-writing), Dec 28, 2026 (style control)                                                                                                                             | Writing                                                                      | Read 2026-12-29 in the [dataset of arena.ai](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)                                                                                                                                                                                                                  |
| E11   | [arena.ai Text, Coding](https://arena.ai/leaderboard/chat/text/coding), Dec 28, 2026 (style control)                                                                                                                                                 | Code work                                                                    | Read 2026-12-29 in the [dataset of arena.ai](https://huggingface.co/datasets/lmarena-ai/leaderboard-dataset)                                                                                                                                                                                                                  |
| none  | [AA's Coding Agent Index page](https://artificialanalysis.ai/agents/coding-agents) and its model pages                                                                                                                                               | The method, a cross-check of the index, and an input of the estimates in E13 | Read. Never a measured score                                                                                                                                                                                                                                                                                                  |
| none  | [whichai.dev rankings](https://whichai.dev/rankings)                                                                                                                                                                                                 | Frontend and taste                                                           | Read 2026-12-07, not used: undated, "not a formal benchmark", and it ranks Fable 5.1, Opus 5, Kimi K3, GLM 5.3 Flash, Gemini 3.8 Flash, Grok 4.6, GPT-5.6 Sol and Sonnet 5, none of which HolyAgent routes to; MiniMax is absent                                                                                              |

The pages were read with a headless Chromium (`scripts/routing-data/`), except arena.ai, which asks such browsers to prove they are human. Its boards come from the dataset it publishes on Hugging Face (CC BY 4.0), in the same refresh. E6 and E8 are not in that dataset, so they were read by hand in a normal browser and have no row for the newest models. The dataset's `agent_steerability` is on another scale than E8 and does not replace it.

**Where the data is kept.** Six CSV files in `pkg/core/src/routing/data/` hold each score and cost with its URL and the day it was read. `pkg/core/src/routing/primary-data.ts` reads them, `pkg/core/src/routing/coding-index.ts` computes the index and marks estimates, and `pkg/core/src/pi/role-evidence.ts` derives the rows. A test keeps the tables on this page equal to them.

## Data

### E1: the Coding Agent Index at max

The mean of the three components, from their publishers. AA's own row is beside it as a check, and no rule reads it.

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

The two agree on the order of the eight, with one exception. Here Fable 5.2 is first and in AA's rows it is third, after Opus 5.5 and Sonnet 5.5. Then come GPT-6.2 Astra, GPT-6.1 Sol, GPT-6.2 Sol, Haiku 5.5 and GPT-6 Luna in both.

Opus 5.6, Sonnet 5.6 and GPT-6.3 Astra have no SWE-Atlas-QnA score yet, so they have no measured index even at max.

### E12: FrontierCode 2.0 per level (1 of 3 components)

Cognition's Score at every effort, and the same score per subscription dollar. A `-` is an effort the publisher did not run, or a cost MyPriors does not publish.

More effort is not always better here. Fable 5.2, Opus 5.6 and Sonnet 5.6 score lower at max than at xhigh, and GPT-6.1 Sol lower at xhigh than at high.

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
| Claude Code | Fable 5.2     | 464    | 417    | 207   | 135   | 73    |
| Claude Code | Opus 5.6      | 4,550  | 4,031  | 2,962 | 1,936 | 568   |
| Claude Code | Sonnet 5.6    | 6,377  | 5,295  | 2,925 | 1,543 | 550   |
| Claude Code | Opus 5.5      | 1,462  | 1,237  | 998   | 693   | 444   |
| Claude Code | Sonnet 5.5    | 1,294  | 1,338  | 976   | 622   | 290   |
| Claude Code | Haiku 5.5     | 5,363  | 2,837  | 2,152 | 1,611 | 1,188 |
| Codex       | GPT-6.3 Astra | 2,351  | 1,536  | 861   | 681   | 266   |
| Codex       | GPT-6.2 Astra | 1,018  | 462    | 372   | 310   | 196   |
| Codex       | GPT-6.2 Sol   | 3,372  | 1,811  | 1,372 | 1,216 | 858   |
| Codex       | GPT-6.1 Sol   | -      | -      | -     | -     | -     |
| Codex       | GPT-6 Luna    | 11,334 | 4,164  | 2,107 | 1,559 | 1,123 |
| Devin CLI   | GLM-5.3       | -      | -      | -     | -     | -     |
| Devin CLI   | GLM-5.3-Flash | -      | -      | -     | -     | 71    |
| Devin CLI   | Kimi K3.1 Pro | -      | -      | -     | -     | -     |

<!-- generated:frontiercode end -->

### E2: MyPriors subscription cost per task (USD)

The unrounded values from the data inside each model page, which shows only two digits. `none` in the header is an effort of MyPriors' own. A `-` is a cost the page does not publish.

<!-- generated:costs start -->

| Model           | low          | medium      | high        | xhigh      | max        | none       |
| --------------- | ------------ | ----------- | ----------- | ---------- | ---------- | ---------- |
| Fable 5.2       | $0.0760177   | $0.092987   | $0.223639   | $0.370382  | $0.664039  | -          |
| Opus 5.6        | $0.0123537   | $0.0138883  | $0.0188191  | $0.0297595 | $0.0987475 | -          |
| Sonnet 5.6      | $0.00660548  | $0.00880005 | $0.0169188  | $0.0337495 | $0.0945586 | -          |
| Opus 5.5        | $0.0101598   | $0.0254075  | $0.036358   | $0.0645552 | $0.10665   | -          |
| Sonnet 5.5      | $0.00746325  | $0.0111784  | $0.0235106  | $0.0586832 | $0.145414  | -          |
| Haiku 5.5       | $0.00197456  | $0.00495257 | $0.00895561 | $0.0142277 | $0.0243587 | -          |
| GPT-6.3 Astra   | $0.00778082  | $0.0229892  | $0.045675   | $0.0644184 | $0.166128  | -          |
| GPT-6.2 Astra   | $0.0373842   | $0.0913955  | $0.117169   | $0.142435  | $0.22587   | -          |
| GPT-6.2 Sol     | $0.00982668  | $0.0211445  | $0.0289432  | $0.0327062 | $0.0509864 | -          |
| GPT-6.1 Sol     | -            | -           | -           | -          | -          | -          |
| GPT-6.1 Terra   | $0.00349424  | $0.00909235 | $0.0139315  | $0.0204994 | $0.0480819 | $0.0120266 |
| GPT-6 Luna      | $0.000357324 | $0.00387097 | $0.0078298  | $0.0118287 | $0.0202531 | $0.0116558 |
| GLM-5.3         | -            | -           | -           | -          | -          | -          |
| GLM-5.3-Flash   | -            | -           | -           | -          | $0.209207  | -          |
| Kimi K3.1 Pro   | -            | -           | -           | -          | -          | -          |
| Kimi K3.2 Flash | $0.231712    | $0.390027   | $0.533263   | $0.642663  | $1.09257   | -          |
| MiniMax M4      | $0.796443    | -           | -           | -          | $1.19878   | -          |

<!-- generated:costs end -->

Each cost assumes the plan MyPriors calls the best common one: Claude Ultra for Fable 5.2, Claude Max 5x for Opus 5.5, Sonnet 5.5 and Haiku 5.5, ChatGPT Pro 10x for every GPT model, and OpenCode Go for GLM-5.3, GLM-5.3-Flash, Kimi K3.1 and MiniMax M4. That was read on 2026-12-22, before the page of Kimi K3.2 Flash was added.

**These costs move a lot, and MyPriors does not say why.** Every refresh rewrites the whole table. Between 2026-12-22 and 2026-12-29 most moved by less than 3%, GPT-6.3 Astra rose 8% at max, GLM-5.3-Flash rose from $0.135 to $0.209 at max and MiniMax M4 fell from $0.995 to $0.796 at low. Between 2026-12-14 and 2026-12-22:

- Fable 5.2, Opus 5.5 and Sonnet 5.5 rose about 2 to 4.6 times (Sonnet 5.5 at xhigh from $0.0131 to $0.0590), and Haiku 5.5 rose 12 to 15 times (at xhigh from $0.000964 to $0.0142).
- At max, GPT-6 Luna went from $0.00519 to $0.0199, GPT-6.1 Terra from $0.0198 to $0.0483 and GLM-5.3-Flash from $0.0210 to $0.135.
- GPT-6.2 Sol fell at every effort (at medium from $0.0228 to $0.0211).
- GPT-6.1 Sol lost its cost, and MiniMax M4 got one for the first time: $0.995 at low and $1.27 at max.

One mismatch was never explained. On 2026-12-14 the example on MyPriors' method page gave $0.97 for Fable 5.2 at max ($26.54 at API price, times 3.7%), while the model page said $0.239 (now $0.664). The data uses the model page.

### E3: plan value (API value per subscription dollar)

How much API use a plan gives for its price:

| Plan                                 | Value                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Claude Ultra ($200 a month)          | 60x                                                                                                     |
| ChatGPT Pro 10x ($100)               | 23x (19x on the page of GPT-6.2 Sol)                                                                    |
| ChatGPT Plus ($20)                   | 9.7x                                                                                                    |
| Kimi Pro ($39)                       | 7.8x                                                                                                    |
| MiniMax Token Plan Plus Global ($22) | 5.6x                                                                                                    |
| GLM Coding Lite ($17.41)             | 4.9x                                                                                                    |
| OpenCode Go ($10)                    | 1.8x (its model pages show 1.5x for M4 and GLM-5.4, 2.0x for M3.1 and 6.0x, a promotion, for Kimi K3.1) |

### E4: points per subscription dollar

The index at max divided by the cost at max, for the models that have both. The points per dollar of FrontierCode at each effort are in the second table of [E12](#e12-frontiercode-20-per-level-1-of-3-components).

<!-- generated:joined start -->

| Harness     | Model         | Effort | Index | Cost       | Points per dollar |
| ----------- | ------------- | ------ | ----- | ---------- | ----------------- |
| Claude Code | Fable 5.2     | max    | 65.95 | $0.664039  | 99                |
| Claude Code | Opus 5.5      | max    | 63.51 | $0.10665   | 595               |
| Claude Code | Sonnet 5.5    | max    | 60.12 | $0.145414  | 413               |
| Claude Code | Haiku 5.5     | max    | 43.68 | $0.0243587 | 1,793             |
| Codex       | GPT-6.2 Astra | max    | 58.02 | $0.22587   | 257               |
| Codex       | GPT-6.2 Sol   | max    | 55.52 | $0.0509864 | 1,089             |
| Codex       | GPT-6.1 Sol   | max    | 57.18 | -          | -                 |
| Codex       | GPT-6 Luna    | max    | 29.57 | $0.0202531 | 1,460             |

<!-- generated:joined end -->

### E13: the index at every effort, estimates marked

The mean of the same three components at each effort, beside the plan cost. A plain number is measured by the benchmark's publisher. A number with `est.` is an estimate, and one estimated component makes the whole index an estimate.

Each component takes the first of these that exists:

1. **The publisher's score** at that effort. Only this counts as measured.
2. **AA ratio.** The publisher has the model at max only. Its score at max is multiplied by AA's score at the effort over AA's score at max.
3. **Curve.** The same, but AA has not run the effort either. The score at max is carried down by the [curve below](#what-the-estimates-rest-on).
4. **Calibrated.** The publisher does not have the model at all, as with Opus 5.6, Sonnet 5.6 and GPT-6.3 Astra on SWE-Atlas-QnA. AA's score is multiplied by how much higher the publisher scores the other models of that harness, on average.

AA grades SWE-Atlas-QnA more strictly than Scale, so its scores never enter without step 2 or 4. They are kept in a file of their own, `aa-components.csv`. FrontierCode is never estimated, so a model without it, such as GPT-6.1 Terra, has no row.

<!-- generated:effort-index start -->

| Harness     | Model         | Effort | FrontierCode 2.0 | Terminal-Bench 4.1 | SWE-Atlas-QnA | Index     | Estimated components                                      | Plan cost per task | Index points per dollar |
| ----------- | ------------- | ------ | ---------------- | ------------------ | ------------- | --------- | --------------------------------------------------------- | ------------------ | ----------------------- |
| Claude Code | Fable 5.2     | low    | 35.26            | 55.2 est.          | 83.1 est.     | 57.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0760177         | 761 est.                |
| Claude Code | Fable 5.2     | medium | 38.78            | 62.1 est.          | 88.3 est.     | 63.1 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.092987          | 678 est.                |
| Claude Code | Fable 5.2     | high   | 46.24            | 66.8 est.          | 85.7 est.     | 66.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.223639          | 296 est.                |
| Claude Code | Fable 5.2     | xhigh  | 50.18            | 66.8 est.          | 86.1 est.     | 67.7 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.370382          | 183 est.                |
| Claude Code | Fable 5.2     | max    | 48.23            | 65.76              | 83.87         | 65.95     | none                                                      | $0.664039          | 99                      |
| Claude Code | Opus 5.6      | low    | 56.21            | 60.0 est.          | 74.3 est.     | 63.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0123537         | 5,139 est.              |
| Claude Code | Opus 5.6      | medium | 55.99            | 64.1 est.          | 70.9 est.     | 63.7 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0138883         | 4,585 est.              |
| Claude Code | Opus 5.6      | high   | 55.74            | 66.2 est.          | 71.6 est.     | 64.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0188191         | 3,428 est.              |
| Claude Code | Opus 5.6      | xhigh  | 57.6             | 68.2 est.          | 71.9 est.     | 65.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0297595         | 2,215 est.              |
| Claude Code | Opus 5.6      | max    | 56.04            | 70.3               | 71.3 est.     | 65.9 est. | SWE-Atlas-QnA (calibrated)                                | $0.0987475         | 667 est.                |
| Claude Code | Sonnet 5.6    | low    | 42.12            | 55.4 est.          | 60.0 est.     | 52.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.00660548        | 7,947 est.              |
| Claude Code | Sonnet 5.6    | medium | 46.6             | 58.0 est.          | 63.6 est.     | 56.1 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.00880005        | 6,372 est.              |
| Claude Code | Sonnet 5.6    | high   | 49.49            | 59.5 est.          | 63.9 est.     | 57.7 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0169188         | 3,408 est.              |
| Claude Code | Sonnet 5.6    | xhigh  | 52.06            | 66.3 est.          | 68.9 est.     | 62.4 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0337495         | 1,850 est.              |
| Claude Code | Sonnet 5.6    | max    | 52.01            | 69.39              | 67.3 est.     | 62.9 est. | SWE-Atlas-QnA (calibrated)                                | $0.0945586         | 665 est.                |
| Claude Code | Opus 5.5      | low    | 14.85            | 32.7 est.          | 46.9 est.     | 31.5 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0101598         | 3,098 est.              |
| Claude Code | Opus 5.5      | medium | 31.43            | 55.0 est.          | 71.1 est.     | 52.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0254075         | 2,066 est.              |
| Claude Code | Opus 5.5      | high   | 36.27            | 56.0 est.          | 69.0 est.     | 53.8 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.036358          | 1,479 est.              |
| Claude Code | Opus 5.5      | xhigh  | 44.72            | 63.5 est.          | 75.5 est.     | 61.3 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0645552         | 949 est.                |
| Claude Code | Opus 5.5      | max    | 47.34            | 65.76              | 77.42         | 63.51     | none                                                      | $0.10665           | 595                     |
| Claude Code | Sonnet 5.5    | low    | 9.66             | 26.3 est.          | 39.2 est.     | 25.0 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.00746325        | 3,355 est.              |
| Claude Code | Sonnet 5.5    | medium | 14.96            | 33.0 est.          | 49.0 est.     | 32.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0111784         | 2,891 est.              |
| Claude Code | Sonnet 5.5    | high   | 22.95            | 44.3 est.          | 57.0 est.     | 41.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0235106         | 1,761 est.              |
| Claude Code | Sonnet 5.5    | xhigh  | 36.5             | 58.6 est.          | 69.6 est.     | 54.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0586832         | 936 est.                |
| Claude Code | Sonnet 5.5    | max    | 42.24            | 63.94              | 74.19         | 60.12     | none                                                      | $0.145414          | 413                     |
| Claude Code | Haiku 5.5     | low    | 10.59            | 21.8 est.          | 40.2 est.     | 24.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.00197456        | 12,259 est.             |
| Claude Code | Haiku 5.5     | medium | 14.05            | 25.9 est.          | 45.4 est.     | 28.5 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.00495257        | 5,746 est.              |
| Claude Code | Haiku 5.5     | high   | 19.27            | 31.3 est.          | 52.1 est.     | 34.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.00895561        | 3,821 est.              |
| Claude Code | Haiku 5.5     | xhigh  | 22.92            | 34.8 est.          | 56.1 est.     | 37.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0142277         | 2,667 est.              |
| Claude Code | Haiku 5.5     | max    | 28.93            | 40                 | 62.1          | 43.68     | none                                                      | $0.0243587         | 1,793                   |
| Codex       | GPT-6.3 Astra | low    | 18.29            | 45.3 est.          | 38.9 est.     | 34.1 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.00778082        | 4,388 est.              |
| Codex       | GPT-6.3 Astra | medium | 35.3             | 65.1 est.          | 55.4 est.     | 51.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0229892         | 2,258 est.              |
| Codex       | GPT-6.3 Astra | high   | 39.34            | 69.2 est.          | 58.9 est.     | 55.8 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.045675          | 1,222 est.              |
| Codex       | GPT-6.3 Astra | xhigh  | 43.9             | 67.7 est.          | 62.1 est.     | 57.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (calibrated) | $0.0644184         | 899 est.                |
| Codex       | GPT-6.3 Astra | max    | 44.12            | 68.18              | 65.3 est.     | 59.2 est. | SWE-Atlas-QnA (calibrated)                                | $0.166128          | 356 est.                |
| Codex       | GPT-6.2 Astra | low    | 38.07            | 42.9 est.          | 44.6 est.     | 41.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0373842         | 1,120 est.              |
| Codex       | GPT-6.2 Astra | medium | 42.2             | 52.3 est.          | 66.1 est.     | 53.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0913955         | 586 est.                |
| Codex       | GPT-6.2 Astra | high   | 43.56            | 58.7 est.          | 67.1 est.     | 56.4 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.117169          | 482 est.                |
| Codex       | GPT-6.2 Astra | xhigh  | 44.12            | 60.6 est.          | 66.1 est.     | 56.9 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.142435          | 400 est.                |
| Codex       | GPT-6.2 Astra | max    | 44.19            | 62.12              | 67.74         | 58.02     | none                                                      | $0.22587           | 257                     |
| Codex       | GPT-6.2 Sol   | low    | 33.14            | 43.3 est.          | 56.3 est.     | 44.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.00982668        | 4,504 est.              |
| Codex       | GPT-6.2 Sol   | medium | 38.29            | 52.4 est.          | 66.6 est.     | 52.4 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0211445         | 2,480 est.              |
| Codex       | GPT-6.2 Sol   | high   | 39.72            | 56.7 est.          | 67.0 est.     | 54.5 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0289432         | 1,882 est.              |
| Codex       | GPT-6.2 Sol   | xhigh  | 39.78            | 61.0 est.          | 68.0 est.     | 56.3 est. | Terminal-Bench 4.1 (AA ratio), SWE-Atlas-QnA (AA ratio)   | $0.0327062         | 1,721 est.              |
| Codex       | GPT-6.2 Sol   | max    | 43.76            | 61.52              | 61.29         | 55.52     | none                                                      | $0.0509864         | 1,089                   |
| Codex       | GPT-6.1 Sol   | low    | 25.74            | 47.0 est.          | 58.9 est.     | 43.9 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | -                  | -                       |
| Codex       | GPT-6.1 Sol   | medium | 30.27            | 51.8 est.          | 63.1 est.     | 48.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | -                  | -                       |
| Codex       | GPT-6.1 Sol   | high   | 35.09            | 56.6 est.          | 67.3 est.     | 53.0 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | -                  | -                       |
| Codex       | GPT-6.1 Sol   | xhigh  | 33.03            | 54.6 est.          | 65.6 est.     | 51.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | -                  | -                       |
| Codex       | GPT-6.1 Sol   | max    | 39.65            | 60.91              | 70.97         | 57.18     | none                                                      | -                  | -                       |
| Codex       | GPT-6 Luna    | low    | 4.05             | 5.4 est.           | 24.1 est.     | 11.2 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.000357324       | 31,232 est.             |
| Codex       | GPT-6 Luna    | medium | 16.12            | 12.3 est.          | 43.8 est.     | 24.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.00387097        | 6,218 est.              |
| Codex       | GPT-6 Luna    | high   | 16.5             | 12.5 est.          | 44.2 est.     | 24.4 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0078298         | 3,117 est.              |
| Codex       | GPT-6 Luna    | xhigh  | 18.44            | 13.4 est.          | 46.4 est.     | 26.1 est. | Terminal-Bench 4.1 (curve), SWE-Atlas-QnA (curve)         | $0.0118287         | 2,204 est.              |
| Codex       | GPT-6 Luna    | max    | 22.74            | 15.15              | 50.81         | 29.57     | none                                                      | $0.0202531         | 1,460                   |

<!-- generated:effort-index end -->

#### What the estimates rest on

The curve says how a component falls when FrontierCode falls:

`ln(component(effort) / component(max)) = k * ln(FrontierCode(effort) / FrontierCode(max))`

`k` is fitted for each component by least squares, over the variants AA ran at both efforts. The error below says how far the curve lands from the index AA measured, on AA's scale, since no publisher has scores below max. The calibration adds an error of its own, which you can see in the spread of its ratios.

A model counts for the calibration only if AA's index for it at max is at least 40. That leaves out GPT-6 Luna and Haiku 5.5, which Scale scores 1.83 times higher than AA on SWE-Atlas-QnA.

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
| Claude Code | Terminal-Bench 4.1                      | 1.02       | Fable 5.2 1.04, Opus 5.6 1.02, Sonnet 5.6 1.03, Opus 5.5 1.02, Sonnet 5.5 0.97                 |
| Claude Code | SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane) | 1.24       | Fable 5.2 1.39, Opus 5.5 1.18, Sonnet 5.5 1.15                                                 |
| Codex       | Terminal-Bench 4.1                      | 1.05       | GPT-6.3 Astra 1.03, GPT-6.2 Astra 0.98, GPT-6.2 Sol 1.06, GPT-6.1 Sol 1.13, GPT-6.1 Terra 1.06 |
| Codex       | SWE-Atlas-QnA (SWE Atlas v1.1 QnA lane) | 1.18       | GPT-6.2 Astra 1.23, GPT-6.2 Sol 1.33, GPT-6.1 Sol 1.18, GPT-6.1 Terra 1.00                     |

<!-- generated:estimates end -->

Output tokens per task, which Cognition also publishes, were tried as a second predictor on 2026-12-22. They did not help: the mean error went from 2.54 to 2.60 points with all three components on the curve, and from 2.04 to 2.08 with FrontierCode measured.

### Reference: the MyPriors composite

MyPriors also gives each model one general score. It measures neither coding agents nor cost, so it never places a provider. Read on 2026-12-07: Opus 58.9, GPT-6.2 Sol 57.2, Sonnet 54.7, GPT-6.1 Terra 51.3, MiniMax M4 46.7, Kimi K3.1 46.5, GLM-5.4 41.7, Haiku 36.5, GPT-6 Luna 27.8 and GLM-5.3-Flash 27.6.

### E5 to E11: quality boards

These are the rows of the models HolyAgent routes to, and of others the text above mentions. The boards also have models above them that HolyAgent does not route to.

- MiniMax and GLM-5.3-Flash have no effort on the boards, so theirs says `default`.
- MiniMax M4 is on every board but E6.
- E8 publishes a plus or minus, shown here as an interval.

<!-- generated:boards start -->

#### E5: arena.ai WebDev

https://arena.ai/leaderboard/code/webdev, dated 2026-12-28, read 2026-12-29.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| GPT-6.3 Astra      | max     | 1936  | 1918 to 1954 |
| Claude Opus 5.6    | high    | 1861  | 1844 to 1879 |
| Kimi K3.2 Flash    | max     | 1773  | 1760 to 1787 |
| Claude Sonnet 5.5  | xhigh   | 1770  | 1762 to 1778 |
| GPT-6.1 Sol        | max     | 1750  | 1742 to 1758 |
| MiniMax-M4         | default | 1735  | 1723 to 1746 |
| Claude Sonnet 5.5  | high    | 1710  | 1703 to 1717 |
| GLM-5.4            | max     | 1694  | 1684 to 1704 |
| GPT-6.1 Terra      | max     | 1694  | 1686 to 1702 |
| Kimi K3.1 Pro      | max     | 1683  | 1675 to 1690 |
| GLM-5.3-Flash      | default | 1612  | 1607 to 1618 |
| Claude Haiku 5.5   | high    | 1593  | 1587 to 1600 |
| MiniMax-M3.1-Flash | default | 1582  | 1574 to 1589 |
| GPT-6 Luna         | max     | 1581  | 1576 to 1586 |

#### E6: arena.ai WebDev 3D

https://arena.ai/leaderboard/code/webdev/3d, dated 2026-12-04, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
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

https://arena.ai/leaderboard/agent/task-feedback, dated 2026-12-28, read 2026-12-29.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| GPT-6.3 Astra      | max     | 1503  | 1461 to 1545 |
| Claude Opus 5.6    | high    | 1469  | 1441 to 1497 |
| Claude Sonnet 5.6  | max     | 1395  | 1357 to 1433 |
| GPT-6.3 Astra      | medium  | 1365  | 1326 to 1405 |
| Claude Sonnet 5.5  | max     | 1350  | 1278 to 1421 |
| GPT-6.1 Sol        | max     | 1277  | 1253 to 1301 |
| Kimi K3.2 Flash    | max     | 1273  | 1228 to 1317 |
| MiniMax-M4         | default | 1264  | 1236 to 1292 |
| GPT-6.1 Terra      | max     | 1257  | 1239 to 1274 |
| Claude Sonnet 5.5  | high    | 1225  | 1176 to 1273 |
| GPT-6.1 Sol        | medium  | 1208  | 1189 to 1228 |
| Kimi K3.1 Pro      | max     | 1169  | 1150 to 1187 |
| GLM-5.4            | max     | 1151  | 1121 to 1182 |
| GPT-6.1 Terra      | medium  | 1143  | 1133 to 1153 |
| Claude Haiku 5.5   | high    | 1090  | 1070 to 1110 |
| GPT-6 Luna         | max     | 1084  | 1077 to 1091 |
| GLM-5.3-Flash      | default | 1077  | 1060 to 1093 |
| MiniMax-M3.1-Flash | default | 1048  | 1023 to 1073 |
| GPT-6 Luna         | medium  | 1024  | 1018 to 1030 |
| GPT-6 Luna         | low     | 973   | 965 to 981   |

#### E8: arena.ai Agent Steering Index

https://arena.ai/leaderboard/agent/steerability, dated 2026-12-03, read 2026-12-07.

| Model              | Effort  | Score | Interval     |
| ------------------ | ------- | ----- | ------------ |
| Claude Sonnet 5.5  | max     | 1229  | 1203 to 1255 |
| GPT-6.1 Terra      | max     | 1219  | 1207 to 1231 |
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

https://arena.ai/leaderboard/chat/vision, dated 2026-12-28, read 2026-12-29.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| GPT-6.3 Astra     | max     | 1361  | 1341 to 1381 |
| GPT-6.1 Sol       | max     | 1290  | 1281 to 1298 |
| GLM-5.3-Flash     | default | 1275  | 1271 to 1280 |
| GLM-5.4           | max     | 1275  | 1264 to 1286 |
| GPT-6.1 Terra     | max     | 1273  | 1263 to 1282 |
| Claude Sonnet 5.5 | xhigh   | 1264  | 1256 to 1272 |
| Kimi K3.2 Flash   | max     | 1258  | 1243 to 1273 |
| MiniMax-M4        | default | 1253  | 1239 to 1267 |
| GPT-6 Luna        | max     | 1238  | 1231 to 1245 |

#### E10: arena.ai Text, Creative Writing (style control)

https://arena.ai/leaderboard/chat/text/creative-writing, dated 2026-12-28, read 2026-12-29.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| GPT-6.3 Astra     | max     | 1547  | 1527 to 1567 |
| Claude Opus 5.6   | medium  | 1505  | 1487 to 1524 |
| Claude Sonnet 5.6 | medium  | 1499  | 1482 to 1517 |
| Claude Sonnet 5.5 | xhigh   | 1462  | 1453 to 1471 |
| Kimi K3.1 Pro     | max     | 1453  | 1442 to 1464 |
| GPT-6.1 Terra     | max     | 1453  | 1441 to 1464 |
| GPT-6.1 Sol       | max     | 1448  | 1438 to 1459 |
| GLM-5.3-Flash     | default | 1436  | 1430 to 1442 |
| Kimi K3.2 Flash   | max     | 1426  | 1401 to 1452 |
| MiniMax-M4        | default | 1419  | 1403 to 1436 |
| GPT-6 Luna        | max     | 1406  | 1400 to 1411 |
| Claude Haiku 5.5  | high    | 1364  | 1356 to 1373 |

#### E11: arena.ai Text, Coding (style control)

https://arena.ai/leaderboard/chat/text/coding, dated 2026-12-28, read 2026-12-29.

| Model             | Effort  | Score | Interval     |
| ----------------- | ------- | ----- | ------------ |
| GPT-6.3 Astra     | max     | 1584  | 1562 to 1606 |
| GPT-6.1 Sol       | max     | 1546  | 1536 to 1556 |
| Kimi K3.1 Pro     | max     | 1542  | 1531 to 1553 |
| GPT-6.1 Terra     | max     | 1537  | 1525 to 1549 |
| Claude Opus 5.6   | medium  | 1535  | 1512 to 1557 |
| Claude Sonnet 5.6 | medium  | 1533  | 1511 to 1555 |
| GLM-5.3-Flash     | default | 1528  | 1522 to 1534 |
| Claude Sonnet 5.5 | xhigh   | 1516  | 1507 to 1525 |
| MiniMax-M4        | default | 1511  | 1492 to 1531 |
| Kimi K3.2 Flash   | max     | 1507  | 1478 to 1535 |
| GPT-6 Luna        | max     | 1501  | 1495 to 1506 |
| Claude Haiku 5.5  | high    | 1488  | 1480 to 1497 |

<!-- generated:boards end -->

## AA's method

The index follows the public method of Artificial Analysis, read on 2026-12-10 and again on 2026-12-14, 2026-12-22 and 2026-12-29 with no change of version, components or weights.

**index = (FrontierCode score + Terminal-Bench accuracy + SWE-Atlas-QnA score) / 3**, each in percent, with nothing rescaled. The FrontierCode value is the Score and not the pass rate: "an attempt that fails a blocking check scores zero, and one that passes them all scores between 70% and 100%".

**All three come from the same harness, model and effort.** The data here follows that, and never mixes harnesses. What differs is who ran them: here the numbers are the publishers', from other runs, judges and numbers of attempts than AA's. So this is AA's formula on the publishers' data, not a copy of AA's results. The cost differs too, because AA's is API cost "rather than consumer plans".

The rest of this section quotes the pages word for word. M1 is https://artificialanalysis.ai/methodology, M2 is https://artificialanalysis.ai/methodology/coding-agents-benchmarking, which it links to, and M3 is the FAQ of https://artificialanalysis.ai/agents/coding-agents.

**The version** (M2, "Version History"):

> Version 2.1
>
> November 2026 - current
>
> Upgraded Terminal-Bench 4.0 to Terminal-Bench 4.1: the same 66 tasks, scored with updated verifiers that improve reliability and resistance to reward hacking
> Replaced FrontierCode v1.1 with FrontierCode-AA 2.0, our implementation of Cognition's FrontierCode 2.0: 132 tasks, with Cognition's integrity scanner and LLM judge to detect reward hacking
> Aligned cost with our Intelligence Index evaluations: we combine provider-reported token counts with live measurements of each model's typical cache hit rate

**The index** (M2, "Artificial Analysis Coding Agent Index"):

> Artificial Analysis Coding Agent Index v2.1 is the equal-weight average of FrontierCode-AA 2.0, Terminal-Bench 4.1 and SWE-Atlas-QnA-AA.

**Its components** (M2, "Index Components"):

> | Evaluation          | Field                | Tasks | Attempts per task | Response Type                   | Scoring                                               |
> | ------------------- | -------------------- | ----- | ----------------- | ------------------------------- | ----------------------------------------------------- |
> | FrontierCode-AA 2.0 | Software Engineering | 132   | 3                 | Code patch / repository changes | 0 if a blocking check fails, otherwise 70–100%        |
> | Terminal-Bench 4.1  | Agentic Terminal Use | 66    | 3                 | Terminal-based task execution   | Test suite pass/fail, pass@1                          |
> | SWE-Atlas-QnA-AA    | Repository Q&A       | 124   | 3                 | Open Answer                     | Scale AI Task Resolve Rate (binary pass/fail), pass@1 |

**Its weights** (M3, "How is the overall index weighted?"):

> The index is computed from FrontierCode-AA 2.0, Terminal-Bench 4.1, and SWE-Atlas-QnA-AA. For the current Artificial Analysis Coding Agent Index, the public methodology is a simple average across those benchmark scores.

The data inside the page agrees. Every variant has `"weight":0.333333333333333` on each component, and its `indexScore` is the mean of the three (checked for all 109 variants on 2026-12-22, for example Claude Sonnet 5.5 at max: (39.09 + 65.66 + 64.25) / 3 = 56.33).

**What it adds up** (M2, "What The Index Aggregates" and "Per-Evaluation Scores"):

> For each agent variant we compute a score per benchmark, then average the three into the index. The score is pass@1 for Terminal-Bench 4.1 and SWE-Atlas-QnA-AA, and the mean score for FrontierCode-AA 2.0.

> We average three attempt scores per task, then average across tasks so each task has equal weight.
>
> Attempts that error, exceed the task time limit or are blocked by a safety refusal score zero on every benchmark.

**Its own version of the benchmarks** (M2):

> FrontierCode-AA 2.0 uses the same 132 tasks, tests, rubrics and integrity checks as Cognition's FrontierCode 2.0. We use GPT-6 Luna (medium) as the LLM judge for the rubric and run three attempts per task. The tasks are not publicly released.

> SWE-Atlas-QnA-AA is Scale AI's SWE-Atlas-QnA with our adjustments to its grading: the same 124 tasks and 1,306 rubric criteria, 127 of them reworded for more consistent verdicts, GPT-6 Luna (xhigh) as the judge and five votes per criterion. We publish the dataset and judge configuration on Hugging Face.

On Terminal-Bench 4.1: "We score each attempt's saved output with the 4.1 verifiers, and an attempt keeps its 4.0 score when the 4.1 verifiers cannot grade it, or when its score change comes from variation between verifier runs." On reward hacking: "Terminal-Bench scores these attempts zero under its leaderboard integrity update, and we apply the same rule."

**One row for each harness and effort** (M2, "Agent Settings", and M3, "How realistic are these tasks, and what setup was used for each agent?"):

> Each public row is an agent variant, not a model. We report settings that change behavior, including reasoning settings, as separate rows.
>
> Benchmarking methodology may evolve as new evaluations and agent variants are added, but public comparisons are intended to reflect like-for-like agent variants within the published benchmark suite.

> Results on this page reflect specific evaluated agent variants, not just generic product names: model choice, settings, and execution configuration can materially change outcomes, which is why a single agent family may appear in multiple variants in the results.

## Differences from AA's published rows

Every index here is higher than AA's, by 3.7 to 14.1 points. This table shows each component at max, as the publisher gives it and as AA does (read from AA's page on 2026-12-10):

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

The sources say how their runs differ. They do not say how much each difference counts, so that part is our reading.

- **SWE-Atlas-QnA explains most of it** (+9.9 to +28.2). Both grade the same 124 tasks. AA uses GPT-6 Luna (xhigh) as the judge, five votes for each criterion and 127 reworded criteria. Scale uses GPT-6.1 Sol (high), a majority of 3 votes, refined criteria and less network access, and says "v1.1 scores aren't directly comparable to v1.0" (https://github.com/scaleapi/SWE-Atlas, README). Its runs are its own: claude-code 2.1.293 and codex 0.142.1 at max, with web tools off and 3 attempts a task. Scale is higher for every model, most of all for Haiku 5.5 and Fable 5.2.
- **FrontierCode** (-2.8 to +5.9) has the same tasks and rubrics on both sides, in different runs. AA judges with GPT-6 Luna (medium), three attempts a task.
- **Terminal-Bench 4.1** (-1.7 to +8.2) is run by AA itself, with three attempts a task. A leaderboard row is the run of whoever submitted it: 330 trials, five a task. Five of the eight gaps are within the leaderboard's own 95% interval (±2.3 to ±3.6 points). Haiku 5.5 (+8.18 against ±3.61), GPT-6.1 Sol (+6.87 against ±2.97) and GPT-6.2 Sol (+3.44 against ±2.75) are not.

Where both have FrontierCode at every effort (Fable 5.2, GPT-6.2 Astra and GPT-6.2 Sol), they agree within about 5 points. The exception is GPT-6.2 Astra at low (38.07 against 26.51).

## Missing from the primary sources

These are the scores and costs no publisher had on 2026-12-29. The CSV files say `missing`, and [E13](#e13-the-index-at-every-effort-estimates-marked) estimates what it can.

- **Terminal-Bench 4.1:** every effort below max, for every model (GLM-5.3-Flash also has `none`), and all of Kimi K3.2 Flash. The 4.0 board does not have more efforts either.
- **SWE-Atlas-QnA:** every effort below max, and all of Opus 5.6, Sonnet 5.6, GPT-6.3 Astra and Kimi K3.2 Flash. The older [v1.0 board](https://labs.scale.com/leaderboard/sweatlas-qna) has none of these models and is not comparable.
- **FrontierCode 2.0:** GPT-6.1 Terra, MiniMax M4 and Kimi K3.2 Flash at any effort. GLM 5.3, GLM 5.3 Flash and Kimi K3.1 Pro at medium and xhigh.
- **An index for MiniMax M4 and Kimi K3.2 Flash**, which are on none of the three.
- **An index for GLM-5.3, GLM-5.3-Flash and Kimi K3.1 Pro.** Each score exists, but on a different harness: FrontierCode on Devin CLI, Terminal-Bench on Claude Code, SWE-Atlas-QnA on mini-swe-agent or Kimi Code CLI.
- **A cost** for GPT-6.1 Sol (it had one until 2026-12-14), Kimi K3.1 Pro (the page `kimi-k3.1` covers no Pro) and GLM-5.3 (it showed $0.0397 at max on 2026-12-10, since withdrawn). MiniMax M4 has one at low and max only, and GLM-5.3-Flash at max only.

## Not readable or missing

What could not be read elsewhere:

- **arena.ai.** WebDev 3D (E6) and the Agent Steering Index (E8) are not in its dataset, so GPT-6.3 Astra, Kimi K3.2 Flash and the 5.6 Claude models have no row there. MiniMax M4 is missing from E6, MiniMax M3.1 Flash from E9 to E11, GLM-5.4 from E10 and E11, and Kimi K3.1 Pro from E9.
- **AA** has no entry for MiniMax M4, M3.1 Flash, GLM-5.4 or Kimi K3.2 Flash.
- **MyPriors.** No page was read for M3.1 Flash or GLM-5.4. The one figure for GLM-5.4 on 2026-12-07 (2.1) was API pricing, so it is not used.
- **whichai.dev.** The only page read is an undated ranking of taste, of models HolyAgent does not route to.
- **Pi's catalog.** `MiniMax-M4` and OpenCode Go's `minimax-m4` are missing from the 1.5.0 and 1.8.0 catalogs. Their ids come from the documentation of MiniMax and OpenCode ([providers](../guide/pi-providers.md#minimax)), and a launch moves to the next provider until the catalog has them.
