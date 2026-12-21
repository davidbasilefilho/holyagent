# Claude Code

HolyAgent maintains official support for its Claude Code integration. Claude Code itself is built by Anthropic. Use this route for Claude Code locally or in an Anthropic-hosted Claude Code cloud session, not for managed Codex Cloud or the Pi provider in T3 Code.

## Local installation

1. Keep a compatible Claude Code and Bun on PATH. Use Anthropic's [install and update instructions](https://code.claude.com/docs/en/setup) if the host is missing or too old. See [minimum features and versions](requirements.md#claude-code-version), not the exact version CI happens to test.
2. Choose the intended [Claude scope](../guide/usage.md#install-scopes). For example, use `user` across your projects or `local` only in this repository. Add HolyAgent's marketplace and install the plugin through Claude Code:

   ```sh
   claude plugin marketplace add davidbasilefilho/holyagent
   claude plugin install holyagent@holyagent --scope user
   ```

   This unpinned GitHub marketplace follows the repository's default branch. It does not select an npm dist-tag. Keep a working install and its channel unless the user explicitly chooses to change them. HolyAgent's marketplace is not Anthropic's official marketplace.

3. Setup repairs itself: when ctx7 or a required settings key is missing, SessionStart adds a line and the model loads the `holyagent:setup` skill before your task. It installs ctx7 and merges the missing keys at once, because installing the plugin opted into them, and asks nothing: Claude Code's built-in git instructions stay in force, and the root's rules govern only where the two differ ([usage.md](../guide/usage.md#opinionated-by-design)). To review or undo settings in a scope yourself, run `/holyagent:setup --scope user --dry-run` or `--undo` once the plugin is loaded. If the public HolyAgent CLI is already installed, the equivalent settings preview is:

   ```sh
   holyagent setup claude --scope user --non-interactive --dry-run
   ```

   Omit `--dry-run` only when the scoped changes are authorized. Setup fills missing keys and preserves existing values, including your own `includeGitInstructions`. It takes `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`, and `/holyagent:setup` asks those three choices once through the question tool ([Telemetry](../guide/telemetry.md#choosing-at-setup)). It does not install the Claude Code plugin or prove that it loaded.

4. To update, use Claude Code's Installed tab to update the plugin or `claude plugin update holyagent@holyagent --scope user` with the original scope. Use its marketplace controls to refresh the listing or opt into auto-update. Start a fresh session when verifying an update. Updating the npm CLI does not update the Claude plugin. [Install scopes and updates](https://code.claude.com/docs/en/plugins/install)

For an explicit local root launch, use `claude --agent holyagent:holyagent` in the selected project after enabling the plugin. Check the startup header. Claude Code deprecates choosing the main agent from a plugin's own settings, so `holyagent setup` writes `agent: "holyagent:holyagent"` to your settings where `agent` is unset; a different agent you chose stays. The plugin keeps its own setting for older hosts and its SessionStart fallback when Claude starts with the default agent. [Run a session as a named agent](https://code.claude.com/docs/en/sub-agents#use-subagents)

## Claude Code in the cloud

Anthropic documents account-level plugin access for its hosted sessions. If the account permits adding a marketplace, add `davidbasilefilho/holyagent` in [Claude plugin settings](https://claude.ai/customize/plugins), enable HolyAgent there, and start a fresh Claude Code cloud session. An existing local or user-scope installation does not carry over. Repository settings may supply documented project configuration where the session reads them, but a settings entry alone is not an installation receipt. Do not change account or organization controls to get around a disallowed marketplace. [Plugins in cloud sessions](https://code.claude.com/docs/en/plugins/install#cloud-session) · [Cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web)

Use the existing cloud environment's Bun to run the plugin's hooks. A setup script or a project settings file does not by itself enable an account plugin or verify native discovery. Follow the same account marketplace for updates and verify the selected version in a new session.

### The environment's setup script

The plugin cannot set the user settings HolyAgent needs, and a running cloud session cannot change the ones it already read. The claude.ai environment can: its setup script runs as root before Claude Code starts, and the `~/.claude/settings.json` it writes is read by every session started afterwards (measured on 2026-12-07 with Claude Code 2.1.337). In the environment's settings, add this line as the setup script:

```sh
(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) || true
```

Use the line exactly as the SessionStart notice, `holyagent doctor` and the `/holyagent:setup` skill print it: it runs `latest`, the recommended default, so it never needs editing after a release, and it follows the [release channel](#the-release-channel) you chose. Its `|| true` keeps a failed run (the registry unreachable, a release that does not start) from stopping the session from starting; the run records its outcome and the SessionStart line reports a failed or missing run ([below](#when-the-script-fails)). The `cd ~` in a subshell keeps `bunx` away from a `bunfig.toml` or `.npmrc` in the working directory, which can be a repository checkout whose files could redirect the package registry. `/holyagent:setup --cloud` runs the same setup from inside a session through the plugin's own CLI; the settings it writes apply from the next session. Codex Cloud has its own route ([Managed Codex Cloud](codex-cloud.md)); the two are side by side in [Cloud setup by harness](../guide/setup-surfaces.md#cloud-setup-by-harness).

`--cloud` is chosen automatically when `CLAUDE_CODE_REMOTE=true`. The command never prompts. It writes `attribution`, `subagentPromptCacheTtl`, `agent: "holyagent:holyagent"`, `autoCompactWindow: 400000` and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97"` where they are unset and never over a value you set, and it installs ctx7 and checks anonymous documentation like any other setup. On the `latest` channel, or while none is chosen, it writes no `extraKnownMarketplaces` or `enabledPlugins`: claude.ai syncs the plugin itself, and a second install from the GitHub marketplace is redundant. On `dev` or an exact version it writes them, so the session loads that release's plugin ([below](#the-plugin-a-cloud-session-loads)). Claude Code's git instructions stay in force; append `--git-instructions apply` to drop them, and `--git-instructions keep` is accepted and writes nothing. Telemetry is not set unless you append `--telemetry true|false`, `--telemetry-remote <url>|none` or `--telemetry-autosync true|false`; the container is lost with each session, so the flags on this line are the only answers a new session finds. Give the URL of the repository, not `create`: it makes the repository once and fails on the second container when the name is taken. The URL also reaches the repository the hooks record into, whatever the plugin's data folder is called ([Telemetry](../guide/telemetry.md#asking-once-per-environment)). A sync from the fresh container needs git push access to that repository from the container; HolyAgent only sets the remote and provides no credential. A missing or signed-out `gh` prints a `!` line and the run still exits 0 ([Telemetry](../guide/telemetry.md#choosing-at-setup)).

### The release channel

The release channel is the release the line runs as root every time a container starts. It is a saved answer, asked once and only in a claude.ai cloud session, because only the environment's setup line uses it: the `/holyagent:setup` skill puts the question when SessionStart names `release channel` among the open questions, with the other answers (`holyagent-cli setup status` lists it there and nowhere else); no local session and no terminal setup asks it; and `--channel latest|dev|<version>` answers it on a line, wherever it is given. A run started as `bunx holyagent@latest` or `@dev` names that release in its `~ channel: not chosen yet (this run was started as holyagent@dev, which is not saved); ...` line but saves nothing unasked. It is `releaseChannel` in `~/.holyagent/config.json` (`holyagent settings set releaseChannel dev`), and only the user file decides it, because a repository must not point the environment's script at another release.

| Channel  | The line runs                         | What it means                                                                                                                                         |
| -------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `latest` | `holyagent@latest`                    | The newest stable release at each container start, as root. The recommended default. A release reaches the next session without a change to the line. |
| `dev`    | `holyagent@dev`                       | The newest prerelease at each container start, as root, for trying what is next.                                                                      |
| `0.5.0`  | `holyagent@0.5.0 ... --channel 0.5.0` | That exact release, which never changes until you change it. A new release reaches the environment only when you change the line.                     |

An answer is stated on the line as `--channel <channel>`, so the run records it whatever `bunx` does with its environment. With no answer the line runs `latest` and carries no flag, and the run says so (`~ channel: not chosen yet; the cloud setup line runs latest`). Two things differ from a pinned line, which earlier versions printed: a pin goes stale after every release and had to be edited by hand, and `latest` and `dev` run a release no one reviewed when a container starts. What the pin guarded against, a broken release going unseen, is covered by visibility instead ([below](#when-the-script-fails)); choose an exact version when you want the pin back. On `latest` claude.ai syncs the plugin from the repository's main branch on its own, so the plugin and the CLI the line runs can be different releases; on `dev` and an exact version the run makes the session load the plugin of that release too.

### The plugin a cloud session loads

The CLI the line runs as root and the plugin the session loads are two things. claude.ai syncs the plugin from the account, and its plugin settings page takes only `owner/repo` or a Git URL (`davidbasilefilho/holyagent#dev` is refused), so the account route cannot pin a branch or a tag. The setup run does it in the user settings instead. With the channel `dev` or an exact version it writes, where unset:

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

The `ref` is `dev` for the dev channel and the release tag `holyagent-<version>` for an exact version, so `--channel 0.5.0` loads the plugin of `holyagent-0.5.0`. `holyagent@synced: false` switches off the copy claude.ai syncs, which follows main, so that the two do not load side by side. The `latest` channel writes neither entry: the synced plugin is the one that loads. The marketplace and plugin entries work with no synced copy at all, so the synced HolyAgent can be turned off in the account. A value you set stays (a `holyagent@synced` you left on is reported as kept), an entry setup wrote is replaced when the channel changes and nothing has edited it since, and `holyagent setup claude --undo` removes only what setup recorded writing. Claude Code reads the settings once, so the plugin changes from the next new session.

That `holyagent@synced: false` switches the synced copy off in a cloud session is not verified. The marketplace add and install that write these entries were tried with Claude Code 2.1.348 and install the dev build. When the loaded plugin is not the channel's release, `holyagent doctor` prints `FAIL plugin:` and the SessionStart line says so; either one names the channel's setup line and, when that line already runs, the synced plugin to turn off in the claude.ai plugin settings. The comparison is between the `major.minor.patch` of the plugin and of the release the last setup run recorded, because a dev build is published as `0.5.1-dev.<date>.<commit>` and its plugin says `0.5.1`. A dev branch whose version was not bumped since the last release carries the same number as main, which this check cannot tell apart.

### When the script fails

A cloud run exits 0 beside a failed step (a non-zero exit stops the session from starting), and the line's `|| true` does the same for a `bunx` that never reaches setup. Neither would be seen, so the run leaves a record, `~/.holyagent/cloud-setup.json` (the release that ran, the saved channel and the `!` line of each failed step; a dry run, an undo and a run outside the cloud leave none), and the SessionStart line of the next cloud session reads it:

- a failed run: one line with the failed steps (each `!` line names its fix) and the instruction to load the setup skill; a new session runs the script again;
- no record: the script did not run `holyagent setup claude --cloud` in this container, or ran a release that keeps no record; the line names the script, unless the incomplete-setup line already does;
- a clean run whose channel is not chosen: one line that says the line runs `latest` and that the skill asks once;
- a clean run on `dev` or an exact version whose loaded plugin is not that release (see [the plugin a cloud session loads](#the-plugin-a-cloud-session-loads)): one line with the two versions and the fix, only from a plugin that carries this check;
- any other clean run with a chosen channel adds nothing.

Codex Cloud has no SessionStart hook, so a failed Codex run is seen only in the script's log.

- A session that is already running keeps the settings it started with. Settings written during it, by `holyagent setup` or `holyagent doctor --fix`, apply only to sessions started afterwards.
- While setup is incomplete, the SessionStart notice and `holyagent doctor` say so and name this line. They stop once the settings and ctx7 are in place, and a cloud check does not ask for the plugin entries.
- While the telemetry choice is not saved, the SessionStart notice adds one line that tells the root to load `/holyagent:setup`. In a cloud session it asks the three questions, applies the answers in the session and saves them as flags on this line, through the host's environment tool when the session has one (the person approves a card) and otherwise as the line to paste. The line stops once a script run writes `telemetry.enable`; `HOLYAGENT_TELEMETRY=off` set on the environment ends it too.
- A setup script that exits non-zero stops the session from starting, so the environment script's apply run (`--cloud`, or a run with `CLAUDE_CODE_REMOTE=true` outside a session) reports a failed step with its `!` line and a closing `~ cloud:` note and still exits 0; a dry run, an undo and a run inside a session exit 1 as anywhere else. The other steps run as usual, and a bad command line is still a usage error. Without `--cloud`, outside a cloud session, `setup` exits 1 when any step fails. `holyagent doctor` still fails for what is missing, such as a lacking settings key or a ctx7 that is not installed; it checks that ctx7 is installed, not the documentation lookup.
- Context7's public allowance can run out. The ctx7 step then prints `! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded` (a spent short-term limit reads `the public rate limit was reached`) and the session starts anyway. Run `/holyagent:setup` once the allowance resets to check documentation again. Setup never adds a Context7 API key. If the environment's network blocks the package registry or Context7, add `--skip-ctx7` to leave readiness unverified without trying.

## Standalone skills

A skill that needs no root agent, CLI or HolyAgent state installs on its own, without the root, its hooks, its settings or the rest of HolyAgent. The marketplace groups these skills into one plugin per category:

| Plugin      | Skills                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `design`    | `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                                                 |
| `delivery`  | `babysit`, `user-busy`, `version-control`                                   |
| `prompting` | `instruction-writing`                                                       |

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install design@holyagent --scope user
```

Claude loads each skill by its description, and `/design:web-design` (or `/iteration:hillclimb`, `/delivery:babysit`) invokes one by hand. Install only the categories you want: each installed skill adds its description to every session. The `holyagent` plugin does not need to be installed, and installing it does not install these plugins; the root plugin ships its own copies of the same skills, which keep the orchestration (a design brief goes to the user through the question tool and checks go to specialists, and `hillclimb` records the criteria and baseline on the Intent), while these plugins' copies name no root, specialist, Intent, Assignment or CLI. The root-internal skills, which depend on the root's state or serve only the root, are not published on their own ([the list](../maintain/owned-skills.md#standalone-skills)). If you installed one of the earlier single-skill plugins (such as `hillclimb@holyagent`), uninstall it with `claude plugin uninstall <name>@holyagent` and install its category instead. The plugin formerly named `optimization` is now `iteration`; install it under the new name. [Which skill is which](../maintain/owned-skills.md#standalone-skills)

## Verify the integration

Check the enabled plugin and its version in the host first. Verify that the new session has the HolyAgent root and a named specialist, that a session hook supplies HolyAgent context, and that the root can load an applicable skill such as `babysit` from the installed plugin. Exercise the applicable feature rather than counting files. HolyAgent ships the Claude family's skills as native plugin skills (`skills/<name>/SKILL.md`, loaded through the Skill tool as `holyagent:<name>`) and routes each to the roles that use it. Pi lists the active model family's skills natively through its package, and Codex ships its family's skills as native plugin skills. Packaging checks verify shipped instructions, agents and hooks, not native startup or execution in the hosted service.

If the host cannot show a component or an action is blocked, report the missing evidence without switching harnesses. [Plugin components](https://code.claude.com/docs/en/plugins/overview) · [HolyAgent hooks](../guide/hooks.md)
