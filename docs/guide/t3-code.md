# HolyAgent in T3 Code

[T3 Code](https://github.com/pingdotgg/t3code) runs Claude Code, Codex, Antigravity (`agy`) and Pi in threads, and gives each one tools and instructions of its own. Some of those pull against HolyAgent's. This page says which rule wins, how each agent gets it, and what setup can change in T3 Code.

Pi has [a longer page](../pi/t3-code.md), because T3 Code is where HolyAgent runs on Pi.

## The rules

One text settles each point: `packages/runtime/src/instructions/t3-code.md`. Claude Code, Codex and `agy` get it with a few passages in their own words (`t3-code.ts` beside it). Pi came first and does some things differently.

| Rule                                                                                                                                                                                                                                                                          | Claude Code                                                                                                                                                                      | Codex                                                                       | `agy`                                                                                         | Pi                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| **How the rules arrive**                                                                                                                                                                                                                                                      | The session-start hook adds them, in a T3 Code thread only                                                                                                                       | The root's text always has them, and opens with "only in a T3 Code thread"  | The session-start hook adds them, in a T3 Code thread only                                    | The extension turns tools off. There is no text of rules                   |
| **Visuals.** An answer or a closing report that compares, follows a change, gives several numbers or statuses, or explains a structure comes with a picture in the thread (`html_preview`, then `html_render`), not a table. A fact, a short list, a draft or code stays text | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           |
| **A question you ask while it works** is answered then, in full, and the work goes on                                                                                                                                                                                         | `send_to_user`                                                                                                                                                                   | In a message before its next call                                           | `send_to_user`                                                                                |
| **Before a question,** you get to read in full what it depends on                                                                                                                                                                                                             | `send_to_user`, then `AskUserQuestion`                                                                                                                                           | In the same message above the question, or sent before `request_user_input` | `send_to_user`, then `ask_question`                                                           | `send_to_user` is off                                                      |
| **Secrets** go through T3 Code's private card (`request_secret`)                                                                                                                                                                                                              | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           | `request_secret` is off                                                    |
| **Pull requests** are created and reworded with `holyagent-cli vcs pr`, then linked to the thread (`link_pull_request`). T3 Code's tools only read them. A merge still needs your word                                                                                        | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           | Created the same way. Linking and T3 Code's pull request tools are off     |
| **Waiting on checks.** The root ends its turn with one watcher (`watch_pull_request`) and never polls. It stops the watcher before handing back                                                                                                                               | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           | `watch_pull_request` is off                                                |
| **Specialists** start with the agent's own tool, so they keep their role and their Assignment record. `delegate_task` is for when you ask, or for another provider's model                                                                                                    | `Agent`, in the foreground, several in one message. `delegate_task` also carries a second request that has to run beside the first, because T3 Code allows no background `Agent` | `spawn_agent`, then `wait_agent`                                            | `invoke_subagent`, several in one message. It always runs in the background, so the turn ends |
| **Other threads** are named by their link, and a message to one uses T3 Code's default mode, which reaches a thread that is working                                                                                                                                           | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           |
| **Rendered checks** use a headless browser. The browser you share (`preview_*`) is used only when you ask for browser work or name a page or tab                                                                                                                              | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           | A visual specialist gets `preview_*` when its Assignment asks for a screen |
| **Worktrees.** `t3_worktree_handoff` moves the thread, last in its turn                                                                                                                                                                                                       | yes                                                                                                                                                                              | yes                                                                         | yes                                                                                           | The tool is off                                                            |

**Why these outcomes**

- **`vcs pr` checks the identity and the wording** before anything is published. T3 Code's tools and `gh` do not. The link is what gives you the pull request card in the thread.
- **T3 Code wakes a thread when checks change**, so a second watcher only spends context.
- **A `delegate_task` child is a new thread of its own.** It has neither the specialist's instructions and tool limits nor its record. That holds for each of these agents, as it does [on Pi](../pi/t3-code.md#specialists-and-completion-notices).
- **You see the shared browser.** A check that drives it takes your tab away.

A `claude` or `agy` you type in T3 Code's own terminal is not a thread. It has none of these tools, so the hooks leave the rules out.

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

On 2026-12-27 the rules on visuals, questions during the work and other threads were checked in Claude Code only, with a stand-in for T3 Code's tools and T3 Code's own instructions. Four requests ran twice with the earlier text and twice with a near-final version of this one. A review of several files had a picture in both runs with the new text and in neither with the earlier one. The three comparisons had one either way, with fewer words in it now. The pictures of the new text fitted 736 and 360 pixels wide, with no text under 14 pixels. With the final text, six more requests out of six had a picture, a one-fact question stayed text, and a question asked during a run was answered 9 seconds later. In a real thread, the earlier text had left a comparison as a table. The new text has **not** run in a real thread, nor in Codex or `agy`. No run needed `delegate_task`.

`packages/runtime/tests/t3-code.test.ts` holds the tools that version has, and fails when a text names another.
