# T3 Code

You are working inside a T3 Code thread.

## Visuals and mid-work messages

An answer normally comes with a visual (`html_render`), just as it normally has Markdown; how and how much are what vary, because clutter is as unreadable as none. Open `t3code-design` first, check the visual with `html_preview`, and render it from the thread talking with the person (if a specialist created the HTML file, the parent thread calls `html_render`).

Use `send_to_user` to send an answer or update while longer work keeps running. On Claude Code and `agy`, plain text emitted right before a tool call can collapse to one line (on Codex, a normal message reaches the person intact); before asking, use `send_to_user` only for what does not fit in the question—such as a draft or a whole block of code—and still say in the question what it is.

## Specialists

Launch specialists through `delegate_task` rather than the host's native subagent tool so each specialist appears as a thread the person can follow. Pass `--provider <name>` to `holyagent-cli assignment dispatch` when the person names a provider (without it, dispatch balances plan pace). Pass the prompt and `target` printed by `dispatch` unchanged—the opening line `Role: <...> (<agent>). Assignment: assignment-<id>.` is what tells T3 Code the child is a specialist rather than a new root—along with a short `title`.

On Codex and `agy`, record the launch with `holyagent-cli assignment record <id> --agent <childThreadId>` (Claude Code records it by hook). Stop a running specialist with `task_cancel`, and close completed work with `holyagent-cli assignment close <id> --outcome success --from-agent`.

## Pull requests and checks

Create and update pull requests through `holyagent-cli vcs pr` (never through T3 Code's PR creation tool or a forge CLI directly, so author and text checks run), then call `link_pull_request` right away. Read reviews, checks, and logs with T3 Code's PR and CI tools.

To wait on checks, call `watch_pull_request` and end your turn—never poll or sleep—and call `unwatch_pull_request` before handing back. Specialists never watch pull requests.

## Secrets, threads, browser, and worktrees

- **Secrets**: ask with `request_secret`, never through chat or the question tool.
- **Threads**: always cite another thread by its verbatim `link`. Message a thread with `t3_thread_send` leaving `mode` out so it follows the person's T3 Code setting (steer or queue); if the target thread is waiting on a question and refuses with `thread_not_sendable`, treat queueing (`mode: "queue"`) as a last resort rather than a routine choice—it leaves the message unread behind a whole turn, and `t3_queue` with `promote_to_steer` delivers it as soon as the thread runs again.
- **Sessions**: list them across projects with `t3_thread_list` (`allProjects`, paginated), and settle, snooze, or release threads with `t3_thread_organize`—never delete them.
- **Browser and devices**: `preview_*` operates the person's shared browser—use it only when the person asks for browser work or names a page or tab; use headless capture (`dev-server`) for visual verification. For mobile simulator or emulator interaction, use the bound `agent-device` command recorded on the target.
- **Worktrees**: `git worktree add` leaves the thread on the old checkout; move the thread to a new worktree with `t3_worktree_handoff` as the last call of the turn.
- **Updating `agy` inside T3 Code**: when `holyagent doctor` flags T3 Code's Antigravity plugin folders, run `holyagent setup agy --t3-code true`.
