# Model providers on Pi

HolyAgent on Pi supports five subscription providers. Sign in to one or more of them, then enable them in `holyagent setup pi` (or list them under `pi.providers` in `~/.holyagent/config.json`).

| Provider                                            | Id in `pi.providers` | How to sign in                                                             |
| --------------------------------------------------- | -------------------- | -------------------------------------------------------------------------- |
| [Kimi for Coding (global)](#kimi-for-coding-global) | `kimi-coding-global` | `/login kimi-coding` in Pi, or `KIMI_API_KEY`                              |
| [Codex](#codex-openai-codex) (ChatGPT plan)         | `openai-codex`       | `/login openai-codex` in Pi                                                |
| [MiniMax](#minimax) (Token Plan)                    | `minimax`            | `/login minimax` in Pi, or `MINIMAX_API_KEY` (Token Plan key, `sk-cp-...`) |
| [Z.ai](#zai) (Coding Plan)                          | `zai`                | `/login zai` in Pi, or `ZAI_API_KEY`                                       |
| [OpenCode Go](#opencode-go)                         | `opencode-go`        | `/login opencode-go` in Pi, or `OPENCODE_API_KEY`                          |

HolyAgent only routes across these five providers. During setup, HolyAgent fills in Pi's and T3 Code's startup model from the root's route only if no startup model is set yet. HolyAgent never reads your credentials directly, except for Codex's [Luna Reserve](#luna-reserve) and [auto-review](#auto-review), which call ChatGPT endpoints using Pi's existing Codex login.

## Routing

Here is the default model and thinking level for each role and provider. You can override any individual row with `pi.routes.<row>` in [Settings](settings.md#provider-and-models):

| Role                                                                                 | Kimi              | Codex                  | MiniMax                     | Z.ai                 | OpenCode Go                 |
| ------------------------------------------------------------------------------------ | ----------------- | ---------------------- | --------------------------- | -------------------- | --------------------------- |
| Root                                                                                 | `k3.1-pro` high   | `gpt-6.3-astra` xhigh  | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Worker.implementation, .integration, .debugging                                      | `k3.2-flash` high | `gpt-6.3-astra` medium | `MiniMax-M4` xhigh          | `glm-5.4` high       | `minimax-m4` xhigh          |
| Reviewer.code, .security                                                             | `k3.2-flash` high | `gpt-6.3-astra` medium | `MiniMax-M4` xhigh          | `glm-5.4` high       | `glm-5.4` high              |
| Reviewer.testing                                                                     | `k3.2-flash` high | `gpt-6.3-astra` medium | `MiniMax-M4` high           | `glm-5.4` high       | `glm-5.4` high              |
| Reviewer.audit                                                                       | `k3.2-flash` high | `gpt-6.2-sol` low      | `MiniMax-M4` high           | `glm-5.4` high       | `glm-5.4` high              |
| Explorer.trace                                                                       | `k3.2-flash` high | `gpt-6.3-astra` medium | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Librarian.research                                                                   | `k3.1-pro` high   | `gpt-6.2-sol` low      | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Reviewer.artifact                                                                    | `k3.1-pro` high   | `gpt-6.3-astra` medium | `MiniMax-M4` high           | `glm-5.4` high       | `glm-5.4` high              |
| Worker.visual                                                                        | `k3.1-pro` high   | `gpt-6.3-astra` medium | `MiniMax-M4` medium         | `glm-5.4` high       | `minimax-m4` medium         |
| Reviewer.visual                                                                      | `k3.1-pro` high   | `gpt-6.3-astra` medium | `MiniMax-M4` medium         | `glm-5.4` high       | `glm-5.4` high              |
| Explorer.map, .lookup; Librarian.lookup; Worker.mechanical, .operations, .validation | `k3.2-flash` high | `gpt-6.2-sol` low      | `MiniMax-M3.1-Flash` medium | `glm-5.3-flash` high | `minimax-m3.1-flash` medium |

- Built-in defaults never use `low` or `max` thinking ([why](../reference/routing-evidence.md#thinking-floor)). Kimi and GLM have no `medium` level in Pi, so their floor is `high`.
- Screen Assignments under Codex run on `gpt-6.3-astra` at `medium` or higher ([Asking for a screen](screen.md#asking-for-a-screen-screen-true)).
- Full benchmark data and reasoning live in [Routing evidence](../reference/routing-evidence.md#per-role-records).

## Multiple providers

`pi.providers` records the providers you want enabled for setup, packages, MCP servers, and T3 Code. Inside a single Pi session, HolyAgent runs every default role on one provider—the first enabled provider in orchestration order (Codex, MiniMax, Z.ai, Kimi, OpenCode Go), regardless of the order listed in `pi.providers`—unless a row sets `pi.routes.<row>.provider`. In T3 Code, HolyAgent chooses the provider of each specialist using the domain preference orders:

| Work domain                                              | Provider preference order               |
| -------------------------------------------------------- | --------------------------------------- |
| Root (orchestration)                                     | Codex, MiniMax, Z.ai, Kimi, OpenCode Go |
| Visual (`Worker.visual`, `Reviewer.visual`)              | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Light (map, lookups, mechanical, operations, validation) | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Writing (`Librarian.research`, `Reviewer.artifact`)      | Kimi, Codex, MiniMax, Z.ai, OpenCode Go |
| Engineering (all other roles)                            | Codex, Z.ai, MiniMax, Kimi, OpenCode Go |

- **`fast` profile:** keeps the root, light, and visual roles as they are, steps heavy reviewers down one thinking level, and moves other heavy roles to each provider's faster flash model. On Codex it changes nothing by default: heavy roles already run `gpt-6.3-astra` at `medium`, the lowest it goes.

## Kimi for Coding (global)

Kimi is the default provider when `pi.providers` is unset. Setup installs the `pi-provider-kimi-code` extension for you.

- **Signing in:** prefer `/login kimi-coding` (OAuth) over `KIMI_API_KEY`, because Kimi's optional web tools require OAuth.
- **Global vs. mainland region:** user-scope setup writes `{"region": "global"}` to `~/.pi/providers/kimi-coding/config.json` (endpoint `https://api.kimi.ai/coding/v1`) unless you already set a region or URL. If you see 401 errors, check that file or set `KIMI_CODE_REGION=global`, since the extension defaults to `mainland-cn`.
- **Models:** `k3.1-pro` always thinks (turning thinking off returns a 400 error), and `k3.2-flash` needs Pi 1.12.0 or later. If it is missing from Pi's model list, update Pi. A `pi.routes` row that still names `kimi-for-coding` runs `k3.2-flash`. Kimi maps `medium` to `high` and `xhigh` to `max`.
- **Web tools:** `moonshot_search` and `moonshot_fetch` are off by default; turn them on in `~/.pi/providers/kimi-coding/config.json` ([Tools on Pi](pi.md#tools-and-reused-pi-packages)).

## Codex (`openai-codex`)

Uses your ChatGPT subscription via `/login openai-codex` with no extra Pi package. If `gpt-6.3-astra` is missing from Pi's model list, update Pi (1.10.0+ includes `gpt-6.3-astra`) or run `pi update --models`. A `pi.routes` row that still names `gpt-6.2` or `gpt-6.2-astra` runs `gpt-6.3-astra`. For web search, set `pi.features.web` to `"pi-web-kit"`.

### `apply_patch`

Writing specialists (`Worker.mechanical`, `.implementation`, `.integration`, `.debugging`, and `.visual`) receive an `apply_patch` tool alongside `write` and `edit`. Patches apply atomically to relative paths strictly inside the project root.

### Luna Reserve

Enabled by default (`pi.features.lunaReserve`). If a Codex turn hits its normal quota limit, HolyAgent checks ChatGPT's usage endpoint using Pi's Codex login. When ChatGPT offers extra `gpt-reserve` capacity, subsequent turns route there (at up to `high` thinking) until your normal quota returns. Because this endpoint is undocumented by OpenAI, it may stop working in the future.

### Server compaction

Enabled by default (`pi.features.contextManagement`), but active only when Billion Context is turned off (`pi.features.contextCompression: false`). When active, Codex compacts context on its servers at 90% of the context window.

### Auto-review

Off by default. Turn it on in your personal config only:

```sh
holyagent setup pi --scope user --auto-review true
```

When Codex is active, `gpt-6-luna` at `medium` thinking reviews every non-read-only tool call—shell commands, writes outside the project root, touches to protected folders (`.git`, `.holyagent`, `.pi`, `.codex`, `.claude`, `.agents`), network calls, and non-read-only extension or MCP tools—against Codex's auto-review policy before execution.

- **How calls are judged:** low- and medium-risk calls are allowed; high-risk calls require clear authorization from you; critical-risk calls are denied. Timeouts (90 seconds) or review errors block the call. After 3 denials in a row or 10 in one turn, the turn stops.
- **Approving a denied call once:** run `/approve` to allow the last denied call to retry once (still reviewed with your approval visible), or `/approve list` and `/approve <n>` to pick from the last ten.
- **Custom policy:** set `pi.autoReview.policy` (replaces the default policy) or `pi.autoReview.extraPolicy` (appends to it) in `~/.holyagent/config.json`.

Auto-review sends the proposed tool call and a bounded slice of recent conversation (up to 10K message tokens and 10K tool tokens, without reasoning) to ChatGPT's Codex endpoint. Treat it as an extra safety check, not an OS sandbox.

Note: HolyAgent uses Pi's built-in Codex provider and never installs `@howaboua/pi-codex-conversion`. If you already have it installed, `holyagent doctor` notes it and leaves it alone.

## MiniMax

Built into Pi (`minimax`): `MiniMax-M4` (1M context, image support, thinking always on at `medium` through `max`) and `MiniMax-M3.1-Flash`. Run `pi update --models` if `MiniMax-M4` is not in your catalog yet. Export `MINIMAX_API_KEY` (your Token Plan key) to enable the `holyagent_minimax` MCP server (`web_search` and `understand_image`).

## Z.ai

Built into Pi (`zai`): `glm-5.4` (1M context, 128K output, `low`/`high`/`max` thinking) and `glm-5.3-flash` (image support). Export `ZAI_API_KEY` to enable Z.ai's official Vision, Web Search, Web Reader, and Zread MCP servers.

## OpenCode Go

Built into Pi (`opencode-go`, using `OPENCODE_API_KEY`). HolyAgent routes writers and explorers to `minimax-m4` and `minimax-m3.1-flash`, and routes reviewers to `glm-5.4` so code is always reviewed by a different model family. OpenCode Go does not enable MiniMax's or Z.ai's separate MCP servers.

## Under the hood

- Luna Reserve checks `https://chatgpt.com/backend-api/wham/usage` (refusing redirects), and auto-review calls `chatgpt.com/backend-api/codex/responses`.
