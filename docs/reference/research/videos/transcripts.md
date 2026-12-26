# YouTube video notes (timestamped)

Collected in the owner's Chrome on 2026-12-07 from each video's "Show transcript" panel.
The full transcript text was read in full for every video that has one, but it is **not reproduced verbatim** here
(the videos' spoken text is copyrighted). Each section instead gives timestamped notes that paraphrase what is said
at that point, at roughly 30–90 second granularity, with the key numbers, names, commands and steps kept.
Each section also lists the upload date, the description's links, chapters, and the still frames captured
from the video (named `v<n>_<mm>m<ss>_<topic>.png`). The frames are not published; [notes.md](notes.md) describes each one.

---

## 1. How To Give Claude Unlimited Usage

- URL: https://youtu.be/NBCM_ZoWZo8
- Channel: Theo - t3.gg
- Length: 38:47
- Uploaded: 2026-10-28
- Description links: https://soydev.link/browserbase (sponsor Browserbase), https://soydev.link/sponsor-me, https://t3.gg
- Chapters: none (no description chapters and no auto chapters)
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible):
  - `v1_06m40_skate3-bench-flick-it-controls.png` — the Claude-built Skate 3 Bench game: pause menu, flick-it trick chart, goals list
  - `v1_14m38_skate-goal-prompt.png` — the full `/goal` prompt for the Skate game
  - `v1_16m15_screenshot-comparison-vs-skate1.png` — agent's side-by-side grid: real Skate 1 frames vs its build at two revisions
  - `v1_25m17_compute-wait-before-after-blacksmith.png` — "queue pressure" chart and 72-hour before/after Blacksmith comparison
  - `v1_28m32_boat-sandbox-tools.png` — `boat ssh` sandbox listing its preinstalled tools
  - `v1_30m22_boat-gate-time-before-after.png` — agent summary table: gate time and landings/day before vs with boat
  - `v1_35m37_lust-vs-cargo-results.png` — Lust PR numbers: median CI job 12 s vs Cargo's 1,033 s (86x), runtime within ~1.14–1.18x
- Description (summary): running Claude for weeks; sponsor Browserbase; links to t3.gg. Auto-summary: long-running agent workflows using automated verification loops and cloud VMs.
- Transcript: available, read complete (0:00 → 38:37, 299 segments)

### Notes

- [0:00] Opus 5.5 has "one-shotted" him: its mix of capability, focus and price is addicting. Usually his advice is practical; this video indulges the "token furnace" side, going further than his token-maxing video.
- [0:39] Normal projects (T3 Code, T3 OS) cost about $2–8 per prompt. This video is about three projects where one prompt burns hundreds of dollars and runs for weeks, sometimes costing more in compute than tokens.
- [1:29] Projects: TS Rust (TypeScript compiler rewritten in Rust, 4–10x faster builds) and Lust (a cargo drop-in compiling a subset of Rust 100x+ faster). Topic: the strategies that let Claude run "forever" on things that seemed impossible weeks ago.
- [2:01] Not a guide to copy; he says nobody should do this. He drains seven Claude accounts (one lent out).
- [2:35] Sponsor segment (Browserbase): agents improved mostly because of tools, especially web access; Browserbase handles search, fetching as HTML/JSON/markdown, navigation, CAPTCHAs, uploads, forms — avoiding self-hosted Puppeteer problems (provisioning, IP limits, bugs).
- [4:08] His projects have had Claude running almost 4,000 hours total. Starts with "Skate 3 Bench".
- [4:25] Background: SkateBench (name the trick from a description) got saturated; he made a private v2 after labs appeared to train on the public questions. A model got a perfect score on the private one, so he wanted something new.
- [5:11] Skate 3 Bench thread ran 4 days with almost no input: ~12 billion tokens, roughly $5,000 API-equivalent, only 25 prompts (mostly "continue" after reboots).
- [5:47] It is a new browser game and engine (Three.js) built from scratch by Claude to recreate EA Skate; it grabbed a character model via Blender and customized it. Key difficulty: Skate's "flick-it" right-stick trick controls. Physics feel decent; some animations regressed.
- [7:28] Saying "make me a clone of Skate, make no mistakes" would not get this result. Mentions a separate community project rewriting Skate 3 from decompilation in Bevy — replication is easy to hill-climb; making something new is harder.
- [8:35] Explains hill climbing via RL: tic-tac-toe example — reward correct moves, penalize wrong ones. Models = knowledge (pretraining) + behavior (RL: tool calls, testing theories, retrying).
- [10:25] Unit-test framing: input .ts, expected .js output and errors → pass/fail. This is RLVR (reinforcement learning with verifiable rewards); training mostly looks like "transform A into B, here are examples, hidden tests decide".
- [11:57] TypeScript is ideal: compile real projects with pinned official tsc, inject random errors, compare outputs. For TS Rust he told the model it isn't done until outputs match on all projects; it worked in a day and became good in weeks.
- [13:16] Once verifiable, add goals like "be 2x faster than official, keep all tests passing". First TS Rust build was slower than TSGO; he said don't stop until 2x faster, and it got there. The closer the task resembles training, the better the model does.
- [13:54] Harder case: a game. He used `/goal` despite calling it a footgun. The goal prompt: compelling web game replicating Skate 3 physics/controls, controller input (simulated if needed), small park, right-stick flick tricks, camera details, all core flip tricks, Blender for models, trick name readouts, animate everything; the hill-climbable part: screenshots should honestly compare to the original's graphics quality.
- [15:33] Later goal update: on each satisfactory build, take screenshots in specific states, compare against real Skate footage, and have a panel of LLM judges give feedback; iterate.
- [16:29] He doesn't think it's good, only surprised it worked. Original, more rigorous plan: record his own controller inputs in Skate 1 as replays for agents to compare behavior frame by frame. Lesson: any check the model can run and judge, aligned well enough with your goal, keeps it going.
- [17:25] Failure modes: ~$800 spent chasing the skybox; brightness drift because the reference was Skate 3 — he reset to Skate 1 as reference.
- [17:59] Framework. Step 1: pick something you want; the more tedious the better — rewire your brain to lean into tedium (e.g., porting a 100k-file codebase).
- [19:08] Step 0: have many Claude subscriptions you don't mind burning. TS Rust ≈ $38k API-equivalent but only ~$500–800 of subscription usage; never do this at API prices; ~10 weeks of $200 subs. Otherwise watch out of curiosity.
- [20:12] Step 2 (most important): a way to verify success that doesn't need a human — code that says pass/fail, or at least another agent judging. TS Rust had ~1,800 revisions and 7,884 commits during the loops.
- [21:19] Step 3: give agents the tools to succeed (e.g., a machine with GPU/GUI to run Blender and a browser). Needs change over time, especially with heavy parallelism.
- [22:23] Compute bottleneck story: TS Rust ≈ $40k API cost, ~$500–800 in subs. He pulled machines out of storage (Minisforum boxes), ~8 local machines plus two VPSs agents SSH'd into; agents waited in build queues.
- [23:41] Moved to Blacksmith (a sponsor he likes for CI): spent over $2k on compute for TS Rust tests (CI bill itself under ~$30). Queue waits dropped from up to ~12 hours per run to ~1.2 hours. Rust compile slowness (not the borrow checker) made 20–40 minute builds, which led to Lust. Blacksmith is meant for defined CI jobs, not agent dev loops.
- [26:21] The "secret": boat.dev — very easy disposable VMs for agents. His quote on their site: it unblocked agents so much he burns Claude accounts 4x faster (went from six to seven accounts).
- [27:18] Demo: install the CLI; `boat` lists commands; `boat limits` shows plan limits (he's on $500/month; started at $20, then $100; eyeing $2,000). Pricing = concurrent sandboxes + start rate limits + usage. `boat new` creates a sandbox, `boat ssh` connects, `boat desktop` gives a Linux GUI desktop (likely no GPU), list boxes, `boat stop <id>` kills one.
- [29:12] Agents spin up "lust gate" boxes per sub-agent. Snapshots: build the repo once, snapshot, other agents start from it. Before: 4 shared slots on a VPS, 40–70 min gates, ~70 changes/day; after: ~353 s (~6 min) gates, about 2–3x more code landed per day. He invested in the company.
- [30:49] Use it for bursty agent compute, not for serving users. Office-desk analogy: buying for peak vs average; flexible compute solves over/under-provisioning for agents.
- [32:06] Step 4 (most important): ask your agents what blocks them. He ran one infinite-goal thread on TS Rust plus a check-in thread for status and bottleneck questions; learned it needed a job queue (machine crashed from parallel builds), then more compute (local machines → Blacksmith → Lust).
- [32:59] Steps 3 and 4 are a loop: not reading every line, but supplying what the agent needs and repeatedly asking what slows it. On one machine he burned 1–2 subs/week; with abstracted compute, all seven quickly. Like being a manager.
- [34:08] The loop also feeds back to step 1: blockers can themselves be hill-climbed (Rust compiler slowness → Lust). Lust barely works beyond TS Rust but turned a 17-minute cargo build into 12 seconds. Its goals: builds/CI 100x faster than cargo and output binary within 20% runtime performance; the agent reports hitting the target.
- [35:52] Everything is malleable now if you burn tokens; intelligence is getting ~4–5x cheaper per month so such loops will be cheap next year except for compute. The industry is shifting from engineering solutions to engineering the agents' environment.
- [36:51] Again: don't build this way today; it's been hellish but the most fun and educational period of his career. Started from wanting TypeScript in a V8 isolate on Cloudflare, now rewriting Rust and building an OS. Ends with a disclaimer: use your own judgment.

---

## 2. These 3 skills changed my life

- URL: https://youtu.be/5Bmp9cz1JN8
- Channel: Theo - t3.gg
- Length: 30:37
- Uploaded: 2026-10-26
- Description links: https://soydev.link/workos (sponsor WorkOS), https://soydev.link/mega (MegaDev course), https://github.com/t3dotgg/tstack, https://soydev.link/sponsor-me, https://t3.gg
- Chapters: none (no description chapters and no auto chapters)
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible):
  - `v2_03m07_fleet-skills-folders-sol-loop-frontmatter.png` — fleet repo skill folders (claude-only, command-center, universal) and sol-loop frontmatter
  - `v2_05m45_sol-loop-budget-section.png` — sol-loop's rewritten intro and Budget rules
  - `v2_10m32_orchestrator-sol-review-subagent.png` — T3 Code orchestrator v2: a GPT-6.1 Sol review sub-agent thread spawned by another agent
  - `v2_15m48_full-send-skill-permissions.png` — full-send intro and explicit merge / force-with-lease grants
  - `v2_17m25_full-send-proof-section.png` — full-send "Proof" section
  - `v2_18m35_full-send-asking-theo.png` — full-send "Asking Theo" section (question tools, when to ask)
  - `v2_21m40_full-stop-skill.png` — full-stop frontmatter and intro
  - `v2_23m00_takeover-skill.png` — takeover skill body (credit preservation, replacement PR rules)
- Description (summary): three skills he wrote are the cornerstones of his 2026 workflow; sponsor WorkOS; MegaDev course link; tstack repo (https://github.com/t3dotgg/tstack). Auto-summary names the skills "Soul Loop", "Full Send" and "Full Stop" (the first is spoken "sol loop", after the GPT-6.1 "Sol" model) used inside T3 Code.
- Transcript: available, read complete (0:00 → 30:34, 242 segments)

### Notes

- [0:00] A whole video about three markdown files that changed how he builds: sol loop, full send, full stop. They codify behaviors he kept repeating; about half his T3 Code threads use one, and nearly every merged one does.
- [1:01] Sponsor segment (WorkOS): auth is what even OpenAI and Anthropic buy from a vendor; enterprise SSO admin portal, built-in MCP auth, an agent sign-up standard built with Cloudflare and Firecrawl, one-click with AuthKit.
- [2:24] Skill management: a "fleet" repo (the only repo he opens in VS Code) tracks all machines he controls via T3 Code and syncs auth, skills and MCPs. Folders split skills by scope: Claude-only, this-machine-only ("command center"), everywhere. Most used: sol loop, full send, full stop, plus PR skills (file PR, babysit PR, leave PR comments — agents must state their model and that they comment on his behalf). Occasionally Matt Pocock's "grilling" skill.
- [3:46] Advice: write skills yourself. He let agents edit sol loop to fix mistakes and it got bloated; plans to clean it.
- [4:16] Descriptions are triggers, not summaries: they tell the model when to load the skill, e.g. "use when the user says sol loop", so it loads only when he or another skill names it.
- [4:51] Sol loop: you own the code, Sol reviews it; fix what's right, push back on what's wrong, stop on agreement or when the budget ends; smallest change meeting the intent. He rewrites the opening live: a loop where GPT-6.1 Sol reviews your code before (or after) filing a PR; minimal changes to satisfy it; watch scope creep; don't fear pushing back (several opinionated agents can blow up PR scope).
- [5:41] Budget: 3 rounds (round 1 full; later rounds only changed code and open findings); extend to 5 only for security, permissions, auth, data loss or similar risk; stop early if only nits; decline nits/doc-only comments; one reviewer at a time; Sol must not start its own sub-agents; track findings; plus scope rules and how to call Sol.
- [6:14] He runs it mostly from Opus 5.5 (better collaborator, smarter, better code); GPT-6.1 Sol is more thorough, "a Rottweiler" for reviews. It prevents endless review loops with GitHub bots (Macroscope, Greptile, CodeRabbit) and uses his otherwise idle Codex subscription.
- [7:12] Adds a required PR footer: "Reviewed with sol loop, N rounds, model" plus a "Sol verdict" line, because Opus sometimes hid Sol's disapproval. Pushes the change across the fleet.
- [7:55] Giving Claude Code access to Sol: a CLI proxy to centralize auth; his customized dashboard shows rate-limit burn and traffic, and logs all requests/responses into ClickHouse. Caution: use Claude subscriptions only inside Claude Code (Anthropic checks the system prompt); OpenAI doesn't mind where Codex tokens go. Says an OpenAI staffer publicly blessed this setup.
- [9:28] Newer way: T3 Code nightly "orchestrator v2" lets a thread call other harnesses' agents. Demo: from an Opus/Claude Code thread on a SQLite logging PR, he asks Muse, GPT-6.1 Sol and Gemini 4 to review as delegates; each runs in its native harness and thread and reports back.
- [10:44] Different models catch different things, like different human reviewers: OpenAI most thorough; Claude finds weird, dangerous issues; Muse and Gemini occasionally useful, Gemini hallucinates more. Simple start: delegate to N sub-agents, compare, refine, repeat. Demo verdict: no important findings, 7 tests passed.
- [11:42] Result: PRs take longer to open but merge faster with fewer issues, and less slop reaches teammates.
- [12:16] T3 Code mindset: the sidebar is an inbox; "settle" (archive) finished threads; threads should be working or gone; merged PRs auto-settle. Make confident merging easy so few threads wait on him.
- [14:02] Full send keeps work out of his head. A beta "working" section hides running threads; a question-tool call pulls a thread back into the inbox. Once the plan is agreed he doesn't want to return just to click merge.
- [15:35] Full send text: trigger on "full send"; the user isn't watching, so finish end to end autonomously; you own it until a merged PR; don't assume autonomy unless clearly requested. Explicit permissions (OpenAI models hesitate otherwise): merge when gates pass; force-push with lease to the PR's own branch after rebase. Rules came from asking models "why did you do that?".
- [16:40] Flow: finish the change, prove it, file the PR, babysit it, merge, report. Use T3 Code's built-in PR watcher (unwatch before stopping early) instead of hand-rolled polling.
- [17:18] Proof: evidence observed in-session (command output, reproduction, screenshots); most direct proof available; reproduce the failure, fix, watch the same repro pass; run the repo's CI checks; add one focused test that fails without the fix where tests exist; for UI/runtime, run the app and look — mocked tests don't prove UX; upload screenshots/videos via his file-upload skill.
- [17:49] Merge gate: proof covers every change; required checks green; review bots done with findings fixed or dismissed in writing; no human requesting changes; branch up to date; GitHub reports mergeable.
- [18:20] "Asking Theo": use the harness's question tool (AskUserQuestion in Claude Code, request-user-input in Codex, equivalents elsewhere) since a plain message makes the thread look done; include PR link, blocker and recommended option first; ask only when unable to continue (it over-asked before); take the safe path if access is missing.
- [19:05] From his request database: 32 full sends, 27 merged without him looking again, none caused problems. Needs verification plus safety nets: T3 Code nightly ships every 6 hours for fast feedback before stable. Notes a Claude Code desktop lead considering status grouping by default.
- [20:20] Mistakes will happen; make them cheap to undo. Experience tells you what models can verify and what needs another look.
- [20:58] Full stop (Claude-written, "basically full slop"): full send without merging — own the work until the PR is ready for him to merge; keep fixing, verifying, reviewing; handle CI, bots and teammates' comments; ping only when hard-blocked or ready. Now his most used skill.
- [22:39] Takeover skill: take over a PR, branch or agent thread; finish the original goal while preserving the contributor's credit; decide whether to continue the PR or use it as reference, open a new PR or contribute to the existing one. Calls his "modernize" skill: rebase on main, check whether something already merged solves it, close if no longer needed.
- [24:21] The skills grew as a graph from repeated prompts: modernize → takeover → sol loop → full send → full stop. Updates the full stop description live to "use when Theo explicitly asks for full stop"; a fleet script syncs it.
- [25:27] Why not slash-only skills (disable model invocation): he won't remember commands, some harnesses (mostly Claude Code) can't manually invoke several at once, and trigger phrases work with speech-to-text. Example: "take over and get this landed, full send" on a contributor's Windows Explorer fix — merged with credit, old PR closed, tested in a Windows VM, never opened by him.
- [28:01] Viewer tip: manually invoking a skill in Claude Code passes the prompt as the skill argument, so the prompt lands in context twice.
- [28:25] Announces tstack, a repo for these skills. Promotes his first course, MegaDev (with John Lindquist, Kent C. Dodds and others), for working developers whose employer pays.
- [30:03] Takeaway: don't copy his markdown; analyze your own flow, decide what you trust agents with, and encode it in skills — becoming a manager of yourself.

---

## 3. Getting the most out of Opus 5.5

- URL: https://youtu.be/ejjBbaq9RmY
- Channel: Theo - t3.gg
- Length: 28:41
- Uploaded: 2026-09-24
- Description links: https://soydev.link/browserbase (sponsor Browserbase), source article https://claude.dev/blog/getting-the-most-out-of-opus-5-5/, https://soydev.link/sponsor-me, https://t3.gg/
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible):
  - `v3_02m45_opus55-guide-try-this-first.png` — the guide's header (Addy Osmani, 2026-09-22) and section tree
  - `v3_05m52_leftbook-handoff-prompt.png` — his prompt to move the work to "Leftbook" (make sure, goal, don't-spam, ask-if-stuck)
  - `v3_13m12_skatebench-xhigh-vs-max-table.png` — SkateBench results table incl. opus-5.5 xhigh vs max cost/tokens/duration
  - `v3_17m42_design-name-the-patterns.png` — guide's design example listing patterns to avoid
  - `v3_18m52_claude-md-stops-rule.png` — guide's CLAUDE.md "keep going / stop and ask" rule
  - `v3_23m32_review-bench-results.png` — his review bench: confirmed quality per model (Astra, Grok 4.7, Sol, Fable, Opus 5.5, Opus 5, Gemini)
- Chapters (auto-generated by YouTube):
  - 0:00 Introduction to Opus 5.5
  - 0:55 Browserbase integration
  - 2:28 Optimizing Opus 5.5 prompts
  - 5:17 Hands-on agent setup
  - 9:40 Refining agent instructions
  - 12:00 Reasoning and steering
  - 15:21 Design and steering control
  - 18:20 Claude Code best practices
  - 21:11 Verifying and auditing results (shown only in the transcript panel)
  - 23:57 Final takeaways and checklist (shown only in the transcript panel)
- Description (summary): breakdown of Anthropic's blog post of tips for Opus 5.5 (source link to claude.dev/blog, truncated on the page); sponsor Browserbase.
- Transcript: available, read complete (0:00 → 28:34, 219 segments)

### Notes

- [0:00] Opus 5.5 keeps impressing him (code quality, pleasant to work with, stays on task) as long as you avoid Max reasoning. He reads a guide by Addy Osmani (ex-Chrome team, now at Anthropic) on getting the most from it.
- [0:57] Sponsor segment (Browserbase): agents lack most web data; search and fetch APIs, real browsing for signed-in actions, CAPTCHAs, auth; says Google's computer-use demo repo recommends it.
- [2:28] The guide: Opus 5.5 works for longer alone, reports plainly what it did, and thinks before every reply. Three things to try first: (1) hand over the whole task with a defined done state (his "prompt wider"): e.g., build it with these three things, verify with a screenshot, then file a PR; (2) delete "think carefully" lines; (3) when long runs end, first read what it needs from you.
- [4:11] His example: a T3 Code thread on Max reasoning ran 6.5 hours on his laptop without progress; switched to High, asked for status, said continue, done in ~10 minutes. Advice: don't use Max on Opus 5.5.
- [5:17] Prompt he used to move the work to another machine ("Leftbook"): kick off a run there, find connection details in the fleet repo (so it doesn't try anything sketchy); make sure the repo is cloned, env vars present, and Opus 5.5 runs via Claude Code inside T3 Code so he sees the thread normally. "Make sure" = do it, validate, and tell him if it fails. Explicitly grant sensitive permissions in advance (copying env vars) so it doesn't stop to ask.
- [6:48] State the goal (whole implementation on that machine in one pass, sub-agents allowed, full computer use there) and, even better, what you don't want: no computer-use/browser control spamming his own machine while he works (why he disliked Codex popping windows; he fires and forgets).
- [8:04] Give it an out: "if anything doesn't work as expected, don't hesitate to ask". Models are RL'd not to give up and tend to answer their own questions and push through; this line makes stopping to ask acceptable. Took ~17 minutes; the remote thread appeared in T3 Code.
- [9:36] But the remote run only did phase 0 of a 0–7 plan. His follow-up: hold all questions until phase 7 is done, don't stop per phase, don't report until there's a Tailscale link to test the full rewrite, don't worry about hosting/build.
- [10:34] Guide section "How to ask": say what done looks like, give the whole task in one message (tests pass, every endpoint migrated). Example: migrate payments endpoints to the new client; done = all endpoints use it, old client deleted, tests pass; stop only if a test fails for an unexplained reason. Pattern: what you want, what done means, an out.
- [11:39] Stop telling it to think hard. Reasoning levels are caps ("think up to"), not quotas; Low/Medium cap low, High/XHigh cap higher. Max removes the ability to think less.
- [12:49] His SkateBench data, XHigh vs Max: avg tokens/response 338 vs ~5,000; avg duration 6 s vs 50 s; slowest 31 s vs 600 s; accuracy 78% vs 79%; ~13x cost, ~15x tokens. He leaves it on High or XHigh (barely different; XHigh slightly slower, High occasionally misses small details); Low is weak because the model needs some thinking.
- [14:48] Add to a running task: type a follow-up mid-run instead of restarting (runs are longer, restarts costlier). Newer models (Opus, Fable, partly Sol, Astra) handle steering well; older RL made models drop earlier tasks and do only the interjected one.
- [16:15] Design: on a design-comparison site, Fable 5.1's designs looked better than Opus 5.5's by default. Opus 5.5 is better at following design direction, especially what to avoid. Without direction it falls back to a few default styles; "avoid generic looks" just swaps defaults; list specific patterns to avoid (example: no cream/off-white background, italic accent words in headings, numbered section labels, monospace labels, pill buttons). Iterate by adding disliked things to the list, or paste an annotated screenshot (he uses a screenshot tool, draws an arrow) with "make this better".
- [18:17] Claude Code steering: put a rule in CLAUDE.md naming when to stop. Opus 5.5 sometimes stops to report, summarizes the next step without doing it, offers to continue, or lists non-blocking choices. Suggested rule (paraphrased): keep going when a step doesn't need input; put status notes in the same message as the next action; stop only when you can't continue without the user or before destructive steps (deleting data, force-pushing, changes outside the repo). He pastes it into his CLAUDE.md and has Opus commit and push it across his fleet.
- [19:48] If it asks "want me to continue?", reply continue; the rule reduces that. Keep a check before risky steps. Pair programming may want the opposite (one-line plan up front, recap at the end); he prefers fire and forget.
- [20:13] Ask it to split big work (audits, migrations, large reviews) across sub-agents; early testers had it coordinate parallel sub-agents on long audits. He finds Opus 5.5 reluctant to use sub-agents unless told, so he ends prompts with "use sub-agents and workflows as you judge"; for obviously parallel tasks, tell it explicitly.
- [21:11] Checking results: first look for anything Claude is waiting on (open decision, approval), then read the summary — Opus 5.5 reports more clearly than Opus 5. Guide suggests ending every run with headings "Blocked on me", "Changed", "Found"; he just asks "what's the status, what do you need from me?" His most common prompt: "what are the risks of merging this today / worst case if merged now?" for long agent PRs he hasn't read.
- [22:30] Cross-model review: OpenAI models dig deeper (more noise, but find things Claude misses); he wants Astra or Sol reviewing Opus code. His review "bench" on the T3 Code codebase: Astra and Grok 4.7 each had 8 supported findings; GPT-6 Sol 9 but lower judged quality; Fable only 5 (all valid). Opus 5.5 roughly 2x Opus 5 and no unresolved/contradicted findings (Opus 5: 4 supported, 2 not). Consider Grok for reviews too.
- [24:39] Ask the reviewer to mark what it can't confirm; give it tools to verify (browser, computer use, tests). Models now know codebases and work autonomously but don't yet know how to work with a human — tell them what you need and expect.
- [25:43] Claude apps notes: check the model picker shows Opus 5.5. Opus 5.5 ships with Fable-level bio/cyber safeguards; flagged messages move to an older model (finding vulnerabilities in source code and everyday health/education questions should still work); re-selecting may re-flag, a new chat avoids it; a setting can pause/error instead of auto-switching. Avoid asking it to show its reasoning — phrasing like "what was your reasoning" can trigger flags because Anthropic hides reasoning traces to prevent distillation.
- [27:19] Guide checklist: say what done looks like; don't say think hard; design requests should list styles to leave out; attach charts and screenshots (he screenshots errors instead of pasting; Claude Code can crop high-res screenshots).
- [27:54] Close: give agents more leash, ways to verify, a clear done, and trust. Teases a video on how Anthropic made the Claude site and desktop app 3x faster. Final reminder: don't touch Max mode.

---

## 4. Your prompts kinda suck

- URL: https://youtu.be/m-B3jIMMmUE
- Channel: Theo - t3.gg
- Length: 31:47
- Uploaded: 2026-10-18
- Description links: https://soydev.link/macroscope (sponsor Macroscope), https://soydev.link/sponsor-me, https://t3.gg/
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible; the XKCD comic at ~3:50 was deliberately not captured):
  - `v4_06m50_tool-calls-breakdown-prompt.png` — the one-line prompt in a no-project T3 Code thread (GPT-6 Astra, medium)
  - `v4_09m08_tool-timings-report.png` — the resulting "T3 Code tool timings" report and its optimization list
  - `v4_13m00_delegates-model-picker.png` — orchestrating two Opus 5.5 delegates; model picker across harnesses
  - `v4_13m28_context-window-visualizer.png` — the generated context-window visualizer (what fills the tokens)
  - `v4_15m38_t3-triage-playbook-prompt.png` — the `t3 triage` prompt/playbook file
  - `v4_20m52_codex-computer-use-capabilities.png` — ChatGPT/Codex describing its computer-use capabilities
- Chapters (auto-generated by YouTube):
  - 0:00 Rethinking prompt engineering
  - 1:47 Sponsor: Macroscope
  - 3:38 The normie mindset
  - 6:15 Prompting as feature building
  - 13:52 Advanced triage workflows
  - 21:57 Agents in daily life
  - 24:57 Engineering in the AI era
- Description (summary): many features engineers build are really just prompts; prompt better to make life easier; sponsor Macroscope.
- Transcript: available, read complete (0:00 → 31:35, 244 segments)

### Notes

- [0:00] "Prompt engineering" hype was wrong. Engineers prompt badly not from too little engineering but from over-engineering, and from not stepping back to rethink what the computer can do for them. Most people don't ask agents for enough. Prompted by a conversation with a recent YC founder.
- [1:47] Sponsor segment (Macroscope): code review plus a team dashboard (who ships what, per-contributor merge stats); custom review agents defined as markdown in a `macroscope` folder, e.g. a "UI consistency" agent that runs on PRs touching certain files (excluding tests) to stop duplicate components.
- [3:37] The "normie mindset": XKCD "is the photo in a national park" (easy) vs "is it a bird" (needed research, pre-AI). Engineers now have the opposite problem: thinking in code, they don't realize what they can simply ask an agent for.
- [4:54] Example: auditing his agents' history, he found most Claude tool-call failures were ripgrep commands with bash-only syntax/newlines failing under zsh (his Macs and most Linux boxes). His friend wanted a T3 Code feature to break down tool-call durations; Theo's reply: you can already get it — by asking.
- [6:21] Demo: new thread, GPT-6 Astra (fast, medium), "break down my tool calls in T3 Code on this machine so I can find the slowest and optimize my environment". A few minutes later it produced a report page unasked; one home-directory search ran 41.7 minutes, another ~10.
- [7:14] Point: many "features" are just information; if you can get it by asking, it needn't be a feature.
- [7:56] His own mistake: building a T3 Code dashboard where an agent reviews all running threads (rename, close, merge, suggest prompts) and kept accruing buttons — realized it should be a chat: a meta-thread connected to all T3 Code instances where you ask for whatever you want, including a dashboard.
- [9:27] Another: "break down my current context window for this thread and make a visualizer". Earlier this revealed his proxy (Railway) was injecting ~70k tokens into every request for two months unnoticed — evidence that manually managing context matters little now.
- [10:16] Mindset: run things in the background and let them surface when ready; speed matters less if you don't need it immediately. Not about laziness: you'll do many valuable one-off things never worth building (a bug-specific visualizer; merging his Tidal data dump with old Last.fm scrobbles into a music-history tool).
- [11:42] Ask for the outcome instead of requesting a feature. Example: someone asked for a sub-agent model picker in the orchestrator, but the model chooses sub-agents and you can just tell it. Demo with GPT-6.1 Sol: spin up two Opus 5.5 delegates to explore T3 Code performance wins, summarize, then start a new Grok 4.7 thread to implement. Repeated instructions belong in skills or CLAUDE.md-style files.
- [13:13] The context visualization finished; can iterate on it or turn it into a skill.
- [13:52] Back in the "engineering box" with this mindset: it changed what he builds. Example: `npx t3 triage` in the T3 CLI (works even if the desktop app won't open). It gathers basic machine facts, asks whether to use Claude Code or Codex, then pipes one prompt into that harness.
- [15:30] The triage prompt: a T3 Code user has an install problem; machine facts are in a file; act as a support engineer to unblock them and write a good GitHub issue if warranted. Playbook: ask what went wrong in their own words, request screenshots pasted directly, ask follow-ups (repro steps are most valuable); read machine facts; check for a newer public playbook; clone the open-source repo to look for the bug; check upstream for a fix; offer outcomes; file an issue only for real bugs (not local config), scrub secrets; prefer commenting on duplicates over new issues.
- [17:28] It started as thousands of lines (multi-stage flow, hooks, image routing) and became ~5 lines of code + ~30 lines of markdown, working better. Dynamic, branching support flows suit an agent better than a feature, since unknown failure modes can't be pre-built.
- [18:36] "What's left to build? Ask." In the triage window he asks: if debugging T3 Code rendering issues (a new-thread flicker), is the past data available to you; if not, what logging should we add? Aside: he dictates long prompts and finds terminals unreadable for this, urging people out of terminal-only workflows.
- [19:47] Another: he asked the Codex desktop app to describe its computer-use capabilities in detail, then pasted that into Opus in T3 Code to clone them (PR in progress). Capabilities listed: discover/open apps, read interfaces via accessibility tree and screenshots, mouse (click, double, right, drag, scroll), keyboard, edit fields, browser tabs, files, verify results.
- [21:10] Ask about failures too: why no screenshot on this PR and what tool would help; why couldn't you fix this bug; run it and find out why; read another thread's transcript and diagnose. Prompt about prompts, programs, systems — and non-engineering tasks (collecting his MRI files across doctor portals).
- [21:57] Rebuttal to "brain rot": like email, it's used for things you'd otherwise not have done at all. Then focus building on primitives, workflows, tooling and data access so prompts can do more.
- [23:05] Strong recommendation: connect your email to ChatGPT. He has five inboxes; after a hand injury he tried it and went from checking email ~10x/day to ~once, asking agents instead. With "dot" he can set watches (e.g., an expected large AWS bill), then have it investigate the AWS dashboard and spin up T3 Code threads via the T3 Code MCP connected to Codex.
- [24:54] Engineering in the AI era: after a "trough of despair" where languages and frameworks matter less, clever systems thinking becomes more valuable: features as prompts, a debug flow that hands off to Claude Code/Codex, exposing app interfaces over MCP or WebMCP. He built ~5 Rust apps this year and learned memory management, aiming for agents on near-free isolate compute.
- [26:45] At least half of T3 Code feature requests could be prompted. Needed instead: primitives that let users build dynamic features, e.g., agent-made inline visualizers inside T3 Code (Codex has them; T3 Code currently opens HTML in a browser).
- [27:58] To those who feel engineering is getting less fun: a confidence curve dips with AI, but worthwhile problems get deeper — he now builds an OS, compilers, a JS runtime for his own cloud, thinks about DB connection layers rather than individual queries. People calling AI developers brain-rotted are in the trough; past it, there's more to build than ever.

---

## 5. If you have a Claude sub, watch this

- URL: https://youtu.be/D8PikZ1KhUo
- Channel: Theo - t3.gg
- Length: 1:06:36
- Uploaded: 2026-10-01
- Description links: https://soydev.link/parallel (sponsor Parallel), https://soydev.link/sponsor-me, https://t3.gg
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible):
  - `v5_06m24_subscription-math.png` — whiteboard: $200 on API → $200 vs $200 Claude sub → ~$8,000 in tokens
  - `v5_18m40_proxy-quota-dashboard.png` — his CLI-proxy quota dashboard over Tailscale (per-account 7-day Fable / 5-hour bars, reset times)
  - `v5_23m50_fleet-how-to-set-up-a-box.png` — fleet repo `HOW_TO_SET_UP_A_BOX.md` target state (Tailscale, SSH, tmux, rg/fd/jq/btop, Codex + Claude Code, skills sync, ccusage)
  - `v5_43m20_t3code-new-thread-prompt.png` — T3 Code new thread with attached screenshot, model/effort/access pickers, machine and worktree selectors
  - `v5_57m20_sidebar-many-threads.png` — a real working session: a dozen-plus threads running in parallel
- Chapters (auto-generated by YouTube):
  - 0:00 Introduction to agent maxing
  - 1:30 Sponsor: Parallel
  - 2:43 Getting more tokens
  - 5:23 Accessing tokens effectively
  - 12:41 Practical token management
  - 29:08 Using tokens well
  - 38:35 T3 Code workflow
  - 50:06 Using tokens poorly
  - 59:08 Token usage while sleeping (shown only in the transcript panel)
- Description (summary): your output is limited only by token usage — how to "token-max"; sponsor Parallel (https://soydev.link/parallel). Auto-summary: subscription tiers, proxies for account routing, workflow, account safety.
- Transcript: available, read complete (0:00 → 1:06:31, 522 segments). Note: the video is a long, partly drunk-on-camera stream edit with some crude jokes; notes keep the substance.

### Notes

- [0:00] Opening question: how many agent threads are running right now? Under five means you're missing out. Calls it the video Anthropic doesn't want you to see. Ban experience: across 30+ Claude accounts among him and friends, one friend was banned twice (registered on a VPN with someone else's business card), reinstated quickly.
- [1:31] Sponsor segment (Parallel): fast, accurate search API (~1 s vs 6+ s for OpenAI's in his demo), monitors for page changes, synthesized responses, extract endpoint (handles JS-heavy pages), MCP; 5,000 free requests/month and $80 sign-up credit.
- [2:43] Plan: getting more tokens, accessing them, using them well, using them "poorly", and using them while asleep. Goal is to show how he thinks (he does 100+ PRs/day part-time), not a formula. Pre-empts critics: these strategies are used at large companies (friends at AWS, Microsoft, Fortune 500s use personal subs); worst case he puts in ~$1,000 per ~$50,000 of tokens.
- [5:26] Economics: $200 on the API = $200 of tokens. A $200 Claude sub ≈ $8,000 of tokens (only ~$4,000 usable on Fable due to its separate 50% cap). The $100 tier gives half the total but a quarter of the 5-hour limit, so he doesn't recommend it. A $200 Codex sub ≈ $12,000 of inference, no per-model split (Astra vs Sol).
- [7:15] Even API prices are discounted: Fable is $10/M in, $50/M out, but the Mythos preview was quoted to partners at $25/$125, so current pricing is ~70% lower. Rumored API margins ~95%. Anthropic cut price to keep its lead; Astra's pricing follows Fable's. Combined with ~1:40 sub subsidies, deals are very good.
- [10:02] Codex resets: an OpenAI staffer reportedly gave 14 resets in 30 days, so the weekly ~$4k is more like a 3-day amount (~$24k/month if maxed). New $200 Codex subs were temporarily paused. He frames sharing this as journalism.
- [11:00] In Codex settings → Data controls, turn off "Improve the model for everyone"; he claims a personal sub's terms then match a team account, so paying API prices for privacy wastes 80–90 cents per dollar. Similar setting exists in Claude.
- [11:44] Best way to more tokens: more accounts. Still use the API for anything serving public user traffic — using subs to serve users is against the rules and deserves a ban; subs are for your own coding/experimentation (running prompts on your own codebase, issues, etc. is fine).
- [12:46] Accessing tokens at scale: swapping auth mid-session (from his earlier video) doesn't scale. Tip: don't sign into Claude Code (especially) or Codex on a VPS — Anthropic watches datacenter IPs (AWS, Hetzner) because of resale and distillation; avoid VPNs and simultaneous traffic from many machines. Aim for one residential IP. Disclaimer: may violate ToS, at your own risk; don't risk Google accounts.
- [15:11] CLI Proxy API: sign in with Codex/Claude OAuth once; it maintains auth and exposes an API endpoint you point Claude Code/Codex at. He started from a fork (VibeProxy) and heavily customized the dashboard — make that your first token-maxing task (give an agent a screenshot of his UI).
- [15:48] Why only Claude and Codex subs: other subscriptions (OpenCode, T3 Chat, Cursor) get far smaller subsidies (Cursor maybe 30–50% off vs 95–98% for you). Notes Codex resets tend to land on Friday evenings when enterprise demand is low. Grok 4.7 might be worth it later but can't stay coherent long enough yet.
- [18:12] Must-have proxy changes: account prioritization — burn the account whose weekly reset comes soonest first instead of round-robin (unless you keep hitting 5-hour limits; on the 20x plan a full 5-hour window ≈ 40%? — he states 100% of the 5-hour ≈ 20% of the 7-day; ignore the separate Opus bucket). Later insert: Opus 5.5 (released after filming) behaves like Fable 5.1, is hard to exhaust on one sub, so you may need fewer subs or no proxy.
- [20:23] Other proxy tips: enable WebSocket transport for Codex (big latency win); session/account affinity so a thread keeps hitting the same account, since prompt caches are per account (switching forces cache rewrites; caches last ~5 minutes). Ask the agent to check cache read/write rates.
- [22:07] Network: the proxy runs on his home Framework desktop ("BB1") and is reached over Tailscale (MagicDNS name, default port 8317, management page). No API key needed because only his tailnet can reach it.
- [23:11] His fleet-management repo documents every machine and a "how to set up a box" file (ripgrep, fd, jq, tmux, btop, Node, Python, build tools, Claude Code and Codex pointed at the proxy). New machine: set up SSH, then tell an agent in that repo "here's a new box and key, set it up how I like"; he approves the Tailscale login when it pops up. Result: 5 Claude + 4 Codex accounts all exit through one residential IP; machines worldwide connect via Tailscale.
- [24:50] Pointing Claude Code/Codex at the proxy is just changing two config variables (supported because enterprises use Bedrock endpoints); the Codex desktop app even shows the proxy name. You can keep a normal install and a second instance with a different home directory. Never use Claude subscription tokens outside Claude Code.
- [26:12] Reset mechanics differ: a Codex reset restarts the weekly timer (7 days from the reset) and comes as banked (use anytime, costlier for OpenAI) or immediate; he has ~10 banked across accounts. Claude resets only refill the percentage; dates stay, so burn fast if your normal reset is near. Mindset: unused weekly allowance is money lost — the opposite of API-price frugality. Predicts subsidies may push usage to off-peak hours.
- [29:11] Using tokens well. References his video on coding with one hand (injury): less app switching, not watching threads, coding more while at the computer less. Key question: how can more tokens let you care less? Bring the agent in as early as possible and let it run as long as possible.
- [30:21] "De-risk both sides of the merge button": before merge, agents should address as many problems as possible — he estimates only 10–15% of his tokens go to writing code and 85–90% to verifying it; lowering PR defect odds from 5% to 1% frees huge attention. After merge, reverting must be fast — if undoing a bad change takes over ~15 seconds, fix your systems before vibe coding. (Brief rant at a chat comment comparing subs to Netflix.)
- [33:06] Third phase: knowing what you want. Bring the agent in when you start thinking, not when done; once an agent found a "stupid simple" solution to something he'd mulled for three weeks. Not "stop thinking" — find out whether something is worth thinking about. Give the agent the problem, not your solution (e.g., paste a bug screenshot and say "fix it"); if it fails, the problem genuinely needs your thought. Compares to managing people: hand out problems, not solutions.
- [36:09] Extend the agent's span from first hearing of the problem to merge (eventually letting it merge); your job becomes talking to users and handling failures. "Don't outsource thinking, scale it." While one agent works (possibly hours across review cycles), start the next task.
- [38:35] T3 Code workflow: he finds alternatives unusable beyond ~3 threads. Threads are tasks/to-dos, not histories; "settle" makes finished ones disappear — aim for an inbox-zero sidebar where everything is running or gone. Treat "thread is up" as "not my problem now".
- [41:13] Live: requests a minimal message queue feature (pending message sent after the next tool call, or "steer" to send now), pointing to Codex as reference. Tip 1: choose which machine runs a thread (repos with the same origin group across machines; Linux boxes by default, Macs for mobile/computer use); never run long work on the laptop he'll close.
- [42:43] Live: screenshots T3 Connect device settings and describes the problem (disconnect looks permanent, should be a toggle; remove missing when update shows; removal should be clearly destructive) plus ideas; tells the agent to implement if confident, otherwise produce HTML mocks via his skill. Lesson: describe the problem, offer ideas, allow direct action or options.
- [44:11] Tip 2: Cmd+Enter sends the prompt in the background and keeps you in place. He only checks threads that show done or needs input. Settings has auto load balancing across connected servers.
- [45:14] "Agents can be multi-threaded; humans are single-threaded" — you're the bottleneck; minimize how often and how early agents need you.
- [45:43] Example: asked how hard paragraph-chunked streaming would be (wanted to drop it if there was friction); then "build it, file a PR and spin up a Tailscale environment for me to try", then "babysit this PR". Put everything needed in the prompt so the next time you open the thread you can merge; with merge conditions given, merged threads vanish — about half his threads are archived without him reading the final message.
- [47:52] Agents stepping on each other: T3 Code starts each new thread in a git worktree by default; models now handle worktree/branch conflicts themselves (new branch, clone, etc.). Auto-settle after 3 days of inactivity (he uses 7); snooze for later; working threads shown semi-transparent so attention goes to done/input threads. Don't watch agents work; if one fails, ask it why.
- [50:12] Using tokens "poorly": he dismisses the worry that agents install malware more than humans do. Use tokens instead of your brain for questions: understand a teammate's hard PR, catch up on a colleague's rewrite, pick which PRs to focus on, find a lost email across five inboxes (ChatGPT), have Codex collect his medical records from portals and inbox while he fires more prompts in T3 Code.
- [52:22] Why T3 Code for this: prioritizing sidebar, completed work disappears, reliable search, and one sidebar across many machines (MacBooks, servers "Alvin", BB1, cloud) plus phone app. Without Tailscale, free T3 Connect allows 3 devices; with Tailscale you connect directly. Setup on a box: `npx t3 connect` (sign-in link) or `npx t3 serve` (Tailscale, built-in), or tell your agent to set it up as part of box setup.
- [54:51] If you don't sometimes ask agents things they obviously can't know (like googling "where are my keys"), you're not offloading enough. Example prompt to burn leftover quota: use many sub-agents to scan his GitHub and local unfinished work for side projects worth reviving. Then triages threads live: settle, kill and archive, ask "how far along is this, is the Tailscale dev server up, file a PR and babysit", "where is this PR at and why merge it".
- [57:08] Shows a real working-session sidebar with 12+ threads across five Claude subs, still not exhausted; went to bed and processed them like an email inbox in the morning (merge, follow up, or discard). Some ran 30 minutes, some 18 hours. Agents are good at triaging large PR backlogs.
- [59:08] Tokens while sleeping: move dev work to an always-on remote box — an old PC/laptop with Ubuntu, Tailscale and CLI proxy (residential IP), connected through T3 Code. Cheapest: a free hand-me-down with ≥8 GB RAM and ≥4 cores. Mocks renting a VPS (e.g., ~$275/month for 32 GB/16 threads vs ~$700 to buy) — worse value and a ban-prone IP. Power draw is small (~60–80 W worst case); coding agents barely use CPU (his 32-core box near 0% with six threads).
- [1:02:03] Avoid macOS for heavy parallel agent work (file system and security policy bottlenecks); Linux on old hardware beats a Mac for this. Facebook Marketplace for deals. Heavy local CI (Rust builds saturating cores) is solvable: run CI on GitHub or Blacksmith/Depot, a separate CI box, or a queue. A teammate moved CI to the Blacksmith CLI to relieve RAM.
- [1:04:11] The fun is the new engineering problems (CI timing, core usage, parallel work on one box), not checking your phone. He kicks off threads before dinner, in game lobbies, while skating. A teammate set up a remote Linux box and found it great. Close: burn tokens while subsidies last; he may do a video on how subsidies end.

---

## 6. Your prompts should feel delusional

- URL: https://youtu.be/DkNUoPbqdQ4 (title was unknown in the request; recorded from the page)
- Channel: Theo - t3.gg
- Length: 23:38
- Uploaded: 2026-12-05
- Description links: https://soydev.link/blacksmith (sponsor Blacksmith), source tweet https://x.com/poteto/status/2126754224843473374, https://soydev.link/sponsor-me, https://t3.gg/ (plus twitter.com/theo, twitch.tv/theo in the channel links)
- Description (summary): ask agents for things that feel impossible, because agents are now that good.
- Chapters: none in the description; YouTube's auto chapters appear only in the transcript panel:
  - 0:00 The philosophy of delusion
  - 1:27 CI infrastructure and cost
  - 3:37 Testing purge case study
  - 5:35 Setting up agents for success
  - 7:58 Optimizing data load
  - 10:41 TypeScript and Rust migration
  - 13:09 Benchmarking AI agent output
  - 14:00 Mobile app performance wins
  - 15:47 Iterative refactoring strategies
  - 16:57 Warm resume latency fixes
  - 17:57 Replacing git for speed
  - 18:21 Reviewing the psychosis score
  - 23:23 Final takeaways
- Screenshots (in `screenshots/`, 1195×672, auto-captions visible):
  - `v6_00m32_lauren-delusional-prompts-tweet.png` — the source tweet by @poteto with the four example prompts
  - `v6_04m15_test-purge-prompt.png` — T3 Code thread "Purge Low-Value and Flaky Tests": his prompt and the 178-agent Haiku classify swarm status
  - `v6_05m20_test-purge-pr-diffstat.png` — resulting PR: 1,895 files, +5,771 / −258,735
  - `v6_10m05_thread-load-85pct-pr-table.png` — merged PR "opening a thread loads 85% less data": per-thread before/after KB table
  - `v6_13m20_ts-rust-goal-progress.png` — Neon's TS Rust goal dashboard (native size, WASM size, speed vs Bun/tsrs)
  - `v6_15m25_mobile-reopen-benchmarks.png` — cold reopen / warm resume benchmarks on iPhone, iPad, Android across 11 waves
  - `v6_18m45_replace-git-worktrees-prompt.png` — the "replace Git for worktrees, boil the ocean" prompt and the agent's analysis
  - `v6_22m15_psychosis-score-mitigating-factors.png` — the agent's "why 7.5 and not 10" section of his prompt-delusion rating
- Transcript: available, read complete (0:00 → 23:31, 181 segments)

### Notes

- [0:00] Instead of fighting hallucination, push agents to do things that seem impossible. Prompted by a tweet from Lauren (@poteto): prompts should feel a little delusional — e.g., make it 100x faster, delete half the codebase without breaking anything, turn every past bug into a property test, find all implicit invariants and prove them or find counterexamples.
- [0:44] He had Neon review his agent history and score his "psychosis": 7.5/10 overall, up to 9.5 in some categories, plus a jab at his sleep schedule. The video shows real, practical examples.
- [1:27] Sponsor segment (Blacksmith): don't self-host CI; CI load is bursty (T3 Code CI peaks ~550 vCPUs, e.g. on Nov 30) so you either queue slowly or pay for idle machines; customer data shows queue P95s and jobs waiting >1 min dropping sharply after moving.
- [3:37] Example 1 (low-risk): purging over half of T3 Code's unit tests after flaky tests broke releases. Prompt (paraphrased): angry about useless, slow, flaky tests; remove every test without clear signal; estimate half can go; target categories (slow tests, timers, basic DOM/JS behavior, things types already guarantee); identify categories, then send a swarm of Haiku 5.5 sub-agents/workflows to find deletable tests; don't return until a PR with a massive reduction is ready; tests must run faster with more signal. Triggered his "full stop" skill.
- [4:59] Sent ~14:56, PR up ~16:42. He asked for a Thanos-snap GIF in the PR description. ~260k lines deleted with no issues; contribution quality improved. Tests don't affect users, so it's a safe place to start; revert and learn if it goes wrong.
- [5:43] For bold prompts, agents need everything to verify their work (run the app, click through it, use realistic data) — not just a few commands. Ask the agent what it's missing to test end to end. Mine your own history: collect examples of agent failures, have an agent find similar cases across all history, turn them into synthetic threads as an eval, iterate until fixed. This lets agents run longer and bother you less.
- [7:51] Example 2: cut app/thread load data by ~80% (T3 Code over bad mobile connections). He already had benches with real data. Prompt (paraphrased): still unhappy with data needed to open a thread or load the app, especially on mobile; iterate until ~80% reduction; use his "council" skill to brainstorm and approve cuts; be bold; aim for ≤~300 KB to see the app; maybe build on his open PR that folds all but the final turn. Sent 6:53 a.m., done 8:22 a.m.
- [9:38] Results on seven real threads copied into a test DB (contributors' real T3 Code databases feed the dev loop): new thread 520→393 KB; thread 1 1.4 MB→200 KB; a 71-child-thread case 3 MB→293 KB; total 8.5 MB→1.2 MB (−85%). Now more models of this tier exist (Neon, Fable), and one often finds what another misses.
- [10:41] Example 3: TS Rust port, a thread that ran ~1.5 weeks. GPT-6.2 Sol and Astra made no progress; Opus/Fable did better; Neon dominated — try Neon first for performance work. (Subscribe plug.)
- [12:13] Used `/goal` (useful for Gemini models, which stop early; Anthropic models need it less; OpenAI models fall apart after ~1 hour). Goal: iterate until (1) binary/bundle size is half the Go version, (2) WASM bundle half the current one, (3) faster than both Bun check and tsrs.
- [13:09] It kept going until he stopped it to save tokens. Visualization: package 6.1x smaller than public tsc-rs and 31.5% of Go tsc; WASM much smaller; full-speed build won every benchmark; a compact variant was close but not yet winning.
- [14:00] Example 4: speed up T3 Code mobile app resume. Opus plateaued at ~8%, Fable ~20%, bolder Fable ~30%, short of 50%/80% targets. Neon (told to keep or discard existing code as it judged) returned after 12 hours with up to ~86%: iPhone 17 Pro sim cold reopen −71%, iPad −83%, warm resume −83% (4.5 s → 0.7 s); per-wave trajectory charts.
- [15:47] He asked Fable why Neon succeeded: Fable had only measured cold launch, never built a bench for his actual complaint (reopen after sleep). Lesson: start delusional explorations by building a way to measure the target.
- [16:24] Catch: Neon's PR added ~36,000 lines; probably won't merge. But it's a reference proving what's possible. He gave it to Fable: extract the biggest wins into small PRs. Within an hour: a ~300-line warm-wake fix (−68% on Android sim, >4 s → <1.5 s), ~1/100th the size with most of the gain, merged; more agents are mining other wins. Unmergeable exploratory "slop" still steers future agents.
- [18:13] Agents underestimate what's feasible because training data predates cheap rewrites; nudge with words like bold, "boil the ocean". Example prompt: Git isn't the right tool for creating T3 Code worktrees; explore alternatives, even a custom Rust virtual file layer, especially for Mac performance.
- [19:16] The psychosis report: "boil the ocean / scope amnesia" 9.5 — reacting to minor annoyances by proposing to replace foundational infrastructure (TSC replacement, Git for worktrees, his own VCS for Lakebed, a LAN music player, setting up a whole computer via IP-KVM, a game from scratch "Slopfarmer", a Chrome replacement). Habit of arbitrary-number/Thanos-snap prompts (cut 80%, usage tab 90% faster — landed, cut T3 costs below $1,000, improve every metric). Noted his "council" skill and calling Gemini "the jester"; a design-video glow-up he hated, then demanded the council score ≥9/10 on taste categories (worked 11:37 p.m.–4:43 a.m.).
- [21:39] Sleep data: most prompts around 2 a.m. (386 between 2–3 a.m. over five months, one at 10 a.m.).
- [22:02] Why 7.5 not 10: he's "lucidly delusional" — asks agents to push back ("how insane is this?") and cuts scope when shown trade-offs; and reality keeps rewarding him — PRs really cut >50% of tests, slashed payload, sped up the usage tab; a reverse-proxy handled 10,000 simulated tunnels in 850 MB; a signed universal macOS app of Slopfarmer compiled.
- [22:59] Takeaway: with agents happy to take long, hairy tasks, not using them for bold goals is a waste. Asks viewers whether they push models beyond routine tickets.

---

## 7. Opus is back on top?

- URL: https://www.youtube.com/watch?v=ezKv7ToxU60
- Channel: Theo - t3.gg
- Length: 41:46
- Uploaded: 2026-12-21 (US Pacific)
- Sponsor: CodeRabbit (2:08 to 3:35)
- Transcript: automatic, read complete on 2026-12-23; the screen was read from 23 stills, not from the running video
- He had early access to Opus 5.6. Everything below is his opinion or his own measurement, not checked here.

### Notes

- [0:00] Disliked Opus 5.6 at first, then found how to use it. Verdict: Anthropic caught up, and it is the best general model if you can pick only one.
- [4:12] On Artificial Analysis data Opus 5.6 leads. At xhigh it costs about the same as GPT-6.3 Astra xhigh and scores higher, and it beats the best Fable run for less than the cheapest one. Sonnet 5.6 is a little expensive for what it is. Both use many tokens.
- [7:08] CursorBench differs: Astra high beats every Opus effort except max, and max is too expensive.
- [7:59] Feels very slow next to Astra: more tokens per result, slower between steps, and a poor sense of how long background commands take. Better than 5.5 at time estimates, above all with a deadline.
- [8:49] Better vision. It cannot process audio, so it asks Astra about the timing of the videos it edits.
- [10:27] Design: uses vertical space as an experience, with effects driven by scroll. With the design skill on, the output varies much more and has small interactions. More creative than other models; Astra is slightly more refined. He gets good results from the two iterating on each other.
- [12:00] Checks its own work more, so it is a clearly better reviewer, still less thorough than Astra.
- [12:47]–[15:06] Main complaint: how it reports. Replies lack context and do not say what it did, what it found, why it matters and what comes next. Astra and Gemini Neon did so by default on the same prompt.
- [15:06] It fills pages, apps and code with needless copy.
- [16:10] Performance work is now ahead of Neon. His TypeScript compiler in Rust got about 4.5x faster and about 4x smaller. It ported that compiler, then V8, to Rattle, a new Anthropic language.
- [18:10] An audit of T3 Code for 10x wins, run as a swarm: 27 of 36 PRs merged.
- [20:35] A loop with the exit bar "would do well on Steam" ran four days unattended, because the model never judged the bar met. It missed that the game ran at 3 FPS in the cloud environment.
- [21:22] It patched a build without its source for a long time before saying it had no source.
- [22:14] With many subagents it lost track of what to tell him: it said it would send a URL and never did.
- [23:46] Turning point: he deleted most of his CLAUDE.md (tone rules, coding preferences, subagent use, interface preferences, computer use) and kept a short part on who he is and how he likes PRs. The work got much better. He does not know which lines caused the problem, and urges people with a long CLAUDE.md to do the same.
- [25:16]–[34:17] The game Slopwater: about 20 short prompts after the unattended run, in browser and Unreal versions, sound included. One creature closely resembles the game Keeper, which he puts down to training data.
- [34:17] Against Astra in 3D: better sound, slightly better animation and variety; more small mistakes (missing textures, invisible walls) and very poor human figures. Suggests Opus to orchestrate and Astra to implement.
- [35:52] In a benchmark, Opus 5.6 ran with only read and search while the 5.5 runs had a shell, which cost it over 10% of the score. It said so late, in the middle of a paragraph.
- [36:33] Avoid max. He mostly uses high, sometimes xhigh.
- [37:22] Very poor at copy; do not let it write product text.
- [38:15] Goes further than Astra on hard work, stays focused and solves performance problems the others cannot. Communication is a slight step back from 5.5.
- [40:32] His default becomes Opus 5.6 high.
