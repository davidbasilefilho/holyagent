# HolyAgent documentation

Start with the page that matches what you want to do:

- **Install it:** the guide for [Claude Code](install/claude-code.md), [T3 Code with Pi](install/t3-pi.md) [Codex](install/codex-native.md) or the [Antigravity CLI](install/antigravity.md). [INSTALL.md](../INSTALL.md) helps you choose.
- **Use it:** [Using HolyAgent](guide/usage.md) covers what to ask for, how a session works and what it changes on your machine.
- **Change something:** [Settings](guide/settings.md).
- **Work on HolyAgent itself:** [Development](maintain/development.md).

Four words appear on every page. The **root** is the main agent you talk to, and a **specialist** is an agent it gives one bounded piece of work. An **Intent** records what you asked for, and an **Assignment** records one of those pieces.

HolyAgent itself has two layers. The shared runtime (`packages/runtime`) holds the records, the commands and the instructions. An integration for each tool (`packages/integrations/*`) turns that into a plugin or package for Claude Code, Pi, Codex or the Antigravity CLI.

## Folders

| Folder                   | For                                                                   |
| ------------------------ | --------------------------------------------------------------------- |
| [install/](#install)     | Setting it up: one guide per tool, and what you need first            |
| [guide/](#guide)         | Using it: the commands, settings, records, hooks, tools and telemetry |
| [pi/](#pi)               | Pi and T3 Code: settings, providers, extensions and decisions         |
| [maintain/](#maintain)   | Building it: development, publishing, refreshing the data, measuring  |
| [reference/](#reference) | Decisions, the evidence for each model, attributions and research     |

## Install

| Page                                       | Read it to                                                   |
| ------------------------------------------ | ------------------------------------------------------------ |
| [claude-code.md](install/claude-code.md)   | Use Claude Code, on your machine or in the cloud             |
| [t3-pi.md](install/t3-pi.md)               | Use T3 Code with Pi behind it                                |
| [codex-native.md](install/codex-native.md) | Use Codex on your own machine                                |
| [codex-cloud.md](install/codex-cloud.md)   | Try Codex Cloud, which is untested                           |
| [antigravity.md](install/antigravity.md)   | Use the Antigravity CLI, `agy`                               |
| [requirements.md](install/requirements.md) | See what you need first, and which versions and systems work |

## Guide

| Page                                                       | Read it to                                                                                         |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| [usage.md](guide/usage.md)                                 | Install it, work with it every day, undo what it wrote, and learn why the defaults are as they are |
| [components.md](guide/components.md)                       | See every piece that gets installed, and what setup and doctor do                                  |
| [t3-code.md](guide/t3-code.md)                             | See which rules apply in T3 Code, for each agent, and choose its settings                          |
| [settings.md](guide/settings.md)                           | Look up a setting, change it, and see which file wins                                              |
| [state.md](guide/state.md)                                 | Understand the records under `.holyagent/`, edit them and share them                               |
| [hooks.md](guide/hooks.md)                                 | Know what runs by itself during a session                                                          |
| [native-tools.md](guide/native-tools.md)                   | Look up the `holyagent_*` tools and which agents get them                                          |
| [agent-cli-output.md](guide/agent-cli-output.md)           | Look up `holyagent-cli`, the commands the agents use                                               |
| [commit-authorship.md](guide/commit-authorship.md)         | See how commits and pull requests go out in your name                                              |
| [routing.md](guide/routing.md)                             | See which model does which work, and change it                                                     |
| [council.md](guide/council.md)                             | Let the models of other tools you subscribe to help                                                |
| [telemetry.md](guide/telemetry.md)                         | See what is recorded on your machine, and share or stop it                                         |
| [setup-surfaces.md](guide/setup-surfaces.md)               | Turn on browser and desktop control in each app                                                    |
| [hillclimbs.md](guide/hillclimbs.md)                       | Save an improvement loop and run it again                                                          |
| [iteration-evidence.md](guide/iteration-evidence.md)       | Know what is kept to show that a change made things better                                         |
| [operational-ownership.md](guide/operational-ownership.md) | Let work change files outside the project without two agents colliding                             |

## Pi

Start with [pi/README.md](pi/README.md). It says what ships, what is planned and why, and lists every other page.

The ones you are most likely to want are [t3-code.md](pi/t3-code.md) for working in T3 Code, [configuration.md](pi/configuration.md) for the settings, [providers.md](pi/providers.md) for signing in to a model provider, and [installation.md](pi/installation.md). For how it works inside, see [extensions.md](pi/extensions.md), [orchestration.md](pi/orchestration.md), [shell.md](pi/shell.md), [search.md](pi/search.md) and [screen.md](pi/screen.md).

## Maintain

| Page                                                                        | Read it to                                                                      |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [development.md](maintain/development.md)                                   | Find your way in the repository, run the checks and build the plugins           |
| [aot-builds.md](maintain/aot-builds.md)                                     | Learn how the Claude Code hooks and commands start fast, and who publishes that |
| [npm-publishing.md](maintain/npm-publishing.md)                             | Publish a release, and learn the packages and channels                          |
| [owned-skills.md](maintain/owned-skills.md)                                 | Find where each instruction and skill is written, and how each tool gets it     |
| [core-api.md](maintain/core-api.md)                                         | Use `@holyagent/core`, the shared core                                          |
| [instruction-audit.md](maintain/instruction-audit.md)                       | Read the audit of the instructions for 0.4.0                                    |
| [routing-data-refresh.md](maintain/routing-data-refresh.md)                 | Refresh the data behind the model choices                                       |
| [pricing-refresh.md](maintain/pricing-refresh.md)                           | Refresh the API prices from the vendors' own pages                              |
| [benchmark.md](maintain/benchmark.md)                                       | Run the frontend benchmark and look at its results                              |
| [history-metrics.md](maintain/history-metrics.md)                           | Measure how merged pull requests went                                           |
| [ablation.md](maintain/ablation.md)                                         | Test whether an instruction earns its place                                     |
| [telemetry-v2.md](maintain/telemetry-v2.md)                                 | Read the design of the second version of telemetry                              |
| [examples/main-source-policy.yml](maintain/examples/main-source-policy.yml) | Copy the check that guards what may be merged into a repository's main branch   |

## Reference

| Page                                                             | Read it to                                                         |
| ---------------------------------------------------------------- | ------------------------------------------------------------------ |
| [decisions.md](reference/decisions.md)                           | Learn why things are the way they are                              |
| [routing-evidence.md](reference/routing-evidence.md)             | See the data behind each role's model and effort                   |
| [cache-and-workflows.md](reference/cache-and-workflows.md)       | Learn how the prompt cache stays warm and how workflows run        |
| [attributions.md](reference/attributions.md)                     | See the software and work HolyAgent builds on, with their licenses |
| [research/videos/README.md](reference/research/videos/README.md) | See what each reviewed video on working with agents contributed    |
