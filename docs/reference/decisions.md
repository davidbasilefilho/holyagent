# Decisions

This page says why HolyAgent works the way it does. Read it when a choice looks odd, or before you propose to change one: the alternative you have in mind may already be here, with the reason it was not chosen.

Each entry gives the decision as it stands today, the reason, and what was tried or left out. Pages in the [guide](../guide/usage.md) say how to use each thing.

Some words come up all the time. The **root** is the main agent, the one you talk to. It hands work to **specialists**. An **Intent** records what you asked for, and an **Assignment** is one bounded piece of it.

Many of the reasons come from **the audit**. HolyClaude, the project before this one, ran one very long session, and we went through all of it: 299 launches of a specialist, 326 Assignments and about 397 commits. Its findings are cited by id, such as (`mechanisms-3`). Figures marked as estimates were not measured exactly.

## The ideas behind everything

- **Your change has to be mergeable.** When rules conflict, what the repository needs to merge comes first, then your standards and the project's patterns, then HolyAgent's defaults, then the agent's own. This order settles real conflicts and adds no step.
- **The root plans and judges, and specialists do the work.** The root talks to you, accepts results and owns version control. It runs no heavy checks itself and does not poll. A notice that something finished is what wakes it.
- **The root writes to you only when you need it:** for a decision, for a blocker only you can clear, and for the final report. It also acknowledges each message you send. Everything else is in its task list, which it writes first and updates at every step.
- **Evidence before acceptance.** Work is accepted on a report that supports each criterion, never on a claim.
- **Rules are text, not barriers.** Agents get a rule with its reason. A program steps in only where a mistake cannot be undone.
- **Text follows the repository.** Pull requests, commits, docs and instructions are in English unless the repository says otherwise. The root speaks to you in the language of your last message.

"Merge-ready" also means good code on the final commit, beside passing checks, the required reviews and answered threads. One read of the whole diff, in proportion to the risk, decides that. After a later push only the new part is read, and a matter of taste never holds a pull request.

## Specialists

### Ten base agents, shaped for each task

There are ten base agents, the same on Claude Code, Pi, Codex and the Antigravity CLI (`agy`): four capabilities in up to three tiers.

| Capability  | What it can do                                                | Tiers                 |
| ----------- | ------------------------------------------------------------- | --------------------- |
| `reader`    | Read, search and run commands. It has no edit tool            | light, default, heavy |
| `writer`    | Also edit files                                               | light, default, heavy |
| `visual`    | A writer that also drives a browser or the screen             | default, heavy        |
| `inspector` | Drive a browser or the screen, with no edit tool and no shell | default, heavy        |

There used to be a fixed agent for each of the eighteen roles. The root had to fit every task into a role, and each role repeated the same conduct in its prompt. Now the agent file sets the tools and the model, the root sets the effort at launch, and the method for each kind of work is a short reference in the `methods` skill. The brief names those files by path, because finding them through the skill cost each specialist an extra step.

- **The capability is the boundary.** Someone who judges a render takes the inspector, never the visual agent, because a reviewer that can write could change what it judges.
- **The old names are gone.** They stayed for one version as aliases, and every session paid for listing them. Old records still read, and `assignment dispatch` prints the base agent for them.
- **Each host gives a tier its model in its own way.** Claude Code's agent files name a model and an effort. On Pi the launch passes them, from the route of the Assignment's role, so `pi.routes` means what it always did. On Codex each agent's profile fixes them, from a row the route table already had ([Native Codex](routing-evidence.md#native-codex)). On `agy` a heavy agent takes the model you picked for the conversation and the others Gemini Helium, because an agent file there cannot name a model. No host needs a second subscription, and no number was invented for a tier.
- **Codex cannot hold a reader back.** An agent file there cannot limit the tools or the sandbox ([custom agents](https://developers.openai.com/codex/subagents), read 2026-12-26), so a reader and an inspector are told not to edit. On Claude Code, Pi and `agy` they have no edit tool.

### Which model each tier runs

| Tier    | Model and effort     | Index | Plan cost of a task |
| ------- | -------------------- | ----- | ------------------- |
| light   | Sonnet 5.6 at `low`  | 52.2  | $0.0066             |
| default | Opus 5.6 at `low`    | 63.2  | $0.0126             |
| heavy   | Opus 5.6 at `medium` | 63.4  | $0.0142             |

The maintainer chose this on 2026-12-22. Haiku 5.5 left the tiers: at `xhigh` it scores 37.9 for $0.0142, and its plan cost had risen 12 to 15 times in eight days with no reason given. Heavy ran at `high` until 2026-12-26, when he set it to follow the root's own effort, so that a change to one changes both. These are choices for the current models, and new ones can change them.

Know the limits of these numbers. The index of the 5.6 models is an estimate, and the arena boards had not been read again for them. [Routing evidence](routing-evidence.md#claude-code) shows how they were derived. The root's own effort and the routes of Pi and Codex are separate, and `low` is not used there.

Two tiers share a model, so a record's tier is never read from its model. An agent's instructions follow the family of the model it runs, so a new model brings its text along.

**The agents use the aliases `opus` and `sonnet`, not full ids.** Claude Code 2.1.354 resolves them to `claude-opus-5-6` and `claude-sonnet-5-6` on the Anthropic API (checked on 2026-12-21). A full id would hold 5.6 on an older Claude Code. But it would stop `ANTHROPIC_DEFAULT_OPUS_MODEL` from working, which is how you run the root on Sonnet and how you pin a model on Bedrock, Vertex and Foundry.

### The root picks the tier, and nothing refuses it

Earlier versions refused to start a specialist on the root's own model. The maintainer asked for that guard to go. The root's text says what each tier is for, by kind of work and without benchmark numbers, because a number reads as a rule and the benchmarks do not measure these tasks. It says `heavy` is for work that really needs it.

### The root delegates only what repays another agent

In the Claude 5.6 family, the root hands work over when it is long enough or independent enough to be worth opening another agent. What it does hand over runs on light when light will do. The earlier rule told it to spread every bounded piece over light agents.

### Every specialist lists its tools

Writers and visual agents used to inherit every MCP server and connector of your session. On an account with many connectors, that cost each writer call about 35,000 tokens: over one day, writers started at 65,000 tokens of context and readers at 30,000.

Now a writer has only built-in tools, and a visual agent also has the visual servers HolyAgent names. The root keeps all your servers, and does the rare piece of work that needs one.

Specialists with a shell also get Monitor. HolyClaude told them to use it without giving it to them, which ended in 19 failed calls and polling loops. (`tool-use-3`)

### HolyAgent does not decide whether to resume a specialist

`assignment dispatch` and `plan` always name a new specialist. Whether to continue one that has finished is left to the model and its host, which can see the live session, its context and its cache. A file cannot.

An earlier version did match new work to idle specialists, because the audit had found 299 starts against about 10 real resumes. That matcher and its `HOLYAGENT_REUSE_TTL_MINUTES` setting are gone. A repeated Assignment still goes to the same provider, which keeps its prompt cache and is not agent reuse ([routing](../guide/routing.md)).

### Parallel by default, each writer in its own worktree

Writers with separate files but one checkout still shared a build and a branch. One rebuild or failing test held up the others. So the root creates a Git worktree for each writer when it starts and removes it once the pull request is merged. Work goes one after another only for a real dependency, overlapping files, one shared resource or the machine's budget.

Specialists run the tests of what they changed, and the full suite runs once for each branch. A file that many changes touch has one owner at a time, and generated files are rebuilt after a merge, never merged.

### Agents search with what the machine has

HolyAgent used to bundle ripgrep and fd, then to require them. The maintainer asked for both to go. An agent with a shell uses the machine's `rg`, `fd`, `grep` or `find`, and always gives `rg` a path, so it does not wait for input. On Claude Code, Grep and Glob are there too. Versions differ between machines, and that is accepted. Pi ships its own [search tool](../pi/search.md).

## Reviews and evidence

### A review costs what a miss would cost

One round of the benchmark had five sibling designs. A third of its extra cost went to one review for each design, and another third to repairs by five new writers. So:

- **Similar items share one independent review**, at the depth the work deserves: Exploration for prototypes and variants, Routine for work meant to ship. Critical work keeps a review for each item.
- **Each writer checks its own work first.** Only blockers with evidence go back, to the writer that built the item.
- **The root runs no probes.** A browser attempt or a data check goes to a light specialist, and the root judges what it brings.

The rules only reviewers need are in a reference that every review reads, so other specialists do not carry them. The mergeability rubric stays in every specialist that writes or reviews code.

### Built-in reviews come first, on committed changes

A code review starts with Claude Code's `/code-review` and a security review with `/security-review`. The same specialist then does its own review. In HolyClaude the built-in was a separate pass, so all code was reviewed twice and reviewers were 41% of all starts. (`mechanisms-1`)

The built-ins read commits, so the order is a local commit, the review, repairs as new commits, another review and then the push. Since 2026-12-22 the Claude 5.6 family runs `/code-review` only the first time, and reads the repair itself. `/security-review` still starts every security review.

### The root judges short evidence, not raw logs

It reads a trace, a quote, a screenshot or a summary a specialist made. Long logs stay with the smaller models. Reviewing prose and instructions is a matter of judgment, so it runs on the default tier and not on light.

### The root has the last word on how something looks

Accepting a design on a reviewer's word alone made a second model the judge. Now the root reads the reviewer's final captures at the agreed sizes, against the checklist of the platform's design skill, and decides. The reviewer informs it. The root looks only at those captures, which keeps its context small.

What counts as a real defect is written once, in `shared/materiality.md`, and copied by the build. Five copies of it had drifted apart.

## Assignments and records

### Three calls for an Assignment

`assignment dispatch` creates and reserves it, `assignment record` notes who took it, and `assignment close` finishes it and can accept it. HolyClaude needed four or more, and its checking steps ran zero times in 326 Assignments. (`tool-use-8`, `mechanisms-5`, `mechanisms-6`)

Accepting reads the `evidence:` block of the report. The CLI refuses if a blocking criterion or a required label has no support.

### Work the root does itself can be recorded too

`assignment start <id>` marks an Assignment as direct work, with no invented agent id. It is optional, because a ceremony for a small edit buys nothing. The same rules for closing and accepting hold.

A review, or anything with `independentFrom`, is refused there. The root arranged the work, so it cannot give an independent opinion on it.

An Assignment can own the whole work tree with the path `.`, or a target in a linked worktree. An operational writer is still refused when its targets overlap another running writer's targets or files, in any work tree.

### Records change when another session would need them

One long session made 812 calls from the root, 239 of them only to keep records, and each one read about 250,000 tokens of context again. The habit now is to run steps in one shell call when the next needs only the result of the one before, and to drop steps that add nothing. A step whose result needs thought ends the call. There is no limit on the number of calls, because a limit would push aside steps that matter.

Records change when someone else would need it to pick up the work: the goal or a decision changes, a merge lands, a blocker appears or the turn ends. Two details make that easier. `assignment create --id-only` prints only the id, and the evidence lines of a report can start with the number of the criterion (`1:`).

### An Intent comes before the first commit

Three sessions in one day made some thirty commits and five pull requests and recorded none of it. No rule said when to create an Intent, and the session start told them to "otherwise leave it". The root now creates one before the first commit, push, pull request or deploy. A question, a read or one small fix with nothing left after it needs none.

`vcs commit` and `vcs pr` say when no Intent is in use, and still run. Refusing a pull request was proposed too, but it would block a simple request over bookkeeping.

**The state branch is pushed from the cloud too.** A cloud session may push one work branch and needs explicit permission for any other. One session left its record out for that reason, and a record that is not pushed is lost with the container. So choosing the mode `branch` in your own repository counts as that permission, for the state branch alone, and the question that sets the mode says so.

### An Intent has one status, and it is replaced

One Intent had collected 50 dated "assumptions" that were really status lines, and the status at session start had grown to 25 KB. `intent update --status` now replaces one field: the next action, the open pull requests and the blockers. The session start shows counts of requirements and assumptions, and `intent show` has the lists.

After a resume or a compaction the requirements are shown in full, up to the size limit, because they are your words and must not get lost.

### Open work from other sessions is settled first

When the session start lists Intents the session does not use, the root reads each. It closes the ones that landed or were replaced, continues the one you are asking about, and asks about the rest in one question. The hook only tells it. Closing takes someone who has read the evidence.

## Cost and context

### HolyAgent sets the compaction window

Setup writes `autoCompactWindow: 400000` and `env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "97"`, wherever they are unset. Claude Code then compacts at 367,000 tokens.

**Why.** Each call reads the whole context again. In HolyClaude the root grew to about 784,000 tokens, was compacted four times and threw away about 2.9 million cached tokens. Three later sessions reached 365,000 to 747,000 tokens a call. (`cache-reuse-3`)

For a while setup left this to Claude Code, which had announced a window near 400,000. That turned out to be an experiment on some accounts. Measured on 2026-12-07 with Claude Code 2.1.337 in cloud sessions:

| Settings                                              | Effective window | Compacts at |
| ----------------------------------------------------- | ---------------- | ----------- |
| An account in the experiment (400000)                 | 380,000          | 367,000     |
| An account outside it                                 | 980,000          | 784,000     |
| `autoCompactWindow: 380000` alone                     | not recorded     | 288,000     |
| `autoCompactWindow: 400000` with the override at `97` | 380,000          | 367,000     |

So the override is what brings the threshold up to Auto's figure. A later session with HolyAgent's settings compacted at 366,825 to 370,260 tokens. An older per-model window of 450000 is removed if setup wrote it and it is unchanged.

**A hook cannot do this.** On 2026-12-11, with Claude Code 2.1.345, a window written into the settings of a running session changed nothing. It has to be there before the session starts. So the session start only reports: in a cloud session with no window set, one line says that it compacts at the model's default and how to fix it.

**In a project's shared settings, setup asks.** These two keys would change every collaborator's sessions, so they are written there only with `--compaction apply`. `--compaction keep` records your no, and also silences the line about a larger window of your own.

**A setting that beats the window is reported, not fought.** That is a per-model `/autocompact <tokens>`, `autoCompactEnabled: false` or `CLAUDE_CODE_AUTO_COMPACT_WINDOW`. One line names it and suggests `/autocompact auto all`. Moving the root to a smaller model variant is not possible, since Opus 5.5, Sonnet 5.5 and Haiku 5.5 have none.

### Setup sets the root's effort, and then it is yours

Each run of setup writes `effortLevel` for the models the root may run on: `medium` for Opus 5.6, `high` for Opus 5.5 and Fable 5.2, and `xhigh` for Sonnet 5.6 and 5.5. The root plans, judges and accepts, and Claude Code ignores the effort in its agent file on the main thread.

**Opus 5.6 went from `high` to `medium` on 2026-12-24.** The behavior suite ran 39 times at each level and passed 36 times at both. `medium` cost 9% less and took 15% less time. Those tasks are small, and every designbench score so far is at `high`, so its effect on a long design task is not measured ([the figures](routing-evidence.md#the-roots-effort)).

**These are the only keys setup writes over a value of yours.** It reports each one (`~ ... replaced "x" with "y"`), and `--dry-run` shows it first. Setup writes them in your user and local settings, never in a project's shared ones.

After that, change them freely. Nothing reverts them between runs, and nothing nags about a different value. Only a level that an earlier setup wrote, and that HolyAgent has changed since, gets a line in `doctor`. `doctor --fix` and the repair at session start keep your choice, as does `setup --keep-effort`. `--undo` removes a value only while it is still the one setup wrote, and cannot bring back the one it replaced.

### Specialists cache for an hour

Setup writes `subagentPromptCacheTtl: "1h"`. It was five minutes until 2026-12-25, because one audited run had no longer pause. Real use has them: a specialist waits for long commands, and each wait past five minutes wrote its whole context again ([the figures](cache-and-workflows.md#keeping-the-cache-warm)).

### No prompt talks about cache or cost

HolyClaude told the model to think about cache lifetimes. Now the layout takes care of it: what never changes comes first, and nothing changes the system prompt, tools or agents during a session. (`mechanisms-9`, `root-conduct-11`, `cache-reuse-9`)

For the same reason no instruction asks a model to "think carefully". The route sets the effort.

### A wake with no news ends in one line

On one long session, 21 wakes from GitHub alone took 6.5 calls each, at about 225,000 tokens of context. That was a fifth of everything read again. Most were checks still running, or a merge the root had just made.

So the root reads the checks once, when they have finished. After a merge it follows up only when the merge should produce something, such as a release or a deploy, or when a later step waits for it.

### A fresh session is offered at a natural break

When a delivery ends and the next work is unrelated, or the context has grown, the root says once that the work can continue in a new session. A fresh one starts near 60,000 tokens, against 225,000 to 290,000 for the long one. It is a remark, not a question, and has no size rule.

### The session start reads little

HolyClaude loaded every record each time. With 326 Assignments that took 11.6 and 11.9 seconds against a limit of 10, and twice the session got a 77-character message instead of its state. It also added 8,400 to 9,900 characters of rules at each of four compactions. (`mechanisms-7`)

The hook now reads only open Intents and limits its text. It adds the rules only when the root is not the main agent ([hooks](../guide/hooks.md#session-start)).

## Hooks

### No guard on commands or files

HolyClaude ran a guard before every shell command and file write. It started a program for each of 11,949 shell calls, 1,456 seconds in all, and denied 114. An estimated 78% of those denials were wrong: `.git` named in a `tar` exclude, or a `git apply` to a scratch copy. It also let everything through when Bun was missing, and any interpreter got around it. (`mechanisms-3`)

A later hook that denied `git commit` and force pushes went the same way. The maintainer chose instructions: no false denials, in exchange for rules that rest on the text. The root commits through `holyagent-cli vcs commit` in Claude Code, never force-pushes or pushes to a protected branch without your approval, and never works around a denial. Specialists write nothing to version control.

There is no guard on starting specialists either. (`mechanisms-11`)

### No question before Git that throws work away either

The development versions of 0.5.1 had one more hook. It showed the permission prompt before a hard reset, a forced clean, a force push and the like. It interrupted work that was already asked for, and a session stood still until someone answered, so the maintainer had it removed.

The rule stays in the instructions: the agent runs such a command only for a step you asked for. Claude Code's own permissions and its auto mode still apply. To be asked every time, add a rule such as `Bash(git reset --hard *)` to `permissions.ask` in your settings ([Claude Code permissions](https://code.claude.com/docs/en/permissions)).

### No hooks that only watch

Hooks that recorded each specialist's start, stop and effort cost about 1,281 program starts and 326 seconds, to feed a check that never ran. (`mechanisms-4`) One came back, much narrower: `agent-launch` records the agent's id after a launch that `assignment dispatch` prepared, so the root does not spend a call on it. It allows and refuses nothing. The check that the model that ran is the one requested is gone.

### Workflows are written on the spot

HolyClaude used workflows zero times and started parallel work call by call. Now two or more Assignments that belong together run as one [workflow](cache-and-workflows.md#running-several-specialists-at-once), so the root wakes once. The plugin ships no ready-made scripts, since the point is a script made for the work. (`cache-reuse-7`)

A script runs without a prompt when every `agent()` call names a HolyAgent specialist as a plain string. Anything else asks you. The hook reads the script with a real JavaScript parser, because a hand-written one was fooled again and again.

## Git and pull requests

### Commits go through the CLI

Nearly every commit and pull request of HolyClaude carried a trailer or a "Generated with" line. `vcs commit` cleans the text and refuses text about you or the agent, and the `commit-msg` hook does the same for commits made by hand ([commit authorship](../guide/commit-authorship.md)). (`stacks-vcs-4`)

`holyagent-cli vcs` has only the three commands that carry a rule: `commit`, `pr` and `identity`. Branches, pushes, merges and CI are plain Git and `gh`. It once also committed through GitHub's API, which cloud sessions block and which made signatures vary.

### Claude Code's Git instructions stay on

Setup once suggested turning them off with `includeGitInstructions: false`. But that also changes your sessions without HolyAgent, and the two texts mostly agree: no hook bypass, no secrets in commits, no destructive command without a request. The root's rules say who wins in the four places where they differ:

- commits and pull requests go through `holyagent-cli vcs`;
- once you asked for something to be delivered, committing, pushing the branch and opening the pull request are part of it. Merging, force-pushing and pushing to a protected branch still need your approval, and an answer, a plan or a draft is not committed;
- the pull request follows the repository's template, or says what, why, how it was checked and what remains;
- branches follow the root's naming and worktree rules.

Setup says nothing about the key. `--git-instructions apply` still writes `false` where it is unset. If you ever meet a conflict this order cannot settle, that is the setting to use.

### One reason for each pull request, stacked only when needed

A pull request goes to the integration branch and has one reason to merge. Small related changes are commits in it. A piece gets its own only when it can merge alone and gains from that. It is stacked on another only when it needs that one unmerged. The maintainer set this on 2026-12-19, so that a repository gets stacks without a crowd of tiny pull requests: "mergeability is king still".

Commits on a branch are small Conventional Commits, which are easy to review and bisect. Pull requests are squashed by default. The repository's own conventions and settings come first.

### Delivery has one owner

The `babysit` skill takes a finished change to where it must go: it proves it, opens the pull request, follows checks and reviews, and can take over someone else's with credit to its author. It merges only on your words. CI is watched with one command, `gh pr checks <n> --watch`. (`stacks-vcs-6`)

### In a cloud session, the main checkout stays where it was

A cloud session starts on a branch such as `claude/<name>`, and its panel shows the diff of that checkout. One session left it 31 commits away from `main`, and the panel offered a pull request of +54,746 lines that nobody wanted (seen here on 2026-11-09).

So the root works in a worktree, on a branch with a proper name, and leaves that checkout alone. If the push is refused, it asks whether to use the assigned branch. No session tool can rename the label. A notice says so when the checkout has moved, and blocks nothing.

## Where records live

### On a branch of their own, or where the project allows

HolyClaude committed its records with the work: 328 of 397 commits only moved records, carried by 335 pushes. (`stacks-vcs-1`) Then the records rode along in the work commits, and every stacked branch conflicted over them.

Now the project chooses a **state mode**:

| Mode     | Where the records are                                                       | For whom                                             |
| -------- | --------------------------------------------------------------------------- | ---------------------------------------------------- |
| `branch` | On their own branch, `holyagent/state`, in one worktree shared by the clone | Projects that stack pull requests                    |
| `work`   | In the work tree, committed with the work                                   | A repository that already tracks `.holyagent/`       |
| `local`  | In the work tree, hidden from Git through `.git/info/exclude`               | A project that keeps them out, or one you do not own |

**Nothing chosen means `local`, and nothing is created or pushed.** A new branch on your remote changes something you share, so it needs your yes. Choosing `branch` is that yes, for every session after it. An earlier build adopted a `holyagent/state` branch it found, which let the remote decide. The commands still adopt none; only the root may take it up, in a repository you control (step 3 below).

**How the root chooses.** Before the first Intent, it takes the first of these that applies:

1. what you said;
2. a repository you do not control: `local`. If that repository already tracks records, the command refuses and the root asks you;
3. a state branch already on the remote: `branch`, because the project chose it before. The root then syncs and reads the open Intents before it makes one;
4. records already tracked, other than `config.json`: `work`;
5. a convention of independent pull requests: `local`;
6. otherwise it recommends nothing and asks you once.

**Where the choice is kept.** The clone's Git config comes first, then your global Git config under this project's entry, then `.holyagent/config.json` on the remote's default branch. A plain global `holyagent.stateMode` is ignored, because one value would move all your projects. The checkout's own copy is ignored too, so a work branch cannot move the records for everyone. When a branch changes this setting, `vcs commit` and `vcs pr` point it out.

**Records never move by themselves.** The command refuses to leave `branch` once that branch exists, to enter it while the work tree holds records (unless the project had chosen no mode), and to set `local` while Git tracks them. Moving them safely could not be automated, so it is a copy by hand.

Some things stay in each clone, under `local/`: which Intent each work tree uses, and where each running Assignment started. An older plugin would refuse a record with a field it does not know. The root pushes the branch with `holyagent-cli state sync`, and nothing else does ([state](../guide/state.md)).

Keeping records outside the project was proposed too (`mechanisms-8`). Reading only open Intents, and a branch of their own, met the same concerns.

## Setup and installing

### The plugin is all you install

HolyAgent once needed a checkout, `bun install` and a second program. Now you run two `claude plugin` commands, and `holyagent setup` and `holyagent doctor` come with the plugin. The scripts that installed the prerequisites are gone too: the [requirements](../install/requirements.md) name each platform's own installer.

### The plugin's version is its commit

Claude Code installs an update only when the version it computes changes, and a `version` in the manifest wins over the commit. HolyAgent raises its version once per release, so with a `version` there everybody on `dev` stayed on the first copy they had, and `claude plugin update` said it was the latest. Now neither the plugin nor the marketplace names one, which is [how a plugin follows commits](https://code.claude.com/docs/en/plugins/loading).

- **HolyAgent's own version** is in `scripts/version.txt` of the built plugin, copied from the root `package.json` by the build.
- **Every push is an update**, one that changes only the docs included, because Claude Code takes the commit of the repository. A hash of the plugin's files as the version would skip those, but it would change in every pull request that touches the plugin, and two of them would always conflict.
- **`main` works the same way.** It moves only with a release, so there an update is still a release.

### Setup repairs itself

Installing the plugin already means you want it to work, so a missing key does not need a preview or a yes. When the session start finds one missing, the root runs the setup skill, tells you in a line or two what changed, and goes back to your task.

It does not turn off `WebSearch` and `WebFetch`, because the specialists that search have no other way to the web.

### You can try it in one project, and take it back

A tool with this many opinions has to let you test it where little can go wrong. `setup` and `doctor` take `--scope user|project|local`, and `setup --undo` removes what setup wrote ([scope and undo](../guide/usage.md#scope-and-undo)).

- **Undo removes only what setup recorded adding**, and only while it still has setup's value. The record is in your own Claude Code folder, where a repository cannot forge it.
- **A committed file never decides where setup writes.** A cloned repository must not choose that. Setup uses the local file by default only when your own uncommitted `.claude/settings.local.json` enables the plugin.
- **Links are refused**, and so is a Git top level that is not above the current folder. Either could steer the write elsewhere.

### Setup writes the root agent into your settings

A plugin can name the session's agent too, and HolyAgent's did. Claude Code warns that this "will stop working in a future release", in each run without a key of your own and in `claude plugin list` even with one, so the plugin no longer does. Setup writes `agent: "holyagent:holyagent"` where `agent` is unset, and never changes one you set.

A first session starts before setup wrote anything. It opens with Claude Code's own agent, and its first instruction from HolyAgent is to read the root's file whole, before any answer. Then it runs setup, and the next session opens with the root (measured on 2026-12-24 with Claude Code 2.1.358, by reading what the session sends to the model).

### A cloud session is set up by the environment's script

A session reads its settings once, at the start. The environment's setup script runs before that, so it is the only place where they can be written in time. `holyagent setup claude --cloud` does it without questions. The line runs from the home directory, because `bunx` reads `bunfig.toml` and `.npmrc` from the folder it is in, which can be a cloned repository ([the line](../install/claude-code.md#the-environments-setup-script)).

The session start and `doctor` say when that setup is missing. They once kept quiet in the cloud, and the root called an incomplete setup complete.

### You choose the release that the cloud line runs

The line first named a fixed version, so that no later release could change, unreviewed, what runs as root. It went stale with every release, and the maintainer rejected it. Now setup asks once and saves a [release channel](../install/claude-code.md#the-release-channel): `latest` (recommended), `dev` or an exact version. Only your user file decides it, never a repository.

**Know what that means.** `latest` and `dev` run a release that nobody reviewed for you, at every start. An exact version still gives you the pin. claude.ai also updates the plugin on its own, so the plugin and the CLI can be of different releases.

The line ends in `|| true`, because a failing script would stop the session from starting. The run records how it went in `~/.holyagent/cloud-setup.json`, and the next session start reports a failure.

### On `dev` or an exact version, the plugin follows too

claude.ai always brings the plugin from `main`, and its settings page takes no other branch. So an environment on `dev` ran the new CLI with the old plugin. On `dev` or an exact version, setup now writes the marketplace with that `ref`, turns on `holyagent@holyagent` and turns off `holyagent@synced`. On `latest` it writes none of this, because the synced plugin is already that, and a second copy would be installed.

**Not verified:** that turning off `holyagent@synced` works in a cloud session. When two versions load, their hooks and skills run together. The session start and `doctor` therefore compare the versions and tell you which plugin to turn off. They compare release numbers, so only the doctor's `plugin update:` line, which compares commits, sees an old `dev` with the number of the newest ([more](../install/claude-code.md#the-plugin-a-cloud-session-loads)).

### Codex Cloud has two routes, both untested

One line in the setup script is enough: `(cd ~ && bunx --bun holyagent@latest setup codex --cloud --non-interactive)`. The older route, an installer with `setup codex cloud --apply`, stays until the new one is proven, since it checks things the line does not. Neither has run in a real Codex Cloud environment, and OpenAI documents no way to detect one. Help with testing is welcome ([Codex Cloud](../install/codex-cloud.md)).

### CI runs on Windows

Native Windows was tested only by hand. A `windows` job now runs on every pull request. It runs `mise run test:os`, the tests whose result depends on the system, as macOS does. The full suite runs once, on Linux.

### The tests of a pull request run in parts

A pull request waited seven to ten minutes for one job on Linux and one on Windows. The suite now runs in four parts on Linux and three on Windows, on standard runners, and `check` and `windows` only report whether every part passed. The branch rules therefore name the same two checks as before. Tests of the command line also stopped starting a process for each call: two files took 330 seconds and now take under 50.

## Skills and instructions

### What every turn needs is in the prompt, the rest in skills

Rules the root always needs, such as approvals, when and how to ask, evidence and what it may push, are in its prompt. Detail for one kind of work is in a skill it loads at that moment: `orchestration`, `version-control`. What a kind of agent always needs is fixed text in that agent.

Each section of a prompt is a file, and a test notices one left out. Skills load when their situation comes up, not when someone names them, because a skill nobody knows about would never be read.

### Skills that need no HolyAgent install on their own

You can take one guide without the plugin, which would make the root your main agent. They come as four plugins:

| Plugin      | Skills                                                                      |
| ----------- | --------------------------------------------------------------------------- |
| `design`    | `web-design`, `mobile-design`, `desktop-design`, `tui-design`, `dev-server` |
| `iteration` | `hillclimb`                                                                 |
| `delivery`  | `babysit`, `version-control`                                                |
| `prompting` | `instruction-writing`                                                       |

A plugin for each skill would mean five installs for design work. One for all would load every description into your session. Pi has one package with all ten, because a package cannot be split by theme there. `state-mode` stays inside, because it is about HolyAgent's own records.

Both copies come from one source, with neutral words where the text speaks of the root or of Assignments. The build fails when a standalone skill still names them, or points to a skill of another plugin. Every plugin is a folder beside the others, because claude.ai rejects a plugin inside another ([owned skills](../maintain/owned-skills.md)).

The standalone `version-control` uses plain Git and `gh`, and authorizes nothing: a merge, a force push or a push to a protected branch needs your own words. It leaves the definition of merge-ready to `babysit`, so there are not two.

### `hillclimb` is one loop for all kinds of goals

It is for work you judge against a baseline over several tries: making something faster, cheaper, safer or better. Building, fixing and writing stay direct. An earlier version also loaded for those, and an outside reviewer declined to install it for that reason.

- **Your criterion stands.** What the skill adds only makes it checkable, and gives way in a conflict.
- **Most uses are light:** a criterion, a check, a try, keep or revert. The full procedure is for risky or noisy work. An ordinary use now reads about 40% fewer bytes.
- **It ends when the goal is reached**, not when one try helps or a few do not. If no approach left has a real chance, it stops and says the goal was not reached.
- **It starts without asking.** It says in one line what it understood, because a wrong reading is quicker to correct than waiting for you.

Its plugin is called `iteration`. The old name, `optimization`, suggested only speed, and has no alias. No model run has measured what this skill gains.

### One writing guide for each model family

Each family has its own `guide.md`, with its vendor's sources. A single shared file had writers for one family reading the rules of another. Two repository skills, `requirements` and `write-skills`, used to repeat parts of this, and an agent that opened one of them missed the `instruction-writing` skill, which asks first whether a rule is needed. They are gone, and [development.md](../maintain/development.md#instruction-text) has the steps. GPT-6.3 has a guide but no instructions of its own, because the `gpt-6.2` text serves it.

One shared point came from the maintainer: write the habit that gives the result, not a limit or a repeated warning. A model told to stay under a count spends its attention on the count, and trims what earned its place.

### A new request does not stop the work under way

Agents used to drop the job under way for whatever was asked next, and the person learned that it had stopped only by asking.

So a request that comes in the middle joins the work. A quick one is done at once. When both take real time, one goes to a specialist in the background and the root does the other. One waits for the other only when they need the same files or the same resource.

### Records hold what you asked, not how you typed it

The state branch can be public, and the records used to keep requests word for word. Now they hold each request as a list of its points. Numbers, conditions, exceptions and reasons stay, because a summary loses those first and the next session needs them. Records written before this keep their old text until someone rewrites them, and the branch's history keeps it after that.

### People and agents get the same information

Whoever reads a text needs what it takes to understand it and go on alone, and nothing else. Cut too much and the reader guesses, whether it is a person or a model. What changes is the presentation: people get headings, tables and pictures where those help, and agents get plain text. `holyagent` and `holyagent-cli` differ in the same way.

### Shell commands are written to be approved

Claude Code can approve commands on its own, but only the ones it can read. Steps are joined with `&&` and pipes, without loops or heredocs, and are split into plain commands after a refusal.

On Opus 5.6 the limits on loops, heredocs and edits through the shell are gone since 0.5.2. In eight real runs of one change in 15 files, every run got it right, the ones without the limits cost 37% less on average (US$0.23 against 0.37) and made about 7 calls instead of 39, and none had a shell command refused for its form. The other models keep them until they are tried the same way.
Where writing outside the project is blocked, throwaway files go in one ignored folder inside it, which is removed at the end.

## What we kept from HolyClaude

- **Prompts that start with what never changes**, and a status at session start. Neither had a cost that could be measured.
- **Hooks that run only where they matter.** The cheap ones were worth it, the broad one was not. (`mechanisms-11`)
- **Writers with separate files**, and an independent review where risk, complexity, you or the repository call for one, with a security review at trust boundaries.
- **Short interfaces:** JSON in, TOON out, long logs in files and one shape for reports.
- **Effect and Bun.** Failures are typed, and Bun runs the program, its tests and the other checks ([development](../maintain/development.md)).
- **Records in the repository**, under `.holyagent/`.
