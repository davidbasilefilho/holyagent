# Frame descriptions

Descriptions of the 63 still frames captured from the seven videos in `transcripts.md`, written from the
captures. The images themselves are not published here because they are frames of someone else's videos;
they are kept on the capturing machine. Each entry gives the timestamp, what is on screen, and the facts
worth keeping. Every frame has the presenter's webcam in the top-right corner and YouTube auto-captions
along the bottom, which are not repeated below.

---

## 1. How To Give Claude Unlimited Usage (https://youtu.be/NBCM_ZoWZo8)

- **06:40 — Skate 3 Bench game, pause screen.** A browser tab at a local address on his "leftbook" machine
  runs the Claude-built game. Left: a retro VHS-style pause menu (resume, stance goofy, VHS filter on,
  stick view, mouse sensitivity, volume, music, show goal, reset goals) and a "Goals" checklist split into
  tapes (tape 1 9/12, tape 2 5/12, tape 3 locked) with park challenges such as lipslides, nosegrinds, manuals
  and lines through obstacles. Right: a "Flick It" chart drawing the right-stick motion for each flip trick
  (ollie, nollie, kickflip, heelflip, shove-its, varials, hardflip, inward heel, 360 flips, laser flip,
  BS/FS flips) and a "Grind & Manual" chart with key bindings. Shows how complete the generated game is.
- **14:38 — The `/goal` prompt.** A T3 Code thread "Skate Physics and Right-Stick Tricks" in the
  skate3-bench project. The prompt asks for a web game replicating EA Skate 3's physics and controls:
  controller input (simulated if needed), a small park, right-stick trick mechanics as the top priority,
  a lo-fi/VHS low follow camera, all core flip tricks (no grabs or double flips yet), screenshots that
  honestly compare to the original's graphics, Blender for models, gameplay first, trick-name readouts,
  self-made animations, and "continue until it feels like the original and is fun". Model: Opus 5.5, high.
- **16:15 — Screenshot comparison grid.** Three columns of frames: labelled reference shots from real
  Skate 1 (e.g. shade wall, sun, manual, bowl) next to matching moments from two builds of his game (an
  older commit and "now"). This is the visual hill-climbing signal the agent judged against.
- **25:17 — Compute wait before/after Blacksmith.** A T3 Code thread "Claude Project Costs and Usage"
  rendering a chart "Queue pressure relative to generation" (minutes of host/lock wait per hour of model
  responses, Sep 27–Oct 18) that spikes to ~40–45 in early October and drops near zero after Oct 9.
  Below, a "Compare two 72-hour windows" panel: before Blacksmith vs after runner migration, with a table
  (model responses 97.9 h vs 68.7 h; host/lock wait 28.0 h vs 2.8 h; awaiting compute 240.7 h vs 153.5 h;
  mixed queue/run 12.3 h vs 1.2 h). The sidebar shows his parallel threads across t3code, ts-rust,
  skate3-bench, lust-lang and fleet.
- **28:32 — Inside a boat sandbox.** A terminal titled `boat ssh <box id>` listing the sandbox's
  preinstalled tooling by category: agent CLIs (OpenClaw, Cursor agent, Prime Intellect agent, Kimi,
  Mistral Vibe), a host/expose command and the boat CLI; languages (git/gh, Node/Bun/Deno, Python/uv,
  Go, Rust, C/C++, Java, Kotlin/Scala, Ruby, PHP, .NET, Erlang/Elixir, R); desktop/media (Chrome, ffmpeg,
  ImageMagick, xdotool, adb/scrcpy with an Android container); system (rg, jq, curl, docker, sqlite3).
- **30:22 — Boat before/after table.** In the lust-lang thread "Rust-like Language With Faster Builds",
  the agent reports that boat roughly tripled landed changes per day. Table columns "before boat",
  "with boat", "now": land gate ran on one shared machine with 4 slots vs 3–5 fresh 16-vCPU boat boxes
  in parallel; gate time 40–70 min under load vs a median of 353 s (p90 567 s), later 17–28 min because
  the gate grew; landings per day 66–73 vs 212–220, later 58–64; per package per day 1.7–2.6 vs 2.4–3.5,
  later 7.4–8.0. A banner shows the active goal ("get within 1.2x the perf of ts-rust while compiling 100x
  faster").
- **35:37 — Lust results in a PR.** An open GitHub PR "feat(ci): build linux-x64 release tsc with lust"
  with a "Numbers" section: real CI jobs on 16-vCPU Ubuntu runners over a 12-merge replay; median job
  12.0 s vs Cargo's 1,033 s (86x) for all 18 shipped jobs, worst job 25 s (41x); runtime of the Lust-built
  tsc vs the Cargo PGO build 1.180x on the PGO training set and 1.137x on a TypeORM check; then "Known
  limits" (linux-x64 only; the fast path needs a warm cache, first run ~20 min).

## 2. These 3 skills changed my life (https://youtu.be/5Bmp9cz1JN8)

- **03:07 — Fleet repo skills layout.** VS Code on the `fleet` repo: a `skills` folder split into
  `claude-only`, `command-center` and `universal`, the last holding babysit-pr, file-pr, file-upload,
  full-send, full-stop, get-logo, html-communication, leaving-pr-comments, mattpocock-code-review and
  more. The open `sol-loop/SKILL.md` frontmatter has a trigger-style description (use when the user says
  "sol loop") plus custom metadata: harnesses (claude, codex, antigravity, muse), platforms (darwin,
  linux), scope fleet, origin local, and a "requires" note (T3 Code delegation or native sub-agent tools
  with a Sol model available).
- **05:45 — sol-loop rewritten intro and budget.** His new intro (a workflow to make changes more correct
  before or after filing a PR by having GPT-6.1 Sol review in a loop; minimal changes; watch scope creep;
  push back) and the Budget list: 3 rounds by default with later rounds limited to changed code and open
  findings; up to 5 only for security, permissions, auth, data loss or state/concurrency, or on request;
  stop early on nit-only rounds; one reviewer only and Sol may not spawn sub-agents; keep a findings ledger.
- **10:32 — Orchestrator v2 review sub-agent.** A T3 Code thread "Review: OTLP host identity + fleet
  collector (GPT-6.1 Sol)", marked as a sub-agent of "SQLite Blocking Across the Fleet" and "sent by
  another agent": it is told to act as the read-only review sub-agent and follow a brief file. The right
  panel shows lineage back to the parent thread and the linked PR.
- **15:48 — full-send intro and grants.** `full-send/SKILL.md` requires an authenticated GitHub CLI.
  Intro: if triggered, the user isn't watching; finish end to end; you own it until a merged PR; don't
  assume autonomy unless clearly requested. Then an explicit grant: merge once the merge gate passes, and
  force-push the PR's own branch with `--force-with-lease` after a rebase.
- **17:25 — full-send Proof section.** Proof means evidence observed in the session (command output,
  reproduction, screenshot), using the most direct proof: reproduce, fix, re-run the same reproduction;
  run the repo's CI checks (typecheck, lint, tests); add one focused failing-without-fix test when tests
  exist; for UI/runtime run the app and look, attaching screenshots via the file-upload skill. If no proof
  is possible, confidence is not full — ask him.
- **18:35 — full-send "Asking Theo" section.** Plain messages go unseen, so use the harness's question
  tool (AskUserQuestion in Claude Code, the request-user-input tools in Codex, the Antigravity
  equivalent), with the PR link, the blocker and recommended options first. Ask only when the change can't
  be proven, the merge gate can't pass, the next step exceeds the grant (deleting data, production,
  outside the repo, closing a PR, force-pushing another branch), the goal is ambiguous, or another PR
  makes this one obsolete.
- **21:40 — full-stop skill.** Frontmatter describes taking work to a verified, reviewed PR he can merge
  and stopping without merging; triggered only by an explicit "full stop" (not by "stop working"). Same
  harness/platform metadata; requires GitHub CLI and T3 Code or native sub-agents. Intro: he isn't
  watching; own the work until the PR is ready; keep fixing, verifying and reviewing; never merge.
- **23:00 — takeover skill.** Take responsibility for finishing the original goal while preserving
  contributors' credit; don't defend an implementation just because another agent built it; read the
  source PR/branch/thread including review findings and later corrections; resolve the handoff against
  the actual code and head; for a replacement PR import the original commits onto a new branch and add
  fixes separately; don't overwrite unrelated work; preserve git authorship and co-author trailers and
  credit and link the original PR.

## 3. Getting the most out of Opus 5.5 (https://youtu.be/ejjBbaq9RmY)

- **02:45 — The guide's opening.** The claude.dev article "Getting the most out of Opus 5.5 in Claude and
  Claude Code" by Addy Osmani, published 2026-09-22, 9-minute read. A left-hand tree lists the sections:
  try this first; how to ask; steering a long run in Claude Code; checking the result; in Claude apps;
  when a message is flagged; speed; checklist. Visible: the intro and the "three things to try first".
- **05:52 — The Leftbook handoff prompt.** A T3 Code thread "Plan Ping.gg Codebase Overhaul" showing his
  prompt: start an agent run on the machine "Leftbook" using connection details in the fleet repo; make
  sure the repo is cloned, env vars present, and Opus 5.5 runs through Claude Code inside T3 Code; do the
  whole implementation there in one pass with sub-agents and computer use; don't spam his own machine
  with computer-use/browser control; ask questions if anything doesn't work.
- **13:12 — SkateBench results table.** A terminal table of ~40 model configurations, each 390/390 tests,
  with % right, average cost, average tokens, tokens/s, average and slowest duration. The highlighted
  rows: claude-opus-5.5-xhigh at 78% right, ~$0.0075, 338 tokens, 6.31 s average, 31.13 s slowest vs
  claude-opus-5.5-max at 79%, ~$0.1001, 4,970 tokens, 49.15 s average, 603.48 s slowest. Overall run:
  14,040 tests, 76% correct.
- **17:42 — Guide: name the design patterns to avoid.** The article's design section with its example
  prompt: build a personal site with placeholder content, avoiding a cream/off-white background, italic
  accent words in headings, numbered "01 / 02 / 03" section labels, monospace labels and pill buttons;
  then inspect what it chose and add dislikes to the list.
- **18:52 — Guide: CLAUDE.md stop rule.** The "Tell it which stops you want" section with a two-line
  CLAUDE.md snippet (keep going when a step doesn't need input and put status in the same message as the
  next action; stop only when blocked or before destructive actions such as deleting data, force-pushing
  or changing things outside the repo) and an illustration splitting "keep going" from "stop and ask".
- **23:32 — His review bench.** A results table ranking models by confirmed review-finding quality:
  GPT-6 Astra 83.8 (8/0/0 supported/unresolved/contradicted), Grok 4.7 80.7 (8/0/0), GPT-6 Sol 79.9
  (9/0/0), Fable 5.1 69.7 (5/0/0), Claude Opus 5.5 67.5 (5/0/0), Opus 5 37.9 (4/2/0), Gemini 3.8 Flash
  High 33.8 (5/3/1), with per-run scores and evidence counts.

## 4. Your prompts kinda suck (https://youtu.be/m-B3jIMMmUE)

- **06:50 — The tool-calls prompt.** A new T3 Code thread with no project: a one-line request to break
  down all tool calls to find the slowest and optimize his environment; model GPT-6 Astra, medium, full
  access, running on "leftbook". The sidebar shows other live threads (iOS app rebuild, thread grouping,
  goal status, worktree failure).
- **09:08 — The generated tool-timings report.** "T3 Code tool timings": ~60k operation records (~45k
  timed) from July 3 to October 4, 2026 on the local machine. Advice to start with broad searches, failed
  capture and repeated tests. Optimizations: a home-directory search that ran 41.7 min (another 9.2 min);
  a 3-second ffmpeg capture left open 5.35 h; 516 simulator test calls totalling 4.23 h (median 25 s,
  p95 74 s); a 45-second browser wait inside a 15-second tool limit; shell startup is negligible. Below,
  filters to explore timings by period, view, group and sort.
- **13:00 — Delegating to Opus 5.5 from a Sol thread.** Thread "Find and Implement Performance Wins": the
  agent plans two Opus 5.5 delegates (client rendering/state vs server/storage/transport), read-only, to
  rank fixes before a Grok 4.7 implementation thread. A model picker lists GPT-6.1 Sol, GPT-6 Astra
  (Codex), Claude Opus 5.5, Claude Fable 5.1 (Claude) and Grok 4.7 across harness icons.
- **13:28 — Context-window visualizer.** A generated page for an Opus 5.5 1M-context thread: ~109k
  tokens in use (10.9%), ~891k free, ~32.6k fixed cost per thread, ~76k added by the conversation, 99.6%
  cache hit. A stacked bar splits usage into tool schemas (~11.6k), skill/tool/agent listings (~12.1k),
  Claude Code system prompt, T3 Code instructions, his CLAUDE.md (~2.8k) and the conversation (~76k), with
  a per-tool schema breakdown (Workflow, ScheduleWakeup, AskUserQuestion, Agent, Bash, ...).
- **15:38 — The `t3 triage` prompt file.** A generated `prompt.md` under a timestamped triage folder: it
  states a T3 Code user ran `t3 triage`, points to a context file with machine facts (version, OS, paths,
  server liveness), says to follow the playbook starting by asking what went wrong, then the "T3 Code
  triage playbook" casting the agent as a support engineer who finds the cause, unblocks the user and
  files a well-written GitHub issue when warranted.
- **20:52 — Codex describing its computer use.** The ChatGPT desktop app, thread "Describe computer use
  capabilities": the main tool runs JavaScript against a computer-control API with persistent state; a
  capability table covers discovering and opening apps, reading interfaces (structured text, buttons,
  fields, menus), screenshots of apps or browser tabs, mouse (click, double, right, drag, scroll),
  keyboard, editing fields, browser tabs (list/open/select/navigate/reload/close) and file handling.

## 5. If you have a Claude sub, watch this (https://youtu.be/D8PikZ1KhUo)

- **06:24 — Subscription math.** An Excalidraw-style whiteboard "Tokenmaxxing time" with two lines:
  $200 on the Claude API buys $200 of usage (struck through), and a $200 Claude subscription buys about
  $8,000 in tokens.
- **18:40 — Proxy quota dashboard.** His customized CLI-proxy management page, opened over a Tailscale
  hostname. A Codex block above (a 7-day limit at 454% with banked resets) and a "Claude 5" block listing
  five Max accounts (emails masked), each with a "7-day Fable 5" bar (58%, 100%, 100%, 51%), a 5-hour bar,
  and reset timers (in 1 day to in 4 days). Used to explain prioritizing the account that resets first.
- **23:50 — Fleet `HOW_TO_SET_UP_A_BOX.md`.** VS Code on the fleet repo (files include AGENTS.md,
  CLAUDE.md, COMPUTERS.md, TAKEOVER_RESEARCH.md, THREADS.md, VIBEPROXY.md, an install script and a
  migration plan). Target state for a box: stable hostname and SSH; Tailscale with MagicDNS; key-based
  SSH from the primary Mac; a `main` tmux session in the machine's identity colour; git, gh, rg, fd, jq,
  tmux, btop, Node/Bun, Python and build tools; Codex and Claude Code; the global CLAUDE.md and universal
  skills synced; ccusage installed; the machine registered in COMPUTERS.md and the usage dashboard. Then an
  identity table (box, user, shell, colour, notes).
- **43:20 — New T3 Code thread with a screenshot attached.** The T3 Code composer ("What should we build
  in pingdotgg/t3code") with an attached screenshot, model Claude Fable 5.1 at high effort with 1M
  context, full access, target machine "alvin", new worktree from origin/main. The sidebar shows threads
  with status (done, working) and PR numbers.
- **57:20 — A real working session.** A screenshot of his sidebar with a dozen-plus threads all
  "working" across projects (macOS game fluidity, a decomp, performance changes, SwiftUI audit, worktree
  progress, drag-and-drop, composer flicker, image pinch...) for minutes to hours, next to one thread's
  output about staging tests and benchmarks.

## 6. Your prompts should feel delusional (https://youtu.be/DkNUoPbqdQ4)

- **00:32 — The source tweet.** An X post by @poteto (Nov 28, 2026, ~4.2M views) saying prompts should
  feel a little delusional, with four examples: make it 100x faster; delete half the codebase without
  breaking anything; turn every fixed bug into a property test; find all implicit invariants and prove
  them or find counterexamples.
- **04:15 — Test purge thread.** T3 Code thread "Purge Low-Value and Flaky Tests" (Opus 5.5 high): his
  angry prompt with an attached screenshot of failed releases, and the agent's status — a read-only
  classification swarm of 178 Haiku 5.5 agents over 1,926 test files (~20.5k tests), a baseline of
  8,509 web tests, and an AST-based remover so deletions are mechanical. Side panel: 385k/1M context,
  machine CPU/memory/disk.
- **05:20 — Test purge PR diffstat.** The GitHub PR (opened Oct 20) titled to make CI faster and less
  flaky: 1,895 files changed, +5,771 / −258,735.
- **10:05 — Payload-reduction PR table.** Merged PR "perf: opening a thread loads 85% less data": measured
  on a real-data copy (325 threads), mobile viewport, caches cleared. App load 52x→393 KB (−25%); seven
  thread opens cut 66–94%, e.g. 1,423→203 KB and a 71-child-thread case 3,046→293 KB; total
  8,528→1,296 KB (−85%). Notes that app load includes 228 KB of dev-only icons.
- **13:20 — TS Rust goal dashboard (Neon).** Thread "Halve Binary and WASM Size, Beat Bun" in ts-rust
  using Neon: goal 1 native size 5.08 MB (.tgz) under cap, 6.1x smaller than public tsc-rs and 31.5% of
  Go tsc; goal 2 WASM 2.06 MB raw under cap; goal 3 speed 4.11 s vs 4.83 s, full-speed build wins 6/6
  repos and the compact build 3/6. A progress panel since a Nov 30 snapshot and a wall-time chart across
  six benchmark repos (Neon full-speed, Neon compact, bun check, tsrs).
- **15:25 — Mobile reopen benchmarks.** A chart page "Before vs After — matched 3×3 release A/B medians":
  cold reopen iPhone 17 Pro 758→216 ms (−71%), iPad Pro 13" 2,203→368 ms (−83%), Android 16 Fold
  1,802→797 ms (−56%); warm resume (half-open socket) 4,475→761 ms (−83%), 3,338→942 ms (−72%),
  4,728→1,155 ms (−76%); plus line charts of both metrics across 11 optimization waves.
- **18:45 — Replace-Git-for-worktrees prompt.** Thread "Replacing Git for Worktree Speed" (Neon): his
  bold prompt (Git isn't the right tool for creating worktrees, do something far faster especially on
  Macs, don't fear boiling the ocean, even a Rust virtual file layer) and the agent's first-principles
  answer explaining why Git and their APFS clone cache hit a ceiling (per-worktree O(N) inode costs on a
  50k-file repo).
- **22:15 — Psychosis score, mitigating factors.** The fleet thread "Rating Prompt Delusion Levels"
  showing "Why you're a 7.5 and not a 10": he's lucidly delusional (asks "how insane is this?" and cuts
  scope when shown trade-offs) and reality keeps enabling him (PRs cutting >50% of tests, slashing
  payloads, speeding up the usage tab, a reverse proxy handling 10,000 simulated tunnels in 850 MiB, a
  signed universal macOS app for "Slopfarmer"). Bottom line: 7.5/10, spiking to 9.2 after midnight
  Pacific.

---

## 7. Opus is back on top? (https://www.youtube.com/watch?v=ezKv7ToxU60)

- **04:22 — Cost against intelligence.** A chart on a log scale: the Opus 5.6 curve sits on top and ends
  near 65.
- **06:35 — Anthropic's table.** FrontierCode 2.0 Main: Opus 5.6 (xhigh) 57.6%, Sonnet 5.6 (xhigh) 52.1%,
  Astra 44.1%, Neon (high) 46.2%. Terminal-Bench 4.1: 73.0, 67.9, 67.3, 65.2. AA Intelligence Index v5.1:
  65, 59, 61, 59. AutomationBench 1.5: 63.0, 50.0, 45.0, 71.0, where Neon wins.
- **06:55 — CursorBench 4.1.** Astra high at 62.1% for an average of $4.27 per task.
- **10:34 — T3 Code homepage.** Black, with a large bold headline. Logo tiles that sat around the hero
  appear above the next section after scrolling, with tilted phones and little text.
- **11:02 — A design without the skill.** The page of a fictional app, "Mull": a yellow forgetting curve
  behind the headline and a time axis from now to 31 days, so the graphic is the argument.
- **11:26 and 11:42 — Designs with the skill.** A desk of draggable paper scraps, notes, a cassette and a
  ticket next to handwritten questions; then an illustrated hallway with tags, blackletter headings and a
  fixed text column. Each page has its own type, palette and metaphor.
- **12:15 — Theo's Evalboard.** Astra 6.3 100, Astra 6.2 96, Sol 6.2 90.3, Opus 5.6 85.6, Sonnet 5.6 83.7,
  Fable 5.2 70.7, Neon 67.6, Opus 5.5 67.4.
- **13:20 to 15:05 — The replies he compares.** Opus (medium) opens with the recommendation and a table,
  Astra (high) with what it searched and found, Neon with what it checked and what is already covered.
- **15:38 and 16:35 — Compiler page.** A blue running-track layout with bars that race; the text he calls
  needless is highlighted. VS Code: 0.83 s against 2.52 s for the old version.
- **17:48 — V8 results.** +16% on JetStream 3 and +14% on Octane; the reply says the gain comes from
  changes to V8, not from Rattle.
- **18:45 — T3 Code fixes, before and after.** Hung MCP server 30 s to 0.23 s, Codex thread start 3.7 s to
  0.40 s, very large PRs 5.6 s to 0.2 s.
- **23:44 to 24:37 — The CLAUDE.md diff.** +1 and −99 lines.
- **35:02 — A runner.** A distorted face in front of a crowd.
- **36:20 — The benchmark reply.** The difference in shell access is one sentence inside "How solid this
  is".
- **38:00 — The first game trailer.** With the caption style he dislikes.
