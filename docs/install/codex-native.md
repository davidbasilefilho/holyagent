# Native Codex

Use this guide when you run the Codex CLI directly on your own computer. For OpenAI's hosted Codex Cloud environments, see [Managed Codex Cloud](codex-cloud.md). If you want to use OpenAI models inside Pi, see [T3 Code with Pi](t3-pi.md).

HolyAgent installs into a single Codex **profile**—the folder named by `CODEX_HOME`, or `~/.codex` when `CODEX_HOME` is unset.

## Install

1. Install Codex CLI 0.177.0 or later, which is required so engineering and review specialists can run GPT-6.3 Astra. See the [Codex startup guide](../../packages/integrations/codex/README.md) for all prerequisites.
2. Install HolyAgent and preview what setup will write:

   ```sh
   npm install -g holyagent@latest
   holyagent setup codex --non-interactive --dry-run
   ```

   If you prefer an interactive setup screen, run `holyagent setup` in your terminal and select Codex.

3. Apply the setup with `holyagent setup codex --non-interactive`, or apply from the interactive screen.
4. Start a new Codex session. If you used a custom profile folder, export `CODEX_HOME` in that shell first.
5. Verify four things in the new session: the HolyAgent plugin is loaded, the root rules appear in `AGENTS.md`, the ten specialist profiles exist under `agents/holyagent-*.toml`, and delegation works. Setup never affects already-running sessions.

To target a specific profile, pass `--codex-home <absolute-path>` to both the preview and apply commands. Setup never chooses `~/.holyagent/codex` automatically, and it leaves Pi, T3 Code, Claude Code, credentials, sandbox, and approval settings untouched.

## Existing `AGENTS.md` and settings

Setup preserves your existing `AGENTS.md` and adds one marked HolyAgent section when it can do so safely. In interactive setup, you can also choose to replace the file while keeping a backup.

In non-interactive runs, an unclear `AGENTS.md` conflict stops setup without writing anything. To replace a conflicting file with a backup, pass `--force` (`-f`) after previewing with `--dry-run`. If your profile has a non-empty `AGENTS.override.md`, setup always stops—even with `--force`—because that file would hide HolyAgent's instructions.

Existing delegation settings stay as you set them unless you opt to repair (or pass `--force` for) two older disable keys written by earlier HolyAgent versions.

## Telemetry

Interactive setup asks three telemetry questions once after applying. In scripts, pass `--telemetry true|false`, `--telemetry-remote create|<url>|none`, and `--telemetry-autosync true|false` ([choosing telemetry at setup](../guide/telemetry.md#choosing-at-setup)). Any flag you omit leaves that setting unchanged.

## Repair or review later

At any time, you can ask Codex itself to finish, repair, or review HolyAgent's setup. Its `setup` skill previews changes first, applies only after your approval, reminds you to restart Codex, and passes `--force` only when you explicitly ask for it.

## Codex in T3 Code

T3 Code runs your local Codex CLI against its configured profile. If you use a profile outside `~/.codex`, set **CODEX_HOME path** under **Settings → Providers** in T3 Code. Inside a T3 thread, `holyagent-cli status` provides [the T3 Code rules](../guide/t3-code.md). To opt in to T3 Code's own settings, run `holyagent setup t3-code`.

**Not verified:** a live Codex thread in T3 Code using these rules has not yet been tested end to end.

## Uninstall

Turn Codex off and remove unchanged files recorded by setup:

```sh
holyagent settings set codex.enable false --dry-run   # preview what will be removed
holyagent settings set codex.enable false             # remove recorded files
```

This acts on `CODEX_HOME` (or `~/.codex`) and removes unchanged files that setup wrote: `AGENTS.md` (or just HolyAgent's marked section), `agents/holyagent-*.toml`, the root-only catalog, `holyagent/marketplace/**`, and the setup receipt. Any file you edited stays, with a `~` notice naming it.

Because setup does not record edits to `config.toml`, the `HOLYAGENT_HOST` entry, the `holyagent-local` marketplace, the plugin, and its cache stay until you:

1. Remove the HolyAgent plugin and `holyagent-local` marketplace with Codex's plugin commands.
2. Run `holyagent settings set codex.enable false` once more so the remaining marketplace files are cleaned up.

`holyagent setup codex` does not have an `--undo` flag. To re-enable Codex later, simply run `holyagent setup codex` again.

## Upgrading from an earlier version

Upgrades automatically back up unchanged legacy skills to `holyagent/setup-backups` and remove unchanged pre-0.5.2 per-role agent profiles, keeping any file you edited. Always keep the Codex plugin cache matched to your installed HolyAgent version.

## Standalone plugins without setup

If you want only selected HolyAgent skills in Codex—without the root agent or full setup—install one or more standalone plugins from the GitHub marketplace:

| Plugin      | Included skills                                           |
| ----------- | --------------------------------------------------------- |
| `design`    | `common-design`, `gui-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                               |
| `delivery`  | `delivery`                                                |
| `prompting` | `instruction-writing`                                     |

```sh
codex plugin marketplace add davidbasilefilho/holyagent
codex plugin add design@holyagent
```

Restart Codex so the skills load (or manage them with `/plugins` in the CLI). Pass `--ref` to pin a Git ref, and update later with `codex plugin marketplace upgrade holyagent`.

Install either the standalone plugins or the full `holyagent` plugin (from `holyagent-local` created by `holyagent setup codex`), not both, so skills do not appear twice.

## For maintainers

Codex reads `.agents/plugins/marketplace.json` before `.claude-plugin/marketplace.json`. Running `mise run build` generates `.agents/plugins/marketplace.json` and `packages/integrations/codex/dist/`.
