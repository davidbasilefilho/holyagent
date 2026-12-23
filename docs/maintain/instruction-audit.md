# Instruction audit for 0.4.0

This is the record of the audit of HolyAgent's instructions made for 0.4.0: what was checked, what changed because of it and what the evidence does and does not prove. Read it before you repeat a claim about how well the instructions work. For how instructions are written today, see [development.md](development.md#instruction-text).

The audit started from commit [`3eda3167`](https://github.com/davidbasilefilho/holyagent/tree/3eda31673b0e69ac62d3c938a219f2a7f3e3ff3d). It covered 92 shared Markdown sections, 121 behavior requirements and four model families. At that commit HolyAgent published 19 Claude agents, 162 Pi specialist variants, 52 skill files private to a family, and for native Codex a workflow skill and 18 role definitions.

## What changed

Three rules changed how the agents behave:

- **A missing attachment is looked for.** When a summary refers to a file that is not there, the agent looks in the earlier deliveries it is allowed to read, recovers the original and checks it at the destination.
- **One missing specialist stops one dispatch.** The rest of the work goes on, and running work can be steered without interrupting other paths.
- **A green check is not permission to merge.** A merge also needs the exact head, the required reviews and the branch protections.

None of these grants a new permission, or makes a required independent review optional.

The CLI changed too. Given a single new Assignment, it used to suggest a workflow of one entry, although the instructions said to launch it directly. It now answers `subagent`, even when workflows are available. Several independent launches, or a writer followed by its reviewer, can still use a workflow. Work that depends on other work waits, and two writers whose files overlap cannot start together.

## What was tested

**Recovering a file.** Two workers, one with the old instructions and one with the revised GPT-6.2 text, each had to recover a report from an earlier delivery. Both found the original and checked that the copy had the same bytes. Both also rejected an older, wrong report, left unrelated progress alone, and neither asked nor made the report up again. That is two runs. It shows the behavior, not an improvement over the old text.

**The `hillclimb` loop.** It ran on two local examples. In the visual one, at the same 800 × 600 keyboard-focus state, a contrast of 3.08:1 missed the 4.5:1 limit and was rejected. The version that was kept went from 2.54:1 to 7.56:1, with the same bounds, focus and keyboard activation. In the other, six alternating tsrs runs per mode kept 384 output files byte for byte and the expected diagnostic. `--fast` did not improve the median time, so the default stayed. Neither is a claim about the product's performance.

**Setting up Codex.** `holyagent setup codex --non-interactive` ran with native Codex 0.172.0 on identical test profiles that had plugins turned off. The [published version](https://github.com/davidbasilefilho/holyagent/commit/e66866c833bba74a292da3b33d93f0ddb185b07f) failed with a plugin-not-found error, after taking the profile from one file to 24. The [new setup](https://github.com/davidbasilefilho/holyagent/commit/5de5c3520b8035e8511a0434d5803719bbaf866d) explained that plugins were off and left the one file untouched. With plugins on, it succeeded, a new `codex debug prompt-input` saw the workflow, and a second run changed neither the config nor the receipt. This shows recovery and that the instructions load. It does not cover hosted startup or a model's answers.

## Where the instructions reach each host

A test that every family has a translation of a rule does not prove that a host loaded it, or that an agent followed it. This is how far the evidence went for each host:

| Host               | How the instructions arrive                                                                                                                                                                                   | What was verified                                                                                                                                                                                                                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pi through T3 Code | HolyAgent puts the family's root prompt before Pi's own. Specialists get the body of their role, and Pi lists the family's skills beside its others                                                           | Tested through the Pi 1.5.0 SDK and RPC. Hosted T3 features and account access are separate                                                                                                                                                                 |
| Claude Code        | The plugin defines the root and specialist prompts, and hooks add the current state on start and resume. The specialists' state rule, once sent at `SubagentStart` as well, now comes from the role file only | Claude Code's CLI validation confirms registration. An interactive run and the project's settings decide which agent is active. The plugin's `agent` setting is deprecated and still needed a tested migration                                              |
| Native Codex       | The profile carries the root text in `AGENTS.md`, the plugin's skills and a role file for each specialist. Setup uses Codex's own delegation rules, and the optional V1 profile lets only the root delegate   | The earlier direct-only and V1 policies were confirmed locally on 0.172.0, with isolated profiles and loopback responses. That does not cover ordinary delegation or hosted startup. A user's choice to turn off plugins or automatic skill listing is kept |

## What it costs to run

One isolated run compared the CLI at [`f9806b5a`](https://github.com/davidbasilefilho/holyagent/commit/f9806b5a) and at [`d903d916`](https://github.com/davidbasilefilho/holyagent/commit/d903d916), alternating five times for each revision and scenario, with the same inputs and checks. The times are milliseconds of the CLI on a fixture. No model was involved.

| Scenario                    | CLI calls | Useful progress p50 / p95, before → after | Elapsed p50 / p95, before → after |
| --------------------------- | --------: | ----------------------------------------- | --------------------------------- |
| Direct                      |         0 | 26.7 / 36.1 → 26.2 / 33.9                 | 26.7 / 36.1 → 26.2 / 33.9         |
| One Assignment              |         5 | 664.1 / 706.1 → 662.3 / 860.5             | 1081.5 / 1121.1 → 1124.1 / 1334.4 |
| Two independent Assignments |         8 | 1144.8 / 1490.7 → 1242.8 / 1523.5         | 1808.1 / 2547.6 → 2119.3 / 2240.2 |
| Two dependent Assignments   |         8 | 726.0 / 752.7 → 715.7 / 746.3             | 1830.3 / 1849.7 → 1799.5 / 1869.4 |

Doing one bounded task directly avoided all coordination overhead. The new version was not faster everywhere, and five runs are too few to say how the slowest cases behave.

A separate test on a local Codex loopback saw a root, a child and three responses, but with made-up token counts. So there is no measurement here of real tokens, cache rate, subscription use or T3 and Cloud latency.

### How to measure efficiency

Ask two separate questions. Does the change work better for the person using it, with fewer half-finished writes, a successful recovery or lower latency? And how much work did the agents do to get an equally good, checked result?

- Compare finished tasks with the same inputs and the same quality bar. Record the first and last revision, the host, model, effort and workload.
- Report the time end to end and the time to the first useful progress, with p50 and p95 once you have enough samples.
- Keep tasks, turns the user sees, model calls and internal operations apart. Record waits and retries only where you can see them.
- Add up tokens over every real attempt by the root and the specialists, without counting an event twice. Show uncached input, cached input and output for each session and, where you can, each Assignment. Use differences for counters that accumulate, and leave cache writes out of consumption.
- The cache rate is cached input divided by total input. Take cached input off the total only when the host includes it there. Never use the rate as a goal by itself.
- A model call or specialist you could not see is unknown, not zero. CI time, API prices and token counts from fixtures are no evidence of subscription savings.

## Keep a repository's startup instructions short

The `instruction-writing` skill is the guide for writing or reviewing agent instructions. It loads when it is needed, so the startup prompt does not repeat it. For a repository that needs startup instructions, the audit settled on this:

- Use one `AGENTS.md`. Keep only lasting rules an agent cannot work out alone, such as the command that verifies the work or a rule that review enforces.
- Put the rest in documentation that is loaded when it matters. Leave out directory tours, release or PR status, and settings the code already shows.
- Do not generate a `CLAUDE.md`, a symlink or a shim, and do not remove a user's files automatically.

The reason is evidence from elsewhere. On SWE-bench and CTXbench, context files did not generally help agents succeed, and raised the inference cost by over 20% on average ([Gloaguen et al., arXiv 2602.11988](https://arxiv.org/html/2602.11988v3)). That was not measured on HolyAgent.

Claude Code reads `AGENTS.md` itself from v2.1.277, in supported sessions. By default, a `CLAUDE.md`, `.claude/CLAUDE.md` or `CLAUDE.local.md` in the working directory or above it comes first. When one of those or a managed setting gets in the way, check the host's settings instead of rewriting the user's files ([Claude Code project instructions](https://code.claude.com/docs/en/memory#agentsmd)).

## What we took from two videos

Part of the audit drew on two videos by Theo about working with coding agents. The players would not load, so it used a [transcript of the first](https://www.usetranscribe.io/yt/NBCM_ZoWZo8/claude-unlimited-usage) and a [copy of the second's automatic captions](https://prepublish.ai/youtube-transcript/D8PikZ1KhUo). Prompts, visuals and numbers shown only on screen were not verified, so do not quote an exact prompt or a measured result from here.

- **Compare the same thing each time.** While building a skating game ([4:08 to 7:13](https://www.youtube.com/watch?v=NBCM_ZoWZo8&t=248s)), Theo reports that good results on known items of the [trick-recognition benchmark](https://github.com/T3-Content/skatebench) did not generalize, and that a change broke the inward heel-flip animation. His brief ([14:31 to 17:43](https://www.youtube.com/watch?v=NBCM_ZoWZo8&t=871s)) put physics and controller inputs first, then had the agent compare shots of similar states with feedback from a panel. Too much work went into the sky, and the scene was brightened toward the wrong reference, until he moved from Skate 3 to Skate 1. We took comparable snapshots, protection for behavior the metric does not cover, and stopping when the judge rewards the wrong thing. For an original design, judge comparable renders against the brief. Replaying controller input was a check he proposed, not one he said he ran.
- **Fix what "correct" means before you go faster.** For the TypeScript port in Rust ([12:10 to 13:16](https://www.youtube.com/watch?v=NBCM_ZoWZo8&t=730s)), the compiler revision, projects and expected outputs stayed fixed, and the goal of twice the speed came only after parity. The project's [recovery plan](https://github.com/pingdotgg/ts-rust/blob/91f3d021c4f1f102cebee704ac285e85ae0c8ff5/docs/typechecker-reset-plan.md#L11-L66) records 49 lost passing cases and a narrow run that reproduced 14 of the losses. Building the test binary had not run its assertions. We took [accepted revisions and fresh verdicts](https://github.com/pingdotgg/ts-rust/blob/91f3d021c4f1f102cebee704ac285e85ae0c8ff5/docs/typechecker-accountability.md#L128-L163), but not its fixed staffing or build limits. The author's [correction about source reuse](https://github.com/pingdotgg/ts-rust/blob/91f3d021c4f1f102cebee704ac285e85ae0c8ff5/README.md#L38-L58) is one more reason to record the revision you started from.
- **Know when to stop.** Builds queued, parallel builds exhausted a machine, and one compiler experiment barely worked for its target ([23:00 to 25:54](https://www.youtube.com/watch?v=NBCM_ZoWZo8&t=1380s), [31:08 to 36:57](https://www.youtube.com/watch?v=NBCM_ZoWZo8&t=1868s)). Tell waiting time from working time, check what a step needs before it starts, and stop when another optimization no longer buys the result you asked for. These stories are no reason to add machines, services or quotas.
- **Ask for the outcome, all of it.** In the second video, Theo prescribed fixes that did not solve the original problem ([around 30:03](https://www.youtube.com/watch?v=D8PikZ1KhUo&t=1803s)). He also turned down an agent's guess at how long the work would take, and forgot to ask in the same brief for the pull request to be followed through ([around 45:54](https://www.youtube.com/watch?v=D8PikZ1KhUo&t=2754s)). Say what should be true at the end, what proves it and who may do what. Two worktrees also fought over one branch: use a read-only reviewer at the exact revision, or a separate worktree. Keep retries visible and branch protection on.
- **Resume, do not burn.** At [55:26 to 56:51](https://www.youtube.com/watch?v=D8PikZ1KhUo&t=3326s) he starts broad research to use up an allowance, then resumes threads he no longer remembers. We kept the useful half: recover the file and the current status, then take the next allowed step or name what blocks it. We did not adopt using up the allowance as a goal, pooled accounts, proxies around limits, full access by default or merges nobody approved.
- **Installed is not the same as running.** The [t1connect ledger](https://github.com/davidbasilefilho/t1connect/blob/98ec40f4366d6b6e8d8ab440c2089bdf75c8d303/docs/iterations.md) rejected its first pooling trial because nothing was actually reused, and accepted a later change as harmless without calling it faster. Its [handoff](https://github.com/davidbasilefilho/t1connect/blob/1ef7afb5fcc511ba581cbc856954788feb5f3881/docs/handoffs/holyagent-hillclimb.md) argues for negative controls, alternating runs, stated noise and checks at the tested revision. That project also verified HolyAgent's `ge66866c` package, but its Pi setup dry run failed because T3 Code was not initialized and Pi was absent. HolyAgent never ran there, so it says nothing about coordination or cost. Setup now tells the Pi prerequisites apart from starting native Codex.

A separate [visual-iteration skill](https://github.com/fl-sean03/skills/blob/ad4c30701d29c5ca650afbd6894fe43ff19270f5/skills/visual-iteration/SKILL.md) reached the same practices by itself: judge what is rendered, at the same size, with separate captures before and after, and check again what already passed. HolyAgent's visual guidance keeps those, but not that skill's fixed iteration counts or renderer recipes.
