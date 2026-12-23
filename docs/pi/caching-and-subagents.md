# Prompt caching, context compression and sub-agents on Pi

A model provider charges less, and answers sooner, for the part of a prompt it has already seen. This page explains how HolyAgent keeps that cache working on Pi, how it shrinks a long conversation, and how a specialist's context can be continued.

You do not need to set anything. These are the settings to know if you want to change something:

| What                                  | Default                   | How to change it                                                                              |
| ------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------- |
| How long the root's cache is kept     | `PI_CACHE_RETENTION=long` | Set `PI_CACHE_RETENTION` yourself. It then applies to every session, the specialists included |
| How long a specialist's cache is kept | `short`                   | Set `HOLYAGENT_SUBAGENT_CACHE_RETENTION=long`                                                 |
| Context compression                   | on, with Billion Context  | `pi.features.contextCompression` ([configuration.md](configuration.md))                       |

The root waits between turns, so a long cache pays off. A specialist calls the model back to back, and an hour of cache would only make each write cost more. On Anthropic, long is one hour and short is five minutes.

## Cache target

HolyAgent aims for a cache hit rate of 95% or more, and ideally 98%: cached input tokens over all input tokens, per session and per Assignment (one bounded task given to a specialist). Nothing in the code measures it yet, and whether Kimi for Coding reaches it is not known.

Three habits keep the cache valid:

- **The start of the prompt never changes.** Fixed text comes first, with no dates or counters. The project's status arrives as a message, not as a change to the system prompt.
- **One model and one thinking level per session.** A specialist stays on the row it was launched with ([providers.md](providers.md#routing)). When you change either in a session, the next turn usually pays for the whole prompt again.
- **One set of tools per session**, fixed at the start. With some models a change of tools loses the cache ([extensions](https://pi.dev/docs/latest/extensions)). In T3 Code, HolyAgent takes T3's extra tools away once, before the first request ([t3-code.md](t3-code.md#t3s-tools-kept-and-deactivated)).

### How Kimi caches

Read on 2026-11-07.

- **It matches exact beginnings**, in blocks of 256 tokens, and keeps them between 300 s and 1800 s. A session you continue within that time reuses its cache, and one you reopen later starts cold. Separate `pi` runs share nothing ([measured by the Kimi extension's author](https://github.com/Leechael/pi-provider-kimi-code/blob/main/docs/caching.md)).
- **Changing the model or the effort drops the cache.** Moonshot advises starting a new session instead ([Kimi Code models](https://www.kimi.com/code/docs/en/kimi-code/models)).
- **`PI_CACHE_RETENTION` does not extend it.** `none` only stops the extension from sending `prompt_cache_key`. Moonshot's platform API has a 1 h option, `prompt_cache_options.ttl` ([guide](https://platform.kimi.ai/docs/guide/context-caching)). Whether the coding endpoint accepts it is unknown, and the Kimi Code CLI has no setting for it ([kimi-code#3942](https://github.com/MoonshotAI/kimi-code/issues/3942)).
- **Sources disagree about cache keys.** Moonshot says `metadata.user_id` ([Messages reference](https://platform.kimi.ai/docs/api/messages)) and `prompt_cache_key` ([kimi-code#3506](https://github.com/MoonshotAI/kimi-code/issues/3506)) improve the hit rate. The extension's author measured that Kimi ignores `prompt_cache_key` and `cache_control`.
- **Adding a tool in mid-conversation** keeps the cache on Kimi for Coding, says Pi's changelog ([commit a3f265b](https://upd.dev/badlogic/pi-mono/commit/a3f265b1c6a49bc0904c76518d2d436ba44c95e9.diff)). HolyAgent does not count on it.
- **Pi's built-in Kimi provider** probably sends no `prompt_cache_key`: over `openai-completions`, Pi sends it only to `api.openai.com` by default. This is our inference, and it does not hold if the provider uses `anthropic-messages` ([providers.md](providers.md#kimi-for-coding-global)).

## Context compression with Billion Context

A long conversation fills the model's window. HolyAgent installs [`billion-context`](https://github.com/ranxianglei/billion-context) ([Pi package](https://pi.dev/packages/billion-context)) to compress it, in place of Pi's own compaction. It is part of the Pi integration only, not of the Claude Code plugin.

- **Its own sub-agents are off**, because HolyAgent has its specialists. Setup writes `{"pi":{"subagents":false}}` to `~/.config/billion-context/billion-context.json`, which keeps the compression ([extensions.md](extensions.md#settings-that-setup-writes)).
- **It needs** Node 20 or newer. Its one native module, `sharp`, is optional.
- **Do not add `billion-context-pi`.** That is the other way to install it ([README](https://github.com/ranxianglei/billion-context-pi), Pi 0.83 or newer), and the two together compress twice.
- **Turn it off** with `pi.features.contextCompression: false`. Pi's compaction then does the work.

Some things about it are not confirmed:

- Whether it keeps Kimi's cache valid. Its README claims a 95 to 97% hit rate, with no independent source. Compression that rewrites the start of the prompt would work against the [cache target](#cache-target).
- Whether it compresses the specialists too, and whether it cancels Pi's compaction. The separate `billion-context-pi` does cancel it ([source](https://github.com/ranxianglei/billion-context-pi/blob/2c460050/src/index.ts)).
- Whether it works well with codemode, and on Windows with Pi.

It is a young project, created on 2026-08-06, with almost daily releases when we read it ([releases](https://github.com/ranxianglei/billion-context/releases), 2026-11-07). HolyAgent's updater moves its version ([installation.md](installation.md#the-pin)). Its [license](https://github.com/ranxianglei/billion-context/blob/master/LICENSE) and `package.json` say MIT, while GitHub's sidebar says "Other" and the v0.1.212 notes mention a change to its AI restrictions, so check the license if it matters to you.

## Sub-agents

### In-process children of the package

HolyAgent's specialists run through `@tintinweb/pi-subagents`, each as its own session inside the root's Pi process ([orchestration.md](orchestration.md#specialists-and-workflows)). That has a few effects:

- **Prompt and tools** come from the specialist's agent file ([extensions.md](extensions.md#specialists-as-package-agents)).
- **Model and thinking level** come from the root, with each launch.
- **Environment variables** are shared by the root and every specialist. That is why the shorter cache of a specialist is applied to each of its requests, where the extension drops `ttl: "1h"`.
- **Its cache starts cold.** The cache key is the session's id, and a new specialist has a new one. Only a provider that caches by content can share the start of the prompt between specialists.
- **Its result is kept** in the root's session, as a `subagents:record` entry. `Agent({ resume })` with the agent's id continues it with its context.
- **When it finishes**, the package sends the root a message that starts a new turn.

### Sub-agents in Pi itself

Pi has none. It "skips features like sub-agents and plan mode" and leaves them to extensions ([README L19][readme-19], and [L472 at 0.73.1][readme-old-472]).

It ships an example, `examples/extensions/subagent`, which HolyAgent does not use:

- It runs one agent, up to 8 with 4 at once, or a chain that passes `{previous}` along ([README L91-L97][sub-91], [index.ts L34-L35][sub-34]).
- Each call starts a new `pi --mode json -p --no-session` with its own `--model`, `--tools` and `--append-system-prompt` ([index.ts L298-L344][sub-298]). The context is thrown away, and the parent gets the final text, up to 50 KB for each parallel task ([README L5-L12, L112-L116][sub-5]).
- Agents are Markdown files with `name`, `description`, `tools` and `model`, in `~/.pi/agent/agents/` or, if you allow it, in the project's `.pi/agents/` ([L125-L151][sub-125]). It asks before using a project's agents unless you trust the project ([L55-L65][sub-55]).
- Its prompts `/implement`, `/scout-and-plan` and `/implement-and-review` chain agents ([L157-L163][sub-157]).

Pi's SDK can also hold several sessions in one process ([sdk.md L3-L25][sdk-3]), which share the limit on codemode scripts ([environment-variables.md L87][env-87], [changelog L40][changelog-40]). The experimental `@earendil-works/pi-durable` ties a child's conversation to a task, reuses it and stops it with its parent ([README L636-L681][durable-636]). It is separate from the `pi` command, and "the API changes without notice between releases" ([L3][durable-3]).

### How a sub-agent's context could be continued

These are Pi's own ways to continue a conversation. HolyAgent's package uses the SDK one.

| Way                                                      | What it continues                                                                                                                            | Source                                                               |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `--session-id <id>`                                      | That session of the project, created if missing. Not with `--session`, `--continue` or `--resume`. With `--fork` it names the new session    | [cli.md L92-L107][cli-92]                                            |
| `--session <path\|id>`, `-c/--continue`, `--session-dir` | A session by file or id, or the most recent one                                                                                              | [cli.md L84-L102][cli-84], [sessions.md L5-L10, L48-L54][sessions-5] |
| `--fork <path\|id>`                                      | A copy of a session                                                                                                                          | [cli.md L94-L106][cli-94]                                            |
| `pi --mode rpc`                                          | A process that stays: `prompt`, `steer`, `follow_up`, `switch_session`, `fork`, `clone`, `get_last_assistant_text`. Wait for `agent_settled` | [rpc.md L58-L76][rpc-58], [rpc-commands.md][rpc-commands]            |
| `--mode json`                                            | One run. The first record holds the session's id                                                                                             | [json.md L21-L33][json-21], [cli-integration.md L44][cli-int-44]     |
| SDK `createAgentSession({ sessionManager })`             | The session you hold, with `prompt()` or `followUp()`, or a saved one. `AgentSessionRuntime` adds `switchSession`, `fork`, `importFromJsonl` | [sdk.md L26-L60][sdk-26]                                             |
| `PI_SESSION_ID`, `PI_SESSION_FILE`                       | They tell a `bash` command which session it runs in                                                                                          | [environment-variables.md L20-L30][env-20]                           |

Compaction keeps a long session within the model's window, and leaves the original entries in the file ([sessions.md L40-L46][sessions-40]).

## Prompt caching in Pi

The rest is how Pi handles caches, read in the source of 1.4.0.

### Controls Pi exposes

- **Retention** is `none`, `short` or `long`. The default is `short`, and `PI_CACHE_RETENTION=long` gives one hour on Anthropic and 24 hours on OpenAI ([environment-variables.md L88][env-88], [types.ts L251][ai-types-251], [model-schema.js](https://unpkg.com/@earendil-works/pi-ai@1.4.0/dist/providers/model-schema.js), [anthropic-messages.ts L67-L90][anthropic-67], [openai-responses.ts L78-L90][responses-78]). There is no key for it in `settings.json`.
- **The session's id is the cache key.** Pi sends it with every request ([sdk.ts L427][sdk-ts-427]), except when retention is `none` ([openai-responses.ts L373][responses-373], [anthropic-messages.ts L623][anthropic-623]). So a continued session keeps its cache.
- **Cache warming** refreshes a cache before it expires. `cacheWarming` is `off`, `streaming` or `idle`, in the global settings only. The default was `streaming` at 1.4.0 and is `idle` at 1.6.1 and 1.7.0. It runs only when the model declares a lifetime in `promptCache: { short, long }`, in seconds, and Pi expects to save at least $0.05. Its usage counts in the session's total ([settings.md L20-L23][settings-20], [models.md L104-L112][models-104], [custom-provider.md L147][custom-147]). An extension can decide with `cache_warming_decision` ([extensions.md L234][ext-234]).
- **Notices about a cache miss** were `showCacheMissNotices` at 1.4.0, and are four `notices.*` switches since 1.6.1. They change only what you see ([settings at 1.7.0][settings-17]).
- **Summaries do not write to the cache** ([compaction.md L23][compaction-23]).

### Per provider adapter

| API                                                   | What Pi sends                                                                                                                                                                                                                                                                                                                                        | Source                                                                                                                                           |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `anthropic-messages`                                  | `cache_control: { type: "ephemeral" }` on the system prompt, the last tool and the last user or tool-result block, with `ttl: "1h"` for `long` where the model allows it. `supportsCacheControlOnTools` can turn the tool one off. `x-session-affinity` only with `sendSessionAffinityHeaders`, which is on for OpenRouter alone (as `x-session-id`) | [L80-L91][anthropic-80], [L219-L226][anthropic-219], [L1073-L1077][anthropic-1073], [L1172-L1264][anthropic-1172], [L1529-L1552][anthropic-1529] |
| `openai-responses` (OpenAI, Azure, Copilot, gateways) | `prompt_cache_key` with the session's id, cut to 64 characters. `prompt_cache_retention: "24h"` for `long`. From GPT-5.6, `prompt_cache_options` with `{ ttl: "30m" }` for `long` and `{ mode: "explicit" }` for `none`. The headers `session_id` and `x-client-request-id`                                                                          | [L121-L141][responses-121], [L318-L328][responses-318], [L373-L375][responses-373b], [openai-prompt-cache.ts][openai-prompt-cache]               |
| `openai-completions` (compatible endpoints)           | `prompt_cache_key` to `api.openai.com`, or with `long` where supported. `prompt_cache_retention: "24h"` for `long`. `cacheControlFormat: "anthropic"` adds Anthropic's markers. `session_id`, `x-client-request-id` and `x-session-affinity` only with `sendSessionAffinityHeaders`, on for OpenRouter alone (as `x-session-id`)                     | [L780-L838][completions-780], [models-configuration.md L135-L138][models-config-135]                                                             |
| `bedrock-converse-stream`                             | `cachePoint` on the system prompt and the last message, for models that support it, with one hour for `long`                                                                                                                                                                                                                                         | [L849-L856, L937-L941, L1144-L1150][bedrock-937]                                                                                                 |
| `mistral-conversations`                               | `promptCacheKey` and the header `x-affinity` with the session's id, unless retention is `none` or the header is already set                                                                                                                                                                                                                          | [L365-L368, L546-L552][mistral-365]                                                                                                              |
| `google-generative-ai`, Vertex                        | Nothing. Pi only reads `cachedContentTokenCount`                                                                                                                                                                                                                                                                                                     | [L233-L240][google-233]                                                                                                                          |

What costs you the cache:

- **Returning a whole `systemPrompt`** from an extension. Changing a section is cheaper, because Pi can add only the difference ([extensions.md L216][ext-216]).
- **Changing the tools**, with a provider that cannot express the change ([extensions.md L301][ext-301]).
- **Changing the thinking level**, except on GPT-6 with an API key. A ChatGPT sign-in does lose it ([changelog L64-L71][changelog-64], [models-configuration.md L156][models-config-156]).
- **Switching models** between turns ([virtual-models.md L84][virtual-84]).

[ai-types-251]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/types.ts#L251
[anthropic-67]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L67-L90
[anthropic-80]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L80-L91
[anthropic-219]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L219-L226
[anthropic-623]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L623
[anthropic-1073]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L1073-L1077
[anthropic-1172]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L1172-L1264
[anthropic-1529]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/anthropic-messages.ts#L1529-L1552
[bedrock-937]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/bedrock-converse-stream.ts#L937-L941
[changelog-40]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/CHANGELOG.md#L40
[changelog-64]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/CHANGELOG.md#L64-L71
[cli-84]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L84-L102
[cli-92]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L92-L107
[cli-94]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L94-L106
[cli-int-44]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli-integration.md#L44
[compaction-23]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/compaction.md#L23
[completions-780]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-completions.ts#L780-L838
[custom-147]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/custom-provider.md#L147
[durable-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/durable/README.md#L3
[durable-636]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/durable/README.md#L636-L681
[env-20]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L20-L30
[env-87]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L87
[env-88]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L88
[ext-216]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L216
[ext-234]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L234
[ext-301]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L301
[google-233]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/google-generative-ai.ts#L233-L240
[json-21]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/json.md#L21-L33
[mistral-365]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/mistral-conversations.ts#L365-L368
[models-104]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L104-L112
[models-config-135]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models-configuration.md#L135-L138
[models-config-156]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models-configuration.md#L156
[openai-prompt-cache]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-prompt-cache.ts
[readme-19]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L19
[readme-old-472]: https://github.com/earendil-works/pi/blob/781152fc24841dc54b22284514604048ebe5e2c9/packages/coding-agent/README.md#L472
[responses-78]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-responses.ts#L78-L90
[responses-121]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-responses.ts#L121-L141
[responses-318]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-responses.ts#L318-L328
[responses-373]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-responses.ts#L373
[responses-373b]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/api/openai-responses.ts#L373-L375
[rpc-58]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc.md#L58-L76
[rpc-commands]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc-commands.md
[sdk-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sdk.md#L3-L25
[sdk-26]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sdk.md#L26-L60
[sdk-ts-427]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/sdk.ts#L427
[sessions-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sessions.md#L5-L10
[sessions-40]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/sessions.md#L40-L46
[settings-17]: https://github.com/earendil-works/pi/blob/fb0fe823539f6d04850f6e34748c01f01f212e1f/packages/coding-agent/docs/settings.md#model-and-thinking
[settings-20]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L20-L23
[sub-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/README.md#L5-L12
[sub-34]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/index.ts#L34-L35
[sub-55]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/README.md#L55-L65
[sub-91]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/README.md#L91-L97
[sub-125]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/README.md#L125-L151
[sub-157]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/README.md#L157-L163
[sub-298]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/subagent/index.ts#L298-L344
[virtual-84]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/virtual-models.md#L84
