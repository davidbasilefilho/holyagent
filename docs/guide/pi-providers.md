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

| Role                                                                                 | Kimi                   | Codex                 | MiniMax                     | Z.ai                 | OpenCode Go                 |
| ------------------------------------------------------------------------------------ | ---------------------- | --------------------- | --------------------------- | -------------------- | --------------------------- |
| Root                                                                                 | `k3.1-pro` high        | `gpt-6.3-astra` xhigh | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Worker.implementation, .integration, .debugging                                      | `kimi-for-coding` high | `gpt-6.3-astra` xhigh | `MiniMax-M4` xhigh          | `glm-5.4` high       | `minimax-m4` xhigh          |
| Reviewer.code, .security                                                             | `kimi-for-coding` high | `gpt-6.3-astra` xhigh | `MiniMax-M4` xhigh          | `glm-5.4` high       | `glm-5.4` high              |
| Reviewer.testing, .audit                                                             | `kimi-for-coding` high | `gpt-6.3-astra` xhigh | `MiniMax-M4` high           | `glm-5.4` high       | `glm-5.4` high              |
| Explorer.trace                                                                       | `kimi-for-coding` high | `gpt-6.3-astra` xhigh | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Librarian.research                                                                   | `k3.1-pro` high        | `gpt-6.1-terra` xhigh | `MiniMax-M4` high           | `glm-5.4` high       | `minimax-m4` high           |
| Reviewer.artifact                                                                    | `k3.1-pro` high        | `gpt-6.1-terra` xhigh | `MiniMax-M4` high           | `glm-5.4` high       | `glm-5.4` high              |
| Worker.visual                                                                        | `k3.1-pro` high        | `gpt-6.2-sol` xhigh   | `MiniMax-M4` medium         | `glm-5.4` high       | `minimax-m4` medium         |
| Reviewer.visual                                                                      | `k3.1-pro` high        | `gpt-6.2-sol` xhigh   | `MiniMax-M4` medium         | `glm-5.4` high       | `glm-5.4` high              |
| Explorer.map, .lookup; Librarian.lookup; Worker.mechanical, .operations, .validation | `kimi-for-coding` high | `gpt-6.2-sol` medium  | `MiniMax-M3.1-Flash` medium | `glm-5.3-flash` high | `minimax-m3.1-flash` medium |

- Built-in defaults never use `low` or `max` thinking ([why](../reference/routing-evidence.md#thinking-floor)). Kimi and GLM have no `medium` level in Pi, so their floor is `high`.
- Screen Assignments under Codex run on `gpt-6.1-terra` at `medium` or higher ([Asking for a screen](screen.md#asking-for-a-screen-screen-true)).
- Full benchmark data and reasoning live in [Routing evidence](../reference/routing-evidence.md#per-role-records).

## Mixed providers

When `pi.providers` lists more than one provider, HolyAgent picks the first enabled, signed-in, available provider in each domain's priority order (regardless of the order you listed in `pi.providers`):

| Work domain                                              | Provider preference order               |
| -------------------------------------------------------- | --------------------------------------- |
| Root (orchestration)                                     | Codex, MiniMax, Z.ai, Kimi, OpenCode Go |
| Visual (`Worker.visual`, `Reviewer.visual`)              | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Light (map, lookups, mechanical, operations, validation) | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Writing (`Librarian.research`, `Reviewer.artifact`)      | Kimi, Codex, MiniMax, Z.ai, OpenCode Go |
| Engineering (all other roles)                            | Codex, Z.ai, MiniMax, Kimi, OpenCode Go |

- **Independent reviewers:** non-light reviewers automatically pick a different provider from the writer whose work they are reviewing whenever another provider is available.
- **Cache affinity:** if an Assignment is re-dispatched, it stays on its original provider to keep prompt caches warm, switching only if that provider is unavailable, cooling down, or would match the writer's provider.
- **Soonest quota reset:** when two providers offer the exact same model and thinking level, HolyAgent prefers the one whose quota resets sooner (ignoring resets less than 5 minutes away).
- **Rate-limit cooldowns:** if a provider responds with HTTP 401 it rests for 1 hour, 402 rests for 30 minutes, and 429 rests for 15 minutes (or `Retry-After` up to 6 hours). Launching on a cooling provider is refused until the cooldown ends.
- **`fast` profile:** keeps the root, light, and visual roles as they are, steps heavy reviewers down one thinking level, and moves other heavy roles to each provider's faster flash model (`gpt-6-luna` on Codex; Kimi steps down a level).

## Kimi for Coding (global)

Kimi is the default provider when `pi.providers` is unset. Setup installs the `pi-provider-kimi-code` extension for you.

- **Signing in:** prefer `/login kimi-coding` (OAuth) over `KIMI_API_KEY`, because Kimi's optional web tools require OAuth.
- **Global vs. mainland region:** user-scope setup writes `{"region": "global"}` to `~/.pi/providers/kimi-coding/config.json` (endpoint `https://api.kimi.ai/coding/v1`) unless you already set a region or URL. If you see 401 errors, check that file or set `KIMI_CODE_REGION=global`, since the extension defaults to `mainland-cn`.
- **Models:** `k3.1-pro` always thinks (turning thinking off returns a 400 error), and `kimi-for-coding` runs K2.8 Preview. Kimi maps `medium` to `high` and `xhigh` to `max`.
- **Web tools:** `moonshot_search` and `moonshot_fetch` are off by default; turn them on in `~/.pi/providers/kimi-coding/config.json` ([Tools on Pi](pi.md#tools-and-reused-pi-packages)).

## Codex (`openai-codex`)

Uses your ChatGPT subscription via `/login openai-codex` with no extra Pi package. If `gpt-6.3-astra` or `gpt-6.2-sol` is missing from Pi's model list, update Pi (1.10.0+ includes `gpt-6.3-astra`) or run `pi update --models`. For web search, set `pi.features.web` to `"pi-web-kit"`.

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

- Cooldown timers, provider affinity, and parsed quota reset times are stored clone-locally under `.holyagent/local/{cooldowns,affinity,quota}/`.
- Luna Reserve checks `https://chatgpt.com/backend-api/wham/usage` (refusing redirects), and auto-review calls `chatgpt.com/backend-api/codex/responses`.
