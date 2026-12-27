# The HolyAgent package for Pi

This page explains what HolyAgent adds to Pi: the package, its extension, the Pi packages it reuses and the tools each role gets. Read it when you want to know where a behavior comes from, or when you work on the integration.

To install it, see [installation.md](installation.md). To turn a part on or off, see [configuration.md](configuration.md).

## The HolyAgent package

One Pi package, `holyagent`, holds everything:

| Part                   | What it holds                                                                                                                                        |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `extensions/`          | The extension that sets up each Pi session                                                                                                           |
| `agents/`, `families/` | The ten specialists, each with a `-screen` and a `-headless-screen` variant. `families/` has the same agents in the wording for other model families |
| `skills/<family>/`     | The skills, in one variant per model family                                                                                                          |
| `prompts/`             | The two review prompts                                                                                                                               |
| `scripts/`             | The command line tools and the wrapper that starts them                                                                                              |

**A session sees one variant of each skill**, the one written for the model it starts on. If you switch models later, the instructions change at once and the listed skills change at the next `/reload`. The manifest names no skill folder, because Pi would otherwise load every family's copy and keep the first.

### Review prompt templates

Two commands run a first review pass over a committed range. They only read:

```text
/code-review <start>...<head>
/security-review <start>...<head>
```

The reviewing specialists start from the same prompts. When the root dispatches a `Reviewer.code` or `Reviewer.security` Assignment (a bounded task with its acceptance criteria), the brief opens with the matching prompt, followed by the Assignment. Other roles get the Assignment alone.

`Reviewer.security` reads the diff from the file the Assignment names.

## Tool surface for 0.3.0

HolyAgent reuses maintained Pi packages and writes its own code only where none does the job. These are the ones it uses:

| What it does              | Package                                                                                                           |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Kimi as a model provider  | `pi-provider-kimi-code` ([providers.md](providers.md#kimi-for-coding-global))                                     |
| Specialists and workflows | `@tintinweb/pi-subagents` ([orchestration.md](orchestration.md))                                                  |
| Context compression       | `billion-context` ([caching-and-subagents.md](caching-and-subagents.md#context-compression-with-billion-context)) |
| Task list                 | [`@juicesharp/rpiv-todo`](https://pi.dev/packages/@juicesharp/rpiv-todo)                                          |
| Questions to you          | [`@juicesharp/rpiv-ask-user-question`](https://pi.dev/packages/@juicesharp/rpiv-ask-user-question)                |
| Watching a long command   | [`@aliou/pi-processes`](https://www.npmjs.com/package/@aliou/pi-processes)                                        |
| Fast search               | `@ff-labs/pi-fff` ([search.md](search.md))                                                                        |
| Web search and fetch      | the provider's tools, or `pi-web-kit` ([below](#web-tools))                                                       |

Files, search and the shell are Pi's own `read`, `grep`, `find`, `ls`, `write`, `edit` and `bash`, with `grep` and `find` on fff and `bash` on [just-bash](shell.md) while those are on. Skills, prompt templates, MCP and codemode are Pi's too. HolyAgent's own tools are the `holyagent_*` ones, `wait_for_agents` and a few aliases ([native-tools.md](../guide/native-tools.md)). Computer use is the official Cua Driver over Pi's MCP ([t3-code.md](t3-code.md#computer-use-through-cua-driver)).

Some behavior to expect:

- **The task list** checks which tasks block others. It survives `/reload` and compaction, and a specialist cannot read or change it. Its live panel and `/todos` view do not show in T3 Code, though the tool works ([t3-code.md](t3-code.md#dialogs-and-status-only)).
- **A question** can hold up to 4 questions with 2 to 4 options each, single or multiple choice, with room for your own text. Without a UI the tool is taken away instead of failing.
- **A watched command** runs in the background and wakes the model when its output matches a marker or when it exits. It should be able to run `gh pr checks <n> --watch`, but this is not tested. Pi itself has no background `bash`.

The alternatives we looked at and did not choose are [`@howaboua/pi-todomaster`](https://pi.dev/packages/@howaboua/pi-todomaster) (it documents no tool an agent can call), [`@howaboua/pi-ask`](https://pi.dev/packages/@howaboua/pi-ask), [`pi-background-tasks`](https://pi.dev/packages/pi-background-tasks), `pi-web-access` and `@zhcsyncer/pi-search-hub`.

### Which tools each specialist has

| Agent       | Tools, besides reading, search and `codemode`                               |
| ----------- | --------------------------------------------------------------------------- |
| Root        | Everything Pi has active, `write` and `edit` included, minus the list below |
| `reader`    | the shell and the web tools                                                 |
| `writer`    | `write`, `edit` and the shell                                               |
| `visual`    | `write`, `edit`, the shell, T3 Code's visual tools and computer use         |
| `inspector` | T3 Code's visual tools and computer use                                     |

The kind decides the tools, and the tier changes none of them. A reader has no edit tool, but its shell can still write files, as on Claude Code.

The shell is `bash`, and also `powershell` on Windows. With Codex, a writer and a visual agent also get `apply_patch`.

**The root can edit files for small, direct work.** It is refused the tools that belong to specialists: computer use, the browser tools, the web tools, the MCP servers of MiniMax and Z.ai, and Codex's `apply_patch`. It keeps the task list, the questions, the watched commands and the specialist launcher, which no specialist has.

T3 Code's visual tools are `preview_*`, `t3_preview_*`, `html_render`, `html_preview` and `device_*`. They and computer use need `pi.features.mcp`.

The decision is made in one place, `toolArgs(config, key)` in `packages/core/src/pi/tools.ts`, and a specialist's `tools:` line comes from it.

### Web tools

Only the readers search the web. `pi.features.web` decides with what:

| Value          | Tools                                                                                                 |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| `"provider"`   | `moonshot_search` and `moonshot_fetch`, when an installed provider extension offers them. The default |
| `"pi-web-kit"` | Those two, plus `web_search` and `web_fetch` from the `pi-web-kit` package                            |
| `false`        | None                                                                                                  |

**With Kimi, you turn the tools on yourself.** `pi-provider-kimi-code` ships them off, and setup does not change that. Set `tools.moonshot_search.enabled` and `tools.moonshot_fetch.enabled` to `true` in `~/.pi/providers/kimi-coding/config.json`. They need the OAuth login, so they do not work with only a `KIMI_API_KEY`. They send your queries and URLs to Moonshot, which said in November 2026 that its web search was being updated and was not recommended for production workflows ([the extension's README](https://github.com/Leechael/pi-provider-kimi-code)).

**With any other provider, or an API key, choose `pi-web-kit`.** HolyAgent never falls back to it on its own: while the setting says `"provider"`, its tools are refused. It can search through Exa among others, and then needs a `purpose` with each search ([its page](https://pi.dev/packages/pi-web-kit), read 2026-11-07).

MiniMax and Z.ai also bring web tools of their own, through the MCP servers below. They follow the same switch, so `false` turns them off too.

### MCP and the T3 Code tools

T3 Code's visual tools reach Pi over MCP, through Pi's built-in `builtin:mcp` extension.

- **In T3 Code** you do nothing: T3 supplies them ([t3-code.md](t3-code.md#how-t3-runs-pi)).
- **Outside T3 Code** you register its MCP server yourself, in `~/.pi/agent/mcp.json` or in a trusted project's `.pi/mcp.json`. Name it `t3-code`, because the tool names carry the server's name (`mcp__t3_code__html_render`). HolyAgent does not know its address or credential.
- **Without them**, or with `pi.features.mcp` off, visual agents and inspectors report their inspection as blocked.

Any other MCP server you add can be called from the root's codemode scripts. No specialist's list names it.

With `pi.features.mcp` off, Pi has to start with `--no-mcp` for its MCP extension to stay away, and an extension cannot pass that flag for you.

### Provider MCP servers

MiniMax and Z.ai publish official MCP servers with their plans. HolyAgent adds them for you while the provider is in `pi.providers` and `pi.features.mcp` is on:

| Server name            | Provider  | What it is                                                                                                       | How it runs                                                                                 | Who gets it          |
| ---------------------- | --------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | -------------------- |
| `holyagent_minimax`    | `minimax` | [Token Plan MCP](https://platform.minimax.io/docs/guides/token-plan-mcp-guide): `web_search`, `understand_image` | `uvx minimax-coding-plan-mcp`, `MINIMAX_API_KEY`, `MINIMAX_API_HOST=https://api.minimax.io` | readers, visual ones |
| `holyagent_zai_vision` | `zai`     | [Vision MCP](https://docs.z.ai/devpack/mcp/vision-mcp-server): `@z_ai/mcp-server`                                | `npx`, `Z_AI_API_KEY` from `ZAI_API_KEY`, `Z_AI_MODE=ZAI`                                   | visual ones          |
| `holyagent_zai_search` | `zai`     | [Web Search MCP](https://docs.z.ai/devpack/mcp/search-mcp-server): `webSearchPrime`                              | HTTP `https://api.z.ai/api/mcp/web_search_prime/mcp`, bearer `ZAI_API_KEY`                  | search roles         |
| `holyagent_zai_reader` | `zai`     | [Web Reader MCP](https://docs.z.ai/devpack/mcp/reader-mcp-server): `webReader`                                   | HTTP `https://api.z.ai/api/mcp/web_reader/mcp`, bearer `ZAI_API_KEY`                        | search roles         |
| `holyagent_zai_zread`  | `zai`     | [Zread MCP](https://docs.z.ai/devpack/mcp/zread-mcp-server): `search_doc`, `get_repo_structure`, `read_file`     | HTTP `https://api.z.ai/api/mcp/zread/mcp`, bearer `ZAI_API_KEY`                             | search roles         |

**Set the key as an environment variable.** A key you saved with `/login` stays in Pi's own store, which an MCP server cannot read. If the variable is missing, the server is not added and the session tells you `<server>: <KEY> is not set`. HolyAgent never reads or writes the key: it passes a `${VAR}` that Pi fills in.

The tools are named `mcp__<server>__<tool>`. They are loaded only when a specialist looks for them, so they do not fill every prompt. Turn them off with `pi.features.minimaxMcp` and `pi.features.zaiMcp`. Setup and doctor check that `uvx` or Node.js and the key are there.

### Settings that setup writes

`holyagent setup` adds these keys to the packages' own files, only where they are unset and differ from the package's default ([installation.md](installation.md#tool-settings)):

| While this is on                                   | File                                             | Content                                                                 | Why                                                                                 |
| -------------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| always                                             | `~/.pi/agent/settings.json`                      | `{"codemode": {"mode": "only"}}` (from `pi.codemode.mode`)              | Agents call tools through codemode                                                  |
| `pi.features.subagents`                            | `~/.pi/agent/subagents.json`                     | `{"disableDefaultAgents": true, "fallbackSubagent": "none"}`            | Only HolyAgent's specialists can start, and an unknown name fails                   |
| `pi.features.contextCompression`                   | `~/.config/billion-context/billion-context.json` | `{"pi": {"subagents": false}}`                                          | Turns off Billion Context's own sub-agents and keeps its compression                |
| `pi.features.justBash` and `contextCompression`    | the same file                                    | the `guardrails` keys                                                   | Turns off its limits on `bash` ([shell.md](shell.md#billion-contexts-guardrails))   |
| `pi.features.fff`                                  | `~/.pi/agent/pi-fff.json`                        | `{"mode": "override", "enableHomeDirScanning": false}`                  | Gives fff the names `grep` and `find` ([search.md](search.md))                      |
| `kimi-coding-global` in `pi.providers`, user scope | `~/.pi/providers/kimi-coding/config.json`        | `{"region": "global"}`, unless a Kimi region or address variable is set | Uses Moonshot's overseas host ([providers.md](providers.md#kimi-for-coding-global)) |

`PI_CODING_AGENT_DIR` moves `~/.pi/agent/`, and `BILI_CONFIG_FILE` moves Billion Context's file. Setup also writes the root's startup model.

## The extension entry

The extension runs in every Pi session with HolyAgent installed. It gives the session a role, tells the model where the work stands, and keeps each agent to its tools.

### Roles

The `--holyagent-role` flag names the role:

| Role         | What the session gets                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------- |
| `root`       | HolyAgent's root instructions in front of Pi's own, the root's tools, and the project's status. This is the default |
| `session`    | The core of the root's rules and the status, without the root's instructions or tools                               |
| `specialist` | The status only. Every specialist the root launches runs this way, whatever the flag says                           |

Any other value shows a notice that names the three roles, and holds the session to the root's instructions and tools.

### The root on Pi

- **Instructions.** They come in the wording for the model in use, and go before Pi's own prompt, not in its place. Pi's prompt carries your `AGENTS.md`, the skill list, the date and the working folder.
- **Tools.** At the start the extension adds `codemode` and takes away what the root must not use. A compaction does not repeat this, so a change you make by hand stays.
- **A second check on each call.** Taking a tool away is not enough, because a codemode script can still call it. So the extension also refuses an excluded tool when it is called, by the model or by a script.
- **The provider.** The extension sets `KIMI_CODE_REGION=global` when Kimi is on, unless you set it. Then it checks in the background that you are signed in (`pi auth check --provider <id> --json`) and that the catalog has the models it needs (`pi --list-models`). It never delays startup. If something is wrong, the first run after the check shows one notice with the fix.

### What it tells the model

When a session starts, resumes or is compacted, the extension reads HolyAgent's records and gives the model a short status with its next run. It arrives as a message and not as a change to the system prompt, so the cache stays valid. After a resume or a compaction, the root and a `session` role also get the requirements of the Intent (the goal being worked on).

The text has the same size limit as in Claude Code. If the requirements do not fit, they are cut and a line names `holyagent-cli intent show`. A project without a `.holyagent` folder gets nothing, except that `session` still gets its rules. One with old `.holyclaude` or `.holycodex` records gets a notice about `holyagent-cli migrate`.

Reading the records has a deadline of ten seconds in all and eight per command. A command that is stopped gets 2 s to exit.

The model also learns of three things that Pi shows only to you:

- **A pause.** A message five minutes or more after the last reply arrives with the time and the length of the pause.
- **A slow call.** The result of a call that ran for five minutes or more ends with how long it took.
- **The context.** When another 10% of the context window has filled, the next result ends with how much is used, for example `42k of the 200k tokens of context are used`.

The last two go at the end of a tool's result, so what was sent before stays the same and the cache stays valid. A specialist gets them too.

### Notices you may see

- **`holyagent: ...`** reports a command that failed or timed out, or a config file with a mistake. The extension never breaks Pi over it.
- **A new version was installed while you work.** Pi loads an extension once, so the session keeps the old one: `this session runs HolyAgent <old>, but <new> is installed. The session still follows the <old> instructions; restart it to load <new>.` You see it once per version.

Control characters and invisible formatting characters are removed from a notice first, since its text can come from a project.

### What happens when HolyAgent is off or the config is broken

`pi.enable: false` in **your** config lifts everything: no instructions, no exclusions, no checks. In a **project's** config it stops the status and the settings, but the root keeps its instructions and its tool limits, so a cloned repository cannot switch the guard off. A project can add limits and never remove one.

If a config cannot be read, the defaults apply and a notice says so. If the unreadable file is yours, its choices are lost for the moment, such as computer use turned off, and the notice names the home-level config.

### The launch record

When the root launches a specialist for an Assignment, the extension records which agent took it, so nobody has to. You see a line in the launch result: `holyagent: recorded agent pi:<agent-id> for <Assignment id>.` If it cannot record the launch, the line says why and what the root does instead.

It notes the model and thinking level of the call, or else the session's own, or else the role's. The root records by hand when no line appears, when it resumes an agent, and for the agents of a workflow. Recording stops after ten seconds and never changes the launch itself. The counterpart in Claude Code is the [`agent-launch` hook](../guide/hooks.md#agent-launch).

## Specialists as package agents

`@tintinweb/pi-subagents` runs each specialist inside the root's Pi process. So a specialist has no command line or environment of its own. Its agent file holds its instructions and its tools, and everything else is shared.

### The agent files

Each file in `agents/` is generated from HolyAgent's shared instructions and named after its tier and kind, such as `default-writer` or `light-reader` ([what they mean](../guide/routing.md#tiers-and-kinds)). The brief names the role.

- **The instructions replace Pi's prompt** (`prompt_mode: replace`). A specialist does not load the root's instructions or `AGENTS.md`. The extension swaps in the text for the active model's family.
- **`tools:` is a complete list.** A tool that is not on it is not there. An extension's tool is written `ext:<package>/<tool>`, for example `ext:builtin:codemode`, and one from an extension that is not loaded matches nothing.
- **No model is named.** The root passes the model and thinking level with each launch, from the row of the Assignment's role in your [route table](providers.md#routing), because an agent file would override them.

**A project can replace a specialist.** An agent file of the same name in `.pi/agents`, `.agents/agents` or your global `agents` folder wins over HolyAgent's, and no setting prevents it. HolyAgent checks names, not where a file came from. So treat a project's agent files like its code: Pi's project trust is the guard.

### What the extension adds

- **Only specialists can start.** An `Agent` call for any other name is refused, with the allowed names in the reason. For a name an agent had in an earlier version, such as `worker-implementation`, the reason says which one replaced it. Resuming an existing agent is not checked. A workflow script is checked as well: each `agent()` call has to name a specialist as a plain string in `agentType`, and the script has to come inline, with at most `args` beside it. A `scriptPath` or a saved `name` is refused.
- **An empty or cut-off report counts as a failure.** The package would call it a success. The root sees `Agent failed: ...` with whatever text there was.
- **The environment.** Before each run of the root the extension sets `HOLYAGENT_HOST=pi`, and `HOLYAGENT_WORKFLOWS` to `1` while `SubagentWorkflow` and `codemode` are both active, else `0`. It also sets `PI_CODEMODE_MAX_WORKERS` and `PI_CACHE_RETENTION` unless you did. The root and all its specialists share these.

A specialist's session id is Pi's own and cannot be worked out from the Assignment, so the Assignment id travels in the call's `name` and `description`. To continue a specialist, the root calls `Agent({ resume })` with the id the first call returned.

## For maintainers

**Building it.** `packages/integrations/pi/` generates the package into `packages/integrations/pi/dist/` with `bun build`, from the same instruction sources as the Claude plugin. `mise run build` rebuilds it, and `packages/integrations/pi/tests/pi.test.ts` fails when a generated file differs from its source. That test also lists everything the extension registers. Paths stay within 120 characters (`scripts/repo-paths.test.ts`). Pi's own modules are peer dependencies with the range `"*"`, the one exception to the caret ranges that `scripts/dependency-ranges.test.ts` requires.

**Starting the runtime.** Pi runs the extension on Node, and HolyAgent's runtime prefers Bun. The extension looks for Bun on `PATH`, in `$BUN_INSTALL/bin` and in `~/.bun/bin`, and starts the package's scripts with no env file and the empty Bun config. Without Bun it uses the Node that runs Pi, which is slower and has no setup screen ([development.md](../maintain/development.md#code-that-runs-on-node)). If Pi itself is a Bun build, that fallback is not possible, and a missing Bun is an error that says where it looked.

**Never running a project's programs by accident.** Every program starts in the package's folder, with the project named in the arguments (`--project`, `git -C`). On Windows a bare name is looked up in the current folder first, and a project's `.env` and `bunfig.toml` would otherwise be read by Bun.

**Recognizing a specialist.** The package names a specialist's session `<agent>#<first 8 characters of its id>` before the extension's events fire. `childAgent(sessionName)` reads that.

**Checking a workflow script.** The package cuts out the script's `meta` part and evaluates it on Pi's own thread, then runs the script in a worker. So the check reads the script with the package's own rules, allows only plain values in `meta`, and refuses a function declared inside a block. Pi's terminal also draws a call while it is still streaming, and the package's drawing would evaluate `meta` before the check runs. The extension therefore registers its own renderer, which evaluates nothing. Another extension that loads earlier and answers for `SubagentWorkflow` without calling `next()` would get around that. Print and RPC mode draw nothing.

**The root's exclusions** start from the defaults, then add yours and the project's. Within a session the list only grows, and only your own `pi.enable: false` clears it. They cover a tool that is registered later too, because the call is checked as well. When the machine cannot read your file in time, the defaults hold and a notice says so.

**Not tested in a real session:** that `pi.setActiveTools` gives the root the same tools as `--tools +codemode --exclude-tools` would, that an `mcp__` entry reaches a T3 tool that is loaded on demand ([t3-code.md](t3-code.md#browser)), and how the `@juicesharp/rpiv-*` packages behave on Pi 1.5.0. Their own tests cover Pi 0.80.6, 1.0.4 and 1.1.0 ([rpiv-mono](https://github.com/juicesharp/rpiv-mono/)).

## What an extension is

From here on, the page is about Pi's extension system, read at 1.4.0. It is useful if you write an extension next to HolyAgent's.

An extension is a TypeScript module whose default export is a function that receives the `ExtensionAPI`. The function may be async, and Pi waits for it ([extensions.md L13-L36][ext-13], [L54-L58][ext-54]). Extensions run inside Pi with your account's rights, and can read prompts, tool calls, files, credentials and session history ([L3-L5][ext-3]).

## How extensions load

- **No build step.** Pi runs `.ts` files through `jiti` ([extensions.md L38][ext-38], [loader.ts L570-L584][loader-570]).
- **Where.** `extensions/` in the agent directory and `.pi/extensions/` in a project: direct `.ts` and `.js` files, and folders with an `index.ts` or `index.js`. The `extensions` setting adds paths ([extensions.md L44-L48][ext-44], [configuration.md L7-L37][config-7], [settings.md L148-L163][settings-148]).
- **From the command line.** `-e` or `--extension <path>` loads one, and can be repeated. `-ne` or `--no-extensions` turns off the found, configured and built-in ones, but an explicit `-e` still loads ([cli.md L186-L196][cli-186]).
- **Trust.** A project's extensions load only after you trust the folder. Only personal and command-line extensions can answer the `project_trust` event ([security.md L35-L55][security-35], [extensions.md L50][ext-50]).
- **Built in.** `builtin:mcp`, `builtin:llama.cpp`, `builtin:codemode` and `builtin:tool-search`. Turn one off with `-builtin:<name>` in the `extensions` setting ([settings.md L163][settings-163]).
- **Start nothing in the factory.** Some commands load extensions without a session. Start processes, sockets, watchers and timers in `session_start`, and release them in a `session_shutdown` that can run twice ([extensions.md L58-L60][ext-58]). `/reload` replaces the whole extension runtime ([L50][ext-50]).
- **In the SDK** you pass extensions through `DefaultResourceLoader`. The built-in ones are not there unless you add them, for example with `createCodemodeExtension()` ([sdk.md L110-L118][sdk-110]).

## Registration API (`ExtensionAPI`)

The methods are in [types.ts L1597-L1917][types-1597] and [extensions.md L171-L188][ext-171].

| Need                                | API                                                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| Listen to events                    | `pi.on(event, handler)`, which returns a function to stop listening                                                |
| A tool the model can call           | `pi.registerTool()` ([L1671][types-1671])                                                                          |
| A slash command                     | `pi.registerCommand(name, { description, handler })` ([L1680][types-1680])                                         |
| A shortcut or a flag                | `pi.registerShortcut()`, `pi.registerFlag()`, `pi.getFlag()` ([L1683-L1708][types-1683])                           |
| Send a message                      | `pi.sendUserMessage()` starts a run; `pi.sendMessage()` sends a custom message, with `triggerTurn` if you want one |
| Keep data the model does not see    | `pi.appendEntry(customType, data)` ([L1747][types-1747])                                                           |
| Run a process                       | `pi.exec(command, args, options)` ([L1763][types-1763])                                                            |
| Change the tools, model or thinking | `pi.setActiveTools()`, `pi.getActiveTools()`, `pi.getAllTools()`, `pi.setModel()`, `pi.setThinkingLevel()`         |
| A model provider                    | `pi.registerProvider()` ([L1858][types-1858])                                                                      |
| A model that routes to others       | `pi.registerVirtualModel()` ([L1911][types-1911], [virtual-models.md][virtual])                                    |
| An MCP server                       | `pi.registerMcpServer(name, config)` ([extensions.md L307-L322][ext-307])                                          |
| Talk to other extensions            | `pi.events` ([L1917][types-1917])                                                                                  |

## Events and hooks

For each prompt, events come in this order ([extensions.md L62-L125][ext-62]):

1. `input`, `before_agent_start`, `agent_start`
2. For each turn: `turn_start`, the model request, the tool calls, `turn_end`
3. `agent_end`, `agent_before_settle`, `agent_settled`

A model request fires `context`, `context_with_system`, `before_provider_headers`, `before_provider_request`, `after_provider_response` and `provider_stream_event`. A tool call fires `tool_execution_start`, `tool_call`, `tool_execution_update`, `tool_result` and `tool_execution_end`. A session fires `project_trust`, `session_start`, `session_before_switch`, `session_before_fork`, `session_shutdown` and `resources_discover` ([L127-L145][ext-127]).

Use `agent_settled` to know that Pi is idle. `agent_end` does not mean that ([L145][ext-145]).

What a handler returns depends on the event ([L203-L215][ext-203]):

| Pattern                      | Events                                                                                             |
| ---------------------------- | -------------------------------------------------------------------------------------------------- |
| Notification, result ignored | most lifecycle events                                                                              |
| Change in place              | `tool_call.input`, `before_provider_headers.headers`, `before_agent_start.systemPromptOptions`     |
| Pass on a changed value      | `input`, `context`, `context_with_system`, `message_end`, `tool_result`, `before_provider_request` |
| Stop something               | handled `input`, blocked `tool_call`, cancelled session operation, handled `user_bash`             |
| Add more work                | `turn_end`, `agent_before_settle` (can add entries and return `continue: true`)                    |

- Handlers run in the order the extensions loaded ([L197][ext-197]). Tool calls of one message can run at the same time ([L236-L238][ext-236]).
- A handler that blocks "should fail closed when [its] safety decision cannot be made" ([L214][ext-214]). [approval.md](approval.md#what-extensions-can-intercept) covers `tool_call` in detail.
- `after_provider_response` gives the status and headers of each HTTP response at Pi 1.6.1 and 1.7.0, 4xx, 5xx and retries included. It does not cover WebSocket attempts or errors inside an open stream, and it does not mean the turn is done ([Pi 1.7.0](https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/extensions.md#after_provider_response)). HolyAgent uses it to rest a provider that refuses requests ([providers.md](providers.md#mixed-providers)). Its Codex quota fallback reads the final message instead.
- Also useful: `model_select`, `thinking_level_select` and `cache_warming_decision` ([types.ts L1597-L1664][types-1597-1664], [extensions.md L234][ext-234]).

## Custom tools

- A tool has a `name`, a `description` for the model, a TypeBox `parameters` schema and `execute()`. The result needs `content` and `details`. Throw to report a failure, since a returned object never counts as one ([extensions.md L245-L253][ext-245]).
- `terminate: true` ends the run without another model turn, if every tool in the batch agrees ([L253][ext-253], [structured-output.ts L1-L45][structured-1]).
- `outputSchema` with `structuredContent` gives scripts a result they can read ([L259][ext-259]).
- Report `usage` for a model call made inside a tool, and use `withFileMutationQueue()` when you change files ([L247-L257][ext-247]).
- `ctx.executeTool(name, args)` calls another tool, through the same checks, with a `parentToolCallId` ([L261][ext-261]).
- **Exposure** (`direct`, `model-only`, `codemode`, `deferred`, `hidden`) decides who can see and call a tool. A tool cannot be unregistered, only registered again as `hidden` ([L265-L277][ext-265]).
- **Hints** (`readOnlyHint`, `destructiveHint`, `idempotentHint`, `openWorldHint`) mean what they mean in MCP. Nobody verifies them ([L279-L291][ext-279]).
- `pi.setActiveTools()` works at any time, but it can cost you the cached prompt with providers that cannot represent the change ([L297-L301][ext-297]).

## Commands, UI and modes

- `pi.registerCommand()` adds `/name`. Its handler can wait for idle, reload, move in the session tree and replace the session ([extensions.md L324-L335][ext-324]).
- `ctx.ui` has `select`, `confirm`, `input`, `notify`, status, widgets and custom components ([types.ts L149-L175][types-149]). T3 Code shows only some of them ([t3-code.md](t3-code.md#dialogs-and-status-only)).
- Extensions load in every mode. `ctx.hasUI` is true in the TUI and RPC, and false in JSON and print mode ([extensions.md L357-L371][ext-357], [types.ts L323-L331][types-323]).
- A tool result's `details` follow the active branch. `pi.appendEntry()` stores data the model never sees, and `pi.sendMessage()` stores and sends content ([L337-L355][ext-337]).

## Pi packages

- **What one is.** A folder or npm package with `extensions/`, `skills/`, `prompts/` or `themes/`, or a `pi` key in `package.json`. The `pi-package` keyword puts it in Pi's gallery ([packages.md L42-L74][packages-42]).
- **Sources.** `npm:`, `git:`, an `https://` git address or a local path. A version, tag or commit fixes it ([L29-L40][packages-29]).
- **Commands.** `pi install|remove|uninstall|update|list|config`. `-l` or `--local` writes to the project, and `-e <source>` tries a package for one run ([L7-L27][packages-7], [cli.md L250-L291][cli-250]).
- **Pi's modules** (`@earendil-works/pi-ai`, `pi-agent-core`, `pi-coding-agent`, `pi-tui`, `typebox`) go in `peerDependencies` with `"*"`, and are not bundled ([L76-L92][packages-76]).
- **Look before you install.** A package runs code, and its skills can tell the model to run programs ([L21][packages-21]). You can filter what you load with `!pattern`, `+path` and `-path` ([L94-L121][packages-94]).

You can also customize Pi without code, with skills (`/skill:name`), prompt templates (`/name`), themes and instruction files ([quickstart.md L102-L114][qs-102]). Pi reads `CLAUDE.md` as well as `AGENTS.md`, so instructions you wrote for Claude Code apply here too ([configuration.md L41-L47][config-41]).

[cli-186]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L186-L196
[cli-250]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L250-L291
[config-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L7-L37
[config-41]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/configuration.md#L41-L47
[ext-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L3-L5
[ext-13]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L13-L36
[ext-38]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L38
[ext-44]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L44-L48
[ext-50]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L50
[ext-54]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L54-L58
[ext-58]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L58-L60
[ext-62]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L62-L125
[ext-127]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L127-L145
[ext-145]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L145
[ext-171]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L171-L188
[ext-197]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L197
[ext-203]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L203-L215
[ext-214]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L214
[ext-234]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L234
[ext-236]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L236-L238
[ext-245]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L245-L253
[ext-247]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L247-L257
[ext-253]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L253
[ext-259]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L259
[ext-261]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L261
[ext-265]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L265-L277
[ext-279]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L279-L291
[ext-297]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L297-L301
[ext-307]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L307-L322
[ext-324]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L324-L335
[ext-337]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L337-L355
[ext-357]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L357-L371
[loader-570]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/loader.ts#L570-L584
[packages-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L7-L27
[packages-21]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L21
[packages-29]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L29-L40
[packages-42]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L42-L74
[packages-76]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L76-L92
[packages-94]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/packages.md#L94-L121
[qs-102]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L102-L114
[sdk-110]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sdk.md#L110-L118
[security-35]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L35-L55
[settings-148]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L148-L163
[settings-163]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L163
[structured-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/structured-output.ts#L1-L45
[types-149]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L149-L175
[types-323]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L323-L331
[types-1597]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1597-L1917
[types-1597-1664]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1597-L1664
[types-1671]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1671
[types-1680]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1680
[types-1683]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1683-L1708
[types-1747]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1747
[types-1763]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1763
[types-1858]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1858
[types-1911]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1911
[types-1917]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1917
[virtual]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/virtual-models.md
