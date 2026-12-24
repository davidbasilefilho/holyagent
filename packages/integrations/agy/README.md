# Antigravity CLI

HolyAgent for Google's Antigravity CLI, `agy`. It is a plugin folder with HolyAgent's root, its 18 specialists, its skills and one hook. The text is written for Gemini 4 (`gemini-4` in `packages/runtime/src/instructions/`), from [Google's prompting guidance](https://ai.google.dev/gemini-api/docs/prompting-strategies).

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

Setup prints this rule and never writes it, because what an agent may run without asking is your decision. Without a terminal to ask you in (`agy -p`), Antigravity refuses the command until the rule is there.

### In T3 Code

T3 Code gives each Antigravity account a folder of its own, which `~/.gemini` does not reach. `holyagent setup agy --t3-code true` writes the plugin there too, and later runs keep it current. In a thread, the root also gets [the T3 Code rules](../../../docs/guide/t3-code.md).

## How a session gets the rules

1. The plugin's `SessionStart` hook runs `holyagent-cli hook agy-session-start`. Its text sends the main conversation to `agents/holyagent.md`, which `agy` can read without asking. A specialist gets the same text, whose first words tell it to skip that part.
2. In a T3 Code thread, the hook adds the T3 Code rules. It knows a thread by `T3_ACP_MCP_ENDPOINT` and `T3CODE_THREAD_ID` together, because a terminal opened in T3 Code has only the second.
3. `agy --agent holyagent` starts the root directly, with its text as the system prompt.

The root file has to fit one read of `agy` (46,080 bytes), and a skill has to fit the 24,000 bytes it loads. `holyagent-cli telemetry context` shows the first. Setup moves the end of a longer skill to `references/continued.md`, and the skill says to read it.

## Models

| Who                                                                  | Model         | How                                                   |
| -------------------------------------------------------------------- | ------------- | ----------------------------------------------------- |
| The root                                                             | Gemini Neon   | You pick it: `agy --model gemini-4-neon`, or `/model` |
| The specialists                                                      | Gemini Helium | `model: flash` in the agent file                      |
| The security reviewer, and the `-heavy` copy of any other specialist | Gemini Neon   | `model: pro` in the agent file                        |

The root picks the `-heavy` copy for open-ended work, such as a performance target with no known approach. An agent file takes only `inherit`, `flash` or `pro`, not the name of a model. In `agy` 1.6.4 they reached Helium and Neon, and `pro` ran on Helium where Neon was not on offer. `agy` gives no way to set the effort of a specialist.

## What is missing compared with Claude Code

| Claude Code has                                                     | Here                                                                                                                   |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A model and an effort for each launch, from the routing evidence    | Two models, chosen by role ([Models](#models)), at the effort `agy` gives them                                         |
| Dynamic workflows                                                   | Specialists start in one message. `run_workflow` starts agents without a role, so the root uses it only when you ask   |
| Launch records written by a hook                                    | The root records each launch with `assignment record`                                                                  |
| A stop reminder, open Intents and an update notice at the start     | The root runs `holyagent-cli status` itself. `holyagent doctor` tells you when the plugin is behind                    |
| A question before a destructive Git command                         | The instructions say it, and Antigravity's own permissions apply                                                       |
| Telemetry                                                           | Nothing is recorded, and there is no `agy.telemetry` setting                                                           |
| A place in the council                                              | `agy` cannot be a member                                                                                               |
| Install from a marketplace, standalone skill plugins, a cloud setup | Only `holyagent setup agy`, on your machine                                                                            |
| A tab in the setup screen                                           | The command above                                                                                                      |
| Text written for Claude, when the model is Claude                   | `agy` also offers Claude models, and they read the Gemini text. The hook does not learn the model, so it cannot choose |

## What was checked

With `agy` 1.6.4 on Linux, in temporary folders, with a scripted stand-in for the model:

- the plugin loads, with 15 skills, 36 agents and the hook, and `agy plugin validate --strict` passes;
- the hook's text reaches the conversation, and the root file is read whole in one call;
- one Assignment ran from `assignment dispatch`, through `invoke_subagent` and `assignment record`, to an accepted `assignment close`;
- `flash` and `pro` reach the models above, whatever the root runs on, and the `Model` of a launch changes nothing;
- the T3 Code rules reach a conversation started the way T3 Code starts one, and no other.

**Not checked:** how a real Gemini model follows the text, because that needs a signed-in account, which models an account gives `flash` and `pro`, and a thread in the T3 Code app with this plugin.

## Build

`packages/integrations/agy/build.ts` writes `packages/runtime/src/setup/agy/instructions/` and `skills.generated.json` from the Gemini family and the skills Codex gets. Run `mise run build` after changing a source.
