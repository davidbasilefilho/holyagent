# Antigravity CLI

HolyAgent for Google's Antigravity CLI, `agy`. It is a plugin folder with HolyAgent's root, its [ten agents](../../../docs/guide/routing.md#tiers-and-kinds), its skills and one hook. The text is written for Gemini 4 (`gemini-4` in `packages/runtime/src/instructions/`), from [Google's prompting guidance](https://ai.google.dev/gemini-api/docs/prompting-strategies).

This is the first version. [What is missing](#what-is-missing-compared-with-claude-code) lists what Claude Code has and this does not.

## Install

```sh
npm install -g holyagent@latest
holyagent setup agy --dry-run   # show what it would write
holyagent setup agy
```

Setup writes `~/.gemini/config/plugins/holyagent`, one of the folders [Antigravity reads plugins from](https://antigravity.google/docs/plugins/). Start a new conversation afterwards. `agy plugin list` shows the plugin, and `holyagent doctor` says whether its files are current.

- **Update:** update the npm package and run `holyagent setup agy` again.
- **Take it out:** `holyagent setup agy --undo`, or `holyagent settings set agy.enable false`. A file you changed stays, with a line that names it.
- **A plugin called `holyagent` that setup did not write** is left alone, and setup says so.

### Let `agy` run `holyagent-cli`

Antigravity runs commands in a sandbox that hides your home folder, where `holyagent-cli` lives. The root asks to run that command outside the sandbox, and Antigravity asks you each time. To allow it for good, add this rule to `~/.gemini/antigravity-cli/settings.json`:

```json
{ "permissions": { "allow": ["command(holyagent-cli)"] } }
```

Setup prints this rule and never writes it, because what an agent may run without asking is your decision. In `agy`'s automatic mode, the default, a model reviews each command instead of asking you: without the rule, one call of `holyagent-cli` failed in the sandbox and its second try outside was allowed. The rule avoids the review. The model can still start the command inside the sandbox by mistake; it then fails, and the model runs it again outside. A specialist also gets its brief through this command.

### In T3 Code

T3 Code gives each Antigravity account a folder of its own, which `~/.gemini` does not reach. `holyagent setup agy --t3-code true` writes the plugin there too, and later runs keep it current. In a thread, the root also gets [the T3 Code rules](../../../docs/guide/t3-code.md), and its specialists are threads you can follow ([how](../../../docs/guide/t3-code.md#specialists-as-threads)).

## How a session gets the rules

1. The plugin's `SessionStart` hook runs `holyagent-cli hook agy-session-start`. In a terminal, its text sends the main conversation to `agents/holyagent.md`, which `agy` can read without asking. A specialist gets nothing from the hook, because its own file holds its rules.
2. In a T3 Code thread, the hook gives the root's rules themselves, with the T3 Code rules after them. T3 Code starts `agy` with no agent, and Gemini did not open the file when a thread began with a simple question. The hook knows a thread by `T3_ACP_MCP_ENDPOINT` and `T3CODE_THREAD_ID` together, because a terminal opened in T3 Code has only the second.
3. A T3 Code thread opened for an Assignment gets the rules of its specialist and none of the root's. `holyagent-cli hook agy-tool-gate` then refuses the tools that start an agent or ask you, and `holyagent-cli hook agy-stop` saves its last message as the report.
4. `agy --agent holyagent` starts the root directly, with its text as the system prompt.

The root file has to fit one read of `agy` (46,080 bytes), and a skill has to fit the 24,000 bytes it loads. `holyagent-cli telemetry context` shows the first. Setup moves the end of a longer skill to `references/continued.md`, and the skill says to read it.

## Models

| Who                              | Model         | How                                                   |
| -------------------------------- | ------------- | ----------------------------------------------------- |
| The root                         | Gemini Neon   | You pick it: `agy --model gemini-4-neon`, or `/model` |
| The `light` and `default` agents | Gemini Helium | `model: pro` in the agent file                        |
| The `heavy` agents               | The root's    | `model: inherit` in the agent file                    |

The root picks a `heavy` agent only for work that needs it, such as a performance target with no known approach. A security review always starts on one. `light` and `default` run the same way here: `agy` gives no way to set the effort of a specialist.

An agent file takes only `inherit`, `flash` or `pro`, not the name of a model, and Google decides what the last two run. On a signed-in account in December 2026, `pro` ran Gemini Helium at extra high effort and `flash` ran Gemini Hydrogen at high. That is why the `light` and `default` agents use `pro`, and why heavy work takes the root's model: no name reached Neon. Google can change this without an update of `agy`. Without an account, against a stand-in for the model, `flash` ran Helium and `pro` Neon.

## What is missing compared with Claude Code

| Claude Code has                                                     | Here                                                                                                                   |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A model and an effort for each launch, from the routing evidence    | Two models, chosen by tier ([Models](#models)), at the effort `agy` gives them                                         |
| Dynamic workflows                                                   | Specialists start in one message. `run_workflow` starts agents without a role, so the root uses it only when you ask   |
| A reviewer of interfaces with no shell                              | It has the shell, because it gets its brief through a command. It has no tool to edit files                            |
| Launch records written by a hook                                    | The root records each launch with `assignment record`                                                                  |
| A stop reminder, open Intents and an update notice at the start     | The root runs `holyagent-cli status` itself. `holyagent doctor` tells you when the plugin is behind                    |
| A question before a destructive Git command                         | The instructions say it, and Antigravity's own permissions apply                                                       |
| Telemetry                                                           | Nothing is recorded, and there is no `agy.telemetry` setting                                                           |
| A place in the council                                              | `agy` cannot be a member                                                                                               |
| Install from a marketplace, standalone skill plugins, a cloud setup | Only `holyagent setup agy`, on your machine                                                                            |
| A tab in the setup screen                                           | The command above                                                                                                      |
| Text written for Claude, when the model is Claude                   | `agy` also offers Claude models, and they read the Gemini text. The hook does not learn the model, so it cannot choose |

## What was checked

These runs used the plugin as it was before the ten agents, with one agent for each role and a copy of it for heavy work. The ten have the same tools and the same two models, but they have not run in `agy` yet.

With `agy` 1.6.4 on Linux, in temporary folders, with a scripted stand-in for the model:

- the plugin loads, with 15 skills, 36 agents and the hook, and `agy plugin validate --strict` passes;
- the hook's text reaches the conversation, and the root file is read whole in one call (it was 40 KB then; it is now longer than one call returns, so the line asks for a second one, which has not run on a signed-in account);
- one Assignment ran from `assignment dispatch`, through `invoke_subagent` and `assignment record`, to an accepted `assignment close`;
- a specialist gets its brief with `holyagent-cli assignment brief` under `agy -p`, with the rule above;
- `inherit` runs a specialist on the root's model, and the `Model` of a launch changes nothing;
- in a conversation started the way T3 Code starts one, the root's rules and the T3 Code rules arrived whole, and a specialist got neither. They have grown since: `agy` cuts one message at about 48,900 characters, which was seen in the T3 Code app and lost the end of the rules, so the hook now sends several. Two messages were seen to arrive there from two hooks; several from one hook have not run in the app yet.

With `agy` 1.6.4 on Linux, signed in to a Google account:

- in a terminal, Gemini Neon read the root file before it answered, 4 times of 4;
- in the T3 Code app, one thread that opened with a simple question got all the rules, and then took an Assignment to its close on Neon;
- a specialist got its brief under `agy -p` with only the rule above, and nothing from the hook;
- a reviewer with `model: pro` ran on Gemini Helium, and two agents with `model: inherit` on the root's Neon;
- setup, a second run, doctor and undo worked.

**Not checked:** the ten agents in `agy`, its interactive screen, the other permission modes of T3 Code, a pull request from a thread, heavy work on the root's model, Claude models in `agy`, and macOS and Windows.

## Build

`packages/integrations/agy/build.ts` writes `packages/runtime/src/setup/agy/instructions/` and `skills.generated.json` from the Gemini family and the skills Codex gets. Run `mise run build` after changing a source.
