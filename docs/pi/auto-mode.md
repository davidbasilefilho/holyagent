# Auto-mode on Pi

There is none. A Pi session runs with full access: the agent reads, writes and runs commands with the permissions of the account that started Pi, and it does not stop to ask you before each step. That is how Pi works by default, and HolyAgent keeps it.

If you want a barrier around the agent, run Pi inside a container or a small virtual machine. That is also what Pi's own docs recommend ([approval.md](approval.md#pi-deliberately-has-no-native-approval-mechanism)).

## What you should expect

- **Specialists have the same access.** HolyAgent's main agent (the root) hands parts of the work to specialists. They run inside the same Pi process, so they see the project resources the root loaded and show no trust prompt of their own ([approval.md](approval.md#decision-for-030)).
- **Workflow scripts do not ask either** ([claude-parity.md](claude-parity.md#workflows)).
- **Desktop control does not ask at each step** ([t3-code.md](t3-code.md#computer-use-through-cua-driver)).
- **T3 Code has to be in Full access mode.** In its Supervised and Auto-accept edits modes every extension tool call prompts, and a specialist in the background could stall. HolyAgent warns you when the mode is wrong ([t3-code.md](t3-code.md#full-access-is-required)).
- **Commits, branches and task records stay with the root.** Specialists are told to leave Git, pull requests and `.holyagent/` alone. This is an instruction, not a lock ([claude-parity.md](claude-parity.md#rules-that-apply-everywhere)).

## The exceptions

**Destructive Git asks first.** Before a `bash` or `powershell` call that would throw work away, such as `git reset --hard` or a forced push, Pi shows a confirmation with the reason. The command runs only when you confirm. In print and JSON mode nobody can answer, so it does not run. The [hooks page](../guide/hooks.md#destructive-git) lists the commands that ask.

**Codex can review risky calls, if you turn it on.** With `pi.features.autoReview` set to `true` in your user config, a Codex model checks risky tool calls before they run. It is off by default and does nothing while another provider's model is active ([providers.md](providers.md#codex-openai-codex)).

A few other calls are refused outright, with no question asked. They keep each agent to the tools it was given, and [approval.md](approval.md#decision-for-030) lists them.
