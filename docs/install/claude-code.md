# Claude Code

HolyAgent officially supports Claude Code both on your local machine and in Anthropic's cloud sessions. For other coding agents, pick a guide from [INSTALL.md](../../INSTALL.md).

## Local installation

1. Make sure Claude Code (2.1.295 or later) and Bun are installed and on your `PATH` ([requirements](requirements.md#claude-code-version)).
2. Add HolyAgent's marketplace and install the plugin:

   ```sh
   claude plugin marketplace add davidbasilefilho/holyagent
   claude plugin install holyagent@holyagent --scope user
   ```

   The `user` scope enables HolyAgent in all of your projects. If you want to try it in one repository only, pass `--scope local` instead ([scope and undo](../guide/usage.md#scope-and-undo)).

3. Start Claude Code and send your first request. On that first session, HolyAgent finishes setup automatically: it installs `ctx7` for documentation lookups if needed and fills in missing settings while keeping any values you already configured. Claude Code's built-in git instructions stay on by default. Setup then asks you once about [telemetry](../guide/telemetry.md#choosing-at-setup) and [conversation history](../guide/usage.md#claude-codes-git-instructions-and-conversation-history).

This marketplace is hosted directly from HolyAgent's GitHub repository and tracks its default branch (`main`) rather than an npm release channel.

### Preview, apply, or undo settings manually

You can preview or apply Claude Code settings without waiting for a session by running `/holyagent:setup --scope user --dry-run` inside Claude Code, or by using the npm CLI from your terminal:

```sh
holyagent setup claude --scope user --non-interactive --dry-run
```

Remove `--dry-run` to apply the changes, or pass `--undo` to remove only the unchanged settings that setup recorded adding. This command manages settings and `ctx7`; it does not install the Claude Code plugin itself. You can also supply telemetry choices directly with `--telemetry true|false`, `--telemetry-remote create|<url>|none`, and `--telemetry-autosync true|false`. Every setting setup writes is listed in [User settings](../guide/usage.md#user-settings).

### Update

Coming from 0.5.2, read [what breaks in 0.6.0](upgrade.md#what-breaks) first. Update the plugin at the same scope you installed it (or use `/plugin` inside Claude Code), then start a new session:

```sh
claude plugin update holyagent@holyagent --scope user
```

You can also enable automatic marketplace updates in `/plugin` ([Anthropic's plugin guide](https://code.claude.com/docs/en/plugins/install)). Updating the npm `holyagent` CLI does not update the Claude Code plugin.

Because Claude Code tracks the plugin by Git commit, every push to the tracked branch is an update. Running `holyagent --version` prints both the version and commit hash (for example, `0.6.0 (<commit>)`). Inside a session, `holyagent doctor` checks whether your install is behind, and session start warns you if Claude Code's marketplace cache is newer than your installed copy.

### Track `next` or `dev`

If you want to test upcoming changes before they reach `main`, `dev` has the newest version and `next` the one before it, which becomes the next stable release. Append `#next` or `#dev` when adding the marketplace:

```sh
claude plugin marketplace add davidbasilefilho/holyagent#next
claude plugin install holyagent@holyagent --scope user
```

To switch branches on an existing installation, edit `extraKnownMarketplaces.holyagent.source.ref` in `~/.claude/settings.json` (remove `ref` to return to `main`), re-add the matching marketplace address, and run `claude plugin update holyagent@holyagent --scope user`:

```json
{
  "extraKnownMarketplaces": {
    "holyagent": {
      "source": { "source": "github", "repo": "davidbasilefilho/holyagent", "ref": "dev" }
    }
  }
}
```

Never run `claude plugin marketplace remove` just to switch branches. Removing the marketplace uninstalls the plugin and deletes its persistent data folder, including any unsynced [telemetry](../guide/telemetry.md).

### Start the root by name

Setup writes `agent: "holyagent:holyagent"` to your settings whenever `agent` is unset. To start the root agent explicitly for a single session, run `claude --agent holyagent:holyagent`. Even if Claude Code starts with its default agent, the `session-start` hook still delivers HolyAgent's root rules.

## Claude Code in T3 Code

When you run Claude Code inside [T3 Code](../guide/t3-code.md), T3 threads load the plugin from your Claude Code settings and automatically enable HolyAgent's T3 Code rules (inline visuals, private secret prompts, pull request linking and watching, and running specialists as T3 child threads). To opt in to T3 Code's own settings—such as starting threads in worktrees or custom branch names—run `holyagent setup t3-code`.

## Claude Code in the cloud

Anthropic's cloud sessions read your claude.ai account settings instead of your local files:

1. Open [Claude's plugin settings](https://claude.ai/customize/plugins), add `davidbasilefilho/holyagent`, and enable HolyAgent.
2. Add [the environment setup script](#the-environments-setup-script) to your cloud environment settings.
3. Start a new cloud session.

If your account or organization blocks third-party marketplaces, stop and report the block; a setup script cannot enable the account plugin. For more background, see Anthropic's guides on [cloud plugins](https://code.claude.com/docs/en/plugins/install#cloud-session) and [cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web).

### The environment's setup script

Cloud containers read Claude Code settings once at startup. Add this line to your cloud environment's setup script, which runs before Claude Code starts:

```sh
(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) || true
```

If you picked a different [release channel](#the-release-channel), use the exact line printed by the session-start notice.

- `cd ~` prevents `bunx` from reading a repository's own `bunfig.toml` or `.npmrc`.
- `|| true` keeps a failed setup step from blocking the session from starting; any failure is reported once the session opens.

This script runs non-interactively, writes the root agent, attribution, specialist prompt cache TTL, compaction window, and root effort settings ([exact values](../guide/usage.md#user-settings)), installs `ctx7`, and checks anonymous documentation lookup. `--cloud` is enabled automatically when `CLAUDE_CODE_REMOTE=true`.

You can append optional flags to that line:

| Flag                                                                                            | What it does                                                                        |
| ----------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `--telemetry true\|false`, `--telemetry-remote <url>\|none`, `--telemetry-autosync true\|false` | Apply your telemetry choices in every new container (pass a repo URL, not `create`) |
| `--git-instructions apply`                                                                      | Turn off Claude Code's built-in git instructions (`keep` leaves them enabled)       |
| `--skip-ctx7`                                                                                   | Skip `ctx7` setup in environments that block npm or Context7                        |

Because cloud containers are temporary, this setup line is where your telemetry choices live across sessions. To sync telemetry from a cloud container, the container also needs Git push credentials for your telemetry remote ([Telemetry](../guide/telemetry.md#asking-once-per-environment)). You can also run `/holyagent:setup --cloud` inside a cloud session; its changes take effect on the next session.

### The release channel

You can choose which HolyAgent release channel your cloud setup line runs on each container start:

| Channel  | Package run                           | Meaning                                          |
| -------- | ------------------------------------- | ------------------------------------------------ |
| `latest` | `holyagent@latest`                    | Newest stable release (recommended default)      |
| `next`   | `holyagent@next`                      | One version ahead of `latest`                    |
| `dev`    | `holyagent@dev`                       | The newest version, one ahead of `next`          |
| `0.6.0`  | `holyagent@0.6.0 ... --channel 0.6.0` | Pinned exact release until you update the script |

Following `latest`, `next`, or `dev` runs new releases on that channel automatically without per-release review. Pin an exact version if you prefer a fixed build.

Set your channel once through `/holyagent:setup` in a cloud session, with `--channel <channel>`, or with `holyagent settings set releaseChannel <channel>`. Only your user config controls it. Until you choose one, the setup line runs `latest` and notes that no channel is saved yet.

### The plugin a cloud session loads

claude.ai syncs the plugin from `main`, which matches `latest`. Because claude.ai's plugin settings do not accept a `#branch` suffix, choosing `next`, `dev`, or an exact version makes setup write these entries where unset and install the matching plugin during container setup:

```json
{
  "extraKnownMarketplaces": {
    "holyagent": {
      "source": { "source": "github", "repo": "davidbasilefilho/holyagent", "ref": "dev" }
    }
  },
  "enabledPlugins": { "holyagent@holyagent": true, "holyagent@synced": false }
}
```

For an exact version, `ref` is `holyagent-<version>`. Setting `holyagent@synced` to `false` disables the synced copy so two versions do not load side by side. On `latest`, setup skips these entries because claude.ai already syncs `main`.

**Not verified:** whether `holyagent@synced: false` disables the synced copy on an account that also syncs HolyAgent from claude.ai. Installing the `dev` plugin through these entries was verified on Claude Code 2.1.348.

If a mismatched version loads, session start and the plugin's `doctor` (`FAIL plugin:`) report both versions and how to fix it. Because claude.ai caches the setup script's container image for several days, edit the setup script when you want to force a fresh `dev` build.

### When the cloud setup script fails

The cloud setup script saves its result to `~/.holyagent/cloud-setup.json` and exits 0 on step failures so your session can still open. At session start, HolyAgent reports any failed steps with their fixes, a missing setup run, an unchosen release channel, or a version mismatch between the CLI and the loaded plugin.

Dry runs, `--undo`, and local setup runs do not write a cloud status file and exit 1 on step failures. Invalid flags always fail. If Context7 hits a public rate limit (`! ctx7: ...`), the session still starts and you can rerun `/holyagent:setup` after the limit resets. Setup never adds a Context7 API key.

## Standalone skills

If you only want selected HolyAgent skills in Claude Code—without the root agent, hooks, or settings changes—install one or more standalone plugins from the same marketplace:

| Plugin      | Included skills                                           |
| ----------- | --------------------------------------------------------- |
| `design`    | `common-design`, `gui-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                               |
| `delivery`  | `delivery`                                                |
| `prompting` | `instruction-writing`                                     |

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install design@holyagent --scope user
```

Standalone copies omit all references to the root agent, specialists, and `holyagent-cli`. Install either the full `holyagent` plugin or the standalone plugins, not both. Other skills depend on the root agent and are [not published standalone](../maintain/owned-skills.md#standalone-skills). If you previously installed an older single-skill plugin (or `optimization`, now renamed `iteration`), uninstall it first with `claude plugin uninstall <name>@holyagent`.

## Verify the integration

Open a new Claude Code session and confirm four things in live use rather than just checking files on disk:

1. The plugin is enabled at the expected version.
2. The session loads the HolyAgent root agent and at least one specialist.
3. The `session-start` hook injected HolyAgent's context.
4. The root agent can open a plugin skill such as `delivery`.

For more details on how Claude Code plugins and hooks work, see [Claude Code's plugin overview](https://code.claude.com/docs/en/plugins/overview) and [Hooks](../guide/hooks.md).
