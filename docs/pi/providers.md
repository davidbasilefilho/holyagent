# Model providers on Pi

On Pi, HolyAgent works with the model subscriptions you already have. This page shows how to sign in to each one, which model does which work, and what happens when a provider runs out or you use several.

Pick your provider, sign in, then tick it in `holyagent setup pi`:

| Provider                                            | Id in `pi.providers` | Sign in with one of                                                                         |
| --------------------------------------------------- | -------------------- | ------------------------------------------------------------------------------------------- |
| [Kimi for Coding (global)](#kimi-for-coding-global) | `kimi-coding-global` | `/login kimi-coding` in Pi, or `KIMI_API_KEY`                                               |
| [Codex](#codex-openai-codex), with a ChatGPT plan   | `openai-codex`       | `/login openai-codex` in Pi                                                                 |
| [MiniMax](#minimax)                                 | `minimax`            | `/login minimax` in Pi, or `MINIMAX_API_KEY` (a Token Plan key, which starts with `sk-cp-`) |
| [Z.ai](#zai), with a Coding Plan                    | `zai`                | `/login zai` in Pi, or `ZAI_API_KEY`                                                        |
| [OpenCode Go](#opencode-go)                         | `opencode-go`        | `/login opencode-go` in Pi, or `OPENCODE_API_KEY`                                           |

- **Choose one or several.** With several, HolyAgent picks the best one for each task and moves on when one runs out ([below](#mixed-providers)).
- **A first setup needs at least one.** For an unattended one, write `pi.providers` in the HolyAgent config before you run it ([configuration.md](configuration.md#holyagent-configjson)).
- **Setup fills in Pi's starting model** only when you have none, from the root's row below. It does the same for new threads in T3 Code ([t3-code.md](t3-code.md#t3-settings-written-by-setup)). It never changes a choice you made or a session that is open.
- **HolyAgent never reads your sign-in.** It asks Pi whether you are signed in, and shows a notice with the fix when you are not. The one exception is described under [Luna Reserve](#luna-reserve) and [auto-review](#auto-review), which use Pi's Codex sign-in to talk to ChatGPT.

Other providers that Pi supports are not supported by HolyAgent.

## Routing

Each role has a model and a thinking level. The root plans, decides and makes the final check, and the specialists do the work. These are the defaults for each provider:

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

- **Change any row** with `pi.routes` in the config. A key you leave out keeps its default ([configuration.md](configuration.md#keys-and-defaults)).
- **Nothing runs at low, and nothing above xhigh** by default ([floor](../reference/routing-evidence.md#thinking-floor), [ceiling](../reference/routing-evidence.md#thinking-ceiling)). You can still name `max` in `pi.routes`. Kimi and GLM have no `medium` in Pi, so their lowest is `high`.
- **Work that needs a screen** runs on `gpt-6.1-terra` with Codex ([screen.md](screen.md#the-model-it-runs-on)).
- **A session keeps its model and level**, because a change usually loses the prompt cache.
- **Why these models**: the benchmarks and the maintainer's ranking are in [routing-evidence.md](../reference/routing-evidence.md#per-role-records).

A model id can have up to 128 characters: letters, digits and `.`, `_`, `-`, `:`, `/`, `@` and `+`, starting with a letter or digit.

## Mixed providers

With several providers on, HolyAgent chooses one for each Assignment (one bounded task given to a specialist). [Which model does the work](../guide/routing.md#mixed-pi-routing) explains how evidence can decide. Otherwise each kind of work has an order, and the first provider that is on, has the model and is not resting takes it:

| Work                                                    | Order                                   |
| ------------------------------------------------------- | --------------------------------------- |
| The root                                                | Codex, MiniMax, Z.ai, Kimi, OpenCode Go |
| Visual: Worker.visual, Reviewer.visual                  | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Light: map, lookups, mechanical, operations, validation | MiniMax, Codex, Z.ai, Kimi, OpenCode Go |
| Writing: Librarian.research, Reviewer.artifact          | Kimi, Codex, MiniMax, Z.ai, OpenCode Go |
| Engineering: all the rest                               | Codex, Z.ai, MiniMax, Kimi, OpenCode Go |

The order in which you write `pi.providers` does not matter. The old `pi.provider` is read only when `pi.providers` is missing. The [evidence page](../reference/routing-evidence.md#per-domain-provider-orders) has the reason for each order.

**A reviewer uses another provider than the writer it judges**, when there is another. The writers of light work do not count.

### When a provider runs out

A provider that refuses requests rests, and goes last in the meantime:

| It answered            | It rests for |
| ---------------------- | ------------ |
| 401, a sign-in problem | one hour     |
| 402, a usage limit     | 30 minutes   |
| 429, too many requests | 15 minutes   |

If the provider says how long to wait (`Retry-After`), HolyAgent follows that, up to six hours. A shorter rest never cuts a longer one. Launching on a resting provider is refused, and the refusal names the route to use.

A provider that does not have the model is skipped. If Pi's list of models cannot be read, HolyAgent uses the normal route and checks the model at launch.

### Staying and moving

- **Work stays where it started.** If an Assignment is launched again, it keeps its provider, because the prompt cache is warm there. It moves only when that provider is off, lacks the model, refused the sign-in, or ran out, or when a reviewer would share its writer's provider. The dispatch says `kept` or `moved`, and why.
- **Between two equals, the one that renews first goes first.** Two providers are equal for a role when they run the same model at the same level, such as MiniMax M4 on `minimax` and `opencode-go`. HolyAgent reads the reset times in the answers it already gets, and asks for nothing extra. A reset less than five minutes away does not count.
- **The `fast` profile never changes the root.** Light and visual roles stay as they are. A reviewer of heavier work keeps its model, one level lower. The other heavier roles move to the provider's small model (`gpt-6-luna` on Codex). Kimi has none, so it goes one level down.
- **At the start of a session** one notice lists the providers that are not ready and the models they lack.

These records live in HolyAgent's local state, in `local/cooldowns/<provider>.json`, `local/affinity/<assignment id>.json` and `local/quota/<provider>.json`.

## Kimi for Coding (global)

Kimi is what HolyAgent uses when the config names no provider. Pi has Kimi built in as `kimi-coding`. HolyAgent adds the extension [`pi-provider-kimi-code`](https://github.com/Leechael/pi-provider-kimi-code) ([Pi package](https://pi.dev/packages/pi-provider-kimi-code), by Leechael, MIT, `^0.6.0`), and removes its use when you untick Kimi.

**Sign in with `/login kimi-coding`** rather than a key if you can. Kimi's web tools need it. The extension also accepts the sign-in of the official `kimi-code` command.

**Check the region if you get a 401.** Kimi has two separate services, and an account works on one of them:

| Region        | Host                                              | Set with                                   |
| ------------- | ------------------------------------------------- | ------------------------------------------ |
| `global`      | `https://api.kimi.ai/coding/v1`, `auth.kimi.ai`   | HolyAgent's choice                         |
| `mainland-cn` | `https://api.kimi.com/coding/v1`, `auth.kimi.com` | The extension's default, if nothing is set |

Setup at user scope writes `region: "global"` to `~/.pi/providers/kimi-coding/config.json` when you choose Kimi, unless a region or address is already set there or in the environment. That file, or the project's `.pi/providers/kimi-coding/config.json`, wins over `KIMI_CODE_REGION`. `KIMI_CODE_BASE_URL` and `KIMI_CODE_OAUTH_HOST` win over both ([the extension's variables](https://github.com/Leechael/pi-provider-kimi-code/blob/main/docs/ENV.md)). If you did not run setup at user scope, set the region yourself, or start Pi or T3 Code's server with `KIMI_CODE_REGION=global`.

**What the extension adds:** the region, a shared sign-in, uploads of large images, tool descriptions that fit Moonshot's 15 KB limit, your quota and `/kimi-settings`, the thinking levels, and the optional tools `moonshot_search`, `moonshot_fetch` and `kimi_datasource`. Those are off, and send what you search to Moonshot ([how to turn them on](extensions.md#web-tools)). It has a single maintainer.

### Kimi's models

From [Kimi's models page](https://www.kimi.com/code/docs/en/kimi-code/models), read on 2026-11-07:

| Model id                    | Version             | Context                                                         | Notes                                                  |
| --------------------------- | ------------------- | --------------------------------------------------------------- | ------------------------------------------------------ |
| `k3.1-pro`                  | K3.1 Pro            | 1,048,576 on Pro+ and Allegretto+, 262,144 on Plus and Moderato | Always thinks                                          |
| `k3.1-pro-highspeed`        | K3.1 Pro Highspeed  | up to 1,048,576                                                 | About 2-3x the speed for about 2x the quota. Pro+ only |
| `k3`                        | K3                  | 1M or 256K, by plan                                             |                                                        |
| `k3-256k`                   | K3                  | 262,144                                                         | Images only, no video                                  |
| `kimi-for-coding`           | K2.8 Preview        | up to 1,048,576                                                 | The id stayed the same when the model changed          |
| `kimi-for-coding-highspeed` | K2.7 Code Highspeed | 262,144                                                         |                                                        |

- **Levels** are `low`, `high` and `max`. Kimi Code's default is `high` for K3 and K3.1 Pro and `max` for `kimi-for-coding`, while the platform's page says `max` for K3.1 Pro. Kimi treats `medium` as `high`, and `xhigh` and `ultra` as `max` ([reasoning effort](https://platform.kimi.ai/docs/guide/use-reasoning-effort)).
- **Thinking cannot be turned off** on K3.1 Pro, which answers 400. The other models then send you to K2.8 Preview without thinking. A mistyped model id does the same, so check the id.
- **Quota** is a 5-hour window and a monthly one, and older plans have a weekly one ([error reference](https://www.kimi.com/code/docs/en/kimi-code/error-reference.html), [a third-party page](https://kimi-ai.free/use-cases/developers/)). Moonshot does not say what a level costs, and its published K3.1 Pro results all use `max` ([quickstart](https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart), [model card](https://huggingface.co/moonshotai/Kimi-K3.1-Pro)).
- **The cache** is covered in [caching-and-subagents.md](caching-and-subagents.md#how-kimi-caches).

### Not confirmed about Kimi

- Which protocol Pi's built-in provider uses. One reading of its source says `anthropic-messages` ([at 209bc7b9](https://github.com/earendil-works/pi/blob/209bc7b9/packages/ai/src/providers/kimi-coding.ts)), another says `openai-completions` ([main](https://raw.githubusercontent.com/earendil-works/pi/main/packages/ai/src/providers/kimi-coding.ts)). The extension uses Chat Completions unless you configure another one.
- Which model `kimi-for-coding` gives your account. The extension loads on Pi 1.5.0 and offers it, but only a signed-in session can tell.

## Codex (`openai-codex`)

Codex uses your ChatGPT plan, not an API key. Tick it in setup, or write:

```json
{ "pi": { "providers": ["openai-codex"] } }
```

Then run `/login openai-codex` in Pi with the account that has Codex. HolyAgent installs no package for it.

**If a model is missing**, update Pi, or refresh its list with `pi update --models` while online. `gpt-6.3-astra`, released on 2026-12-11, is in Pi 1.10.0 and later. `gpt-6.2-sol` and `gpt-6.2-astra` are in [Pi's online catalog](https://pi.dev/api/models/providers/openai-codex), and a machine that is always offline needs that catalog once. You can also set another model in `pi.routes`, such as `gpt-6.1-sol` for the root.

**Web search** needs `pi.features.web: "pi-web-kit"`, because Codex has no web tools of its own here ([extensions.md](extensions.md#web-tools)).

### Codex features

| Feature                                 | Setting                         | Default                                   |
| --------------------------------------- | ------------------------------- | ----------------------------------------- |
| [`apply_patch`](#apply_patch)           | none                            | on for roles that write                   |
| [Luna Reserve](#luna-reserve)           | `pi.features.lunaReserve`       | on                                        |
| [Server compaction](#server-compaction) | `pi.features.contextManagement` | on, but used only without Billion Context |
| [Auto-review](#auto-review)             | `pi.features.autoReview`        | off                                       |

They stop when you take Codex out of `pi.providers`.

### Apply_patch

Codex models edit files best with their own patch format, so `Worker.mechanical`, `.implementation`, `.integration`, `.debugging` and `.visual` get `apply_patch` beside `write` and `edit`. A patch either applies fully or changes nothing, except that a folder it created stays. It takes relative paths and cannot write outside the project, not even through a link.

A patch looks like this:

```text
*** Begin Patch
*** Update File: src/app.ts
@@
-old line
+new line
*** End Patch
```

It also knows `*** Add File:`, `*** Delete File:`, `*** Move to:` and `*** End of File`. A hunk is matched exactly first, then without the spaces around it, then with typographic quotes and dashes read as plain ones.

### Luna Reserve

ChatGPT sometimes offers extra use of the smaller Luna model once your quota is gone. When a Codex turn ends at the usage limit, HolyAgent asks ChatGPT whether it does. If so, your next requests go to that reserve (`gpt-reserve`, at `high` at most) and you are told to send `continue`. When your normal quota is back, it returns to the normal model. A new session always starts on the normal one. It never spends your reset credits.

The question goes to `https://chatgpt.com/backend-api/wham/usage` with Pi's Codex sign-in, and refuses redirects, so the token goes nowhere else. OpenAI does not document this address, so it can stop working. If the check fails, the session stays as it is.

### Server compaction

Codex can shorten a long conversation on its own servers. HolyAgent uses that only when Billion Context is off (`pi.features.contextCompression: false`), because the two would change the same request. Billion Context comes first since you can still search what it compressed, while the server's version cannot be read or expanded.

It starts at 90% of the model's window. If Pi compacts too, or you go back to another branch, HolyAgent drops the server's version.

### Auto-review

With auto-review on, a second model, `gpt-6-luna` at medium, looks at each risky tool call before it runs and lets it through or blocks it. It follows the policy of Codex's own auto-review. You have no rules to write.

```sh
holyagent setup --scope user --auto-review true
```

That sets `pi.features.autoReview: true` in `~/.holyagent/config.json`. Use `false` to turn it off. The change applies from the next session. Only your own config counts, so a project cannot turn it on, off or change its policy. It works while the active model is on Codex.

It is one more check. It does not replace a sandbox, your organization's approval rules or code review.

**What is reviewed.** Everything except known read-only calls:

| Reason               | The call                                                                                                                                                                                                                                                                                                                                        |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `command`            | A shell command that is not known to be read-only. `cat`, `ls`, `grep`, `head`, `tail`, `wc`, `echo`, `pwd`, plain `find`, `rg`, `sed -n Np` and reading `git` commands such as `status`, `log`, `diff` and `show` run without review. A redirection, variable, glob, substitution or a flag that writes or runs a program sends them to review |
| `write-outside-root` | A write outside the project, also through a link that leads out                                                                                                                                                                                                                                                                                 |
| `protected-path`     | A write to `.git`, `.holyagent`, `.pi`, `.codex`, `.claude` or `.agents` in the project, at any depth                                                                                                                                                                                                                                           |
| `network`            | A command that uses the network, such as `curl`, `git push` or `npm install`, and the web tools                                                                                                                                                                                                                                                 |
| `tool-approval`      | Any other tool that is not marked read-only: background commands, `codemode`, specialists, workflows, and most MCP tools. The task list, the question tool and HolyAgent's own record tools are not reviewed                                                                                                                                    |

**What happens then:**

- **Allowed.** The call runs. You see each verdict as a notice.
- **Denied.** The model is told why, and that it must not work around it. High risk is allowed only when you clearly asked for it and the action is narrow. Critical risk is always denied.
- **No answer in 90 seconds.** The call is blocked, but not as unsafe. The model may retry once, and then has to ask you.
- **The review failed**, for example without a Codex sign-in. The call is denied.
- **After 3 denials in a row, or 10 in one turn**, the turn stops.

**To allow a denied call**, use `/approve`. It covers the last one, for one retry, and the retry is still reviewed with your approval in view. `/approve list` shows the last ten, and `/approve <n>` picks one.

**To change the policy**, set `pi.autoReview.extraPolicy` in your config, which is added to Codex's, or `pi.autoReview.policy`, which replaces it. Both are text for the reviewer.

**What the reviewer receives.** The call and a part of the conversation go to `chatgpt.com/backend-api/codex/responses` with your Codex sign-in. That part is up to 10k tokens of messages and 10k of tool calls, with 2k for each message and 1k for each tool entry. It covers your first and latest message and the last 40 other entries, without the model's reasoning. A text in the call is cut at 16k tokens.

**How it differs from Codex.** Codex reviews only what its sandbox stops. Pi has no sandbox, so more calls are reviewed. The reviewer here also has no tools, so it cannot look at your files.

<details>
<summary>The exact rules, for maintainers</summary>

The gate is `packages/integrations/pi/src/auto-review.ts`, over `packages/runtime/src/pi/codex/auto-review/`. It runs after every other gate, and `classify.ts` decides first, so a call that needs no review reads no sign-in and no history.

- **Safe commands** are Codex's list without what writes or runs programs. `uniq` is not on it, because it writes its second operand. `find` is out with `-exec`, `-delete` or an `-fprint` form, and `rg` with `--pre`, `--hook`, `--hostname-bin`, `--search-zip` or `-z`, also inside short flags such as `-iz`. `git` is out with `--output`, `--ext-diff`, `--textconv`, `--filters`, `--exec`, `-c`, and for `git grep` with `-O` and `--open-files-in-pager`, in any abbreviation. Commands may be joined only by `;`, `&&`, `||` or a pipe. Brace expansion counts as shell syntax (`--p{re,re}=x` is `--pre=x`).
- **Paths** are read as Pi's tools read them, with `@`, `~`, `file://` and, on Windows, Git Bash, MSYS, Cygwin and WSL drive paths, and links are followed first. A link that cannot be resolved is reviewed. Protected folders match in any letter case, and on Windows also by trailing dots or spaces, a stream suffix or a short name such as `GIT~1`. The file headers of a patch are found the way the patch parser finds them.
- **A tool counts as read-only** when it is Pi's `read`, `grep`, `find` or `ls`, or carries `readOnlyHint: true`. A tool of an MCP server is never taken for a built-in by its name, and `todo` and `ask_user_question` count only from their own package at its pinned release.
- **The request** holds `policy-template.md` with `policy.md` in it, then the transcript as untrusted evidence between `>>> TRANSCRIPT START` and `END`, then the action between `>>> APPROVAL REQUEST START` and `END`. Text from the conversation cannot forge these lines or your approval marker.
- **The answer** must have exactly `risk_level` (`low`, `medium`, `high`, `critical`), `user_authorization` (`unknown`, `low`, `medium`, `high`), `outcome` (`allow`, `deny`) and `rationale`. The rationale may be empty only for a low-risk allow. Low and medium risk are allowed, high needs at least medium authorization, and critical is denied, unless your policy is stricter.
- **The count of denials** ends with an allow or a timeout and restarts with a new run. A failed review does not count. An approval from `/approve` is used up only by a decision, not by a timeout or a failure.

Codex's policy text is Apache-2.0, from openai/codex ([attributions.md](../reference/attributions.md#other-software)).

</details>

### If you also use pi-codex-conversion

HolyAgent uses Pi's own Codex and Kimi providers and does not install [`@howaboua/pi-codex-conversion`](https://pi.dev/packages/%40howaboua/pi-codex-conversion). `holyagent doctor` mentions it when you have it and leaves it alone.

It [replaces Pi's Codex provider](https://github.com/IgorWarzocha/howaboua-pi-stuff/blob/c4f48525475f278d41dc311f2707926216bfa35b/packages/pi-codex-conversion/src/extension/register.ts), its sign-in included, and can change which tools you have. At 5.1.0 its [defaults](https://github.com/IgorWarzocha/howaboua-pi-stuff/blob/c4f48525475f278d41dc311f2707926216bfa35b/packages/pi-codex-conversion/src/adapter/activation/config-contract.ts) are the normal Codex tools and Pi's compaction, with fast mode, cache keepalive, prompt replacement and diagnostics off. [Version 5.1.2](https://github.com/IgorWarzocha/howaboua-pi-stuff/blob/5b641f0a7c7c93c53f9e9cda6abef498fc1441ef/packages/pi-codex-conversion/package.json) needs Pi 1.6.1 or newer. Its list of [extra providers](https://github.com/IgorWarzocha/howaboua-pi-stuff/blob/c4f48525475f278d41dc311f2707926216bfa35b/packages/pi-codex-conversion/src/adapter/activation/runtime-plan.ts) is for Responses models only. `allProviders` would change Kimi's file and shell tools without giving it Codex's streaming or cache.

## MiniMax

Pi supports MiniMax on its own ([MiniMax's Pi guide](https://platform.minimax.io/docs/token-plan/pi.md)):

```sh
pi --provider minimax --model MiniMax-M4
```

| Model                | Context | Thinking                                                              | Source                                                                                                                                                                  |
| -------------------- | ------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MiniMax-M4`         | 1M      | always on, at `low`, `medium`, `high`, `xhigh` or `max`. Takes images | [text generation](https://platform.minimax.io/docs/guides/text-generation.md), [Pi's catalog](https://pi.dev/models/minimax/MiniMax-M4) (262,144 output tokens at most) |
| `MiniMax-M3.1-Flash` | 1M      | the same levels                                                       | [text generation](https://platform.minimax.io/docs/guides/text-generation.md)                                                                                           |

The Pi 1.5.0 and 1.8.0 catalogs did not list `MiniMax-M4`. If yours does not either, run `pi update --models`. Until then its work goes to your next provider.

HolyAgent also adds MiniMax's official MCP server, with web search and image reading ([guide](https://platform.minimax.io/docs/guides/token-plan-mcp-guide), [repository](https://github.com/MiniMax-AI/MiniMax-Coding-Plan-MCP)). It needs `MINIMAX_API_KEY` as an environment variable, even if you signed in with `/login` ([extensions.md](extensions.md#provider-mcp-servers)).

## Z.ai

Pi supports Z.ai's Coding Plan on its own ([Z.ai's Pi guide](https://docs.z.ai/devpack/tool/pi), [plans](https://docs.z.ai/devpack/overview)). The plan lists GLM-5.4, GLM-5.3 and GLM-5.3-Flash, and HolyAgent uses two of them:

| Model           | Context and output | Thinking                                     | Source                                                                                                                       |
| --------------- | ------------------ | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `glm-5.4`       | 1M, 128K           | always on. Pi offers `low`, `high` and `max` | [GLM-5.4](https://docs.z.ai/guides/llm/glm-5.4), [thinking](https://docs.z.ai/guides/capabilities/thinking-mode)             |
| `glm-5.3-flash` | takes images       | always on, at the same levels                | [GLM-5.3-Flash](https://docs.z.ai/guides/vlm/glm-5.3-flash), [thinking](https://docs.z.ai/guides/capabilities/thinking-mode) |

Every plan includes Z.ai's MCP servers for images, web search, web reading and code repositories. HolyAgent adds them, and they need `ZAI_API_KEY` as an environment variable ([extensions.md](extensions.md#provider-mcp-servers)).

## OpenCode Go

One [OpenCode Go](https://opencode.ai/docs/go) subscription gives many models with one key, within shared 5-hour, weekly and monthly limits. The key is the same as for OpenCode Zen ([Pi's providers](https://docs.pi.dev/latest/providers)).

HolyAgent uses `minimax-m4` and `minimax-m3.1-flash` to write and explore, and `glm-5.4` to review, so a change is judged by another model family than the one that wrote it. The ids are the ones at `https://opencode.ai/inference/go/v1/models` ([Pi's entry for `minimax-m4`](https://pi.dev/models/opencode-go/minimax-m4)).

The MCP servers of MiniMax and Z.ai are not included, because they need those providers' own keys.

## How it works inside

This part is for people who work on HolyAgent. The route tables are in `packages/core/src/pi/` (`KIMI_ROUTES` is in `packages/core/src/config/schema.ts`), the checks at session start in `packages/runtime/src/pi/`, and the instructions of each model family in `packages/runtime/src/instructions/`.

### Checks at session start

1. `pi auth check --provider <id> --json` says whether you are signed in: exit 0 is ready, 1 is not, and anything else is invalid.
2. `pi --list-models` lists the models of the providers you are signed in to. Every model of the route table has to be in it.

A problem becomes a notice, with at most 400 characters of what Pi printed. A check that cannot start or times out is not reported, because it says nothing about the provider. A list with no models at all is reported as such, and one in an unknown format is `ListingNotRecognised`.

HolyAgent reaches a provider only through Pi, and never uses `pi auth print-api-key` or `print-bearer-token`. `routeModel(config, row)` turns a row into `<provider>/<model>:<thinking>`, for example `kimi-coding/k3.1-pro:high`.

A test holds every provider, role and profile to the floor and the ceiling (`packages/runtime/tests/routing-quality.test.ts`). The orders are data in `packages/core/src/pi/domains.ts`, the writers of each reviewer in `REVIEWS`, and the small models in `packages/core/src/pi/fast.ts`.

### Where the reset times come from

The extension reads them from the headers of each answer: `x-codex-*-reset-at` and `-reset-after-seconds`, `x-ratelimit-reset*`, `ratelimit-reset` and `anthropic-ratelimit-*-reset`. With several, the latest counts.

### Instructions for each model family

Every model reads the same instructions. A family (`kimi-k3.1`, `gpt-6`, `gpt-6.2`, `minimax-m4` or `glm-5.4`) can hold a file of its own where a model needs another text, and today none does. The extension picks the family of the active model: `gpt-6.2` serves GPT-6.2 and GPT-6.3 Astra, and `gpt-6` serves GPT-6 and GPT-6.1. A specialist on another family than the root gets its own.

**Kimi's family** serves K3.1 Pro and `kimi-for-coding` alike. Moonshot has no guide for K3.1 alone, so a file written for it follows four of its guides: [prompts](https://platform.kimi.ai/docs/guide/prompt-best-practice), the [K3.1 Pro quickstart](https://platform.kimi.ai/docs/guide/kimi-k3-1-pro-quickstart), [setting up an agent](https://platform.kimi.ai/docs/guide/use-kimi-k3-to-setup-agent) and [tool calls](https://platform.kimi.ai/docs/guide/kimi-k3-tool-calling-best-practice). `packages/runtime/src/instructions/kimi-k3.1/guide.md` lists their points.

`kimi-for-coding` is K2.8 Preview, and it behaves like K3. Moonshot describes "performance close to K3 with more efficient thinking" and the same three levels ([what's new](https://www.kimi.com/code/docs/kimi-code/whats-new.html), 2026-09-11). It takes `reasoning_effort` as K3 does, and has a context of up to 1,048,576 tokens, where K2.6 and K2.7 have 256K ([models overview](https://platform.kimi.ai/docs/api/models-overview)). The [guide for K2.6 and K2.7](https://platform.kimi.ai/docs/guide/use-thinking-models) does not cover it. Whether it was trained like K3 is not published.

Pi and the extension build the requests, so the instructions leave request settings out. If you call Kimi yourself:

- **K3.1 Pro** always thinks, and `reasoning_effort` sets how much. Do not send `thinking`. `temperature` (1.0), `top_p` (0.95) and `n` (1) are fixed. `max_completion_tokens` is 131072 by default and 1048576 at most. Send the whole assistant message back, `reasoning_content` and `tool_calls` included. Public image URLs are not accepted.
- **K2.8 Preview** differs, according to [Tencent Cloud](https://intl.cloud.tencent.com/document/product/1300/80635) and not Moonshot: it uses `max_tokens` (32768 by default), accepts public image URLs, and takes only `auto` or `none` for `tool_choice`. We have not checked this, or its parallel tool calls.

## Pi's own provider layer

The rest is about Pi itself, read at 1.4.0. It helps when you set up a provider HolyAgent does not use.

You sign in with `/login`, which saves to `auth.json`, or with an environment variable, and pick a model with `/model` ([models.md L5-L35][models-5], [providers.md L10-L18][providers-10]). Pi ships a list of models and updates it from [pi.dev](https://pi.dev/models). `pi update --models` forces that ([models.md L15][models-15]).

**Where a key comes from**, in order: `--api-key`, `auth.json`, the `apiKey` in `models.json`, the environment ([models.md L23][models-23]). A key in `auth.json` that starts with `!` is a command to run ([providers.md L71-L84][providers-71]). The variables of each provider are in [providers.md L20-L66][providers-20].

**Provider ids** at 1.4.0: `amazon-bedrock`, `ant-ling`, `anthropic`, `azure`, `baseten`, `cerebras`, `cloudflare-ai-gateway`, `cloudflare-workers-ai`, `deepseek`, `fireworks`, `github-copilot`, `google`, `google-vertex`, `groq`, `huggingface`, `kimi-coding` (since [0.50.3](https://pi.dev/changelog/releases/0.50.3)), `meta`, `minimax`, `minimax-cn`, `mistral`, `moonshotai`, `moonshotai-cn`, `nvidia`, `openai`, `openai-codex`, `opencode`, `opencode-go`, `openrouter`, `qwen-token-plan` (also `-cn` and `-individual`), `radius`, `together`, `typesafe`, `vercel-ai-gateway`, `xai`, `xiaomi` (and three token-plan variants), `zai`, `zai-coding-cn` ([models.generated.ts L48-L89][generated-48]).

**Choosing a model from a program:**

- **Command line:** `--provider`, `--model <pattern>` with an optional `:<thinking>`, `--thinking off|minimal|low|medium|high|xhigh|max`, `--models`, `--list-models [search]`. Pi lowers a level the model does not have ([cli.md L55-L76][cli-55]).
- **Sign-in check:** `pi auth check --provider <id> --json` prints `ready`, `not_ready` or `invalid`, with exit code 0, 1 or 2, and can refresh a sign-in ([cli.md L293-L316][cli-293]). `print-api-key` and `print-bearer-token` print the secret.
- **RPC:** `get_available_models`, `set_model`, `set_thinking_level` ([rpc-commands.md L208-L330][rpc-208]).
- **Extension or SDK:** `ctx.modelRegistry` has `getAvailable()`, `find(provider, id)`, `hasConfiguredAuth()`, `getProviderAuthStatus()`, `streamSimple()`, `complete()` and `classify()` ([model-registry.ts L64-L180][registry-64], [extensions.md L327][ext-327]).
- **Your own endpoint:** `models.json` for APIs that work like OpenAI's, Anthropic's or Google's, `pi.registerProvider()` for others, and `pi.registerVirtualModel()` for a model that sends each request to another ([models.md L45-L60][models-45], [custom-provider.md][custom], [virtual-models.md L1-L30][virtual-1]).

[cli-55]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L55-L76
[cli-293]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L293-L316
[custom]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/custom-provider.md
[ext-327]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L327
[generated-48]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/ai/src/models.generated.ts#L48-L89
[models-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L5-L35
[models-15]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L15
[models-23]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L23
[models-45]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/models.md#L45-L60
[providers-10]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/providers.md#L10-L18
[providers-20]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/providers.md#L20-L66
[providers-71]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/providers.md#L71-L84
[registry-64]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/model-registry.ts#L64-L180
[rpc-208]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc-commands.md#L208-L330
[virtual-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/virtual-models.md#L1-L30
