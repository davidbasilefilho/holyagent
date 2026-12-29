# Antigravity CLI

Use this guide to set up HolyAgent with `agy`, Google's Antigravity CLI. This is an initial integration tested with `agy` 1.6.4 on Linux (in both the terminal and T3 Code) using a signed-in Google account. macOS has not been verified yet; see [what is missing compared with Claude Code](../../pkg/integrations/agy/README.md#what-is-missing-compared-with-claude-code) and [what was checked](../../pkg/integrations/agy/README.md#what-was-checked).

## Install

1. Install `agy` and sign in with your Google account ([Google's Antigravity docs](https://antigravity.google/docs/)). No API key is needed.
2. Install HolyAgent and preview what setup will write:

   ```sh
   npm install -g holyagent@latest
   holyagent setup agy --dry-run
   ```

3. Run `holyagent setup agy`. Setup writes the plugin to `~/.gemini/config/plugins/holyagent`.
4. Let `agy` run `holyagent-cli` outside its sandbox by adding this permission rule to `~/.gemini/antigravity-cli/settings.json` (setup prints this snippet for you and never modifies your permission rules itself):

   ```json
   { "permissions": { "allow": ["command(holyagent-cli)"] } }
   ```

5. Start a new conversation, then confirm the install with `agy plugin list` and `holyagent doctor`.

In a terminal, the session-start hook points new conversations to HolyAgent's root instructions (you can also start the root directly with `agy --agent holyagent`).

### Using `agy` in T3 Code

T3 Code stores each Antigravity account in its own separate folder, outside `~/.gemini`. After adding your Antigravity account in T3 Code, run:

```sh
holyagent setup agy --t3-code true
```

In a T3 Code thread, the session-start hook delivers both the root instructions and [HolyAgent's T3 Code rules](../guide/t3-code.md), and later setup runs keep the T3 Code copy up to date.

### If you install Node.js with mise

HolyAgent's commands run in a folder [mise](https://mise.jdx.dev) does not trust, such as a new Git worktree, even when `node` or `bun` is mise's shim. The exception is `holyagent-cli` installed into mise's own Node with only mise's shims on your `PATH`, because then mise starts the command itself. In that case, trust the parent directory where you keep your repositories once:

```sh
mise settings add trusted_config_paths <projects-dir>
```

`holyagent doctor` warns you if this is needed.

## Models

Pick **Gemini Neon** for your main conversation (`agy --agent holyagent --model gemini-4-neon`, or switch with `/model`). HolyAgent runs `light` and `default` specialists on Gemini Helium (`model: pro`), while `heavy` specialists inherit your main conversation's model ([model details](../../pkg/integrations/agy/README.md#models)). For multi-hour or stuck tasks, switch your conversation to Gemini Carbon with `/model`; `heavy` specialists will inherit Carbon as well.

## Update and uninstall

```sh
npm install -g holyagent@latest && holyagent setup agy   # update the plugin files
holyagent setup agy --undo                               # remove unchanged plugin files
holyagent settings set agy.enable false                  # undo and turn off doctor checks
```
