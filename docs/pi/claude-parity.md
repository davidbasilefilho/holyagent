# How HolyAgent on Pi compares with Claude Code

HolyAgent began as a Claude Code plugin, and it aims to work the same way on Pi. This page lists what does each job on Pi, where the two differ, and what Pi cannot do. Read it if you know one and move to the other, or if you change a rule and have to carry it across.

In short: you get the same root, the same 18 specialists, the same CLI and the same records. The rule behind it is that whatever Claude Code does for HolyAgent, Pi does too when it can.

## What differs when you use it

| In Claude Code                                     | On Pi                                                                                                                                                         |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code asks before some tool calls            | Pi never asks on its own. HolyAgent asks before destructive Git ([approval.md](approval.md)), and can add a [review of risky calls](providers.md#auto-review) |
| The plugin makes HolyAgent the main agent          | After `pi install`, plain `pi` starts as the HolyAgent root                                                                                                   |
| The models are Claude's, chosen by tier            | The models come from your provider's [route table](providers.md#routing)                                                                                      |
| `html_render` shows a page in the reply            | Only in T3 Code. Pi's terminal cannot show one                                                                                                                |
| Computer use is Claude's own                       | [Cua Driver](t3-code.md#computer-use-through-cua-driver), for the two visual roles                                                                            |
| `/code-review` and `/security-review` are built in | The Pi package brings its own prompts of those names ([extensions.md](extensions.md#review-prompt-templates))                                                 |
| The task list shows in the app                     | It shows in Pi's terminal, but not in T3 Code ([t3-code.md](t3-code.md#dialogs-and-status-only))                                                              |

## The tools, one by one

| Claude Code                                           | Pi                                                                                                                                                 | Source                                                       |
| ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `Read`, `Grep`, `Glob`                                | `read`, `grep`, `find`, `ls`                                                                                                                       | [cli.md][cli-tools], [settings.md L42][default-tools]        |
| `Write`, `Edit`, `Bash`                               | `write`, `edit`, `bash`                                                                                                                            | [settings.md L42][default-tools]                             |
| `WebSearch`, `WebFetch`                               | Your provider's web tools, or `pi-web-kit` ([extensions.md](extensions.md#web-tools)). Pi has none of its own                                      | [cli.md][cli-builtins]                                       |
| `Agent` in the background                             | `Agent` from `@tintinweb/pi-subagents` ([orchestration.md](orchestration.md#specialists-and-workflows))                                            | [extensions.md](extensions.md#specialists-as-package-agents) |
| `Workflow`                                            | `SubagentWorkflow` from the same package                                                                                                           | [orchestration.md](orchestration.md)                         |
| `AskUserQuestion`                                     | `ask_user_question` from `@juicesharp/rpiv-ask-user-question`. Without a UI the tool is taken away, and the root reports the open question instead | [Pi's UI][ui], [example][ex-question], [modes][has-ui]       |
| `TaskCreate`, `TaskUpdate`, `TaskList`, `TaskGet`     | `todo` from `@juicesharp/rpiv-todo`. It allows several tasks in progress (#311), and a model sometimes forgets the `action` (#264)                 | [example][ex-todo]                                           |
| `Skill`                                               | Pi lists the skills and the model reads the file. `/skill:name` forces one                                                                         | [skills.md][skills]                                          |
| `Monitor`, for `gh pr checks <n> --watch`             | `@aliou/pi-processes`, for the root. That it can run this command is not tested. A specialist runs a long command in the foreground with a timeout | [`pi.exec`][exec], [`ExecResult`][exec-res]                  |
| T3 Code's `html_render`, `html_preview`               | The same, in T3 Code. Its other tools, such as `watch_pull_request`, are turned off ([t3-code.md](t3-code.md#t3s-tools-kept-and-deactivated))      | [MCP][mcp-api]                                               |
| A list of tools for each agent                        | The `tools:` line of the specialist's file, and a check on each call for the root                                                                  | [extensions.md](extensions.md#the-agent-files)               |
| Model and effort of each tier                         | The model and thinking level of each launch, from the route table                                                                                  | [cli.md][cli-model]                                          |
| Specialists cached for 5 minutes, the root for 1 hour | The same on Anthropic's API. Kimi's cache does not follow the setting ([caching-and-subagents.md](caching-and-subagents.md))                       | [environment variables][cache-env]                           |

## Rules that apply everywhere

- **No write guard.** Nothing stops a specialist from committing or from editing `.git/` or `.holyagent/`. The instructions tell it to leave that to the root, on both hosts. Pi ships an example that guards paths, `protected-paths.ts` ([examples][ex-gates]), and HolyAgent does not load it.
- **The root's instructions survive a compaction.** They go in front of Pi's system prompt on every run, and Pi does not summarize that part ([compaction][compact], [`before_agent_start`][bas]).
- **Compaction itself** is left to Billion Context ([caching-and-subagents.md](caching-and-subagents.md#context-compression-with-billion-context)). HolyAgent sets no window size for it, as in Claude Code ([settings][compact-set]).
- **The root is the session you talk to**, on both hosts. The `--holyagent-role` flag can say otherwise ([extensions.md](extensions.md#roles)).
- **The root's `holyagent_*` tools** come by themselves in the terminal and in T3 Code. Other programs that drive Pi need `--holyagent-native-root` ([native-tools.md](../guide/native-tools.md#who-gets-the-native-tools)).

## The root's instructions

The root gets the same rules on Pi, written for the model in use. Only the names of tools and paths change. These rules also need something from Pi:

| Rule                                                                                                             | What carries it on Pi                                                                                                                       |
| ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Speak only for a decision, a blocker, the final report and short acknowledgments. Keep the rest in the task list | The `todo` tool, whose list belongs to one session                                                                                          |
| Ask with the question tool, with options and a recommended one                                                   | `ask_user_question`. Whether it can mark the recommended option is not verified                                                             |
| Pick the specialist that fits, at the lowest cost                                                                | The descriptions of the 18 specialists                                                                                                      |
| Dispatch, run, then close with the report                                                                        | `holyagent_assignment_dispatch`, `holyagent_assignment_record` and `holyagent_assignment_close`, or the CLI. The extension records a launch |
| Start all the ready work together and end the turn                                                               | Specialists run in the background, and each one wakes the root when it ends                                                                 |
| After a resume or a compaction, start from `reconcile`                                                           | The extension adds it to the context ([session events][sess-ev], [compaction events][compact-ev])                                           |
| Send missing evidence back                                                                                       | A corrected report, or a new Assignment with `followUpOf`. The Assignment id travels in the call's `name` and `description`                 |
| Code and security reviewers start with a first pass over the committed range                                     | The dispatch puts that prompt first in their brief ([prompt templates][pt])                                                                 |
| Commits, pull requests and CI                                                                                    | The same CLI, Git and `gh`                                                                                                                  |
| Look at the captures before accepting visual work                                                                | Pi's `read` opens images ([built-in tools][cli-builtins])                                                                                   |

Rules about acceptance, independent reviews, the order of work and Intents are text on both hosts, and the CLI checks what it can.

## Specialists

Each specialist's file is put together from the same parts as in Claude Code: the shared conduct, the role, and for some roles more rules ([extensions.md](extensions.md#the-agent-files)). [Which tools each role has](extensions.md#which-tools-each-role-has) is in one table.

- **Read-only means the same on both.** The role has no tool that writes.
- **Project instructions.** Pi loads `AGENTS.md` and `CLAUDE.md` for the root by itself ([configuration.md L41-L47][cfg-ctx]). A specialist's own prompt replaces Pi's, so it reads the files that apply to its paths.
- **Skills.** A specialist can use all of the package's skills, and its role names the one it needs.
- **`Reviewer.code`** starts every review with the `code-review` prompt, over `<base>...<head>` first and `<reviewed>...<repaired>` after a repair. **`Reviewer.security`** does the same with `security-review`. It has no shell, so it reads the diff from a file.
- **`Reviewer.audit` and `Reviewer.artifact`** also read the diff that the writer saved.
- **The visual roles** follow the design skill for their platform (`web-design`, `mobile-design`, `desktop-design` or `tui-design`), and use T3's browser in T3 Code.
- **`Worker.debugging`** reproduces, explains, fixes, cleans up, and stops after three failed fixes.

## Workflows

A workflow is a script the root writes to run several specialists. It has the same shape on both hosts: one `agent()` for each entry `{id, agent, model, effort, prompt}`, with a review after the writers. HolyAgent ships no ready-made script.

- **No confirmation.** Claude Code skips its prompt for a script that HolyAgent checked. Pi has no prompt to skip.
- **Only specialists.** On Pi a script that names any other agent is refused ([extensions.md](extensions.md#what-the-extension-adds)).
- **If workflows are not available**, the root launches the specialists one by one. `plan` prints that as the `fallback`, and `HOLYAGENT_WORKFLOWS` tells it which it is ([orchestration.md](orchestration.md#the-runtime-under-pi)).
- **Results** are recorded as `pi-workflow:<run-id>/<assignment-id>`, and as `workflow:<run-id>/<id>` in Claude Code.

## Skills

Pi reads the same `SKILL.md` format ([skills.md L7][skills-spec]), so the Pi package carries the plugin's skills, in the wording for each model family: `asking-questions`, `babysit`, `catch-up`, `desktop-design`, `dev-server`, `hillclimb`, `instruction-writing`, `methods`, `mobile-design`, `orchestration`, `state-mode`, `tui-design`, `user-busy`, `version-control` and `web-design`. The plugin's `setup` skill is for Claude Code only.

## Hooks

Claude Code runs [hooks](../guide/hooks.md), and Pi has events. HolyAgent's extension listens to them:

| Claude Code hook                                     | On Pi                                                                                                                                                                                                                                                                   |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `session-start`                                      | The same status, as a message on the next run, after a start, a resume and a compaction ([events][sess-start]). The size limit is the same, 9,400 characters. It has no notices about cloud sessions or Claude Code's settings. Pi's `/new` stands for Claude's `clear` |
| `session-start`, when the root is not the main agent | The `session` role gets the core of the root's rules                                                                                                                                                                                                                    |
| `agent-launch`                                       | [The launch record](extensions.md#the-launch-record)                                                                                                                                                                                                                    |
| `destructive-git`                                    | [The same question](approval.md#decision-for-030)                                                                                                                                                                                                                       |
| `stop-reminder`                                      | A message that starts one more turn, once nothing runs and work is still marked as running                                                                                                                                                                              |
| `workflow`                                           | A check that refuses a script with an unknown agent                                                                                                                                                                                                                     |
| `commit-msg`, in Git                                 | The same command. It also removes the attribution Pi's models copy ([orchestration.md](orchestration.md#the-runtime-under-pi))                                                                                                                                          |

The extension's handlers call HolyAgent's CLI and functions directly, and do not imitate Claude's hook input. A handler that decides about a call refuses it when it fails, as [Pi's documentation][handlers] advises.

## The package and the CLI

| In the Claude Code plugin                                                             | On Pi                                                                                                                                                     |
| ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A plugin and marketplace manifest                                                     | A Pi package on npm ([installation.md](installation.md), [package layout][pkg], [npm publishing](../maintain/npm-publishing.md))                          |
| Generated files, rebuilt by `mise run build` and checked in CI                        | The same build writes both                                                                                                                                |
| `scripts/holyagent`, which finds Bun and ignores a project's `.env` and `bunfig.toml` | The same script for the model's shell calls. The extension starts the CLI itself, also on Windows ([orchestration.md](orchestration.md#ci-and-windows))   |
| `${CLAUDE_PLUGIN_ROOT}` in the text                                                   | `${HOLYAGENT_PI_ROOT}`, which the extension fills in when it builds the prompts. A skill or a brief never contains it, because Pi loads skills as written |
| State in `.holyagent/`, and exit codes 2, 3 and 4                                     | The same. Nothing is kept in Pi's settings                                                                                                                |
| `holyagent-cli vcs`                                                                   | The same                                                                                                                                                  |

If you change a rule, keep the prompts friendly to the cache: fixed text first, no dates or counters, and no change to the tools in mid-session ([extensions.md L297-L301][toolset]).

## What Pi cannot do

- **Show HTML in a reply**, outside T3 Code. There the root has no way to show you a page, and the visual roles report their inspection as blocked.
- **Follow the cache setting on Kimi.** `PI_CACHE_RETENTION` does not reach Kimi's cache.
- **Skip a permission prompt.** Pi has none ([security.md L3][security]).

## Still open

- Whether the specialist tools can be called from codemode scripts ([orchestration.md](orchestration.md#what-a-script-can-do)).
- The points about T3 Code ([t3-code.md](t3-code.md#to-verify)).
- What Pi does when HolyAgent is installed both globally and in a project ([installation.md](installation.md#global-and-project-local-installs)).

The links to Pi's source are for version 1.4.0.

[bas]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L216
[cache-env]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L88
[cfg-ctx]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L41-L47
[cli-builtins]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L140-L149
[cli-model]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L58-L70
[cli-tools]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L119-L128
[compact]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/compaction.md#L74-L78
[compact-ev]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L785-L806
[compact-set]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L73-L76
[default-tools]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L42
[ex-gates]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/README.md#L21-L23
[ex-question]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/README.md#L35-L36
[ex-todo]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/README.md#L33
[exec]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1763
[exec-res]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/exec.ts#L17-L28
[handlers]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L203-L215
[has-ui]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L357-L371
[mcp-api]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L307-L322
[pkg]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L42-L74
[pt]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/prompt-templates.md#L1-L5
[security]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L3
[sess-ev]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L127-L145
[sess-start]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L754-L759
[skills]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/skills.md#L43-L45
[skills-spec]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/skills.md#L7
[toolset]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L297-L301
[ui]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L149-L175
