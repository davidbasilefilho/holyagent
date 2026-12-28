# Antigravity CLI

Use this guide for `agy`, Google's Antigravity CLI. HolyAgent's support for it is new. It works from setup to a finished Assignment, and [the list of what is missing](../../packages/integrations/agy/README.md#what-is-missing-compared-with-claude-code) says what Claude Code has and `agy` does not.

It was tried with `agy` 1.6.4 on Linux, in a terminal and in T3 Code, with a signed-in account. [What was checked](../../packages/integrations/agy/README.md#what-was-checked) says what was not, macOS and Windows among it.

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

**With mise.** If `node` comes from [mise](https://mise.jdx.dev), it does not run in a folder whose `mise.toml` you have not trusted, and neither does `holyagent-cli`. A conversation there starts without HolyAgent's rules, in a new worktree too. To trust every project in a folder of yours, run `mise settings add trusted_config_paths ~/dev` with the folder where you keep them. `holyagent doctor` reminds you.

In a terminal, any conversation is told to read the root's rules first; in T3 Code it gets them at the start. `agy --agent holyagent` starts with them.

## Models

Pick **Gemini Neon** for the conversation: `agy --agent holyagent --model gemini-4-neon`, or `/model` inside it. The `light` and `default` agents run on Gemini Helium, and the `heavy` ones on the model you picked ([how](../../packages/integrations/agy/README.md#models)). Google keeps Gemini Carbon for work of many hours and for a problem Neon is stuck on: pick it with `/model` when that happens. The `heavy` agents then run on it too.

**In T3 Code**, add `--t3-code true` to the setup command, because each account there has a folder of its own ([T3 Code](../guide/t3-code.md)).

## Update

```sh
npm install -g holyagent@latest
holyagent setup agy
```

## Take it out

`holyagent setup agy --undo` removes the files setup wrote and nobody changed, in every folder. `holyagent settings set agy.enable false` does the same and keeps doctor from checking it.
