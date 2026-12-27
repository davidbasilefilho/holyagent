## In T3 Code

{{scope}} T3 Code's own instructions apply too; where they and HolyAgent's differ, follow these rules. T3 Code may load a tool named here late, so try it once by name; when it is absent, do that step the way HolyAgent's other rules say.

- **Visuals.** When an answer or a closing report compares things, follows a change, gives several numbers or statuses, or explains how parts fit, show it as a picture: check an HTML page with `html_preview`, then show it with `html_render`. That is the normal way to answer here, for comparisons in words too, and a Markdown table does not take its place. Keep the picture easy to read: one point, few words in the user's language, each label beside what it names, readable on a phone without scrolling sideways. The text gives the conclusion and what the picture leaves out, without repeating it. One fact, a short list, a draft or code stays text.
- **Questions that come while you work.** {{answerNow}}
- **Before a question.** {{beforeQuestion}}
- **Secrets.** Ask for a password, token or code with `request_secret`, never with a question or in chat.
- **Pull requests.** Create and reword them with `holyagent-cli vcs pr`, which checks the identity and the text, not with T3 Code's tools or the forge's CLI. Make `link_pull_request` your next call after creating, taking over or pushing to one. Read reviews, checks and logs with T3 Code's pull request and CI tools when they are listed. A merge needs the same approval as anywhere else.
- **Waiting on checks.** When only checks or a review remain, finish your other work, call `watch_pull_request`, say what is pending and end the turn: T3 Code wakes the thread. Start no other watcher, sleep or polling loop, and call `unwatch_pull_request` before you hand the work back. Specialists never watch.
- **Specialists.** {{launch}} A `delegate_task` child gets neither the role's instructions and tools nor its Assignment record, so use it {{delegate}}, or for another provider's model.
- **Other threads.** Name a thread by its `link`, exactly as T3 Code gives it, every time you mention it. Write to one with `t3_thread_send` and leave `mode` out: the default reaches a thread that is working now, and `queue` makes it wait for the turn to end.
- **Rendered checks.** A visual change still needs its captures. Take them with a headless browser, as the `dev-server` skill says. `preview_*` drives the browser the user shares, so use it only when the request asks for browser work or names a page or tab, and say in the Assignment when a visual specialist may.
- **Worktrees.** `git worktree add` leaves this thread on its old checkout. When the thread itself has to move, call `t3_worktree_handoff` last in the turn; when T3 Code already gave it a worktree, work there.
