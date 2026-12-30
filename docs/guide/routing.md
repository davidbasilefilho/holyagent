# Which model does the work

HolyAgent matches every specialist task to a model and reasoning effort that fits its risk and complexity. Recommendations are starting points—the root can step up or down whenever a task calls for it. All underlying benchmark data lives in [Routing evidence](../reference/routing-evidence.md).

## Tiers and kinds

Every integration (Claude Code, Pi, Codex, and `agy`) shares ten base specialist agents built from four **kinds** (which tools they get) and up to three **tiers** (how hard they think).

| Kind        | What tools it has                                                    |
| ----------- | -------------------------------------------------------------------- |
| `reader`    | Read files, search, run shell commands, and look up docs; no editing |
| `writer`    | Same local tools plus editing its assigned files                     |
| `visual`    | Writer tools plus browser, desktop, and device simulator tools       |
| `inspector` | Read files plus browser, desktop, and device tools; no edit or shell |

| Tier      | Claude Code default | Best suited for                                                                           |
| --------- | ------------------- | ----------------------------------------------------------------------------------------- |
| `light`   | Sonnet at `low`     | Bounded, easy-to-verify work: lookups, mechanical edits, builds, and captures             |
| `default` | Opus at `low`       | Ordinary work needing judgment: implementation, debugging, reviews, research, visual work |
| `heavy`   | Opus at `medium`    | High-stakes or subtle work: cross-cutting bugs, security reviews, hard trade-offs         |

`visual` and `inspector` have no `light` tier. Agent names are `holyagent:<tier>-<kind>` on Claude Code, `<tier>-<kind>` on Pi, and `holyagent-<tier>-<kind>` on Codex and `agy`; the Assignment brief tells the specialist its specific role. Visual reviews (`Reviewer.visual`) always run as an `inspector` so the reviewer cannot edit the files it is judging. A new `Worker.implementation` draft dispatched without `--decides` moves to `Worker.mechanical` (`light`) and prints why; pass `--decides "<what to judge>"` to keep `default` and append that text to the brief's objective.

A dispatch also says how long the work should take: the number given with `--minutes <n>`, or one from past work. That is the middle time of the last 20 finished Assignments of the same role task plus a quarter, once at least 5 have finished; before that there is no aim. The `aim` line of the answer says where the number came from. The brief then carries that aim and the time it is read, and `assignment close` prints how long the work took beside it. The aim stops nothing: a specialist that needs longer reports what is done and what is left instead of rushing.

### How tiers map on Pi, Codex, and `agy`

- **Pi:** the Assignment's role selects the model and thinking level from [`pi.routes`](settings.md#provider-and-models) or the [provider's default table](pi-providers.md#routing). Escalating to `heavy` steps thinking up one level.
- **Codex:** each `agents/holyagent-<agent>.toml` file fixes its model and effort (GPT-6.3 Astra, at `medium` for `light` and at `xhigh` for every other agent). Because Codex cannot strip edit tools from subagents, readers and inspectors are read-only by instruction, and inspectors keep a shell.
- **`agy`:** `light` and `default` run Gemini Helium (`model: pro`), while `heavy` inherits your main conversation's model (`model: inherit`, typically Gemini Neon or Carbon; [details](../../pkg/integrations/agy/README.md#models)). Inspectors keep a shell so they can read their brief.

### Stepping up to `heavy`

Only security reviews (`Reviewer.security`) start at `heavy` by default. If the root wants to escalate another Assignment above its recommended tier, it records why first with `holyagent-cli assignment raise <id> --reason "<why>"`. Launching without recording a reason still works, but adds a reminder; both the recommended tier and launched tier are saved on the Assignment ([Who did the work](state.md#who-did-the-work)).

## Changing models and profiles

- **Heavy work on Claude:** `claude.heavyEffort` sets the effort that dispatch gives a `heavy` specialist (`medium` by default). In T3 Code the thread is opened with it; in Claude Code itself dispatch prints it, and an agent launched without an effort keeps the one of its file.
- **Root model:** in Claude Code, use `/model` for one session or set [`ANTHROPIC_DEFAULT_OPUS_MODEL`](usage.md#run-the-root-on-sonnet) in your settings. On Pi and T3 Code, setup fills the startup model once from `pi.routes.root` when unset, and keeps whatever you pick afterward.
- **Per-role Pi override:** set `pi.routes.<row>.{provider,model,thinking}` in `~/.holyagent/config.json` or `.holyagent/config.json`.
- **Routing profiles (`normal` and `fast`):** tune model choice for roughly ~$100/month vs. ~$20/month subscription budgets (they are routing preferences, not hard spending caps). Set `HOLYAGENT_ROUTING_PROFILE=normal` or `fast`, or set `pi.profile` on Pi (the environment variable takes precedence). `fast` leaves the root unchanged and moves heavy specialists to faster models or lower thinking.

## The council

When the [council](council.md) is enabled, each member runs its own integration's configured model for the matching role (`delegate` uses the Assignment's role, `review` uses the matching reviewer role, and `opine` uses the root—with Claude root at Opus `medium` and Codex using its `normal` profile routes). `plan` and `assignment dispatch` list active members under `council` and unavailable ones under `councilSkipped`.

## For maintainers: evidence standards

When updating HolyAgent's built-in routing tables, keep quality and subscription cost separate:

- **Quality:** follow the [Artificial Analysis Coding Agent Index v2.1](https://artificialanalysis.ai/methodology/coding-agents-benchmarking) formula on primary publisher sources (the plain mean of FrontierCode 2.0, Terminal-Bench 4.1, and SWE-Atlas-QnA at `max` effort). Below `max`, only FrontierCode 2.0 is published—always label it `"1 of 3 components"`, and always mark estimated indices as estimates ([Routing evidence](../reference/routing-evidence.md), [Refreshing the routing data](../maintain/routing-data-refresh.md)).
- **Subscription cost:** use [MyPriors cost per task](https://www.mypriors.com/benchmarks/methodology#cost-per-task) for the matching plan tier, never raw API prices or runtime. Never invent scores for unmeasured models or efforts.
