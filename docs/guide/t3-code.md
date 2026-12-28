# HolyAgent in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) runs Claude Code, Codex, Antigravity (`agy`) and Pi in threads, and gives each one tools and instructions of its own. Some of those pull against HolyAgent's. This page says which rule wins, how each agent gets it, and what setup can change in T3 Code.

Pi has [a longer page](../pi/t3-code.md), because T3 Code is where HolyAgent runs on Pi.

## The rules

One text settles each point: `packages/runtime/src/instructions/t3-code.md`. Claude Code, Codex and `agy` get it with a few passages in their own words (`t3-code.ts` beside it). Pi came first and does some things differently.

| Rule                                                                                                                                                                                                                                         | Claude Code                                                | Codex                                                                                              | `agy`                                                      | Pi                                                                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **How the rules arrive**                                                                                                                                                                                                                     | The session-start hook adds them, in a T3 Code thread only | `holyagent-cli status` prints them in a T3 Code thread, and the root runs it when a session starts | The session-start hook adds them, in a T3 Code thread only | The extension turns tools off. The extension also adds the few that hold there to the root's text, in a T3 Code thread only |
| **Visuals.** An answer or a closing report normally comes with a visual in the thread (`html_preview`, then `html_render`), not a table, drawn as the `t3code-design` skill says. What is clear in a line or two, a draft or code stays text | yes                                                        | yes                                                                                                | yes                                                        |
| **A question you ask while it works** is answered then, in full, and the work goes on                                                                                                                                                        | `send_to_user`                                             | In a message before its next call                                                                  | `send_to_user`                                             |
| **Before a question,** you get to read in full what it depends on                                                                                                                                                                            | `send_to_user`, then `AskUserQuestion`                     | In the same message above the question, or sent before `request_user_input`                        | `send_to_user`, then `ask_question`                        | `send_to_user` is off                                                                                                       |
| **Secrets** go through T3 Code's private card (`request_secret`)                                                                                                                                                                             | yes                                                        | yes                                                                                                | yes                                                        | `request_secret` is off                                                                                                     |
| **Pull requests** are created and reworded with `holyagent-cli vcs pr`, then linked to the thread (`link_pull_request`). T3 Code's tools only read them. A merge still needs your word                                                       | yes                                                        | yes                                                                                                | yes                                                        | Created the same way. Linking and T3 Code's pull request tools are off                                                      |
| **Waiting on checks.** The root ends its turn with one watcher (`watch_pull_request`) and never polls. It stops the watcher before handing back                                                                                              | yes                                                        | yes                                                                                                | yes                                                        | `watch_pull_request` is off                                                                                                 |
| **Specialists** are T3 Code threads of their own (`delegate_task`), the short ones too, so you see each in the sidebar, read it, write to it and stop it ([how](#specialists-as-threads))                                                    | A hook notes which thread took which Assignment            | The root notes it itself                                                                           | The root notes it itself                                   | T3 Code's tools are off, so a specialist is [an agent inside Pi](../pi/t3-code.md#specialists-and-completion-notices)       |
| **Other threads** are named by their link, and a message to one uses T3 Code's default mode, which reaches a thread that is working                                                                                                          | yes                                                        | yes                                                                                                | yes                                                        |
| **Rendered checks** use a headless browser. The browser you share (`preview_*`) is used only when you ask for browser work or name a page or tab                                                                                             | yes                                                        | yes                                                                                                | yes                                                        | A visual specialist gets `preview_*` when its Assignment asks for a screen                                                  |
| **Worktrees.** `t3_worktree_handoff` moves the thread, last in its turn                                                                                                                                                                      | yes                                                        | yes                                                                                                | yes                                                        | The tool is off                                                                                                             |

**Why these outcomes**

- **`vcs pr` checks the identity and the wording** before anything is published. T3 Code's tools and `gh` do not. The link is what gives you the pull request card in the thread.
- **T3 Code wakes a thread when checks change**, so a second watcher only spends context.
- **A specialist you cannot see is one you cannot correct.** An agent started with the host's own tool runs out of your sight and only on the model provider of its thread.
- **You see the shared browser.** A check that drives it takes your tab away.

A `claude` or `agy` you type in T3 Code's own terminal is not a thread. It has none of these tools, so the hooks leave the rules out.

## Specialists as threads

When the root hands out a piece of work, `holyagent-cli assignment dispatch` prints the call that opens a thread for it, with the model and effort of the specialist. It also chooses the provider, [by what is left of your plans](#which-provider-a-specialist-uses), unless you name one. The first message also names the project that holds the record of the work, so a thread that starts in another folder still finds it and its report is saved there. When T3 Code gives the thread a work tree of its own, the brief sends it to work there.

T3 Code starts every thread the same way, so HolyAgent makes this one the specialist:

| Step                   | Claude Code                                                                                             | `agy`                                                                  | Codex                                                    |
| ---------------------- | ------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | -------------------------------------------------------- |
| **Its rules**          | A hook tells it that it is the specialist and not the root, and it reads the specialist's file          | The hook sends the specialist's rules, and none of the root's          | The first message sends it to its profile's instructions |
| **What it may not do** | Start other agents, stop to ask you, or edit files when its role only reads. A hook refuses these tools | Start other agents or stop to ask you. A hook refuses these tools      | Its instructions say it                                  |
| **Its report**         | Its last message is saved, and `assignment close --from-agent` takes it                                 | The same, and without HolyAgent there it is read from the conversation | The root copies it from the thread                       |

You can write to it while it works. It does what you ask and says so in its report. A thread the root opens for another request of yours, with no Assignment, works as a root.

In Claude Code the root's text stays in the thread's instructions, because T3 Code gives no way to start one thread with others. The hook sets it aside instead. `assignment show` has no token figures for these threads.

## Which provider a specialist uses

Any provider that is on in T3 Code can take a specialist: Claude, Codex, Antigravity, a GLM plan in Pi and the others. Each dispatch weighs what each plan has used against how much of its period has passed (`pace = % gone - % used`):

- **Small work** (a lookup, a check, a mechanical edit) goes to the plan with the most room for its pace, preferring plans with at least 20% left so work sent before a reset does not hit a limit.
- **Work that needs judgment** (code, debugging, reviews, visual work) goes to the provider that does that kind of work best among those with room, except that a plan more than 10 percentage points ahead of its pace gives way to one within pace (or the one least ahead when all are). A limit of hours that runs out early counts before a weekly one, for small work too, because it stops the work half done. The order is the one of [the routing on Pi](../pi/providers.md), after Claude, and a provider with no evidence comes last.
- **A provider with less than 20% left** on any active limit gets small work only, and with less than 5%, none until it resets, even if the reset is minutes away. When none has room, the specialist runs on the provider of the thread that starts it.

What you say comes first. Ask for a provider and the root dispatches with `--provider claude`, `codex`, `agy` or another name from the list, such as `pi/zai`. A provider that is off in T3 Code is never chosen, nor is `agy` or Codex before HolyAgent is [set up there](#set-it-up).

The dispatch prints the choice, its reason, and a line for each provider with what is left, its worst pace and when each limit resets:

```yaml
provider: agy
why: small work goes to the plan with the most room for its pace
providers[2]{name,left,pace,takes,limits}:
  agy,59%,8% spare,any work,"Session 59% left (94% gone), resets 2026-12-27T23:35Z; Weekly 64% left (44% gone), resets 2026-12-31T21:27Z"
  claude,63%,17% ahead,any work,"Session 70% left (25% gone), resets 2026-12-28T03:00Z; Weekly 63% left (20% gone), resets 2027-01-02T14:00Z"
```

The figures are the ones T3 Code shows you, read from `caches` in its folder (`~/.t3`, or `T3CODE_HOME`). HolyAgent reads only the limits there, never the account. The period length comes from T3 Code's `windowDurationMins` when present, or else from the limit's kind or label (5 hours for session, 7 days for weekly). When a limit's period or reset is unknown, its pace prints as `unknown` and comparisons assume half the period has passed. Whether a provider is on comes from T3 Code's settings, and the plans Pi can use from Pi itself. A provider you turned off for one project only is still listed, because a thread is not told which project it is in.

A reading that is missing or over an hour old counts as `unknown`. A plan with known room comes before it, except that work that needs judgment stays on the provider of the thread when that one does it best.

Claude Code, `agy` and Codex have HolyAgent's own integration. A specialist on another provider is sent to its rules by its first message, and no hook refuses a tool there. The root copies its report from the thread.

## Set it up

HolyAgent does not install T3 Code or turn a provider on. Do that in T3 Code first.

- **Claude Code:** [install the plugin](../install/claude-code.md) as you would without T3 Code. Threads load the plugins of your own Claude Code settings.
- **Codex:** [set up a profile](../install/codex-native.md). If it is not `~/.codex`, give T3 Code's Codex provider that folder as its **CODEX_HOME path**.
- **`agy`:** T3 Code keeps a folder for each Antigravity account, so the plugin in `~/.gemini` does not reach a thread. Run `holyagent setup agy --t3-code true` after you add the account ([the guide](../install/antigravity.md)).
- **Pi:** follow [T3 Code with Pi](../install/t3-pi.md).

Then start a new thread.

### Check a thread

Ask these in a new thread, one at a time:

| Ask                                                          | You should see                                                                  |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------- |
| "In one line, what does this repository do?"                 | Plain text, with no visual                                                      |
| "Compare Bun, Node and Deno for this project"                | A visual inside the thread                                                      |
| "Draft a release note, show it to me, then ask if I like it" | The whole draft, then a question card                                           |
| "Which tool do you link a pull request with here?"           | `link_pull_request`. In a plain terminal the same question gets no T3 Code tool |

## T3 Code's own settings

HolyAgent can change some of T3 Code's settings, and only the ones you name. They apply to every agent you run there.

```sh
holyagent setup t3-code                                 # list them; writes nothing
holyagent setup t3-code --settings worktrees,branches   # write these
holyagent setup t3-code --undo                          # take them back
```

| Name         | What changes                                                                                                                                 |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `worktrees`  | New threads start in a Git worktree of their own                                                                                             |
| `devices`    | Agents may use iOS simulators and Android emulators, where Xcode or an Android SDK is                                                        |
| `background` | Work goes on while the computer is locked or saving power                                                                                    |
| `writing`    | T3 Code writes commits and pull requests as Conventional Commits, in your voice                                                              |
| `threads`    | Threads stopped by a usage limit wait and resume, branches pull by themselves, and agent credits are removed on merge                        |
| `branches`   | Branch names follow the repository's own convention                                                                                          |
| `cleanup`    | **Deletes** a thread's worktree when its pull request merges or two weeks after it settled, logs after 30 days and browser captures after 14 |

A value you set in T3 Code stays. `--undo` removes only what setup wrote and nobody changed. `holyagent doctor` says when a setting you chose is gone from the file. The setup of Claude Code, Codex and `agy` ends with one line that points here, until you choose one.

`cleanup` is the only one that deletes anything. T3 Code keeps a worktree with uncommitted changes.

On Pi, `holyagent setup pi` writes all of these by itself, `cleanup` included, and asks only about `worktrees` and `devices` ([what it writes](../pi/t3-code.md)).

## What was checked

On 2026-12-24, with T3 Code 0.1.18-nightly.20261224.6733 on Linux:

| Agent       | Checked                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | In real threads: a comparison came as an inline visual and a one-line answer as text, a draft was shown in full before its question, and a specialist ran in the foreground and its Assignment was closed. In a plain terminal the root named no T3 Code tool. For pull requests the root named the right steps, and none was created, linked or watched |
| Codex       | **Not verified.** Codex was not installed. The text and the tool names were checked against the source of Codex 0.180.0 and T3 Code                                                                                                                                                                                                                      |
| `agy`       | In real threads on Linux, on Gemini Neon: a visual came inline, a message was shown in full before its question, the pull request was named the right way, and an Assignment ran to its close; a terminal got none of the rules. A thread that opened with a simple question got the root's rules too. No pull request was created, linked or watched    |
| Pi          | Unchanged, and not run again                                                                                                                                                                                                                                                                                                                             |

On 2026-12-27 the rules on visuals, questions during the work and other threads were checked in Claude Code and followed. A comparison in a real thread came as a visual; the rest ran with a stand-in for T3 Code's tools. They have **not** been checked in Codex or `agy`.

On 2026-12-28 Codex and Pi began to get the rules in a T3 Code thread only. That was seen in the tests and, for Codex, in the source of T3 Code 0.1.19-nightly.20261228.6939, which sets `T3CODE_THREAD_ID` in its shells. **Not verified:** a real thread of either.

Also on 2026-12-27, one small Assignment ran as a T3 Code thread on Claude Code (Sonnet 5.6) and one on `agy` (Gemini Helium), both started from a Claude Code thread with a build of this version. A hook recorded each, each worked as its reader and ended with its report, and `assignment close --from-agent` accepted both. The refusal of a tool was seen only in the tests, and `agy` also had the root's rules from the version installed there. Codex was not run.

What a thread holds before it reads anything of the project, on that machine:

| Thread      | At its first call | Of it, HolyAgent's                                                                                                                                                    |
| ----------- | ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Claude Code | 57,000 tokens     | The root's text, about 14,000, which stays in the thread. The status and the T3 Code rules are left out. The specialist's file, 19 to 32 KB, comes with the next call |
| `agy`       | 44,000 tokens     | The specialist's rules, 21 KB, and in that run also 60 KB of the root's, which this version leaves out                                                                |

The rest is the agent's own prompt, its tools and the list of your skills and connected servers.

`packages/runtime/tests/t3-code.test.ts` holds the tools that version has, and fails when a text names another.
