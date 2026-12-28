# HolyAgent documentation

Choose the folder that matches what you are doing:

| Folder                            | For whom                                   | What you will find                                                                                                      |
| --------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| [install/](install/README.md)     | People installing or updating HolyAgent    | Prerequisites and one step-by-step guide per host (Claude Code, T3 Code with Pi, Codex, Antigravity)                    |
| [guide/](guide/README.md)         | People using HolyAgent day to day          | Daily workflow, settings, T3 Code, Pi, providers, model routing, telemetry, council, hillclimbs, hooks, and task state  |
| [reference/](reference/README.md) | Anyone checking rationale, data, or credit | Architecture decisions, benchmark routing evidence, caching and workflows, third-party attributions, and dated research |
| [maintain/](maintain/README.md)   | Contributors and maintainers               | Development toolchain, CI and releases, Pi internals, ahead-of-time builds, npm publishing, data refreshes, benchmarks  |

## Start here if you are new

- Install HolyAgent with your agent: [INSTALL.md](../INSTALL.md), or pick your host in [install/](install/README.md).
- Learn how daily sessions and defaults work: [Using HolyAgent](guide/usage.md).
- Change configuration or Pi capabilities: [Settings](guide/settings.md).
- Contribute to HolyAgent itself: [Development](maintain/development.md).

## Four core terms

Four words appear across the guides:

- The **root** is the main coding agent you talk to.
- A **specialist** is an agent the root brings in to handle one bounded task.
- An **Intent** is the saved record of your goal.
- An **Assignment** is the saved record of one specialist's task under that Intent.
