# Using HolyAgent on Pi

On [Pi](https://pi.dev), HolyAgent installs as an npm Pi package (`holyagent`) that turns a standard Pi session into the HolyAgent root, adds the ten specialists and skills, and works with [T3 Code](t3-code.md). To install it, see [T3 Code with Pi](../install/t3-pi.md). To sign in to model providers, see [Model providers on Pi](pi-providers.md). To give a specialist browser or desktop control, see [Giving a specialist a screen](screen.md).

## How Pi compares with Claude Code

You get the same root workflow, ten tiered specialists, CLI, and `.holyagent/` task records. The main differences come from how Pi runs:

| Area               | Claude Code                                       | Pi                                                                                        |
| ------------------ | ------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Approvals          | Built-in permission prompts and auto-mode         | Full access by default; optional Codex [auto-review](pi-providers.md#auto-review)         |
| Models             | Tiered Claude aliases (`opus` and `sonnet`)       | Per-role [route tables](pi-providers.md#routing) across up to five providers              |
| Specialists        | Native `Agent` / `Workflow` (or T3 child threads) | In-process sessions via `@tintinweb/pi-subagents`                                         |
| HolyAgent commands | `holyagent-cli` over the shell                    | Native [`holyagent_*` tools](native-tools.md) for the root, plus `holyagent-cli`          |
| Session hooks      | External hook processes                           | Built-in extension event handlers inside Pi                                               |
| Review prompts     | Built-in `/code-review` and `/security-review`    | Bundled prompt templates `/code-review` and `/security-review`                            |
| Context compaction | Fixed 400K window via Claude Code settings        | `billion-context` (or Codex server compaction when `contextCompression` is turned off)    |
| Context and pauses | Token attachment setting plus a pause-time notice | Extension adds pause time (5m+), slow call duration (5m+), and every +10% of context used |

## Permissions and safety boundaries

Pi does not have a built-in permission prompt system or an OS sandbox. Every tool runs with your account's normal permissions, and HolyAgent keeps full access as the default. If you want strict isolation, run Pi inside a container or virtual machine.

Even without an OS sandbox, HolyAgent's extension enforces five guardrails before a tool runs (active unless you set `pi.enable: false` in your personal config):

1. **Optional Codex auto-review:** off by default (`pi.features.autoReview: true`). When enabled with Codex active, `gpt-6-luna` reviews risky tool calls before they run ([details](pi-providers.md#auto-review)).
2. **Specialist allowlist:** only HolyAgent's ten specialists (and their screen variants) can be launched through `Agent` or `SubagentWorkflow`.
3. **Root tool boundary:** the root is blocked from calling specialist-only tools such as desktop control, browser automation, web search or fetch, MiniMax/Z.ai MCP servers, and Codex `apply_patch`.
4. **Capability checks:** a specialist cannot call desktop or web tools unless the corresponding capability is enabled.
5. **Deactivated T3 tools:** T3 Code's own orchestration, thread, and scheduling tools are refused—even inside `codemode` scripts—so all Pi specialists run through one consistent path.

Specialists run inside the root's Pi process and inherit its environment and project trust without extra prompts. The rule that specialists never commit to Git or edit `.holyagent/` is enforced by instructions rather than a filesystem lock.

## Specialists, workflows, and codemode

- **Specialists:** the root launches specialists in the background via `@tintinweb/pi-subagents`, and their completion wakes the root in a new turn. Each specialist gets the model and thinking level from `pi.routes` for its role. Empty or token-truncated reports are treated as failures so silent cutoffs never pass as success.
- **Workflows:** inline multi-specialist scripts are checked before running by the same syntax check used on Claude Code ([workflow hook](hooks.md#workflow)). When workflows are turned off (`HOLYAGENT_WORKFLOWS=0`), HolyAgent falls back to launching specialists directly.
- **Codemode:** HolyAgent sets `codemode.mode` to `"only"` (up to 4 concurrent workers by default) so agents can batch tool calls in sandboxed JavaScript. Interactive tools such as `ask_user_question` stay directly callable.

## Tools and reused Pi packages

Rather than rebuilding everything from scratch, HolyAgent installs maintained Pi packages for the capabilities you enable ([version pins](../install/t3-pi.md#package-version-pins)):

- **Specialists and workflows:** `@tintinweb/pi-subagents`
- **Context compression:** `billion-context`
- **Task list:** `@juicesharp/rpiv-todo`
- **User questions:** `@juicesharp/rpiv-ask-user-question` (automatically omitted when no UI is present)
- **Background processes:** `@aliou/pi-processes` (macOS and Linux, root only)
- **Fast search:** `@ff-labs/pi-fff`
- **Kimi provider:** `pi-provider-kimi-code`
- **Web search (optional):** `pi-web-kit`

Each specialist kind gets only the tools its job needs (on top of file reading, search, and `codemode`):

- **`reader`:** shell (`bash`, plus `powershell` on Windows) and web tools.
- **`writer`:** file writing and editing, shell, and `apply_patch` when running Codex.
- **`visual`:** writer tools plus T3 visual and device tools (`preview_*`, `html_render`, `html_preview`, `device_*`) and Cua Driver desktop control.
- **`inspector`:** T3 visual and device tools and Cua Driver desktop control, with no file editing and no shell.

**Review prompts:** `/code-review <start>...<head>` and `/security-review <start>...<head>` ship as prompt templates and are prepended automatically to code and security review dispatches.

**Web tools (`pi.features.web`):**

- `"provider"` (default): uses `moonshot_search` and `moonshot_fetch` when turned on in `~/.pi/providers/kimi-coding/config.json` (requires Kimi OAuth login; off by default).
- `"pi-web-kit"`: adds `web_search` and `web_fetch` from `pi-web-kit` (recommended when using Codex or API keys).
- `false`: disables web tools, including MiniMax and Z.ai web MCP servers.

**Provider MCP servers:** when `pi.features.mcp` is on and the provider is listed in `pi.providers`, HolyAgent registers MiniMax's `holyagent_minimax` (requires `MINIMAX_API_KEY` and `uvx`) and Z.ai's `holyagent_zai_vision`, `holyagent_zai_search`, `holyagent_zai_reader`, and `holyagent_zai_zread` (requires `ZAI_API_KEY` and `npx`). Export those API keys as environment variables—keys saved only through `/login` are not visible to MCP servers.

## Shell with just-bash

By default (`pi.features.justBash: true`), Pi's `bash` tool runs through [just-bash](https://github.com/vercel-labs/just-bash) so Linux, macOS, and Windows behave the same way without requiring Git Bash on Windows. Toggle it anytime with `holyagent setup pi --just-bash true|false`.

- **Built-in vs. host commands:** common Unix utilities (`rg`, `grep`, `sed`, `awk`, `jq`, `find`, `ls`, `xargs`, `tar`, `diff`) run inside `just-bash` (prefix with `host-`, such as `host-cat`, to run your system's binary instead). `node`, `sqlite3`, explicit paths, and all other commands (`git`, `bun`, `gh`, `mise`) run real host binaries, searching `PATH` plus Bun, `~/.local/bin`, mise shims, cargo, Homebrew, and Git for Windows.
- **TypeScript execution:** `js-exec` runs inline or piped code as TypeScript first and falls back to JavaScript.
- **Persistent working directory and variables:** `cd` and shell variables (other than function-local variables) persist across calls, even after `exit`. Overlapping calls merge cleanly.
- **Clean cancellation:** cancelling or timing out a command kills its whole process tree.
- **Billion Context compatibility:** while `just-bash` is enabled, HolyAgent turns off Billion Context's 60-second bash timeout, 50 KB output cap, and repetition breaker unless you configured your own values.
- **Known limits:** `/dev/null` is handled safely on all platforms; Windows drives map to `/c/...` inside the shell and convert back for host programs; `.cmd` and `.bat` scripts reject unsafe metacharacters; `xz`/`zstd` archives and built-in shell networking are not supported.

## Fast search with fff

By default (`pi.features.fff: true`), HolyAgent replaces Pi's built-in `find` and `grep` with [fff](https://github.com/dmtrKovalenko/fff) (`@ff-labs/pi-fff`), providing `grep`, `find`, and `multi_grep`. Toggle it anytime with `holyagent setup pi --fff true|false`.

- **Supported platforms:** macOS, Linux (glibc and musl), and Windows on `x64` and `arm64`, plus Android `arm64`. On unsupported platforms, `fff` is skipped automatically and Pi's built-in `find` and `grep` stay active.
- **Home directory safety:** setup writes `enableHomeDirScanning: false` to `~/.pi/agent/pi-fff.json` so opening Pi directly in your home directory does not index everything in `$HOME` (projects inside `$HOME` still index normally; set `FFF_ENABLE_HOME_SCAN=1` to opt in).
- **Symlinks:** `fff` follows symlinks by default. Set `followSymlinks: false` in `pi-fff.json` if you want indexing strictly inside the project tree.

## Prompt caching and context compression

HolyAgent sets `PI_CACHE_RETENTION=long` (unless you set it yourself) for both the root and specialists so prompt caches stay warm across long builds and test runs. If you use Anthropic models and your specialist commands always finish in under 5 minutes, set `HOLYAGENT_SUBAGENT_CACHE_RETENTION=short`. Kimi's cache does not use `PI_CACHE_RETENTION`.

- **Keeping caches warm:** fixed instructions stay at the start of the prompt, status arrives as a message, tool lists stay stable within a session, and each specialist stays on one model and thinking level.
- **Billion Context (`pi.features.contextCompression: true`):** replaces Pi's built-in compaction. Setup turns off Billion Context's own subagents automatically. Do not also install `billion-context-pi`, or your context will compress twice. Set `pi.features.contextCompression: false` to switch back to Pi's built-in compaction (or Codex server compaction).

## Under the hood

- **Extension role flag and notices:** `--holyagent-role` defaults to `root` (injects root instructions, applies root tool limits, and adds open-work status). `--holyagent-role session` adds root instructions and status without root tool restrictions. Specialists always run as `specialist`. The extension also warns once if a newer HolyAgent version is installed while a session is open, or if a configured provider is not signed in or missing a routed model.
- **Launch recording:** the extension automatically records direct launches as `pi:<agent-id>`, while workflow agents are recorded as `pi-workflow:<run-id>/<assignment-id>`. `holyagent-cli assignment reports <file>` reads reports from either a workflow `.workflow.jsonl` journal or the root's session file.
- **Architecture and research:** for how the Pi extension, AST checks, `just-bash` bridge, and tests work internally, see [Pi integration architecture](../maintain/pi-integration.md). For dated upstream Pi 1.4.0–1.7.0 notes, see [Pi research](../reference/pi-research.md).
