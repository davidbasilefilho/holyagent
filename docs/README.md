# HolyAgent documentation

Choose the folder that matches what you are doing:

| Folder                            | For whom                                   | What you will find                                                                                                      |
| --------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| [install/](install/README.md)     | People installing or updating HolyAgent    | Prerequisites, upgrading from 0.5.2, and one guide per host (Claude Code, T3 Code with Pi, Codex, Antigravity)          |
| [guide/](guide/README.md)         | People using HolyAgent day to day          | Daily workflow, settings, T3 Code, Pi, providers, model routing, telemetry, council, hillclimbs, hooks, and task state  |
| [reference/](reference/README.md) | Anyone checking rationale, data, or credit | Architecture decisions, benchmark routing evidence, caching and workflows, third-party attributions, and dated research |
| [maintain/](maintain/README.md)   | Contributors and maintainers               | Development toolchain, CI and releases, Pi internals, ahead-of-time builds, npm publishing, data refreshes, benchmarks  |

## Start here if you are new

- Install HolyAgent with your agent: [INSTALL.md](../INSTALL.md), or pick your host in [install/](install/README.md).
- Coming from 0.5.2: [what breaks and how to upgrade](install/upgrade.md).
- Learn how daily sessions and defaults work: [Using HolyAgent](guide/usage.md).
- Change configuration or Pi capabilities: [Settings](guide/settings.md).
- Contribute to HolyAgent itself: [Development](maintain/development.md).

The guides use four terms—root, specialist, Intent, and Assignment—that [Using HolyAgent](guide/usage.md) explains first.
