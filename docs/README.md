# HolyAgent documentation

HolyAgent turns a coding agent into a root that plans work as Intents and Assignments and delegates it to specialists, with a CLI that keeps the state and commits as the account owner.

It has two layers:

- **Shared runtime** (`packages/runtime`): the domain (Intents, Assignments, the specialist routes), the state under `.holyagent/`, the `vcs` commands, the instruction text and the command surface the root calls.
- **Per-harness integrations** (`packages/integrations/*`): code that turns the runtime into a plugin for one harness. `packages/integrations/claude` generates the Claude Code plugin.

HolyAgent maintains official support for [Claude Code](install/claude-code.md), [T3 Code with Pi](install/t3-pi.md) and [Codex](install/codex-native.md). Choose the route that matches your host in [INSTALL.md](../INSTALL.md).

## Folders

| Folder                   | For                                                                        |
| ------------------------ | -------------------------------------------------------------------------- |
| [install/](#install)     | Setting HolyAgent up: one guide per host, and what must be installed       |
| [guide/](#guide)         | Using HolyAgent: the commands, settings, state, hooks, tools and telemetry |
| [pi/](#pi)               | The Pi integration and T3 Code: settings, providers, extensions, decisions |
| [maintain/](#maintain)   | Building and maintaining it: development, publishing, refreshes, evidence  |
| [reference/](#reference) | Standing decisions, routing evidence, attributions and research            |

## Install

| Page                                       | Read it for                                                          |
| ------------------------------------------ | -------------------------------------------------------------------- |
| [claude-code.md](install/claude-code.md)   | Claude Code, locally and in the cloud, and the cloud release channel |
| [t3-pi.md](install/t3-pi.md)               | T3 Code with Pi as its backend                                       |
| [codex-native.md](install/codex-native.md) | A native Codex process                                               |
| [codex-cloud.md](install/codex-cloud.md)   | Managed Codex Cloud (untested)                                       |
| [requirements.md](install/requirements.md) | What must be installed and which environments work                   |

## Guide

| Page                                                       | Read it for                                                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [usage.md](guide/usage.md)                                 | Installation by package, host configuration, startup and migration                             |
| [components.md](guide/components.md)                       | What HolyAgent installs and configures, and why                                                |
| [settings.md](guide/settings.md)                           | The `settings` command: keys by group, where a value comes from, integration overrides, safety |
| [state.md](guide/state.md)                                 | The files under `.holyagent/` and where the state mode puts them                               |
| [hooks.md](guide/hooks.md)                                 | The hooks, what was removed and why                                                            |
| [native-tools.md](guide/native-tools.md)                   | The native `holyagent_*` tools and who gets them                                               |
| [agent-cli-output.md](guide/agent-cli-output.md)           | `holyagent-cli`, the automation interface for Intents, Assignments and state                   |
| [commit-authorship.md](guide/commit-authorship.md)         | How commits and PRs are made, who is author and committer, how text is cleaned                 |
| [routing.md](guide/routing.md)                             | Subscription routing: which model and effort each role gets                                    |
| [council.md](guide/council.md)                             | The council launcher: running a member, what each role may do, the cited flag of each harness  |
| [telemetry.md](guide/telemetry.md)                         | What the hooks and CLI record locally, where, and how to push or stop it                       |
| [setup-surfaces.md](guide/setup-surfaces.md)               | Browser and desktop controls by setup target                                                   |
| [hillclimbs.md](guide/hillclimbs.md)                       | Saved hillclimbs: a loop kept for reuse                                                        |
| [iteration-evidence.md](guide/iteration-evidence.md)       | The evidence kept for visual work                                                              |
| [operational-ownership.md](guide/operational-ownership.md) | Assignments that write outside the project                                                     |

## Pi

Start with [pi/README.md](pi/README.md): what ships in the Pi integration, what is planned, the decisions and the research. It indexes the other pages, among them [t3-code.md](pi/t3-code.md) (T3 Code as the primary interface), [configuration.md](pi/configuration.md), [installation.md](pi/installation.md), [providers.md](pi/providers.md), [extensions.md](pi/extensions.md), [orchestration.md](pi/orchestration.md), [shell.md](pi/shell.md), [search.md](pi/search.md) and [screen.md](pi/screen.md).

## Maintain

| Page                                                                        | Read it for                                                                            |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| [development.md](maintain/development.md)                                   | Repository layout, gates, CI, the generated plugin, versioning                         |
| [npm-publishing.md](maintain/npm-publishing.md)                             | The public packages, the channels and how a release is published                       |
| [owned-skills.md](maintain/owned-skills.md)                                 | Where every instruction and skill is written and how each harness gets it              |
| [core-api.md](maintain/core-api.md)                                         | `@holyagent/core`, the shared functional core                                          |
| [instruction-audit.md](maintain/instruction-audit.md)                       | The audit of the instructions for 0.4.0                                                |
| [routing-data-refresh.md](maintain/routing-data-refresh.md)                 | The only way the routing data is refreshed: primary sources, no proxies, scripts       |
| [pricing-refresh.md](maintain/pricing-refresh.md)                           | The only way the API price table is refreshed: the vendors' own pages                  |
| [benchmark.md](maintain/benchmark.md)                                       | The frontend benchmark: a round, its conditions, capture gates, running and viewing it |
| [history-metrics.md](maintain/history-metrics.md)                           | The history baseline: how merged pull requests are measured and read                   |
| [ablation.md](maintain/ablation.md)                                         | The ablation: arms, registration, blinding, the report and the prune rule              |
| [telemetry-v2.md](maintain/telemetry-v2.md)                                 | The design of the second version of the telemetry                                      |
| [examples/main-source-policy.yml](maintain/examples/main-source-policy.yml) | The managed gate template for a repository's main source                               |

## Reference

| Page                                                             | Read it for                                                                           |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| [decisions.md](reference/decisions.md)                           | Standing decisions and their reasons                                                  |
| [routing-evidence.md](reference/routing-evidence.md)             | Evidence behind each role's model and effort: sources, method, data, records          |
| [cache-and-workflows.md](reference/cache-and-workflows.md)       | How the design keeps the cache warm and how workflows run                             |
| [attributions.md](reference/attributions.md)                     | Third-party software HolyAgent uses and the attribution it owes                       |
| [research/videos/README.md](reference/research/videos/README.md) | What the reviewed videos on agent practice contributed and where each practice landed |
