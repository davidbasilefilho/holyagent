# Approval and permissions on Pi

This page explains what can stop a tool call on Pi: what HolyAgent checks, what Pi leaves open, and what an extension could do if you wanted to build a gate of your own.

The short answer is that almost nothing stops a call. Pi runs with your account's permissions, and HolyAgent adds only the few checks below.

## Decision for 0.3.0

HolyAgent has no auto-mode on Pi, and full access is the default ([auto-mode.md](auto-mode.md)). These are the checks it does make before a tool runs:

| Check                 | What happens                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Destructive Git       | You are asked to confirm. Without a UI to ask in, the call is blocked.                                                                      |
| Codex auto-review     | Off by default. When you turn it on, a Codex model judges risky calls and can block them ([providers.md](providers.md#codex-openai-codex)). |
| Launching an agent    | Only HolyAgent's own specialists can be launched. Any other agent is refused, from a direct call or from a workflow script.                 |
| The root's tools      | The root is refused the tools that belong to specialists, such as desktop control. It is told to delegate instead.                          |
| Desktop and web tools | A specialist without the matching capability is refused.                                                                                    |
| T3 Code's tools       | A tool that HolyAgent deactivated is refused if something calls it anyway ([t3-code.md](t3-code.md#t3s-tools-kept-and-deactivated)).        |

Setting `pi.enable` to `false` in your user config lifts them. A project's config cannot.

Two consequences are worth knowing.

**Specialists have no approval or trust of their own.** The package `@tintinweb/pi-subagents` runs each one inside the root's Pi process, not as a separate `pi` command. So a specialist takes no `--approve` flag, shows no trust prompt, and shares the root's environment and project trust. It sees exactly the project resources the root loaded. What it may do is set by the `tools:` list in its agent file and by its instructions ([extensions.md](extensions.md#specialists-as-package-agents)).

**T3 Code must be in Full access mode.** T3 applies its Supervised and Auto-accept edits modes through Pi's blocking tool hook. The thread's mode covers the whole process, so every specialist's call would prompt too, and one in the background could stall. HolyAgent warns you in those modes ([t3-code.md](t3-code.md#full-access-is-required)).

The rule that only the root commits, opens pull requests and writes `.holyagent/` is instruction text. No path guard enforces it ([claude-parity.md](claude-parity.md#rules-that-apply-everywhere)).

### Trust and where you install

Project trust decides whether Pi loads a project's own resources. It is separate from approval.

HolyAgent's docs suggest the user-level `pi install` first, because only project resources wait for trust ([security.md L35-L55][security-35], from which this is inferred). A project-local `pi install -l` loads only once you trust the project.

Print, JSON and RPC modes cannot show the trust prompt. Without an override, `ask` skips the project's resources for the root, and so for every specialist ([configuration.md](configuration.md#project-trust), [installation.md](installation.md#global-and-project-local-installs)).

## Pi deliberately has no native approval mechanism

The rest of this page is about Pi itself, read at 1.4.0 (commit `4a080252f06caf63a525d7873c5d94d3c23887e0`). A line marked "Inference" is our conclusion, not something Pi states.

Pi says this plainly in several places:

- "Pi can read, change, and execute files with the permissions of the account that started it, and it does not ask for approval before every tool call" ([security.md L3][security-3]). The [quickstart][quickstart-68] and [usage][usage-27] pages repeat it.
- "Pi does not include a built-in permission system for restricting filesystem, process, network, or credential access" ([README L88-L90][readme-88]).
- "The Pi coding agent intentionally does not have a sandbox", so the lack of one is out of scope for security reports ([SECURITY.md L50][security-policy-50], [security.md L99][security-99]).
- "No permission popups. Run in a container, or build your own confirmation flow with extensions." This is from the [0.73.1 README][readme-0731]; the 1.4.0 README no longer has that section.

For safety Pi recommends isolation: Docker, Docker Sandboxes, OpenShell or the Gondolin micro-VM extension ([containerization.md L7-L14][container-7]).

**Project trust looks like approval but is not.** It decides which project resources load (settings, `.pi/extensions`, MCP config, skills), and it "does not limit what tool calls can access or affect" ([security.md L27-L33][security-27]). Its `project_trust` event can answer `yes`, `no` or `undecided`, and `undecided` falls through to Pi's own prompt ([types.ts L700-L710][types-700], [project-trust.ts L1-L60][project-trust]). Tool calls have no such `undecided` answer.

## Decision matrix of what a Pi extension can answer for a tool call

If you want to write a gate, this is what Pi lets an extension do:

| Wanted outcome             | Pi mechanism                                                    | Notes                                                           |
| -------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------- |
| Allow                      | return `undefined` (or no `block`) from `tool_call`             | the default when no handler blocks                              |
| Deny                       | `{ block: true, reason }`                                       | the extension writes the `reason`                               |
| Allow with changes         | mutate `event.input`                                            | later handlers see the change                                   |
| Ask a human                | `ctx.ui.confirm/select` inside the handler, then allow or block | TUI and RPC only; timeout/dismiss yields `false` or `undefined` |
| "Undecided, let Pi decide" | **not available**                                               | Pi has no approval of its own to fall back to                   |
| Headless (print/JSON)      | no UI                                                           | the official example gate blocks                                |

## What extensions can intercept

### `tool_call`: inspect, mutate, block

Pi fires `tool_call` for every tool call, after the model produces it and before the tool runs. The event carries `toolName`, `toolCallId`, `input` and an optional `parentToolCallId` ([types.ts L1193-L1265][types-1193]). The built-in tools are `read`, `bash`, `powershell`, `edit`, `write`, `grep`, `find` and `ls` ([cli.md L140-L149][cli-140]).

- **What it returns.** Only `{ block?: boolean; reason?: string; terminate?: boolean }`. To change the arguments, edit `event.input` in place ([types.ts L1454-L1463][types-1454], [extensions.md L218][ext-218]). Later handlers see the edit ([extensions.md L208][ext-208]).
- **Order.** Handlers run in order, and the first `block: true` ends the dispatch ([runner.ts L1249-L1268][runner-1249]).
- **Stopping the agent.** `terminate: true` works only when every finished tool result in the batch sets it ([types.ts L1454-L1463][types-1454]).
- **Errors block.** "A `tool_call` handler failure blocks the tool as a fail-safe" ([extensions.md L375][ext-375]). An `Error` is rethrown unchanged, and anything else is wrapped as "Extension failed, blocking execution: ..." ([agent-session.ts L658-L681][session-658]). Pi asks gate authors to "fail closed when their safety decision cannot be made" ([extensions.md L214][ext-214]).
- **What it covers.** Extension tools, MCP tools, and calls made from codemode scripts or `ctx.executeTool()`. Nested calls carry `parentToolCallId` ([mcp.md L252][mcp-252], [extensions.md L261][ext-261]).
- **What it misses.** Your own `!cmd` and `!!cmd` use a separate `user_bash` event ([extensions.md L240][ext-240]). Code inside an extension, such as `pi.exec()`, is trusted and does not pass through (Inference: no document says it does). Whatever an allowed `bash` command starts is out of Pi's sight.
- **Parallel calls.** Calls from one message can run at the same time, so a gate must cope with that ([extensions.md L236-L238][ext-236]). Pi 1.4.0 fixed concurrent `select`, `confirm` and `input` dialogs replacing each other ([CHANGELOG.md L38][changelog-38]).

### UI confirmation dialogs

`ctx.ui.confirm(title, message, opts)` returns a boolean. `ctx.ui.select(title, options, opts)` and `ctx.ui.input()` return `string | undefined`. `opts` takes an `AbortSignal` and a `timeout` in ms ([types.ts L114-L119, L149-L160][types-114]).

`ctx.hasUI` is true in the TUI and RPC, and false in JSON and print mode ([types.ts L323-L331][types-323], [extensions.md L363-L366][ext-363]).

In RPC mode a dialog becomes an `extension_ui_request` record on stdout. It blocks until the client answers with an `extension_ui_response` that has the same `id`. A timeout resolves on the agent's side, and dismissing gives `false` for confirm and `undefined` for select and input ([rpc-extension-ui.md L5-L10, L48-L63, L186-L191][rpc-ui-5]). So a program that drives Pi over RPC can answer by itself or pass the question to a person.

Pi ships examples to start from:

- The [permission gate][permission-gate] looks for `rm -rf`, `sudo` and `chmod/chown 777` in `bash` input and asks with `ctx.ui.select`. Without a UI it blocks with "Dangerous command blocked (no UI for confirmation)".
- The [path guard][protected-paths] blocks `write` and `edit` on `.env`, `.git/` and `node_modules/`.
- The docs show a gate that reads MCP-style tool annotations to decide when to ask ([extensions.md L279-L291][ext-279]).

### Other levers that are not approval

- **Take tools away.** Use the `--tools` allowlist, `--exclude-tools`, `--no-tools`, `defaultTools` or `pi.setActiveTools()` ([cli.md L119-L125][cli-119], [settings.md L42][settings-42]). For example, `pi --tools read,grep,find,ls --print "Review this project"` ([cli.md L114][cli-114]) is in effect a read-only session, since none of those tools writes (Inference: Pi's docs do not call it that).
- **Replace or sandbox a tool.** The sandbox example overrides `bash` with OS-level sandboxing, and notes that it could be done "via `tool_call` input mutation without replacing the tool" ([sandbox/index.ts L1-L12][sandbox-1]). The `bash` tool factory also takes a `spawnHook` ([environment-variables.md L51-L61][env-51]).
- **Isolate the whole process**, as Pi's [containerization.md][container] describes.

[changelog-38]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/CHANGELOG.md#L38
[cli-114]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L114
[cli-119]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L119-L125
[cli-140]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/cli.md#L140-L149
[container]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/containerization.md
[container-7]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/containerization.md#L7-L14
[env-51]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/environment-variables.md#L51-L61
[ext-208]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L208
[ext-214]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L214
[ext-218]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L218
[ext-236]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L236-L238
[ext-240]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L240
[ext-261]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L261
[ext-279]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L279-L291
[ext-363]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L363-L366
[ext-375]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/extensions.md#L375
[mcp-252]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/mcp.md#L252
[permission-gate]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/permission-gate.ts#L13-L33
[project-trust]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/project-trust.ts#L1-L60
[protected-paths]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/protected-paths.ts
[quickstart-68]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/quickstart.md#L68
[readme-0731]: https://github.com/earendil-works/pi/blob/781152fc24841dc54b22284514604048ebe5e2c9/packages/coding-agent/README.md#L474
[readme-88]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/README.md#L88-L90
[rpc-ui-5]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/rpc-extension-ui.md#L5-L10
[runner-1249]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/runner.ts#L1249-L1268
[sandbox-1]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/examples/extensions/sandbox/index.ts#L1-L12
[security-3]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L3
[security-27]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L27-L33
[security-35]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L35-L55
[security-99]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/security.md#L99
[security-policy-50]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/SECURITY.md#L50
[session-658]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/agent-session.ts#L658-L681
[settings-42]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/settings.md#L42
[types-114]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L114-L160
[types-323]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L323-L331
[types-700]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L700-L710
[types-1193]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1193-L1265
[types-1454]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/src/core/extensions/types.ts#L1454-L1463
[usage-27]: https://github.com/earendil-works/pi/blob/4a080252f06caf63a525d7873c5d94d3c23887e0/packages/coding-agent/docs/usage.md#L27
