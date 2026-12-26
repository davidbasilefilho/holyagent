# Which model does the work

HolyAgent gives each piece of work a model and an effort that fit it: a cheap, quick one for a lookup, a strong one for a security review. This page explains how it picks, how you can change the pick, and what the numbers behind it mean.

You do not have to configure anything. The recommendation is a starting point, and the root can go lighter or heavier when the work calls for it. What backs each choice is in [Routing evidence](../reference/routing-evidence.md).

## Tiers and kinds

A specialist is a **kind** of agent at a **tier**. The kind says what it may do, and the tier says how hard it thinks. Claude Code, Pi, Codex and the Antigravity CLI (`agy`) have the same ones.

| Kind        | What it may do                                                               |
| ----------- | ---------------------------------------------------------------------------- |
| `reader`    | Read, search, run commands and use the web. It cannot edit files             |
| `writer`    | The same local work, and edit the files it was given                         |
| `visual`    | What a writer does, and drive a browser or the screen                        |
| `inspector` | Drive a browser or the screen and read files, with no edit tool and no shell |

| Tier      | On Claude Code | Good for                                                                                                                                              |
| --------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `light`   | Sonnet at low  | Bounded work that is easy to check: a lookup, an edit at listed places, a build, a capture                                                            |
| `default` | Opus at low    | Ordinary work that needs judgment: implementation, debugging, a review, research, visual work                                                         |
| `heavy`   | Opus at medium | Work that repays more thought: a design with trade-offs, a subtle bug across parts, a review where a miss is costly, an open-ended performance target |

That makes ten agents. The name to launch is `holyagent:default-writer` on Claude Code, `default-writer` on Pi and `holyagent-default-writer` on Codex and `agy`. The brief says which role the agent takes. `visual` and `inspector` have no light tier. [The evidence](../reference/routing-evidence.md#claude-code) says how far the numbers support these choices.

A reviewer of interfaces is always an inspector, so it cannot change what it judges. Launching Reviewer.visual as any other kind is refused.

### Which model a tier runs on Pi, Codex and agy

- **On Pi, the role decides.** The root passes a model and a thinking level with each launch, and `assignment dispatch` prints the ones of the Assignment's role: your [`pi.routes`](../pi/configuration.md#keys-and-defaults) entry, or else the [default of the provider](../pi/providers.md#routing). The tier picks the agent. To go heavier, the root launches the `heavy` agent on the same model, one thinking level up.
- **On Codex, the agent decides.** Its file in the Codex home fixes the model and the effort, so dispatch prints neither. The light agents run GPT-6.2 Sol at `medium`, the visual ones and inspectors Sol at `xhigh`, and the others GPT-6.3 Astra at `xhigh`. `default` and `heavy` are the same there for now ([why](../reference/routing-evidence.md#native-codex)).
- **On `agy`, the agent decides too.** The `heavy` agents run on the model you picked for the conversation, and the others on Gemini Helium ([how](../../packages/integrations/agy/README.md#models)). `light` and `default` are the same there.

None of them needs a second provider or subscription. Two differences are worth knowing. Codex cannot take the edit tools away from an agent, so a reader and an inspector there are only told not to edit. And on Codex and `agy` an inspector has a shell.

### How the root chooses

It starts from the agent, model and effort that `assignment dispatch` prints. It goes up a tier when the work is open-ended, when a miss would be costly, or when an attempt fell short. Only Reviewer.security starts at `heavy`, because a miss there costs the most. To think harder than `default`, the root launches `heavy`, and does not raise the effort of a `default` agent.

Going above the suggested tier should come with a reason, which `assignment raise <id> --reason <text>` records before the launch. If it is missing, a line in the root's context says so. Nothing is refused. The Assignment keeps both the suggested and the launched tier ([who did the work](state.md#who-did-the-work)).

The root delegates a piece when it is long enough or separate enough to be worth another agent, and does the rest itself.

### If a script names an old agent

HolyAgent used to ship an agent per role, such as `worker-implementation`. Old records with those names still work, and dispatch prints the agent to use now. A workflow script or a direct call that names one is refused; change the name to the one dispatch prints. What else changes depends on the host:

- **Claude Code** answers with its own unknown-agent error.
- **Pi** says which agent replaced it. Your `pi.routes` entries need no change, because they are named after roles. An agent file of your own that replaces one of HolyAgent's, such as `.pi/agents/worker-implementation.md`, no longer does: rename it to `default-writer.md`, and it then serves every role that agent takes.
- **Codex** keeps the old profiles until you run `holyagent setup codex` again, and dispatch reminds you to. Setup then writes the new ones and removes each old one that is as it wrote it. It keeps one you edited, and tells you which profile to move your changes to.
- **Antigravity (`agy`)** keeps the old agents until you run `holyagent setup agy` again and start a new conversation. Dispatch prints the old name and reminds you to. The old heavy copies, such as `holyagent-worker-debugging-heavy`, are recorded as the heavy agent of their kind.

## Change the model

**The root's model.** Setup does not change it. On Claude Code, use `/model`, or start with `claude --agent holyagent:holyagent --model sonnet` (or `--model opus`). On Pi and T3 Code, setup fills in the starting model from `pi.routes.root` only while you have not chosen one, and only for new sessions. Later choices are yours. You can also name a model at launch, for example `pi --model openai-codex/gpt-6.2-sol:high`.

**A role's model on Pi.** Set the provider, model and thinking of that role in [`pi.routes`](../pi/configuration.md#keys-and-defaults). It beats everything on this page, as long as the provider stays enabled and the model is available.

**A cheaper profile.** `normal` and `fast` aim at subscriptions of $100 and $20 a month per provider. They are targets for choosing models, not a spending limit, a speed promise or a statement about your account. Turn one on with `HOLYAGENT_ROUTING_PROFILE=normal` or `fast`. On Pi you can also set `pi.profile`, and the environment variable wins. Without a profile, launches stay as they were. `fast` never changes the root; it moves specialists to cheaper models.

## The council

With the [council](settings.md#council-keys) on, the root can also ask the models of other tools you subscribe to. It is separate from everything above, and off until you turn it on.

A member's model is never chosen by the council. It is the one that member's own integration has configured for the equivalent work:

| The member's role | Uses the model configured for                                                                                                                        |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delegate`        | The Assignment's own role, such as `Worker.implementation`                                                                                           |
| `review`          | The matching reviewer: the Assignment's own role when it is a review, `Reviewer.visual` for `Worker.visual`, and `Reviewer.code` for everything else |
| `opine`           | The root                                                                                                                                             |

Claude Code answers from its tiers, with Opus at `medium` for the root. Pi answers from `pi.routes`, its enabled providers and `pi.profile`. Codex answers from the row of the role in its route table (`packages/core/src/pi/codex/routes.ts`), always in the `normal` profile. A role with no route gets that integration's default.

While the council is on, `plan` and `assignment dispatch` print the members that take part as `council`, and the ones left out, with the reason, as `councilSkipped` ([the CLI](agent-cli-output.md#the-council)). [The council page](council.md) explains how a member runs.

## Mixed Pi routing

When `pi.providers` lists two or more providers, HolyAgent picks one for each role and ignores the older `pi.provider`.

**The root** uses the first enabled provider in this order: Codex's `gpt-6.3-astra`, MiniMax M4, GLM-5.4, Kimi K3.1 Pro, OpenCode Go.

**Each specialist** uses the first provider in the order for its kind of work: visual, light, writing or engineering ([the orders and why](../reference/routing-evidence.md#per-domain-provider-orders)). A reviewer takes the next provider when the first one runs the writer it judges. Dispatch says the choice was not scored, and names the kind of work.

Enabling a provider adds no credentials or tool permissions, and nothing here adds a provider, a subscription or a request.

### When a provider runs out

Dispatch also returns the other usable routes as `fallbacks`, and the ones it passed over as `skipped`, each with its reason. A provider whose model is not in Pi's catalog is skipped. One that answered with an error is put last for a while:

| Answer | Cooldown   |
| ------ | ---------- |
| 401    | One hour   |
| 402    | 30 minutes |
| 429    | 15 minutes |

A `Retry-After` header replaces these times, up to six hours. The cooldown is kept in `local/cooldowns/<provider>.json`. A launch on a cooled provider is refused with the route to use, so moving to another provider always takes a new dispatch and never happens silently.

### Which provider goes first

Two more rules decide between providers you enabled:

- **Work stays where it started.** An Assignment dispatched again keeps its provider, because the prompt cache there is warm. It moves only when that provider is ineligible, unavailable or used up. The reason is in the selection's `thread` and in `local/affinity/<assignment id>.json`.
- **The quota that resets soonest goes first**, when two providers offer the same model at the same thinking level. The reset times come from headers of earlier answers (`local/quota/<provider>.json`). Without them, the usual order holds.

If Pi's model catalog cannot be read, dispatch still gives the usual route and says the catalog was not checked. The model is then checked before the launch. MiniMax, Z.ai and OpenCode Go work alone or with the others ([providers](../pi/providers.md#mixed-providers), [their models](../pi/providers.md#minimax), [their official MCP servers](../pi/extensions.md#provider-mcp-servers)).

### Web search with Kimi

In Pi's `provider` web mode, search specialists can use Kimi's `moonshot_search` and `moonshot_fetch` when the installed extension offers them. They are off by default and need Kimi's OAuth sign-in; an API key alone is not enough. To turn them on with the pinned Kimi 0.6.14 extension, set `tools.moonshot_search.enabled` and `tools.moonshot_fetch.enabled` to `true` in `~/.pi/providers/kimi-coding/config.json` and restart Pi.

Setup never turns them on for you. Choosing Kimi Global can fill in a missing region in that file and leaves the tools alone. Doctor does not check that the search works.

A failed search does not switch to another service. `pi-web-kit` stays available when you choose it. Pi's Codex documentation does not show a native search tool, and Pi cannot tell a missing extension from a disabled tool, so HolyAgent may not be able to say which one you have.

## Rank models with your own evidence

You can give HolyAgent measurements and let it rank the models you allow. Put a `routing` object in your or the project's config, with `version: 1`, `maxAgeDays` (1 to 365), `candidates`, `benchmarks` and `evidence`. Unknown fields are refused. `packages/runtime/tests/routing-dispatch.test.ts` shows the shape with made-up data.

**A candidate** says what you can use: `role`, `harness` (`pi` or `claude`), `provider`, `model`, `effort`, `plan`, `tier`, `availability`, `capabilities`, `requiredCapabilities` and `identityStable`. Availability and each capability are `yes`, `no` or `unknown`. A candidate must declare what the role needs, such as `tools` and `vision` for screen work. On Claude Code, the model must be `sonnet`, `opus`, `haiku` or `fable`.

**A benchmark** names the shared test the rows are compared on: `role`, `harness`, `benchmark`, `benchmarkVersion`, `benchmarkHarness`, `qualityUnit` and `requiredCapabilities`. The benchmark harness does not have to be the tool you run.

**The evidence** has `version: 1`, `revision`, `retrievedAt`, `generatedAt` and `rows`. Each row repeats the fields that identify the candidate and the benchmark, and adds `region`, `monthlyUsd`, `allowance`, `utilization`, `cacheAssumptions`, `direction` (higher), `quality`, a positive `taskCostUsd`, `costKind` (subscription), `measuredAt`, `sourceUrl`, `planSourceUrl`, `planSourceDate` and `confidence`. Dates must be inside `maxAgeDays`, and sources must be HTTP(S).

The score is quality divided by the subscription cost of a task, scaled to the best one. Rows that are missing, stale, ambiguous or priced by the API are left out. Dispatch reports the score, source revision, plan, cost and coverage. When nothing can be compared, it says so and uses the usual unscored route, which does not have to be one of your candidates.

HolyAgent ships no rows of its own, because the published data lacks comparable subscription costs for several combinations.

### Rules for a ranked launch on Pi

- Without `pi.providers`, only a provider already named by `pi.provider` or a role's route can be chosen. The candidate list narrows the choice. It adds no providers, credentials or permissions.
- Before a launch, HolyAgent checks the role, the screen capability, the signed-in provider and model, the thinking level, and that the saved dispatch still matches. A stale or missing dispatch has to be done again, and an unknown model is refused with a message that says what to do.
- Planned work uses direct `agent` calls. A workflow call with a profile is refused, because Pi's workflow resolver can switch providers by fuzzy matching.

The record holds the launch that was intended, not proof of which model answered. Whether your account may use a model is not verified either.

### Ranking for mixed Pi

Mixed routing accepts a narrower kind of evidence: Pi's own scores from the [Artificial Analysis Coding Agent Index v2.1](https://artificialanalysis.ai/agents/coding-agents), from 0 to 1, for the exact model and effort. It compares the score only, never cost.

Use `costKind: "quality-only"`, `benchmark: "Artificial Analysis Coding Agent Index"`, `benchmarkVersion: "2.1"`, `benchmarkHarness: "Pi"` and `qualityUnit: "index"`. Include the role, harness, provider, model, effort, plan, tier, source, observation date and confidence, and leave out the cost fields.

The public [Pi rows](https://artificialanalysis.ai/agents/coding-agents/pi), checked on November 26, 2026, cover GPT-6 Luna at max and GLM-5.3-Flash at max. HolyAgent's Luna routes use low, medium or high, and GLM-5.3-Flash is not a supported Pi route, so neither row matches. That limits the automatic score; it is no reason to ignore results from other tools when you choose by hand.

## Evidence for routing recommendations

If you recommend a model, or change a route, use two measurements and keep them apart.

**How good it is.** Use the Coding Agent Index v2.1 [method](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) on the primary sources: the plain average of FrontierCode 2.0 (Cognition), Terminal-Bench 4.1 (the official leaderboard) and SWE-Atlas-QnA (Scale AI), in points out of 100, all from the same tool, model and effort. Artificial Analysis's own pages are not a source for the scores, and no single leaderboard stands in for the index.

Terminal-Bench 4.1 and SWE-Atlas-QnA are published only at max effort, so the index is measured only at max. FrontierCode 2.0 is measured at every level and decides the effort. It is one part of the index, so it is always labelled "1 of 3 components". An index at another effort is an estimate, always marked as one, and never replaces a measured value. The data and the method are in [Routing evidence](../reference/routing-evidence.md), and [the refresh guide](../maintain/routing-data-refresh.md) says how to update them.

**How much of a subscription it uses.** Use [MyPriors' cost per task](https://www.mypriors.com/benchmarks/methodology#cost-per-task), in estimated dollars, for the plan and tier that apply, not each model's cheapest plan. It assumes the plan is fully used. It is not an API bill, a reading of your quota or a promise about how many tasks fit. API prices, token counts, usage share and run time do not replace it.

Write down the tool, the exact model and effort, the benchmark version, the date, and the plan and region. A result from another tool is good evidence for a recommendation, but it measures that tool with that model, not Pi or a HolyAgent role. Do not give a score to a model or effort nobody measured. If you have quality and no cost, recommend by quality and say the cost is unknown. If you have neither, keep what works and say which comparison would change your mind.

HolyAgent does not contact Artificial Analysis or MyPriors while it runs.

### An example, from December 14, 2026

On Codex, GPT-6.2 Sol scores 55.52 at max (FrontierCode 2.0 43.76, Terminal-Bench 4.1 61.52, SWE-Atlas-QnA 61.29). Below max there is only FrontierCode 2.0, 1 of 3 components:

| Sol's effort | FrontierCode 2.0 | MyPriors cost per task |
| ------------ | ---------------- | ---------------------- |
| medium       | 38.29            | $0.0228317             |
| high         | 39.72            | $0.0375515             |
| xhigh        | 39.78            | $0.0448434             |

The three are within 1.5 points of each other, and medium costs about half of xhigh. So start with Sol at medium for ordinary Codex work.

GPT-6.2 Astra scores 58.02 at max, at $0.320338 per task. Consider it only when the better quality is worth that on your plan. MyPriors shows the plans for [Sol](https://www.mypriors.com/models/gpt-6.2-sol#availability) and [Astra](https://www.mypriors.com/models/gpt-6.2-astra#availability) separately.

GPT-6.3 Astra has no index, because SWE-Atlas-QnA has no row for it. The maintainer still chose it, at `xhigh`, for the root, engineering and review (FrontierCode 43.90, $0.0867637 per task). The light, visual and writing roles keep their models ([why](../reference/routing-evidence.md#gpt-63-astra)).

These costs come from MyPriors' mix of tasks, not from Pi or your account, so use them only to compare cost.

**For Pi**, use the Codex rows for Sol as a reference. There is no such reference for Kimi: K3.1 Pro has no index on any tool, because its three components come from three different ones, and MyPriors prices none of its efforts. Its [Kimi K3.1 page](https://www.mypriors.com/models/kimi-k3.1#availability) has no per-task estimate for the Kimi for Coding Global subscription that Pi uses, and an OpenCode Go promotion is not one either. If you have both providers, keep both. Try Sol at medium or high for ordinary and riskier work, and Kimi for independent implementation or review, and do not name a winner from index points alone.
