# Claude Code

HolyAgent maintains official support for its Claude Code integration, on your machine and in Anthropic's cloud. Claude Code itself is built by Anthropic. If you use Codex Cloud or Pi in T3 Code, pick another guide from [INSTALL.md](../../INSTALL.md).

## Local installation

1. Check that you have Claude Code and Bun on your `PATH`. If Claude Code is missing or too old, use [Anthropic's instructions](https://code.claude.com/docs/en/setup). The minimum is in [requirements](requirements.md#claude-code-version).
2. Add the marketplace and install the plugin:

   ```sh
   claude plugin marketplace add davidbasilefilho/holyagent
   claude plugin install holyagent@holyagent --scope user
   ```

   `user` covers all your projects. Use `local` for only this repository, or see [the other scopes](../guide/usage.md#install-scopes).

3. Start Claude Code and ask for something. The first session finishes the setup by itself: it installs ctx7 and adds the settings that are missing, without asking, because installing the plugin is what opted you in. It keeps the values you already have, and Claude Code's own git instructions [stay on](../guide/usage.md#claude-codes-git-instructions-stay-and-the-roots-rules-win-where-they-differ). It then asks you once about [telemetry](../guide/telemetry.md#choosing-at-setup).

This is HolyAgent's own marketplace, not Anthropic's. It follows the repository's default branch, not an npm channel. If you already have a working install, keep it and its channel unless you want to change them.

### See or change the settings yourself

Inside Claude Code, `/holyagent:setup --scope user --dry-run` shows what setup would write, and `--undo` takes it back. If you have the `holyagent` command from npm, this shows the same:

```sh
holyagent setup claude --scope user --non-interactive --dry-run
```

Leave out `--dry-run` to apply it. This command does not install the Claude Code plugin or prove that it loaded. You can answer the telemetry questions with `--telemetry true|false`, `--telemetry-remote create|<url>|none` and `--telemetry-autosync true|false`. Every key is explained in [User settings](../guide/usage.md#user-settings).

### Update

Run this with the scope you installed at, or use the Installed tab in Claude Code's `/plugin`, and start a new session:

```sh
claude plugin update holyagent@holyagent --scope user
```

You can also turn on auto-update for the marketplace in `/plugin` ([Anthropic's guide](https://code.claude.com/docs/en/plugins/install)). Updating the npm package does not update the plugin.

Claude Code names the installed version after a commit, such as `dcac796d8430`, so every push to the branch you follow is an update. In a session, `holyagent --version` prints it with the release it belongs to: `0.5.1 (dcac796d8430)`.

To know whether you are behind, ask for `holyagent doctor` in a session. Its `plugin update:` line asks the repository, and names the command when there is something new. The start of a session tells you too, when Claude Code refreshed the marketplace and the plugin was not updated after it.

**If you installed 0.5.0 or an early 0.5.1**, run that command once. Until then your copy cannot tell you that it is behind.

### Try the development version

Two branches have what is not released yet: `next` the coming release while it is being finished, and `dev` the one after it. While nothing has started for the one after, both are the same. To install from one of them instead of the default branch, name it after the `#`:

```sh
claude plugin marketplace add davidbasilefilho/holyagent#next
claude plugin install holyagent@holyagent --scope user
```

The [update command](#update) is the same on both.

**To change a branch you already follow**, first edit the `ref` of the marketplace in `~/.claude/settings.json`, because Claude Code refuses an address that differs from that entry. To go back to releases, take `ref` out:

```json
{
  "extraKnownMarketplaces": {
    "holyagent": {
      "source": { "source": "github", "repo": "davidbasilefilho/holyagent", "ref": "dev" }
    }
  }
}
```

Then add the same address again and update:

```sh
claude plugin marketplace add davidbasilefilho/holyagent#dev     # without #dev for releases
claude plugin update holyagent@holyagent --scope user
```

Do not use `claude plugin marketplace remove` to change it: that uninstalls the plugin and deletes its data, your unsynced [telemetry](../guide/telemetry.md) included.

### Start the root by name

Setup makes HolyAgent's root the main agent of your sessions, unless you chose another. To start it yourself in one project, run `claude --agent holyagent:holyagent` and check the header ([named agents](https://code.claude.com/docs/en/sub-agents#use-subagents)). If Claude starts with its default agent, the plugin's session-start hook still brings in the root's rules.

## Claude Code in T3 Code

Threads load the plugin you installed above. Inside one, the root also follows [the T3 Code rules](../guide/t3-code.md): visuals in the thread, private cards for secrets, and pull requests linked and watched by T3 Code. `holyagent setup t3-code` lists the T3 Code settings you can let HolyAgent write.

## Claude Code in the cloud

A cloud session reads your claude.ai account, not your computer, so a local install does not carry over.

1. In [Claude's plugin settings](https://claude.ai/customize/plugins), add the marketplace `davidbasilefilho/holyagent` and enable HolyAgent.
2. In the environment's settings, add [the setup script](#the-environments-setup-script) below.
3. Start a new cloud session.

If your account or organization does not allow the marketplace, do not work around it. A setup script or a project's settings file does not enable the account's plugin, or prove that a session loaded it. The environment's own Bun runs the hooks. Updates come through the same marketplace, so check the version in a new session. Anthropic explains [plugins in cloud sessions](https://code.claude.com/docs/en/plugins/install#cloud-session) and [cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web).

### The environment's setup script

A cloud session reads its settings once, when it starts, and the plugin cannot write them in time. The environment's setup script can. It runs as root before Claude Code, and every session started afterwards reads what it wrote (measured on 2026-12-07 with Claude Code 2.1.337). Add this line:

```sh
(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) || true
```

Copy it as the session-start notice prints it, since that one follows the [release channel](#the-release-channel) you chose. You do not have to edit it after a release.

- **`|| true`** keeps a failed run from stopping your session. The next session [tells you about the failure](#when-the-script-fails).
- **`cd ~`** matters for safety. `bunx` reads `bunfig.toml` and `.npmrc` from the current folder, which can be a repository, and those files could point it at another package registry.

It asks nothing. It writes the root agent, `attribution`, `subagentPromptCacheTtl`, the compaction window and the root's effort ([the values](../guide/usage.md#user-settings)). It keeps the values you set, except the effort, installs ctx7 and checks that documentation works without an account. `--cloud` is implied when `CLAUDE_CODE_REMOTE=true`.

Things you can add to the line:

| Add                                                                                             | To                                                                              |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `--telemetry true\|false`, `--telemetry-remote <url>\|none`, `--telemetry-autosync true\|false` | Answer the telemetry questions for every new session                            |
| `--git-instructions apply`                                                                      | Drop Claude Code's own git instructions (`keep` is accepted and writes nothing) |
| `--skip-ctx7`                                                                                   | Skip ctx7 when the environment's network blocks the registry or Context7        |

A container is lost when its session ends, so this line is the only place a new session finds your telemetry answers. Give the repository's URL, not `create`, which works once and then fails because the name is taken. To sync, the container also needs git push access to that repository; HolyAgent sets only the remote and gives no credential ([Telemetry](../guide/telemetry.md#asking-once-per-environment)). A missing or signed-out `gh` prints a `!` line and does not stop the session.

`/holyagent:setup --cloud` runs the same setup from inside a session. Settings written there apply from the next one. Codex Cloud has [its own guide](codex-cloud.md); [this table](../guide/setup-surfaces.md#cloud-setup-by-harness) puts the two side by side.

### The release channel

The channel is the release that the line runs, as root, each time a container starts. You choose it once:

| Channel  | The line runs                         | What it means                                                                                         |
| -------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `latest` | `holyagent@latest`                    | The newest stable release. The recommended default. New releases reach the next session by themselves |
| `next`   | `holyagent@next`                      | The coming release while it is being finished, updated with each change                               |
| `dev`    | `holyagent@dev`                       | The release after that one, still in development                                                      |
| `0.5.0`  | `holyagent@0.5.0 ... --channel 0.5.0` | Exactly that release, until you change the line                                                       |

`latest`, `next` and `dev` run a release that you have not reviewed. If that worries you, use an exact version, and remember that it goes stale until you edit it.

The setup skill asks for the channel in a cloud session, because only the cloud line uses it. You can also answer with `--channel latest|next|dev|<version>`, or save it with `holyagent settings set releaseChannel dev`. Only your own config decides it, so a repository cannot point your environment at another release. The chosen channel is written on the line as `--channel <channel>`. Until you choose, the line runs `latest` and says so (`~ channel: not chosen yet; the cloud setup line runs latest`). Running `bunx holyagent@dev` by hand does not choose it for you.

### The plugin a cloud session loads

The line runs HolyAgent's command. The plugin your session loads is something else: claude.ai syncs it from the repository's main branch. On `latest` that is the one you get, so the two can be different releases for a while.

claude.ai's plugin settings accept only `owner/repo` or a Git URL, and refuse a branch such as `davidbasilefilho/holyagent#dev`. So on `next`, `dev` or an exact version, setup picks the plugin through your settings. It writes this where unset:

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

For an exact version, `ref` is its tag, such as `holyagent-0.5.0`. `holyagent@synced: false` is there to switch off the copy that claude.ai syncs, so the two do not load together. A value you set stays, and the report says so. When you change the channel, setup replaces its own entry if nobody edited it, and `holyagent setup claude --undo` removes only what setup wrote. The change reaches the next new session.

Setup also installs that plugin while the environment is prepared. With the settings alone, Claude Code fetches it in the background after the session opens, so the first turn, and sometimes the whole session, runs without HolyAgent. On `latest` setup installs nothing, because the plugin comes from claude.ai.

**Not verified:** that `holyagent@synced: false` really switches the synced copy off in a cloud session. Installing the dev plugin through these entries did work, with Claude Code 2.1.348. The entries also work with no synced copy, so you can turn it off in your account. What would settle it is a cloud session of an account that syncs HolyAgent, with these entries written.

If the wrong release loads, the session-start line and the plugin's doctor (`FAIL plugin:`) tell you. They name the line to use or, if you already use it, the synced plugin to turn off. That check compares `major.minor.patch` only: a dev build is published as `0.5.1-dev.<date>.<commit>` and its plugin says `0.5.1`. The doctor's `plugin update:` line compares commits, so it is the one that tells an old `dev` from the newest. A cloud session starts with the plugin the setup script installed, and claude.ai keeps the result of that script for some days, so on `dev` it can be a few days old. Any edit to the script makes the next session run it again.

### When the script fails

A failed step does not stop your session. The run writes its outcome to `~/.holyagent/cloud-setup.json`, and the next session's first line tells you:

| What happened                                           | What you see                                                             |
| ------------------------------------------------------- | ------------------------------------------------------------------------ |
| A step failed                                           | The failed steps, each with its fix. A new session runs the script again |
| The script did not run, or ran a release with no record | A line that names the script                                             |
| It ran, and you have not chosen a channel               | A line that says it runs `latest` and that you will be asked once        |
| It ran, and the loaded plugin is another release        | Both versions and the fix, when the loaded plugin has this check         |
| It ran, and all is well                                 | Nothing                                                                  |

A dry run, an undo and a run outside the cloud write no record.

**Settings changed during a session** apply only to sessions started afterwards. That includes what `holyagent setup` and the doctor's `--fix` write.

**Exit codes.** A script that exits with an error stops the session from starting. So the environment's run reports failed steps with `!` lines and a `~ cloud:` note, and exits 0. A dry run, an undo and a run inside a session exit 1 when a step fails, and so does setup on your own machine. A wrong command line is always an error. The plugin's doctor still fails for a missing key or ctx7; it does not test the documentation lookup.

**Context7 can run out.** You then see `! ctx7: anonymous ctx7 library lookup failed: the public usage quota was exceeded`, or `the public rate limit was reached`, and the session starts anyway. Run `/holyagent:setup` after the allowance resets. Setup never adds a Context7 API key.

**Telemetry not answered.** One line asks the root to run the setup skill. The skill asks the three questions and saves your answers on the script line, through the environment tool when the session has one (you approve a card), or as a line for you to paste. The line stops once a script run writes `telemetry.enable`, or when you set `HOLYAGENT_TELEMETRY=off` on the environment.

## Standalone skills

You can take some of HolyAgent's skills without HolyAgent. They come in four plugins, with no root, hooks or settings:

| Plugin      | Skills                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `design`    | `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                                                 |
| `delivery`  | `babysit`, `version-control`                                                |
| `prompting` | `instruction-writing`                                                       |

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install design@holyagent --scope user
```

Claude loads a skill when its description fits. You can also call one, as in `/design:web-design`. Install only the ones you want, because each skill adds its description to every session.

The `holyagent` plugin has its own copies of these skills, which work with the root, its specialists and its records. The standalone copies mention none of that. Neither install brings the other. The remaining skills depend on the root and [are not published alone](../maintain/owned-skills.md#standalone-skills).

If you have an older one-skill plugin, such as `hillclimb@holyagent`, remove it with `claude plugin uninstall <name>@holyagent` and install its group. The plugin once called `optimization` is now `iteration`.

## Verify the integration

In a new session, check that:

1. Claude Code shows the plugin enabled, at the version you expect.
2. The session has the HolyAgent root and at least one named specialist.
3. A session hook added HolyAgent's context.
4. The root can load a skill from the plugin, such as `babysit`.

Try the thing you installed it for; do not count files. HolyAgent's packaging checks cover the instructions, agents and hooks it ships, not native startup or execution in the hosted service.

If Claude Code cannot show one of these, or blocks an action, say which evidence is missing. Do not switch to another tool to get around it. See [Claude Code's plugin overview](https://code.claude.com/docs/en/plugins/overview) and [HolyAgent's hooks](../guide/hooks.md).
