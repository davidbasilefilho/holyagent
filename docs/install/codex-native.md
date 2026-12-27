# Native Codex

Use this guide when you start Codex on your own machine. If your task runs in Codex Cloud, use [the Cloud guide](codex-cloud.md). If you use OpenAI's models inside Pi, you are using Pi, so follow [T3 Code with Pi](t3-pi.md).

Codex keeps its settings in a **profile**, a folder that is `~/.codex` unless you say otherwise. HolyAgent installs into one profile.

## Install

1. Check that you have the Codex CLI, 0.177.0 or later. The specialists for engineering and review run on GPT-6.3 Astra, which needs it. The other requirements are in the [Codex startup guide](../../packages/integrations/codex/README.md).
2. Install HolyAgent with `npm install -g holyagent@latest`. Then, in a terminal, run `holyagent setup` and choose Codex. To see the plan without writing anything, preview it:

   ```sh
   holyagent setup codex --non-interactive --dry-run
   ```

3. If you agree with it, run the same command without `--dry-run`.
4. Start a new Codex process. If you chose another profile, set `CODEX_HOME` to it first.
5. In that process, check four things: the plugin, the root text in `AGENTS.md`, the specialist profiles in `agents/`, and whether it can delegate. Setup cannot change a session that is already open.

Setup uses the profile in `--codex-home <absolute-path>`, else `CODEX_HOME`, else `~/.codex` (in your user folder on Windows). It never picks `~/.holyagent/codex` by itself. Pass `--codex-home` to both the preview and the real run.

It leaves Pi, T3 Code and Claude Code alone, and never changes your credentials, sandbox or approvals. The same setup without questions, for a cloud environment's script, is `holyagent setup codex --cloud`.

## If you already have an `AGENTS.md`

Setup keeps your text and adds one marked HolyAgent block, when it can maintain that block safely. In the interactive screen you can choose to replace the file. The original is saved first, and edits you make later are kept.

In a script, setup cannot ask. If it is not clear what to do with your instructions, it fails and writes nothing. `--force` (or `-f`) chooses replacement, with a backup. Try it with `--dry-run` first.

Your delegation settings stay too, unless you choose the repair, or pass `--force`, for two disable keys that older HolyAgent versions wrote. A restriction that setup cannot verify as its own is never changed, and `--force` never skips a check.

## Telemetry

The terminal setup asks three questions once, after you apply. In a script, answer with flags: `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`. `create` makes a private GitHub repository with `gh`, in the account you are signed in to. A flag you leave out changes nothing. If `gh` is missing or signed out, you get a `!` line with the fix and setup goes on ([Telemetry](../guide/telemetry.md#choosing-at-setup)).

## Repair or review the setup later

Ask Codex to finish, repair or review HolyAgent's setup. The plugin has a `setup` skill for that. It previews first, applies when you ask it to or approve the preview, and tells you to restart Codex. It uses `--force` only when you say so.

## Codex in T3 Code

T3 Code runs the Codex you have, on the profile its provider names. If yours is not `~/.codex`, set **CODEX_HOME path** under Settings, Providers. In a thread the root also follows [the T3 Code rules](../guide/t3-code.md). They are always in its text, and it skips them anywhere else. `holyagent setup t3-code` lists the T3 Code settings you can let HolyAgent write.

**Not verified:** a Codex thread in T3 Code with these rules.

## Take HolyAgent out

```sh
holyagent settings set codex.enable false --dry-run   # show what would go
holyagent settings set codex.enable false             # take it out
```

This works on the profile in `CODEX_HOME`, else `~/.codex`. It removes the files in the profile's setup receipt (`holyagent/setup-v1.json`) that have not changed since setup wrote them: `AGENTS.md` (or only the marked block, when the rest is yours), `agents/holyagent-*.toml`, the root-only catalog, `holyagent/marketplace/**` and the receipt. A file you changed stays, with a `~` line.

Setup does not record what it wrote to `config.toml`, so the `HOLYAGENT_HOST` entry, the `holyagent-local` marketplace, the plugin and its cache stay, and a `~` line names them. To finish:

1. Remove the plugin and the marketplace with Codex's plugin commands.
2. Turn Codex off again. The marketplace files go now, because `config.toml` no longer points at them.

A profile without a receipt is left whole. `holyagent setup codex` turns the integration back on. It has no `--undo`; if you ask the `setup` skill to undo, it names what to remove and removes it only when you say so.

## After an upgrade

An upgrade can move an old marketplace skill that you never changed to a backup in `holyagent/setup-backups`. It refuses to move files you edited or that HolyAgent did not install, and it leaves your own skill folders alone. The current skills include `delivery`, for a change from its first branch to its merge, and `hillclimb`, for work measured over several tries. Use the exact new package version for the plugin's cache, and do not overwrite another cache stored under the same version.

## Standalone plugins without setup

You can take some of HolyAgent's skills without HolyAgent. They come in four plugins:

| Plugin      | Skills                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `design`    | `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                                                 |
| `delivery`  | `delivery`                                                                  |
| `prompting` | `instruction-writing`                                                       |

```sh
codex plugin marketplace add davidbasilefilho/holyagent
codex plugin add design@holyagent
```

Start a new Codex session, because skills load when it starts. In the CLI, `/plugins` opens the same list.

The marketplace follows the repository's default branch. Pass `--ref` when you add it to stay on one Git ref, and run `codex plugin marketplace upgrade holyagent` to refresh it.

These copies do not mention the root, specialists, task records or the CLI, so they work alone. The `holyagent` plugin has its own copies, which do use them. Install one or the other, and each plugin from one marketplace only, or every skill is listed twice.

If you ran `holyagent setup codex`, the same four plugins are also in the `holyagent-local` marketplace, not installed. Add one with `codex plugin add design@holyagent-local`. The `holyagent` plugin is only in that marketplace, because it needs setup.

**For maintainers.** Codex reads `.agents/plugins/marketplace.json` first and the repository's `.claude-plugin/marketplace.json` only after it (`codex-rs/core-plugins/src/marketplace.rs`), so it finds the right list. `mise run build` generates that file and the plugins under `packages/integrations/codex/dist/`, and a test fails when a committed file differs. They are kept apart from `.agents/skills`, which Codex scans for this repository's own skills. The layout follows Codex's [plugin documentation](https://developers.openai.com/plugins/build/plugins) (read on 2026-12-21): each plugin's `source.path` is relative to the repository root, and each has a root `plugin.json`, with `.codex-plugin/plugin.json` for compatibility.
