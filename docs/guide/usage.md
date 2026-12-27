# Using HolyAgent

This page takes you from installing HolyAgent to working with it every day: what to ask for, what it writes to your settings, how to change or undo that, and why the defaults are what they are.

A few words come up everywhere. The **root** is the main agent, the one you talk to. A **specialist** is an agent the root gives one bounded piece of work. An **Intent** is the written record of what you asked for, and an **Assignment** is the record of one piece of work under it.

## Install

Pick the guide for the tool you work in:

| You use                                         | Follow                                                                                                   |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Claude Code, on your machine or in its cloud    | [Claude Code guide](../install/claude-code.md)                                                           |
| T3 Code with Pi behind it                       | The steps below                                                                                          |
| Codex, started on your own machine              | [Native Codex guide](../install/codex-native.md)                                                         |
| The Antigravity CLI, `agy`                      | [Antigravity guide](../install/antigravity.md)                                                           |
| Codex Cloud (untested, pull requests welcome)   | [One line in the environment's Install script](../install/codex-cloud.md#the-setup-script-line)          |
| Browser and desktop control in any of the above | [Browser and desktop controls](setup-surfaces.md), since each app has its own switches and its own rules |

The maintainer has not tested the Codex Cloud route and does not plan to; local Codex stays supported.

### T3 Code with Pi

T3 Code is the interface, and Pi is the engine behind it. Commands in the terminal install and configure Pi, but you start your work in T3 Code. A Pi session on its own is not the supported way in.

1. Install [T3 Code](https://github.com/pingdotgg/t3code) and open it once, so it creates its settings folder. You also need [Bun](https://bun.sh), Node.js 22.19 or newer, Git, and the GitHub CLI (`gh`) signed in. On Windows, install Git for Windows. The full list is in [requirements](../install/requirements.md).
2. Keep a compatible Pi on your `PATH`. If you have none, use the [official Pi installer](https://docs.pi.dev/latest/quickstart) or run `npm install -g --ignore-scripts @earendil-works/pi-coding-agent@latest`. To update an old one, use the method you installed it with, and compare versions first so you do not downgrade.
3. Install HolyAgent for your user, with the [version](https://www.npmjs.com/package/holyagent?activeTab=versions) you want in place of `<version>`:

   ```sh
   npm install -g holyagent@<version>
   holyagent --version
   holyagent setup pi --scope user
   ```

   This gives you two commands: `holyagent`, for you, and [`holyagent-cli`](agent-cli-output.md), for the agent. Setup then registers the package with the Pi on your `PATH`. If the commands are missing, open a fresh terminal.

4. Look over the [setup screen](#the-t3-code-setup-screen), apply it, and check the result with `holyagent doctor --scope user`. Restart T3 Code. If Pi is not in the provider picker, check that it is enabled and that T3 Code finds the same `pi` as your terminal.
5. [Sign in to your model provider](../pi/providers.md), then open a thread with the Pi provider in a repository you trust. The thread needs [Full access](../pi/t3-code.md#full-access-is-required). If you cannot give it that, leave HolyAgent off for that thread.
6. Ask for something small. The [T3 Code notes](../pi/t3-code.md) say what to expect and what is [not verified yet](../pi/t3-code.md#to-verify). Pi's live todo list is not shown in T3 Code, so ask the root for its task list.

Other package managers work too:

- **Bun:** run `bun add -g holyagent@<version>` instead of the npm command.
- **mise:** in a POSIX shell, run `MISE_NPM_PACKAGE_MANAGER=npm mise use --global npm:holyagent@<version>`, then `mise exec -- holyagent --version` and `mise exec -- holyagent setup pi --scope user`. See [mise's npm settings](https://mise.jdx.dev/configuration/settings.html#npm-package-manager).

For release 0.3.4, use [its own quickstart](https://github.com/davidbasilefilho/holyagent/blob/holyagent-0.3.4/docs/usage.md#install). Release notes are on [GitHub](https://github.com/davidbasilefilho/holyagent/releases).

### Check that it is running

A version number, a dry run or a setup report proves only that step. None of them attaches HolyAgent to a thread that is already open.

- **T3 Code:** open a new thread with the Pi provider and check that the root answers there.
- **Native Codex:** prepare the profile before you start Codex, then check that the new process sees the HolyAgent plugin and the root text in `AGENTS.md`.
- **Claude Code:** see [Verify the integration](../install/claude-code.md#verify-the-integration).

### Keep it up to date

| Command                      | What it does                                                             |
| ---------------------------- | ------------------------------------------------------------------------ |
| `holyagent doctor`           | Checks T3 Code, Pi, Bun and ctx7                                         |
| `holyagent update --dry-run` | Shows what an update would change                                        |
| `holyagent update`           | Updates the Pi package and the global commands, keeping the registration |

Pass `--version <version>` for an exact stable version, and restart T3 Code afterwards. An existing `npm:` registration in Pi updates both copies of the package.

In your terminal, `holyagent doctor` does not read Claude Code's settings. The Claude Code plugin carries its own doctor that does, and the agent runs it for you in a session.

### Choose what setup configures

`holyagent install` is another name for `holyagent setup`. What it touches depends on what you name:

| Command                  | What it configures                                                                                                           |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------- |
| `holyagent setup`        | In a terminal, a screen where you pick Pi, Claude Code and Codex and review everything together. Without a terminal, only Pi |
| `holyagent setup pi`     | Pi and T3 Code                                                                                                               |
| `holyagent setup claude` | The [Claude Code settings](#user-settings). Install the plugin first                                                         |
| `holyagent setup codex`  | One native Codex profile                                                                                                     |

These flags work on all of them:

- `--dry-run` shows the changes and writes nothing.
- `--non-interactive` skips the screen, for scripts. It uses your flags, and [the defaults](../pi/configuration.md#features) for the rest.

**Pi.** Setup registers your installed package when no registration exists. If another HolyAgent package is already registered, an unattended run keeps it. The interactive one can replace one registration in the scope you chose, and removes the old entry only after the new package is installed. Pi's capabilities use your configured values or their defaults; change them in the [Pi configuration](../pi/configuration.md#capabilities) or with a flag.

**Codex.** Setup uses the profile in `--codex-home <absolute-path>`, else `CODEX_HOME`, else `~/.codex`. It visits no other profile and leaves Pi, T3 Code and Claude Code alone. The preview (`holyagent setup codex --non-interactive --dry-run`) works without Codex installed; to apply, the native Codex CLI must be on your `PATH`. If you picked another profile with the flag, set `CODEX_HOME` to it before you start Codex, because setup does not change a session that is already open. The root-only option and the limits of the hosted route are in the [Codex startup guide](../../packages/integrations/codex/README.md).

### The T3 Code setup screen

Run `holyagent setup` in a terminal, or `bunx holyagent@dev setup` to try the development version.

Move between the tabs with ← and → or a click, and enable the tools you want. Pi starts selected when it is available; Claude Code and Codex start off. Inside a tab, Up and Down move and Enter changes the focused option. **Review choices** shows the plan. Nothing is written until you choose **Apply** or confirm a package replacement, and Escape, `q` or Ctrl-C cancels everything.

The Pi tab lists the five providers HolyAgent can route to ([providers](../pi/providers.md)). Enable the ones you use. Ticking them does not pick a primary provider. Setup fills in the starting model and effort for new Pi and T3 sessions only while you have not touched them, and it respects later choices and the routes you set per role. T3 options such as worktrees for new threads and the Device Simulator appear only where the scope and the machine support them.

When it finishes you see the changes, the warnings and what to do next. Press `d` for the full report, and Enter or `q` to go back to the terminal. A short summary stays there, with the path of the report under `~/.holyagent/setup-reports/`. A dry run leaves that folder alone.

You can also skip the screen:

| Flag                          | Effect                                                                                                         |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `--worktrees true\|false`     | New T3 Code threads start in worktrees (`defaultThreadEnvMode "worktree"`), or setup leaves that setting alone |
| `--device-access true\|false` | Device access is written where a host is found, or left out                                                    |
| `--no-tui`                    | No screen; both choices true                                                                                   |

Giving one of the first two applies at once and leaves the other choice true. A capability flag or `--non-interactive` also skips the screen.

Setup falls back to plain lines by itself, with one `~ t3 tui:` line saying why, when input or output is not a terminal, `TERM` is `dumb`, a flag above was given, or `CI` is set to anything other than empty, `0`, `false`, `no` or `off`. If the screen you asked for fails to start, setup stops without applying anything. `holyagent setup pi --undo` takes the T3 keys back like the rest. Every control is described in [the T3 Code page](../pi/t3-code.md#the-setup-screen-and-its-flags).

## What to ask for

The root sizes the work before it starts. A small, low-risk request it does itself. It brings in a specialist when the risk, the complexity, independent tasks or a needed review make one worth it.

- **A one-file fix or a small feature.** The root edits and runs the right check. Your repository's rules still decide about branches, pull requests and reviews.
- **A bug nobody understands.** Worker.debugging finds the cause step by step and repairs it. A bug you can already reproduce goes to Worker.implementation, as a fix with a regression test.
- **A question about code or a library.** Explorers read the repository, and librarians read documentation and the web. They cannot edit files.
- **A review of a pull request or branch.** Reviewers for code, security, testing and more read a committed range and report what they find. The root answers a review thread only when you ask or the repository's workflow does.
- **A refactor or a mechanical change.** Worker.mechanical applies the change the same way everywhere, and an independent reviewer checks it.
- **Interface work.** Worker.visual changes the interface and looks at it in the sizes and states that matter. Reviewer.visual then looks independently. Both judge against the same design checklist, which the root picks (`web-design`, `mobile-design`, `desktop-design` or `tui-design`). The root makes the last pass on the final captures.
- **Docs and configuration.** Worker.implementation changes them like code, and Reviewer.artifact reviews them.
- **A bigger delivery.** Specialists work in parallel on separate files. Their reviewed commits can land in one ordinary pull request. A stack of pull requests appears only when one really depends on another.

In a personal or coursework repository, say that it is yours, that you work on one branch, and where HolyAgent should keep its records ([Where your task records live](#where-your-task-records-live)). Pushing to the base branch still waits for your approval.

## How a session works

The root owns the conversation, the decisions, the acceptance and the version control. Specialists do the building, checking and research, each on a [model and effort that fit](routing.md).

1. **It writes down what you want.** The root records one objective with its requirements. Each of your constraints goes in complete, with its numbers, conditions and reasons, in the root's words and not as a quote. Every Assignment carries them.
2. **It splits the work.** Each Assignment has an objective, a scope, constraints, the files its writer owns, and acceptance criteria. A criterion is blocking or not, and belongs to one of six dimensions: behavior, regressions, tests, scope, style or repo-standards.
3. **It runs the work.** Independent pieces run together. Pieces that depend on each other, or that write to the same files, wait their turn.
4. **It checks the evidence.** A specialist's report has to support each blocking criterion before the root accepts it.
5. **It commits, reviews and pushes.** The writer's work is committed locally and reviewed independently. Repairs become new commits and are reviewed again, the final version is validated once, and then it is pushed.

The root asks you a question when a decision changes the outcome or needs your authorization.

### Commands the root uses

You do not need these to work with HolyAgent, but they are useful when you want to look inside. The root uses [`holyagent-cli`](agent-cli-output.md), and `holyagent-cli help [command]` lists the flags. In Claude Code it is bundled with the plugin as `scripts/holyagent-cli.js`. On Pi, the root gets the same operations as [native `holyagent_*` tools](native-tools.md) and uses the CLI for the rest.

These only read: `status`, `plan`, `reconcile`, `intent show`, `intent list`, `assignment show` and `assignment list`.

An Assignment normally takes three calls:

1. `assignment dispatch` creates it, or starts a Ready one, and writes the brief. The brief goes under the Git common directory, or in the state folder's `local/briefs` outside a Git repository. The result names the agent, model and effort to launch, and its `prompt` points to the brief. `--role` states the role in the root's own words.
2. The root launches the agent. When `plan` recommends a workflow with several launches, the root writes that script and records the results with `assignment record` and `assignment reports`. A launch that failed is recorded with `--failed`. One the hook did not see is recorded with `assignment record <id> --agent <agentId> --type <agentType> --effort <level>`.
3. `assignment close <id> --outcome <o> --report-file <path>` stores the report, or `--from-agent` reads the agent's own. `--accept "<rationale>"` accepts it when the evidence supports every blocking criterion and required label.

Work the root does itself is recorded only when it needs acceptance or an order against other writers. It uses `assignment start <id>` in place of dispatch, which runs the same revision, dependency and ownership checks, and then `assignment close`. A trivial edit needs no Assignment. A writer can own the whole work tree with the path `.`.

Under Pi, an Assignment can also ask for the screen (`screen: true`). Its specialist then gets the computer-use, browser-use and T3 preview tools, and on Codex runs on GPT-6.1 Terra at medium or higher effort ([screen](../pi/screen.md)).

Where the host has a workflow tool, two or more Assignments that belong together run as one workflow, so the root wakes up once with all the results ([how workflows run](../reference/cache-and-workflows.md)).

### Reviews

Only a blocking finding starts a repair, and the repair goes back to the writer who built the piece.

- **Reviewer.code** starts a first review with Claude Code's `/code-review`, and reads the repair itself the second time.
- **Reviewer.security** starts a first review with `/security-review`. It runs that again only when the repair adds a source of input, a sensitive operation or a dependency, or when it cannot tell. It reviews before the push when the change touches a trust boundary.
- **How many reviewers** depends on what a miss would cost. Similar pieces that share criteria get one reviewer for the set, and a critical piece keeps its own.

### Branches and pull requests

The root starts a branch from the base the project or you name, else the default branch, and opens the pull request back to it. `holyagent-cli vcs` makes the commits and opens the pull requests ([commit authorship](commit-authorship.md)); branches, pushes, merges and CI are plain Git and `gh`. The root never force-pushes or pushes to a protected branch without your approval.

Pull requests are grouped by the reason to merge them. Small related gains share one, as commits reviewed on their own. Mechanical changes ride with the pull request that needs them. A piece gets its own when it can merge alone and gains from that: a different risk, a review that needs attention, or other work it unblocks.

A stack is for a pull request that needs a lower one still unmerged. Where GitHub's native stacks are available (`gh stack` or the website), they are used, so the upper one retargets itself when its base merges. Elsewhere it is retargeted after the lower one merges. There is no limit on how many pull requests or how deep a stack; each branch needs its own review and green checks.

### Long or interrupted work

Hundreds of similar calls, such as paging through an export, are split into batches. Each batch gets a fresh specialist and saves its results to a named file that the root reads.

After a resume or a context compaction, the root runs `status` and `reconcile` to see what is open. It closes a Running Assignment as `interrupted` only once its agent is confirmed gone, by messaging it or reading its transcript. An exited parent session proves nothing, so when in doubt it stays Running. The session-start hook adds the open work to the context, and after a resume or compaction the `reconcile` result too ([hooks](hooks.md)).

## User settings

In Claude Code, HolyAgent needs a few keys in your settings file, because a plugin cannot set them itself. You normally do nothing. When a key or `ctx7` (the documentation lookup tool) is missing, a line at session start tells the root to run the `holyagent:setup` skill, which fills in what is missing without asking. Installing the plugin is what opts you in.

To do it yourself, use either of these. They take the same flags:

- `/holyagent:setup` inside Claude Code
- `holyagent setup claude` in a terminal

Setup adds what is missing and keeps every value you already set, with one exception: [the root's effort](#the-roots-effort-and-window). Each line of the report starts with a mark: `+` added, `=` already right, `~` kept or needs you, `-` removed, `!` failed.

| Key                                                                                          | Value                                                                                            |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `attribution.commit`, `attribution.pr`                                                       | `""`                                                                                             |
| `attribution.sessionUrl`                                                                     | `false`                                                                                          |
| `agent`                                                                                      | `holyagent:holyagent`; an agent you chose stays ([the root agent](#the-root-agent))              |
| `subagentPromptCacheTtl`                                                                     | `1h`; replaces a value an earlier setup wrote, never yours                                       |
| `autoCompactWindow`                                                                          | `400000` ([the compaction window](#the-compaction-window))                                       |
| `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE`                                                        | `"97"`                                                                                           |
| `env.CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT`                                              | `"1"` ([the context left](#the-context-left-and-the-time))                                       |
| `modelSettings.claude-opus-5-6.effortLevel`                                                  | `medium`; a plain run replaces another value ([the effort](#the-roots-effort-and-window))        |
| `modelSettings.claude-opus-5-5.effortLevel`, `modelSettings.claude-fable-5-2.effortLevel`    | `high`; a plain run replaces another value                                                       |
| `modelSettings.claude-sonnet-5-6.effortLevel`, `modelSettings.claude-sonnet-5-5.effortLevel` | `xhigh`; a plain run replaces another value                                                      |
| `extraKnownMarketplaces.holyagent`                                                           | GitHub `davidbasilefilho/holyagent` (in a cloud session, only on `next`, `dev` or exact version) |
| `enabledPlugins["holyagent@holyagent"]`                                                      | `true` (in a cloud session, only on `next`, `dev` or exact version)                              |

The keys go to your user settings, `~/.claude/settings.json` or the file in `CLAUDE_CONFIG_DIR`, unless you choose another [scope](#scope-and-undo). Setup also keeps a private record of what it added, `holyagent/setup-records.json` in the same folder (mode 600), so it can undo exactly that.

Setup writes `attribution` as an object because older Claude Code versions read that form too. The shorter `attribution: false` has [its own minimum version](../install/requirements.md#claude-code-version). Why each key has its value is under [Opinionated by design](#opinionated-by-design).

### The root agent

HolyAgent's root becomes the main agent of the session through `agent: "holyagent:holyagent"` in your settings. Setup writes it in every scope and in the cloud, only where `agent` is unset. If you chose another agent, it stays and the report says so.

The plugin does not set the agent by itself, because Claude Code is retiring that ([decisions](../reference/decisions.md#setup-writes-the-root-agent-into-your-settings)). In your first session, before setup wrote the key, the session-start hook sends the main agent to read the root's rules first.

### The context left and the time

Claude Code can tell the agent how much context is used and how much is left before it compacts, for example `Token usage: 42458/380000; 337542 remaining`. That is off by default, so setup turns it on. The agent uses it to decide how much to read and when to save what a summary could lose, and its rules say that it is no reason to stop early.

It costs a few tokens per call. Anthropic found that agents plan better when they see their real limits, and that a countdown smaller than the work makes them stop early ([Unhobbling agent harnesses](https://claude.dev/blog/unhobbling-agent-harnesses)). So the number is always the real one. Claude Code does not document this variable. If a version drops it, the number disappears and nothing else changes.

To turn it off, set the variable to `"0"`. Setup keeps a value of yours, and never writes this key to a project's shared settings.

The agent also learns how much time passed, with no setting. Claude Code tells it when a command took minutes, but not when you came back after a while, so HolyAgent adds that: a message five minutes or more after the last reply arrives with the time and the length of the pause ([root-rules](hooks.md#when-you-come-back-after-a-while)). On Pi, HolyAgent gives all three: the pause, the slow calls and the context. Codex says how long each command took. On Codex and `agy`, the agent does not learn of a pause from HolyAgent.

### The root's effort and window

The root's effort has to come from your settings, because Claude Code ignores the `effort` of an agent file when that agent is the main thread (anthropics/claude-code#81677, #97829). A top-level `effortLevel` does not apply to Opus 5.5 and later either, so setup writes one per model, in the user and local scopes: `medium` for Opus 5.6, `high` for Opus 5.5 and Fable 5.2, and `xhigh` for Sonnet 5.6 and Sonnet 5.5. It never writes effort to a project's shared settings, where it would change everyone's.

This is the one key a plain run sets again over a different value, and it says so on its own line. Between runs the choice is yours:

- **Change the effort** with `/effort`, or edit `modelSettings`.
- **Change the model** with `/model`, or [run the root on Sonnet](#run-the-root-on-sonnet).
- **Complete the other keys and keep your effort** with `--keep-effort`. The session-start repair and the plugin's `doctor --fix` always do that.
- **Go back to HolyAgent's levels** with a plain `holyagent setup claude`. When HolyAgent changes a level that setup wrote for you, `holyagent doctor` names the old value and this command.

No check reports a different effort, or the entry without a level that `/effort auto` leaves, as a problem. A model that is not in the table keeps Claude Code's own default.

One environment variable gets in the way: `CLAUDE_CODE_EFFORT_LEVEL` overrides the effort of every specialist. While it is set, in the environment or in a settings `env`, the plugin's doctor fails and `setup status` lists it.

### The compaction window

Claude Code compacts a conversation, replacing it with a summary, when the context grows past a threshold. HolyAgent sets that window to 400000 tokens, so every session compacts at the same point. Setup writes `autoCompactWindow: 400000` and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97"` where they are unset.

Change it with `/autocompact`, or edit the keys (100000 to 1000000 tokens). Two things beat the top-level key: a `modelSettings.<model>.autoCompactWindow`, which `/autocompact <tokens>` writes for that model, and the `CLAUDE_CODE_AUTO_COMPACT_WINDOW` environment variable, which overrides every setting.

Claude Code reads the window once, when the session starts. A change to the settings reaches only the next session, and no hook can change a live one.

**When something overrides the window.** You see one line, `compaction: HolyAgent's 400000-token window is overridden (…); type /autocompact auto all to restore it`, when your user settings hold a window above 400000, `autoCompactEnabled: false`, or that environment variable above 400000 in `env`. You can answer in two ways:

- Type `/autocompact auto all` to restore the default for every model with a 1M window. It cannot beat the environment variable, so the line names the variable for you to remove.
- Run `holyagent setup claude --compaction keep` to keep your window. It saves the answer for that settings file, still fills in the unset defaults, and stops the session-start line. Setup's own report may still mention it once. `--compaction apply` changes nothing here and keeps the line.

**In a project's shared settings.** `.claude/settings.json` changes when Claude Code compacts for everyone in the repository, so setup leaves both keys out of it until you answer. `holyagent setup claude --scope project --compaction apply` writes them, and `--compaction keep` writes nothing. Until then you get a `~ compaction:` note, never a failed check.

**What earlier versions left.** They wrote a window of 450000 for Opus 5.5 (`modelSettings["claude-opus-5-5"].autoCompactWindow`). Setup removes it when its record shows it added the key and the value is still 450000. Any other value stays.

<details>
<summary>The measurements behind 400000 and 97</summary>

On 2026-12-07, with Claude Code 2.1.337 in claude.ai cloud sessions:

| Session                                                  | Window | Effective window | Threshold |
| -------------------------------------------------------- | ------ | ---------------- | --------- |
| On Claude Code's Auto experiment                         | 400000 | 380000           | 367000    |
| Without it (model default)                               | 980000 |                  | 784000    |
| `autoCompactWindow: 380000` alone                        |        |                  | 288000    |
| `autoCompactWindow: 400000` with the percent override 97 | 400000 | 380000           | 367000    |

On 2026-12-11, with Claude Code 2.1.345 in a claude.ai cloud container, `claude -p /autocompact` printed `1m tokens (default for this model)` for Opus 5.5 with an empty `CLAUDE_CONFIG_DIR`, with or without the percent override. It printed `400k tokens (from settings)` with HolyAgent's settings, and `400k tokens (from CLAUDE_CODE_AUTO_COMPACT_WINDOW)` with that variable. So Claude Code does not hold 400000 by itself. A window written into the settings of a running session left it at 1m. The Opus 5.5, Sonnet 5.5 and Haiku 5.5 root runs with the 1M window and has no smaller variant to pick, so this key is the only control ([decisions](../reference/decisions.md)).

</details>

### Claude Code's own git instructions

They stay on, and setup never asks about them. If you want them gone, run `holyagent setup claude --git-instructions apply`. It writes `includeGitInstructions: false` where the key is unset, and never over a value you set. `--git-instructions keep` writes nothing. Either answer is recorded for that settings file. [Opinionated by design](#opinionated-by-design) explains how they live next to the root's rules.

### How long conversations are kept

Claude Code deletes a conversation from your machine 30 days after you last used it, together with other files of old sessions. HolyAgent can learn from past conversations ([hillclimbs](hillclimbs.md#learn-from-past-conversations)), so the first session asks once how long to keep them. 6 months is the recommended answer. Nothing changes until you answer.

You can also answer with a flag: `holyagent setup claude --history-days 180`. It writes `cleanupPeriodDays` where the key is unset, and never over a value you set. `--undo` removes it. Three things to know:

- The conversations are plain text files on your machine, and they take disk space.
- A longer limit does not bring back what was already deleted.
- Setup never writes this key to a project's shared settings, because it would decide for everyone who works there. A cloud session is not asked, since its files go away with its container.

### Telemetry

HolyAgent records its own runs on your machine and sends them nowhere until you choose a remote. The first setup asks three questions, once, and you can answer them with flags instead:

| Flag                                     | Choice                                                                                                          | Default   |
| ---------------------------------------- | --------------------------------------------------------------------------------------------------------------- | --------- |
| `--telemetry true\|false`                | Record runs or not                                                                                              | On        |
| `--telemetry-remote create\|<url>\|none` | A new private GitHub repository made with `gh` in the signed-in account, a repository you already have, or none | No remote |
| `--telemetry-autosync true\|false`       | Sync with the remote in the background                                                                          | Off       |

A flag you leave out changes nothing, and no check fails over an unanswered question. In Claude Code, the session-start line keeps naming the open choice until you make one. Setup [reuses what it finds](telemetry.md#reusing-what-is-found), such as your private `holyagent-telemetry` repository. In a cloud session the answers are saved as flags on the environment's setup line, so [a new container does not ask again](telemetry.md#asking-once-per-environment).

If `gh` is missing or signed out, or the repository name is taken, you get a `!` line that says what to do, and the rest of setup still runs. `--undo` takes no telemetry flag. The rest is in [Telemetry](telemetry.md#choosing-at-setup).

### Cloud sessions and a Sonnet root

A Claude Code cloud session does not read the settings on your machine. The environment's setup script has to write them before the session starts; the line to add is under [claude.ai](#claudeai).

A Sonnet root has its own entry, `claude-sonnet-5-6`, or `claude-sonnet-5-5` on a Claude Code before 2.1.354. Setup writes `xhigh` for both, so you add nothing. Its compaction follows the top-level window like any other model.

## Scope and undo

By default the Claude Code settings apply to all your projects. `--scope` picks another file, with the same names as Claude Code's own [scopes](https://code.claude.com/docs/en/settings):

| Scope            | File                                                                                        |
| ---------------- | ------------------------------------------------------------------------------------------- |
| `user` (default) | `CLAUDE_CONFIG_DIR/settings.json`, else `~/.claude/settings.json`; applies to every project |
| `project`        | `.claude/settings.json`, shared with everyone who clones the repository                     |
| `local`          | `.claude/settings.local.json`, your untracked personal file for this repository             |

### Try it in one repository

The settings and the plugin are two separate things, so confine both. In the repository:

```sh
claude plugin marketplace add davidbasilefilho/holyagent
claude plugin install holyagent@holyagent --scope local     # or --scope project
holyagent setup claude --scope local                        # or /holyagent:setup --scope local
```

`--scope local` keeps it to you. `--scope project` shares it with everyone who clones the repository, and each of them runs `claude plugin install holyagent@holyagent --scope project` once.

If you had already installed it for your user, remove that copy with `claude plugin uninstall holyagent@holyagent`, or switch it off with `claude plugin disable holyagent@holyagent --scope user`. Otherwise the root still takes every session.

### Take the settings back

```sh
holyagent setup claude --undo --dry-run   # show what would go
holyagent setup claude --undo             # take it back
```

Undo removes only the keys setup recorded adding, and only while they still hold the value setup wrote. A key you changed, or one that was there before, stays with a `~` line, and you remove it by hand if you want. Objects left empty go too. Restart Claude Code afterwards.

Some details worth knowing:

- An effort that setup replaced is removed, not restored. The record holds what setup wrote, not what was there before.
- `enabledPlugins["holyagent@holyagent"]` is removed only when setup added it. When the plugin install wrote it first, disable or uninstall the plugin at that scope to turn it off.
- From `permissions.deny`, only the `WebSearch` and `WebFetch` entries an earlier setup recorded are removed.
- ctx7 and the Pi packages stay installed. At user scope, undo also removes the background telemetry sync job.
- Give `--scope` when you repeat an undo. Without it setup works out the scope from the plugin entry, and the first undo may have removed that entry.
- A real undo clears the record of that file, including saved answers such as `--git-instructions` and `--compaction`. If the record cannot be read, setup and undo stop with an error that names it.

The record lives in your Claude Code folder, outside the project, so a repository cannot forge it to steer an undo.

### Safety of the project and local files

Setup looks for `.claude` at the top of the Git repository, or in the current folder when there is none. It ignores a Git top level that is not the current folder or one above it, says so, and uses the current folder, because a crafted `core.worktree` can point Git anywhere. It refuses a `.claude` folder or settings file that is a symlink, with a `!` line, so a repository cannot redirect the write. The `user` scope does follow your own links.

### Context7

Whatever the scope, setup reuses a `ctx7` you already have, a verified mise installation included. If there is none, it installs one with Bun in HolyAgent's own tool folder for your user, without touching Bun's global packages or your `PATH`. Doctor prints the full path when it is outside `PATH`.

Setup then checks one public library lookup and one documentation query, with no account or key. `--skip-ctx7` leaves that unchecked. Plain `doctor` only checks that the command exists; `doctor --fix` also checks the documentation when it repairs ctx7. A rate limit is not the same as a missing tool or a refusal.

## Install scopes

The Claude Code plugin itself also installs at one of three scopes. Each writes `enabledPlugins` to a settings file ([Claude Code's plugin docs](https://code.claude.com/docs/en/discover-plugins)), and the terminal, the desktop Code tab and VS Code read the same files.

| Scope     | Install                                                     | `enabledPlugins` lives in                | Who gets it                        |
| --------- | ----------------------------------------------------------- | ---------------------------------------- | ---------------------------------- |
| `user`    | `claude plugin install holyagent@holyagent`                 | `~/.claude/settings.json`                | You, in every project              |
| `project` | `claude plugin install holyagent@holyagent --scope project` | `.claude/settings.json`, committed       | Everyone who clones the repository |
| `local`   | `claude plugin install holyagent@holyagent --scope local`   | `.claude/settings.local.json`, untracked | You, in this repository            |

A local entry overrides a project one, and a project entry overrides a user one. Organizations can also manage plugins with `managed-settings.json` or MDM ([Anthropic's rollout page](https://claude.com/docs/plugins/org-rollout)). How those rank against the three is not verified here.

**Sharing with a team.** Install at project scope and run `holyagent setup claude --scope project`. That writes the marketplace, the plugin entry and the other recommended keys into `.claude/settings.json`, so commit it only when the team wants them. The committed entry enables the plugin but does not download it: each person runs `claude plugin install holyagent@holyagent --scope project` once.

**Pi and claude.ai.** Pi has two scopes, global and project. `user` means Pi's global settings, and `project` and `local` both mean the project's `.pi/settings.json` ([the table](../pi/installation.md#global-and-project-local-installs)). claude.ai chat and Cowork install per account.

### Which scope a command uses

`--scope` always wins, and the first line of the output names the scope and where it came from, for example `~ scope: user (default)`.

Without it, `holyagent setup claude` and the plugin's doctor use `user`, with one exception. They use `local` when your own `.claude/settings.local.json` enables HolyAgent, sits in a Git work tree at or above the current folder, and is not tracked by Git. `holyagent setup pi`, the bare command without a terminal, and the terminal's `holyagent doctor` always start from `user`.

The rule is strict because a cloned repository must not decide where setup writes or which registry a Pi install uses (`pi install -l` reads the repository's `.npmrc`). So these cases stay at `user`, and a `~ scope:` line says why:

- The local file is tracked, or `.claude` itself is tracked or belongs to another Git repository, or Git cannot tell.
- The folder is not a trusted Git work tree, such as an unpacked source archive.
- A committed `.claude/settings.json` enables the plugin. Use `--scope project` to target it.
- The local file sets the plugin to `false`, which means it is disabled for this project.
- The local file is a symlink, which is not read.

A local file that is not a JSON object is an error, and nothing else runs.

One limit: an archive that ships its own `.git`, with an index that leaves the file out, still counts as untracked. Unpack an archive you do not trust without its `.git`, or pass `--scope`.

### Your own HolyAgent config

`~/.holyagent/config.json` holds your defaults for every project, and a project's `.holyagent/config.json` overrides it key by key. Both follow the same strict schema, so an unknown key is an error. `holyagent settings` lists and changes the keys ([settings](settings.md)), and the file format is in the [Pi configuration](../pi/configuration.md#holyagent-configjson).

## Turning an integration off

Each integration has a switch, on by default. Turning it off also takes back what HolyAgent wrote for it:

```sh
holyagent settings set pi.enable false --dry-run   # say what would go; write nothing, the switch included
holyagent settings set pi.enable false             # write the switch, then take back what setup recorded
holyagent settings set pi.enable true              # write the switch, then set Pi up as `holyagent setup pi` does
```

`claude.enable`, `codex.enable` and `agy.enable` work the same way. The first row of each tab in the setup screen does it too; `agy` has no tab.

As with undo, a value goes only while it still equals what setup wrote. What you changed, and what setup has no record of, stays with a `~` line. What other integrations share also stays: the `holyagent` command, `ctx7`, the state branch and the telemetry repository. [Setup surfaces](setup-surfaces.md#what-turning-an-integration-off-takes-back) lists everything, per integration.

While an integration is off, doctor, setup and the session-start line skip it and say once how to turn it on. Running `holyagent setup claude`, `pi`, `codex` or `agy` turns its switch back on first. `setup --undo` does not touch the switch.

**Projects.** The switches live in `~/.holyagent/config.json`. Only that file decides `claude.enable`, `codex.enable` and `agy.enable`, so `--scope project` refuses them. A project can set `pi.enable` to `false` for itself, which removes nothing. If your own file says `pi.enable: false`, no project can turn Pi back on.

**When an agent does it.** An agent changes the switch with `holyagent-cli settings set`, which refuses without `--user-answer "<the user's words>"` ([safety](settings.md#safety)). A dry run needs none, and neither does the command you type yourself.

### What each one leaves behind

**Claude Code.** Your user settings are undone, and so is the current project's `.claude/settings.local.json` when setup recorded keys there. The shared `.claude/settings.json` stays because your collaborators use it. A `~` line gives the command for it: `holyagent setup claude --undo --scope project`.

**Pi.** The packages are removed with the same verified `pi` that setup uses, never one the project could supply. On T3 Code that is T3's own Pi; elsewhere it is the one on `PATH`, then T3's. A package goes only while the settings still list exactly what setup recorded, so one you moved to another version or folder stays. Keys in the current project's `.pi` settings stay, with a line that names `holyagent setup pi --undo --scope project`. A `.pi` path with a symlink in it is refused. If undoing the Pi tool settings fails, the packages stay too, and turning Pi off again retries both. A failure in one settings file does not stop the others.

**Codex.** Every path in the setup receipt is checked before anything is removed. Your own `AGENTS.md` is left alone when setup kept it unchanged, and a folder setup did not create is never removed.

**Antigravity CLI.** The plugin's files go from `~/.gemini` and from each T3 Code folder setup wrote to, while they are unchanged. A permission rule you added stays.

If a step fails after the setup screen wrote the switch, the report says the switch is already off and names `holyagent settings set <integration>.enable false`, which runs the undo again.

Setup's record accepts a Pi package only as `npm:<name>[@<spec>]` or an absolute path, so a tampered record cannot smuggle an option such as `--approve` into the remove command.

## Where your task records live

HolyAgent keeps Intents and Assignments in a `.holyagent/` folder, created by the first one. You choose where that folder lives:

| Mode     | Where the records are                                                                                      |
| -------- | ---------------------------------------------------------------------------------------------------------- |
| `local`  | In your work tree, kept out of Git through `.git/info/exclude`. No commit or pull request carries them     |
| `branch` | On a branch of their own, `holyagent/state`, in one worktree that every worktree of the clone shares       |
| `work`   | In your work tree, committed with the work. Choose it only when the repository's owner wants records there |

See the mode with `holyagent-cli state mode`, set it with `holyagent-cli state mode branch` (or `work`, `local`), or run `holyagent-cli state mode --choose` on an unset repository to record a settled mode or report what to ask. In `branch` mode, `holyagent-cli state sync` carries the records to and from the remote ([state files](state.md#carrying-the-state-branch)).

The root creates an Intent before the first commit, push, pull request or deploy of a piece of work, so what was done, decided and left survives the conversation. A question, a read or one small fix with nothing left after it needs none.

A project that chose nothing behaves as `local`: nothing is created or pushed, even when a `holyagent/state` branch exists. When there is a signal, such as your own words, a repository you do not control, a state branch already on the remote, records already tracked, or a habit of independent pull requests, the root chooses by it and records the choice ([why](../reference/decisions.md)). Otherwise it asks you once, before the first Intent, whether you want the `holyagent/state` branch, a branch with another name, or no separate branch.

In `branch` and `work` mode the records travel with the repository and may be public. Agents are told to write about the task only: paths relative to the repository, no home folders, and no hardware, software or personal details unless the task needs them. They write what you asked as a list of its points, with every number, condition, exception and reason, and do not quote you. The CLI helps: in Intents, reports, evidence and rationales it writes a path inside the repository relative to it, and your home folder as `~`.

To carry work on in a new session, on any machine, say only that: "continue from the state branch". The records hold what is next, so the agent brings them in, takes the open Intent whose next action can start, and tells you which.

### Where the choice is saved

Two settings hold it, `stateMode` and `stateBranch` (default `holyagent/state`, used only in `branch` mode). The first place that names a value wins:

1. This clone's git config: `holyagent.stateMode` and `holyagent.stateBranch`.
2. Your global git config, under the project's address: `holyagent."github.com/owner/repo".stateMode`. The address is the origin URL in lower case, without credentials, port or `.git`.
3. `vcs.stateMode` and `vcs.stateBranch` in `.holyagent/config.json`, as the default branch has them on `origin/HEAD`. Your checkout's copy is never read, so a branch cannot redirect the records by editing its own file. `~/.holyagent/config.json` is not read for these two, so `settings set` refuses to write them there and names `holyagent-cli state mode`.

`holyagent-cli state mode [mode] [--choose]` and `state branch [name]` print the value and its `source`. When they write, they write to your global git config for this project, or to the clone's with `--scope clone` (`--choose` falls back to `clone` in a clone without an origin unless `--scope user` was passed). A global write in a clone without an origin is refused. Because the clone's own setting outranks yours, a global write may change nothing, and the output says so. To set the project file, change it on the default branch through a pull request.

### Changing the mode

The command moves no records, so it refuses changes that would strand them:

- It does not leave `branch` once the state branch exists.
- It does not enter `branch` from `work` or `local` while `.holyagent/` holds records. A project that never chose a mode may, and its records move into the state worktree.
- It does not set `local` while Git tracks records in `.holyagent/`, because an exclude entry cannot hide tracked files. `config.json` does not count.

**In a repository that already tracks records.** `vcs commit` in `local` also refuses to commit any of them. If the repository is not yours, stay out of `work` and leave the tracked files alone. `branch` keeps your records apart, but only while your `.holyagent/` holds none.

**When a branch changes the setting.** `vcs commit` and `vcs pr` print a `notice` with the old and new values when a branch changes `stateMode` or `stateBranch` (a value over 80 characters is cut). The root continues if you asked for the change, asks you when it came along with a larger request, and restores the default branch's version when it was an accident. `.holyagent/config.json` is the one path under `.holyagent/` that `vcs commit` accepts in every mode.

**When git config is read-only.** Some sandboxes, Claude Code's among them, make `.git/config` read-only. Everything works in `local` mode there, and `state mode local` succeeds with a `notPersisted` line. `work`, `branch` and `state branch <name>` have to be saved, so they fail with `StateConfigReadOnly` (exit 3), and so does moving a clone from `work` or `branch` to `local`. Make the config writable, or set `vcs.stateMode` on the default branch.

### Files that never leave your clone

Everything under `.holyagent/local/` is ignored by Git: the specialist registry, the Intent in use in each work tree, and `work-trees.json`, which remembers the work tree each Running Assignment started from, so writers in different work trees can own the same paths.

### Two odd cases

**Short Windows names.** `vcs commit` refuses a path that starts with a short 8.3 name, such as `HOLYAG~1` or `HOA3F2~1`, unless it is a real entry of the work tree or of HEAD, because Windows could resolve it to the state folder. Use the full name.

**A leftover exclude line.** An unreleased build could leave a bare `/.holyagent/` line in `.git/info/exclude`. HolyAgent removes only the lines it marked itself (`# added by holyagent (state mode local)` and the one under it). If `git status` does not show `.holyagent/` after you move to `work`, open `.git/info/exclude` (the main clone's, from a linked work tree) and delete the `/.holyagent/` line that has no comment above it.

## Opinionated by design

HolyAgent changes some of Claude Code's defaults on purpose, so that every session follows the same rules on every machine. Here is each choice, why it was made, and how to change it. Where the reason is a judgment and not a measurement, it says so.

You can keep, change or drop any of them. Setup does not overwrite what you set, apart from the root's effort, and [undo](#scope-and-undo) takes the rest back.

### The root takes every session, in every project

Consistency is the point: every session follows the same rules for records, reviews and commits, and you install once. That is a design choice. A plugin can set only `agent` and `subagentStatusLine` ([plugin docs](https://code.claude.com/docs/en/plugins/components)), so everything else has to go in your settings.

If that is more than you want, [try it in one repository](#try-it-in-one-repository).

### Web tools stay on

The root and every specialist except the inspectors have `WebSearch` and `WebFetch`, so an agent checks a fact when it needs it. Wider research still goes to a reader.

`WebFetch` usually returns what a separate model call made of the page, not the raw page ([Claude Code's tools reference](https://code.claude.com/docs/en/tools-reference) calls this "lossy by design"). So agents ask for the exact passage, command or number they need.

Setup never denies these tools, because a deny would reach every agent, and turn each web question into a blocker. If you route web work through an MCP server of your own, add the deny to `permissions.deny` yourself. If an earlier setup left one, remove `WebSearch` and `WebFetch` from the list by hand and keep the key, even as `[]`. Pi has [its own web tools](../pi/extensions.md#web-tools).

### The root thinks more than most specialists

The root plans, judges and accepts, so its mistakes cost the most. It runs Opus 5.6 at `medium`, which did as well as `high` on our behavior tests for less money and time, Opus 5.5 and Fable at `high`, and Sonnet at `xhigh`. The specialists do the volume at a lower effort: Sonnet at low for bounded work, Opus at low for ordinary work, and Opus at medium only where more thought pays off ([the evidence](../reference/routing-evidence.md#claude-code)).

The trade-off is that more effort costs more, answers more slowly, and uses up a Pro plan's limits faster. Change it with `/effort`, or [run the root on Sonnet](#run-the-root-on-sonnet).

### The root compacts at 400K tokens

Every call reads the whole context again, so a call gets more expensive as the context grows. That holds even though Anthropic [bills the same rate per token up to 1M](https://platform.claude.com/docs/en/about-claude/pricing). In the audited sessions the root grew to hundreds of thousands of tokens per call, and rereading the cache was the largest part of its cost ([decisions](../reference/decisions.md)). 400000 is the figure Claude Code's own Auto mode uses, and setting it gives every account the same behavior ([the measurements](#the-compaction-window)).

Two variables matter if you have special limits. `CLAUDE_CODE_DISABLE_1M_CONTEXT=1` forces compaction at 200K, and a gateway that rejects requests above 200K needs `CLAUDE_CODE_AUTO_COMPACT_WINDOW=200000`.

Compaction loses detail, and a lower window compacts more often. Anthropic [warns](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) that aggressive compaction drops subtle context, so lower it only for light sessions you have measured.

Codex compacts at [90% of the window](https://github.com/openai/codex/issues/10365) when `model_auto_compact_token_limit` is unset. Sources disagree on the window of GPT 6.1 Sol in Codex (500k in one; 272k in another, which would compact at about 245k), so check `codex debug models`.

### Conventional branches, atomic commits, squash merges

Your repository's conventions, branch protection and merge settings come first, because the pull request has to be mergeable. Where they say nothing:

- **Branches** are named by the repository's habit, read from `AGENTS.md`, `CONTRIBUTING` or the remote's branches, else `<type>/<change>`, such as `fix/empty-cart`. The root does not work on a name a platform assigned, such as `claude/<name>`, because it says nothing about the change.
- **Commits** hold one logical change that builds and passes the checks on its own, generated files included, with a Conventional Commit message. That keeps review and bisect readable.
- **Merges** are squashed, with the pull request title as the message, so the base keeps one commit per pull request.

To change any of these, write the rule in `AGENTS.md`, `CLAUDE.md` or `CONTRIBUTING` (for example "merge with a merge commit" or "name branches `feature/<ticket>`"), or tell the root in the session. There is no setting for them. What happens when a push is refused in the cloud is under [claude.ai](#claudeai).

### Claude Code's git instructions stay, and the root's rules win where they differ

Claude Code has built-in instructions about commits, pull requests and git safety. The root follows them wherever the two agree, and that includes all the safety rules: no git config edits, no skipped hooks or signing, no destructive command without a request, no secrets in commits, no `-i`.

They differ in five places, and there the root's rules win, because you installed HolyAgent to deliver from start to finish:

- **How commits are made.** Through `holyagent-cli vcs commit` and `vcs pr`, which check the identity and the message. In a cloud session, `vcs identity` makes you the author ([commit authorship](commit-authorship.md)).
- **When to commit.** Committing, pushing the work branch and opening its pull request are part of delivering a change you asked for, so the root does not ask each time. Merging, force pushes, and pushes to the base, default or a protected branch still need your approval.
- **What stays out of production.** A development or preview deploy, a prerelease, and a ready pull request into the development branch of your own repository go ahead without a question. The root judges by where the step lands: it touches no real users, data or bill, can be undone or replaced, and starts no stable release. When that is unclear, it asks.
- **Pull request text.** Your repository's template, else what changed and why, how it was checked and what remains.
- **Branch names and worktrees.** The root's rules, not a name the platform assigns.

When you ask only for an answer, a plan, a draft or an edit to look at, Claude Code's rule holds: commit only when asked.

To drop the built-in text, run `holyagent setup claude --git-instructions apply`. `includeGitInstructions: false` also removes the git status snapshot from the context ([settings reference](https://code.claude.com/docs/en/settings-reference)) and applies to your sessions without HolyAgent too. `CLAUDE_CODE_DISABLE_GIT_INSTRUCTIONS` takes precedence over it. To get the instructions back, set the key to `true` or delete it. That is also the fix if you accepted this in an earlier version.

### No attribution

The history should read as your work, because you answer for it. So `attribution.commit` and `attribution.pr` are empty and `attribution.sessionUrl` is `false`: no trailer, no line in the pull request, and no claude.ai link in cloud and Remote Control commits. `vcs commit` and the `commit-msg` hook clean the text either way ([commit authorship](commit-authorship.md)). To bring attribution back, delete the keys or write your own text.

### A one-hour cache for specialists

A specialist waits for long commands, such as a test suite. When the wait passes five minutes, a five-minute cache is gone and its whole context is written again, so setup gives specialists the one-hour cache that Claude Code gives the main thread ([how the cache is kept warm](../reference/cache-and-workflows.md)).

It is a matter of price. Writing a one-hour cache costs $8 per million tokens on Opus 5.5, against $5 for the five-minute one ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)). If your commands are all short, five minutes is cheaper: run `holyagent setup claude --subagent-cache-ttl 5m`, or set `subagentPromptCacheTtl` to `5m` in your settings. A value you chose stays.

### The marketplace and plugin keys

`extraKnownMarketplaces.holyagent` and `enabledPlugins["holyagent@holyagent"]` mean that a reinstall, or another machine that reads the same file, finds HolyAgent in place. Remove them to stop that.

## Run the root on Sonnet

The root runs on Opus. To use Sonnet, change what Claude Code's `opus` alias means ([model configuration](https://code.claude.com/docs/en/model-config)). Add this to `~/.claude/settings.json` for every project, or to `.claude/settings.local.json` for one, and restart Claude Code:

```json
{ "env": { "ANTHROPIC_DEFAULT_OPUS_MODEL": "claude-sonnet-5-6" } }
```

- Run `/status` to confirm the active model.
- Everything that uses the `opus` alias changes too. The `default` and `heavy` specialists then run on Sonnet, at the efforts chosen for Opus (`low` and `medium`). The `light` ones already do.
- Setup has already written `xhigh` for Sonnet. Change it with `/effort`.

For one session, `/model sonnet` is enough. The variable is more reliable because it applies from the start.

Sonnet 5.6 costs $2 per million input tokens and $10 per million output tokens, against $4 and $20 for Opus 5.6, the same prices as Sonnet 5.5 and Opus 5.5 ([pricing](https://platform.claude.com/docs/en/about-claude/pricing), read 2026-12-21). Opus stays the default because the root judges reports and plans the work.

## claude.ai

This is about Claude Code sessions in Anthropic's cloud. A local install does not carry over to them, and using Claude chat or Cowork does not turn HolyAgent on in Claude Code. Start with [Claude Code in the cloud](../install/claude-code.md#claude-code-in-the-cloud).

### Give new sessions the settings

Add this line as the setup script of your claude.ai environment:

```sh
(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive) || true
```

It runs as root before Claude Code starts, so every new session reads the settings it writes. A session that is already running does not. `latest` is the default [release channel](../install/claude-code.md#the-release-channel). If you chose another, use the line the session-start notice prints.

On `latest` the line writes no plugin entries, because claude.ai syncs the plugin itself. On `next`, `dev` or an exact version it does, so the session loads that release. `--cloud` is implied when `CLAUDE_CODE_REMOTE=true`.

Until the script is in place, the session-start notice and the plugin's doctor say so and name the line. If nothing sets a compaction window, the notice adds that the session compacts at the model's default, and the same script fixes it. The details, including what a failed run looks like, are in [the environment's setup script](../install/claude-code.md#the-environments-setup-script). Codex Cloud has [its own line](setup-surfaces.md#cloud-setup-by-harness).

### The session panel

The panel shows the branch the platform assigned (`claude/<name>`), the diff of the main checkout, and a button to create a pull request. HolyAgent leaves that checkout as it was and works in Git worktrees, so the diff stays empty and the button unused. The pull requests the root opens appear in the panel's list (observed on 2026-11-09). Nothing in a session can rename the branch label.

If the main checkout ends up on a detached HEAD or another branch, the session start and `holyagent-cli status` show the `git switch` that puts it back. Otherwise the panel would show those commits as a stray diff.

### When a branch push is refused

The root creates a branch with a conventional name. Whether a cloud session may push it is up to the platform, and the sources disagree:

- A [report from 2026-02-09](https://github.com/anthropics/claude-code/issues/24535) has the git proxy answering 403 to anything but `claude/*`.
- A [report from 2026-08-31](https://github.com/anthropics/claude-code/issues/91018) shows the branch selected in the web UI being pushed to directly. That is a user's report, not documentation.
- The [cloud sessions page](https://code.claude.com/docs/en/claude-code-on-the-web) says only that GitHub operations go through a proxy that adds the credential. On 2026-11-03 it named no limit on branches.
- Interactive sessions have no documented setting for this. Routines (scheduled runs) do: at claude.ai/code/routines, edit the routine and turn on "Allow unrestricted branch pushes" under Permissions. That comes from a mirror of the routines page and a third-party guide, and a [report](https://github.com/anthropics/claude-code/issues/44949) says a routine pushed to `main` with it off, so do not count on it as a barrier.
- On 2026-12-26 a session told to push only to its `claude/<name>` branch pushed `release/0.5.2/...` branches with no refusal: that limit was an instruction to the session, not a barrier.

So in your own repository, having HolyAgent installed counts as your permission to push the branch it creates, even where the platform names another. To keep a session on the platform's branch, name that branch as the work branch.

GitHub's branch protection applies in every case. If a push is refused, the root stops, does not work around it, and asks whether to push to the assigned branch instead.

## Pi

Pi gets the same root, the ten specialists and the skills, as a Pi package ([components](components.md), [Pi overview](../pi/README.md)). T3 Code is the interface: it runs your own Pi through `pi --mode rpc`, and HolyAgent uses its browser, dialogs, pickers and worktrees. Pi runs on Node.js. The CLI prefers Bun and falls back to Node, so Bun is recommended but not required.

**Start working.** In T3 Code, enable the Pi provider (setup does that), start a thread on it and set its access mode to Full access. In Supervised and Auto-accept edits, HolyAgent warns you, because every tool call would ask for approval, those of background specialists included ([why](../pi/t3-code.md#full-access-is-required)). If the provider is not signed in, or does not list a model you need, your first prompt shows a one-line notice with the fix.

**Who is the root.** The extension's `--holyagent-role` flag defaults to `root`. `--holyagent-role session` gives a session the core rules without making it the root. Specialists always run as `specialist` ([the extension](../pi/extensions.md#the-extension-entry)). The root can edit files for direct work; web and computer tools belong to the specialists that need them.

**Configure it.** `.holyagent/config.json` in the project and `~/.holyagent/config.json` for you set each role's model and the features that load ([keys and defaults](../pi/configuration.md#keys-and-defaults)). `"pi": { "enable": false }` turns the integration off. Update the package with `pi update --extensions` and remove it with `pi remove` ([Pi's own instructions](../pi/installation.md#official-instructions)).

**The task list.** The root keeps one with the `todo` tool of `@juicesharp/rpiv-todo`. T3 Code does not show its panel, so [ask the root for the list](../pi/t3-code.md#dialogs-and-status-only).

**Approvals.** Specialists run inside the same Pi process. They share its project trust and the thread's access mode, and ask for nothing of their own ([approval](../pi/approval.md#decision-for-030)).

**Not built yet:** setting Pi's `npmCommand` from setup, a walkthrough of the macOS permissions for computer use, and showing the todo list in T3 Code ([what ships and what is planned](../pi/README.md#what-ships-now-and-what-is-planned)).

### The Codex provider

Set `"pi": { "provider": "openai-codex" }` in a HolyAgent config and sign in once with `/login openai-codex` in Pi. It is a ChatGPT sign-in, with no key. `holyagent doctor` tells you when the login is missing.

| Work                         | Model                                            |
| ---------------------------- | ------------------------------------------------ |
| Root, engineering and review | GPT-6.3 Astra                                    |
| Light and visual             | GPT-6.2 Sol                                      |
| Writing                      | GPT-6.1 Terra (GPT-6 Luna in the `fast` profile) |

Astra and Sol use the GPT-6.2 instructions, and the others the GPT-6 set. Specialists that write also get `apply_patch`, beside `read`, `write`, `edit` and `bash`.

Three behaviors have a switch:

- **Luna Reserve** takes over when you reach the usage limit. Turn it off with `holyagent setup pi --luna-reserve false`.
- **Server-side context management** is on by default (`pi.features.contextManagement`), but it is used only while Billion Context is off (`pi.features.contextCompression` false). Turn it off with `holyagent setup pi --context-management false`.
- **Auto-review of risky tool calls** is off. Turn it on with `holyagent setup pi --scope user --auto-review true`. It works when the active model is Codex's, and only your own config decides it.

The full route table and the limits are in [providers](../pi/providers.md#codex-openai-codex).

### Shell and search on Pi

**`bash`** runs on [just-bash](https://github.com/vercel-labs/just-bash) (`pi.features.justBash`, on by default). The commands it implements, such as `rg`, `grep`, `sed`, `jq` and `find`, run inside it. Everything else, such as `git`, `bun`, `mise`, `gh`, `node` and `holyagent`, runs the real program. `js-exec` tries TypeScript first, then JavaScript. While it is on, Billion Context's own guardrails for bash are off: the 60 s default timeout, the 50 KB output cap and the repeated-call breaker. `holyagent setup pi --just-bash false` brings Pi's `bash` back ([shell](../pi/shell.md)).

**`find` and `grep`** come from [fff](https://github.com/dmtrKovalenko/fff) (`pi.features.fff`, on by default, through `@ff-labs/pi-fff`). `holyagent setup pi --fff false` brings Pi's back. Where fff has no build for your machine, Pi keeps its own ([search](../pi/search.md)).

## T3 Code

The supported route is T3 Code with the Pi provider, described above and in [the T3 Code page](../pi/t3-code.md).

T3 Code can also drive Claude Code, through the Claude Agent SDK. That is not the supported T3 route, but this is how HolyAgent behaves there. It comes from T3's source, read on 2026-10-24, and T3 is young software that changes:

- It loads your user, project and local settings, so the plugin and HolyAgent's settings apply, unless a provider instance sets its own `CLAUDE_CONFIG_DIR`.
- It adds to Claude Code's system prompt and does not replace it.
- Its tools appear under `mcp__t3-code__`: `html_render` and `html_preview` for visual replies, `preview_*` and `t3_preview_*` for the browser, and `device_*` for simulators. The root uses the first two, and the visual specialists use the browser and device tools. Names differ between T3 versions.
- Its "Auto-compact after" setting is Claude Code's top-level `autoCompactWindow`. HolyAgent writes that key only when it is unset, and a window for the root's model in `modelSettings` beats it.

## Migrate to T3 Code

If you used Pi on its own, follow [the T3 Code steps](#t3-code-with-pi) from the start. Your user install and provider sign-in carry over.

- Use the same npm version for the extension and the CLI.
- If the extension came from Git, remove that source before you add the npm one.
- Prefer a user install. A project install is subject to Pi's project trust checks in RPC mode. Do not declare the package in both.

## Migrate legacy state

If a project has records from HolyClaude (`.holyclaude/`) or HolyCodex (`.holycodex/`), convert them:

```sh
holyagent-cli migrate --dry-run   # count the records and list what cannot convert, with the reason
holyagent-cli migrate             # convert them into .holyagent/
```

The real run is all or nothing. It writes only when every record converts, no target file exists, no Assignment is Running (HolyClaude) or executing (HolyCodex), and no HolyCodex transaction is pending. Then it loads the result again and fails if a record does not read back.

It lists the project files that still name a legacy folder, such as lint ignore lists, and does not edit them. Deleting the old folders and committing `.holyagent/` is up to you. `holyagent-cli migrate --help` lists the fields that do not carry over.
