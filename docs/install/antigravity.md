# Antigravity CLI

Use this guide for `agy`, Google's Antigravity CLI. HolyAgent's support for it is new. It works from setup to a finished Assignment, and [the list of what is missing](../../packages/integrations/agy/README.md#what-is-missing-compared-with-claude-code) says what Claude Code has and `agy` does not.

**Not verified:** a session with a real Gemini model. The plugin was checked with `agy` 1.6.4 and a stand-in for the model.

## Install

1. Install `agy` and sign in with your Google account, with [Google's instructions](https://antigravity.google/docs/). HolyAgent does neither. It runs on your own plan and needs no API key.
2. Install HolyAgent and look at what setup would write:

   ```sh
   npm install -g holyagent@latest
   holyagent setup agy --dry-run
   ```

3. If you agree, run `holyagent setup agy`. It writes one plugin folder, `~/.gemini/config/plugins/holyagent`.
4. Allow `holyagent-cli`. `agy` asks before each of its commands, because they need files its sandbox hides. To stop the questions, add the rule setup prints to `~/.gemini/antigravity-cli/settings.json`:

   ```json
   { "permissions": { "allow": ["command(holyagent-cli)"] } }
   ```

5. Start a new conversation. `agy plugin list` shows `holyagent`, and `holyagent doctor` has a line for it.

Any conversation is told to read the root's rules first. `agy --agent holyagent` starts with them.

## Models

Pick **Gemini Neon** for the conversation: `agy --agent holyagent --model gemini-4-neon`, or `/model` inside it. The specialists choose for themselves, Gemini Helium for most work and Gemini Neon for the heavy kind ([how](../../packages/integrations/agy/README.md#models)). On a plan without Neon, everything runs on Helium. Google keeps Gemini Carbon for work of many hours and for a problem Neon is stuck on: pick it with `/model` when that happens, and the specialists stay as they are.

**In T3 Code**, add `--t3-code true` to the setup command, because each account there has a folder of its own ([T3 Code](../guide/t3-code.md)).

## Update

```sh
npm install -g holyagent@latest
holyagent setup agy
```

## Take it out

`holyagent setup agy --undo` removes the files setup wrote and nobody changed, in every folder. `holyagent settings set agy.enable false` does the same and keeps doctor from checking it.
