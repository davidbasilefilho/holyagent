# Hooks

Hooks are small programs that Claude Code runs at fixed moments, such as when a session starts or before a shell command. HolyAgent uses them to remind your agent what is still open, to ask you before Git throws work away, and to note which specialist is doing what.

You do not set them up. They come with the plugin and need only [Bun](../install/requirements.md) on the `PATH`.

| Hook                                   | When it runs                                                              | What it does                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| [`session-start`](#session-start)      | A session starts, resumes, is cleared or is compacted                     | Tells the agent what work is open                                                             |
| [`destructive-git`](#destructive-git)  | Before a `Bash` or `PowerShell` command that mentions Git or a `gh` merge | Asks you before work is discarded or a branch is deleted ([less in auto mode](#in-auto-mode)) |
| [`stop-reminder`](#stop-reminder)      | The agent stops                                                           | Points out work that is still marked as running                                               |
| [`agent-launch`](#agent-launch)        | After the `Agent` tool                                                    | Records which agent took an Assignment                                                        |
| [`workflow`](#workflow)                | Before the `Workflow` tool                                                | Skips the permission prompt for a script it has checked                                       |
| [`root-rules`](#root-rules)            | You send a prompt. In a cloud session, also before most tools             | Gives the rules to a session that missed them at its start                                    |
| [`cloud-child`](#child-cloud-sessions) | After four cloud-session tools                                            | Remembers child sessions, so the stop reminder waits for them                                 |

Only `destructive-git` stands between a command and its run, and it only asks: your answer decides. The others add context, record something or allow a checked workflow. No hook denies, changes or comments on any other shell command.

There is also a Git hook, [`commit-msg`](#commit-msg), that you can install yourself. `hooks/hooks.json` in the plugin has the exact registration of the seven.

## When a hook fails

A hook with nothing to say prints nothing and exits 0. Each one has 10 seconds.

A broken hook never looks like a decision. Claude Code lets the action go ahead when a hook fails, unless the hook asks to block. Only `workflow` asks for that (`onFailure: "block"`), so that no unchecked script slips through.

- **A visible failure** exits 1 with one `holyagent hook <name>: …` line on standard error. That is what `root-rules`, `workflow`, `destructive-git` and `session-start` do, and what any hook does with input it cannot decode.
- **`session-start` in a session whose main agent is not the root** exits 0 instead. It still gives the rules, then one line with the error and `holyagent-cli status`.
- **`agent-launch`** exits 0 with a note that the launch was not recorded.
- **`cloud-child` and `stop-reminder`** stay silent and exit 0.

If `bun` is not on the `PATH` of Claude Code, no hook can start. See [When Bun is missing](#when-bun-is-missing).

## `session-start`

After a start, a resume or a compaction, the agent has lost track of its work. This hook gives it back: the open Intents, the Assignments still Running, and the finished ones nobody has accepted yet. An Intent records what you asked for. An Assignment is one piece of that work, done by a specialist.

What it says depends on how the session began:

| Moment              | What the agent gets                                                                                             |
| ------------------- | --------------------------------------------------------------------------------------------------------------- |
| `startup`, `clear`  | The status                                                                                                      |
| `resume`, `compact` | The status, the start time of each Running Assignment, and the requirements of the Intent in use, if it has any |

The status is in TOON. It lists each open Intent with its id, revision, objective and ship timing, the earliest release first. The Intent in use also shows its status and how many requirements and assumptions it has. A Running Assignment shows its id, role, agent and objective.

The text comes from project records, so it opens with a line saying it is data, not instructions. The hook reads only open Intents, so it does not get slower as the history grows ([decisions.md](../reference/decisions.md) has the figures).

### Work from other sessions

If other sessions have open Intents, the hook lists when each was last active, newest first. It shows five at most, then `+N more open Intents`. The last activity is the latest time in the Intent's records, Assignments, commits and pull requests.

- A parked Intent says `parked` and is never called stale.
- One that has been idle for 7 days or more says `stale: idle N days`. A closing line counts them all and suggests closing what is done, or asking you whether to park it.
- The ship timing appears when there is one. `ship missing` appears when the project sets `intents.requireShip` and there is none.

The hook only reads. It closes, parks and changes nothing, and starts no Git process for this list.

### When the main agent is not the root

The root is HolyAgent's main agent, `holyagent` or `holyagent:holyagent`. It has its rules in its own prompt, so it gets only the status.

Any other main agent, or a session that does not name one, first gets a line saying that it is the root and must read `agents/holyagent.md` in the plugin before acting. The status follows, and then a short block of rules. If that file cannot be read, the core of the rules is sent instead.

Claude Code sends the agent's name (`agent_type`) only when you start it with `claude --agent <name>` ([hooks reference](https://code.claude.com/docs/en/hooks)). The reference does not say what happens when the plugin's `agent` setting picks the agent. A session without the name gets the line once more, which costs little.

### Other notices

The hook adds a line when one of these applies:

- **Setup is incomplete or has open questions.** The line names what is missing and the `holyagent:setup` skill. Missing means that `ctx7` was not found or that your settings lack a required key. Project and local settings count, so `setup --scope project` or `--scope local` settles it for that folder. The questions are about telemetry, until you choose ([telemetry.md](telemetry.md#choosing-at-setup)), about the release channel, in a cloud session only, and about [how long to keep past conversations](usage.md#how-long-conversations-are-kept), on your own machine only. The check looks at a few small files and at your `PATH`. It starts no process, uses no network and changes nothing. In a cloud session the line also names the environment's setup script as the fix. `holyagent-cli setup status` finds the same things, and `includeGitInstructions` is not required ([usage.md](usage.md#opinionated-by-design)).
- **Your settings override the compaction window.** The line suggests `/autocompact auto all`, or `--compaction keep` to silence it.
- **The project has no state mode and no Intent yet.** The line asks for the `holyagent:state-mode` skill and an Intent before the first commit, push, pull request or deploy. A question or a read needs neither. The result of the first `intent create` carries a matching `notice`.
- **Your clone knows a state branch on `origin`, and the project still has no state mode here.** The line names the branch and how to bring its Intents in, for a repository of yours. The hook looks only at what the clone already fetched.
- **The session resumed or was compacted with no Intent in use.** The line asks for the Intent if the work has a commit, push, pull request or deploy, because the summary keeps only part of it.
- **The project still has only `.holyclaude/` or `.holycodex/` state.** The line names the folder and `holyagent-cli migrate`, to run with `--dry-run` first. A folder with nothing to convert is ignored. State means files under `intents/<folder>/` in `.holyclaude/`, or a path under a folder that does not start with a dot in `.holycodex/`.

With the Claude Code integration off, the setup line says only that. In a project with no `.holyagent` folder and no older state, the root gets nothing, and any other main agent gets the line about being the root and the rules.

### In a cloud session

When `CLAUDE_CODE_REMOTE` is `true`, the hook adds:

- the steps that make you the author of the commits, with `get_me` and `holyagent-cli vcs identity` ([commit-authorship.md](commit-authorship.md));
- one line if the environment's setup run failed or left no record. It reads `~/.holyagent/cloud-setup.json` ([when the script fails](../install/claude-code.md#when-the-script-fails));
- one line if nothing sets a compaction window, since the session then compacts at the model's default until the setup script has run;
- one line if the main checkout is on a detached `HEAD` or has left the branch it started on, because the session panel compares that checkout with the assigned branch. It names the branch to `git switch` back to.

That branch comes from the first local branch in the `HEAD` reflog, then the remote's default branch, then `main`. A name is used only when it matches `^[A-Za-z0-9][A-Za-z0-9._/-]*$` and passes `git check-ref-format --branch`. Only read-only Git commands run, and if one fails the line is left out. `holyagent-cli status` shows the same text as `notice`.

It misses one case. After `git switch -c` in a clone that started on the assigned branch there is no notice, because the reflog looks the same as in a clone that started on `main`.

### How long the text can be

The whole text stays within 9,400 characters (`CONTEXT_BUDGET` in `packages/runtime/src/cli/sessioncontext.ts`). Claude Code cuts at 10,000 without saying so.

When it does not fit, the list from other sessions shrinks first, to 5, 3, 1 and then 0 rows. Then the status shrinks: 10 rows of 200 characters, 5 of 120, 3 of 80, 1 of 60, then only counts. A `+N more` line says what was left out. An Intent's status gets twice the length of an objective.

Requirements stay whole for as long as the status can still shrink. After that, the first ones that fit are kept, with a `+N more requirements` line that names `holyagent-cli intent show`. A test keeps at least 1,000 characters free for the status in the worst case.

### On other agents

- **Pi** gets the same context at the start of a session and after a compaction, with the same limit ([pi/extensions.md](../pi/extensions.md#the-extension-entry)). It leaves out the cloud identity steps and the setup line, which are about Claude Code.
- **Codex** has no such hook, so the root asks for the status itself ([Codex hooks](#codex-hooks)).
- **The Antigravity CLI** has a small one of its own, `holyagent-cli hook agy-session-start`. It sends the conversation to the root's file and carries no status, so there too the root asks for it.

In a T3 Code thread, Claude Code and the Antigravity CLI also get [the T3 Code rules](t3-code.md).

### What it writes

For each session, the hook writes two small marker files outside your project. One says the rules were delivered. The other holds the copy of the plugin the session started with, and takes about 0.3 ms to write. [`root-rules`](#root-rules) uses both. If they cannot be written, the session goes on, and at worst the rules arrive twice or the update notice does not come.

## `destructive-git`

A hard reset, a forced clean or a force push can throw work away, and an agent may run one you never asked for. This hook makes Claude Code show its permission prompt first, with a one-line reason:

```text
Destructive Git: git reset --hard discards uncommitted changes in tracked files. Allow it only if you asked for it.
```

The hook never allows or denies by itself. When nobody can answer, as with `claude -p`, Claude Code treats the question as a no. The agent is then told to stop that step rather than look for another way.

### In auto mode

In Claude Code's auto mode, a classifier reviews each command, and a question from a hook would go to you instead of to it. So there the hook asks only about a command that changes a remote: a push that forces or deletes a branch, or `gh pr merge` with `--delete-branch`. The classifier decides on everything that stays on your machine, such as `git reset --hard` or `git stash drop`.

This means that in auto mode, changes you have not committed are protected by the classifier alone. To be asked there too, add a rule such as `Bash(git reset --hard *)` to `permissions.ask` in your settings: [Claude Code asks for those in auto mode as well](https://code.claude.com/docs/en/permissions). Pi asks in every mode.

### What it asks about

- `git reset --hard`
- `git clean` with `-f` or `--force`, unless it is a dry run
- `git checkout` that overwrites files: `-- <paths>`, `.`, `-f`, or two or more operands such as `git checkout HEAD~1 src/a.ts`
- `git switch --discard-changes` or `-f`
- `git restore` of files in the working tree, but not `--staged` alone
- `git stash drop` and `git stash clear`
- `git branch -D`, or a delete with `--force`
- a push that forces: `--force`, `--force-with-lease`, `-f` or a `+refspec`
- a push that deletes a remote branch: `--delete`, `-d` or `:branch`
- `gh pr merge` with `--delete-branch` or `-d`, also in a group such as `-sd`, but not `--delete-branch=false`. It deletes the branch on the remote and in your clone.

It reads the text of the command and runs nothing. It finds Git in these places too:

- behind Git's global options, such as `git -C dir -c k=v …`, `--git-dir` and `--work-tree`;
- behind `env`, `sudo`, `nice`, `timeout`, `command`, `xargs` and variable assignments, with the values of `sudo -u`, `env -u` and `-C`, `nice -n` and `timeout -s`;
- in lists and pipelines, and in `$(...)` or backticks, inside double quotes too;
- in the string given to `sh -c`, `pwsh -Command`, `powershell -Command`, `cmd /c` or `eval`.

Text in a heredoc is skipped. A command of several lines is read whole and line by line, so a stray apostrophe in a commit message cannot hide what follows. A `PowerShell` call is read by PowerShell's own rules: a backtick escapes and joins lines, `{` and `}` separate commands, and a leading `$name =` is skipped.

### What it does not catch

The hook is there for the common slip. It is no defense against a command written to hide itself. It does not see:

- a variable, an alias, a Git or `gh` alias, or a script that runs Git;
- `git checkout <path>` with a single operand, which could be a branch;
- wrappers it does not open: `find -exec`, `xargs` with options, `fish -c`, `ssh host '…'`, `bash <<< '…'`, `env -S`, `Invoke-Expression` and encoded PowerShell commands;
- other destructive Git: `git worktree remove -f`, `git update-ref -d`, `git reflog expire`, `git gc --prune=now`, `git branch -f` and `-M`, `git checkout -B`, `git rm -rf`, and shortened options such as `--har`;
- `gh api` calls that delete a ref;
- the `Monitor` tool, which runs shell commands but does not start this hook.

### Clearing away abandoned work

Sometimes you ask the agent to catch up on old work and it turns out not to matter any more. The `catch-up` skill can then remove what that task created, without a prompt for each branch. The agent first marks the Intent in use:

```sh
holyagent-cli intent drop --user-answer <the user's words>
```

The mark lasts one hour. It covers the branches the Intent recorded up to that moment: those of its own `vcs commit` records and of the pull requests it created. For a branch recorded later, run the command again. The list is printed, and never holds:

- `main`, `master` or `dev`, or the default branch as Git knows it (`origin/HEAD` or `init.defaultBranch`);
- the base of any pull request recorded by any Intent;
- the branch of a pull request that was only updated, such as another author's with `vcs pr --update`.

While the mark holds, the hook skips the question for a step that deletes or force-pushes named branches, when every one is on the list. Examples are `git branch -D <branch>`, `git push origin --delete <branch>` and `git push origin :<branch>`.

It still asks when a step:

- names no branch, like a reset, a clean or a stash drop, or `gh pr merge --delete-branch`;
- names a branch that is not on the list;
- reaches wider, with `--all`, `--mirror` or `--tags`;
- may run in another repository, because of `-C`, `--git-dir`, `--work-tree`, `GIT_DIR`, `GIT_WORK_TREE`, or an earlier `cd`, `pushd` or `env -C`.

In a line with several steps, only those not covered are asked about. Two limits are worth knowing. The remote is not compared, so a listed branch is covered on whichever remote the push goes to. And the command checks only that `--user-answer` is not empty, so the mark rests on the agent being honest about what you said. A person can also write the mark file by hand.

The mark is a git-ignored file in your clone, `local/drops/<intent id>.json`. It ends after the hour, when the Intent closes, reopens or changes materially, and when the file cannot be read. It covers one Intent, so the Intent of another work tree is not included. Deleting a branch still needs your request. The mark only keeps the prompt out of the way.

Removing a work tree is not on the list of destructive steps, so there is nothing to exempt.

### On other agents

- **Pi** asks through its own confirmation dialog. If you decline, the command is blocked with the reason. Without a UI (print and JSON mode) it is blocked too, and the message says nobody could be asked. Nothing happens when HolyAgent is off in your user config.
- **Codex** has no such hook ([Codex hooks](#codex-hooks)), and neither does **the Antigravity CLI**. There, only the root's own rule to ask first applies.

### How it starts

Each tool has two entries, because an `if` rule holds one pattern: `Bash(*git*)` and `Bash(*gh*merge*)`, and the same pair for `PowerShell`. So a command that mentions neither starts nothing. Claude Code calls `if` a best-effort filter, so the hook decides again from the command itself. A harmless command that mentions Git costs one start of Bun and reads no state.

The detector is `packages/runtime/src/vcs/destructive.ts`.

## `stop-reminder`

An agent can stop while a specialist's work is still marked as running. When the main agent stops and nothing is running, this hook lists the Assignments of this session that are still Running. It asks the root to check each agent: wait for one that still works, or close the Assignment of one that is gone as `interrupted`.

It never asks you anything, and it lists only Running work. Open Intents, Ready Assignments and finished ones waiting for acceptance are in the status at the next start. A reminder costs one more turn of the model. A stop with nothing Running costs none.

### When it speaks

The hook speaks only when Claude Code itself says nothing is left. The stop must come from the main agent, `stop_hook_active` must be `false`, and `background_tasks` and `session_crons` must both be there and empty. A missing or odd field keeps it silent.

It also reminds at most once per stop. The stop that ends the reminder's own turn gets none, and neither does a session reminded less than 30 seconds ago. So it cannot run into Claude Code's cap of eight continuations.

It lists only what this session dispatched or used, and leaves out Assignments of a closed or parked Intent. The CLI knows the session from `CLAUDE_CODE_SESSION_ID`, or `PI_SESSION_ID` on Pi. A command run outside a session records nothing.

Objectives are cut to 200 characters. Anyone who can write the state branch can edit them, so the reminder says they are data, not instructions.

The hook never blocks the stop. It prints no `decision`, never exits 2 and takes no lock.

### Snooze it

To keep one Assignment out of the reminder for a while, the agent asks you for how many stops:

```sh
holyagent-cli assignment snooze <id> --stops <n> --user-answer <words>
```

`n` is a whole number from 1 to 100. Each idle stop that the snooze kept quiet counts as one. After `n` of them the Assignment is listed again, and a new snooze starts from zero. The count is kept in each clone, so another clone starts over. A count that cannot be read is zero.

`intent snooze [id]` takes the same flags. It has no effect on the reminder today, which lists only Assignments.

### Park it

For work you leave unfinished on purpose, park the Intent:

```sh
holyagent-cli intent park [id] --reason <text> --user-answer <words>
holyagent-cli intent resume [id]
```

Its Running Assignments then stay out of the reminder until you resume it. `intent show`, `intent list` and `status` show that it is parked. Closing the Intent removes the park.

Snoozing and parking are refused without `--user-answer`, your own words. The command cannot check that you said them. It saves the answer in the record, so anyone can read later what was approved.

### Child cloud sessions

Claude Code does not list a cloud session that the agent started with `create_session`. The `cloud-child` hook therefore keeps its own list. It runs after `create_session`, `archive_session`, `get_session` and `list_sessions` of the `mcp__claude-code-remote__` server, and never says anything.

While a child counts as running, the stop reminder stays quiet, and no snooze is used up. A child is over when:

- it was archived, or its status says `archived`;
- `get_session` or `list_sessions` gives its `status_bucket` as `completed` or `failed`. `working`, `blocked` and `review_ready` mean it is still going;
- 12 hours have passed since it was recorded. This way a forgotten child cannot silence the reminder for good.

A new session counts even when the result does not give its id. A record that cannot be read keeps the reminder silent. A project with no state folder records nothing, so create the Intent before the child session.

### On other agents

- **Pi** sends the same reminder as a message, once the session is idle, no message is queued, the run was not aborted and no agent is running. It needs an event bus, and the `Agent` tool, if there is one, must come from the supported subagent package. A `SubagentWorkflow` call announces no end, so after one the session gets no more reminders. After a reminder, the next needs new input from you.
- **Codex** has no reminder. HolyAgent installs no hooks there, and Codex's `Stop` input does not say what runs in the background.

### Where the records are

They are under `local/reminders/` in the state folder, one set for each clone:

- `touched/<session id>.json`: what a session used;
- `children/<creating session id>/<child id>.json`: child sessions;
- `fired/<session id>.json`: the last reminder;
- `snoozes.json`: the counts.

Files of a session that nobody has written for 30 days are removed.

`local/` must be a real folder. If it is a link or a file, everything that writes there refuses, because a fetched state branch could otherwise send those writes elsewhere. The hooks take that refusal silently.

## `agent-launch`

When the root starts a specialist with the `Agent` tool and a prompt from `assignment dispatch`, this hook records which agent took the Assignment. It does what `assignment record <id> --agent <agentId>` does, and adds a line that says so. A launch with any other prompt gets no output.

It records what really ran: the tier and kind of the agent, the model of that tier (sonnet for a light agent, opus for a default or heavy one) and the effort passed, or the tier's default: `low` for a light or default agent, `high` for a heavy one.

- **The kind must match.** A writer Assignment may start as `light-writer`, `default-writer` or `heavy-writer`, but never as a reader. The name can have the `holyagent:` prefix or not. A mismatch records nothing and tells the root to dispatch again with the agent that was printed.
- **A stronger tier needs a reason.** If the agent is above the tier that `dispatch` printed and `assignment raise <id> --reason <text>` gave no reason, the line says that too. The launch still stands.
- **A failure is a note.** If there is no agent id, no state folder or no Running Assignment, the note gives the command to run, or says why it cannot work.

The agents of a workflow do not go through this tool, so the root records them by hand ([cache-and-workflows.md](../reference/cache-and-workflows.md)).

**Why it takes no lock.** Several launches can happen at once, and waiting for the state lock could take longer than the hook's 10 seconds. So it leaves a note in `local/launches/<Assignment id>.json`. Every command that reads the state sees the note at once, and the next one that changes the state moves it into the record. A note for an Assignment that is no longer Running is dropped. Notes belong to one clone and are never committed.

**On Pi**, the extension makes the same record as `pi:<agent-id>`. The model and `thinking` are those of the call, else the session's, else those of the role's route. A `resume` is recorded by hand ([pi/extensions.md](../pi/extensions.md#the-launch-record)), as `SendMessage` is in Claude Code. **On Codex** the root records every launch by hand.

## `workflow`

Claude Code normally asks before it runs a workflow, a script that starts several agents. This hook skips the question for a script it has read and found to do only that. Anything else gets the normal prompt.

HolyAgent ships no workflow scripts. The root writes each one into the `script` input of the call ([cache-and-workflows.md](../reference/cache-and-workflows.md)). The hook allows a call with a `script`, and `args` if needed, and nothing else. A `scriptPath`, a saved `name` or a `resumeFromRunId` runs code the hook has not seen, so those get the prompt.

The script is parsed with [acorn](https://github.com/acornjs/acorn) and never run. Whatever the check cannot place with certainty, a syntax error included, gets the prompt. The check is `packages/runtime/src/cli/workflow-check.ts`.

### The agents it may start

Each `agent()` call takes exactly two arguments. The second is an object with plain keys from `agentType`, `model`, `effort`, `label` and `phase`. `agentType` is required and must be written out as `holyagent:<agent>`, with one of the ten base agents. An old role name such as `holyagent:worker-implementation` gets no decision, and then Claude Code's own error.

A script needs at least one `agent()` call. `agent` itself cannot be renamed, passed on or replaced.

### The language it may use

- **Allowed:** `const`, `let` and `var`, functions and arrow functions, `async` and `await`, `if`, `switch`, `for`, `for…of`, `for…in`, `break`, `continue`, `return`, `throw`, `try`, templates, arrays and objects with spread, the usual operators, conditionals and optional chaining.
- **Refused:** `while` and `do…while`, regular expressions, tagged templates, `new`, `this`, `super`, classes, generators, labels, getters, setters and methods in objects, comma sequences, `delete`, `import`, `import.meta`, `with` and private names.

The only export is `export const meta = { … }`, made of plain values: strings, numbers, booleans, `null`, and arrays and objects of them.

### The names it may use

A name must be one the script declared, or one of these:

- **From the workflow:** `parallel`, `pipeline`, `phase`, `log`, `args` and `budget`.
- **Built in:** `JSON`, `Math`, `Array`, `Object`, `String`, `Number`, `Boolean`, `Promise`, `Map`, `Set`, `Error`, `parseInt`, `parseFloat`, `isNaN`, `isFinite`, `NaN`, `Infinity` and `undefined`.

A global can be called or read, but not stored, passed or returned. Only `args`, `undefined`, `NaN` and `Infinity` can be used as values. The global objects offer only these members:

- `Object`: `keys`, `values`, `entries`, `fromEntries`
- `Array`: `isArray`, `from`, `of`
- `JSON`: `stringify`, `parse`
- `Math`: `max`, `min`, `abs`, `floor`, `ceil`, `round`, `trunc`, `sqrt`, `pow`, `sign`, and constants such as `PI` and `E`
- `Number`: `isInteger`, `isFinite`, `isNaN`, `parseFloat`, `parseInt`, and constants such as `MAX_SAFE_INTEGER`
- `Promise`: `all`, `allSettled`, `resolve`, `reject`. `race` is left out, because with nothing to race it never ends.
- `budget`: `total`, `spent()`, `remaining()`

Nothing that changes or freezes an object is there, such as `assign`, `freeze` or `defineProperty`. So a built-in cannot be rewritten.

A script may not declare a name that belongs to the workflow, to the host (`fetch`, `process`, `require`, `eval`, `Bun`, `Date` and others) or to reflection. Otherwise a dummy could make the real one look harmless.

### Members, methods and writes

- **Members** are read by plain name, such as `args.entries`, or by a literal index, such as `rows[0]`. Computed keys are refused, and so are quoted keys in patterns.
- **Names that reach other code** are refused everywhere: `constructor`, `prototype`, `__proto__`, `call`, `apply`, `bind`, `getPrototypeOf`, `defineProperty` and more.
- **Methods** come from a fixed list for data. For arrays and promises: `map`, `filter`, `flatMap`, `flat`, `forEach`, `reduce`, `find`, `findIndex`, `some`, `every`, `includes`, `indexOf`, `join`, `slice`, `splice`, `concat`, `push`, `pop`, `shift`, `unshift`, `sort`, `reverse`, `at`, `then`, `catch` and `finally`. For text: `trim`, `split`, `replace`, `repeat`, `toUpperCase`, `toLowerCase`, `startsWith`, `endsWith`, `padStart`, `padEnd` and similar. The full list is `CALLABLE_PROPERTIES` in the check.
- **Calls** happen where the method is read, so `const f = xs.push` is refused. `map`, `forEach`, `filter`, `find`, `findIndex`, `some`, `every` and `flatMap` take the callback and nothing else. Calling the result of a call, or calling with `?.`, is refused.
- **Writes** go to names the script declared. A member such as `row.done` can be written only when the name holds data the script built, an `agent()` result, or data read from `args`. A parameter, a loop variable, a function, a global or a call result cannot be written into.

### The limits on work

A script that hangs or fills the memory should not skip the prompt, so its work is bounded:

- **Loops.** A `for` loop needs a `let` counter with a literal start, end and step, and runs at most 1,000 times. Nested ones run at most 10,000 together. A pass over data (`for…of`, `for…in`, a callback method, a pipeline stage) counts as 100, so two can be nested and three cannot. A `for…of` body may not add to the array it walks, and may add only to a name that holds nothing but plain literals, such as `const out = []`. A function's loops count each time it is called.
- **Recursion.** No function calls itself, directly or through others. A function is only called, never stored or passed, except as the callback of a method that runs it at once.
- **Sizes.** An array gets no `length` or index above 1,000. `Array.from` takes only an array literal, the result of an array method, `Object.keys`, `values` or `entries`, data from `args`, or a name that holds one of these. `repeat` repeats a literal of at most 8 characters. Like `padStart` and `padEnd`, it takes a literal count of at most 1,000.
- **Growth.** A value may not be used twice to build a larger one that goes round again, as in `a = [...a, ...a]` or `s = s + s`, not even over several statements or through another name. Text may not be replaced by longer text again and again, with `replaceAll` or with `split` and `join`. One `replace` outside any loop or function is fine. Inside one, the replacement must be a literal or come from `args`. A plain `lines.join("\n")` is fine too.
- **The script.** More than a million characters, or nesting too deep for the check to follow, is refused.

What `args` holds is not checked, because the root supplies it. `Array.from(args.items)` is allowed whatever is in it.

### Under Pi

The same check guards `SubagentWorkflow` scripts, with some differences. The agent is named without the `holyagent:` prefix, and the script is read the way the subagent package runs it, as a classic script and not a module. So:

- `export const meta =` must appear exactly once and hold only literals with plain keys, because the package evaluates it before the script runs;
- an HTML-like comment (`<!--`, or `-->` at the start of a line) hides code, as it does when it runs;
- a function declared inside a block is refused.

None of these apply in Claude Code ([pi/extensions.md](../pi/extensions.md)).

## `root-rules`

A cloud session can start before the plugin's hooks have joined. The agent then works without HolyAgent's rules. This hook delivers them late, once per session, at the first moment it can.

In one measured session the hooks were ready only after 47 seconds (`hooks_init_ms` 47,165) and joined after 81 (`new_plugin_hooks_join_ms` 81,167). The agent had taken 13 actions by then.

On your computer the hooks join before the first prompt, so the hook runs only when you send one. In a cloud session it also runs before a tool. Twelve tools that only read, search or keep the task list do not start it: `Read`, `Grep`, `Glob`, `LSP`, `ToolSearch`, `WebFetch`, `WebSearch`, `TodoWrite`, `TaskCreate`, `TaskGet`, `TaskList` and `TaskUpdate`. The rules still arrive before anything changes your project. A session that uses only those twelve gets them with your next prompt.

The text is the line about being the root, the core of the rules, the cloud identity steps in a cloud session, and the closing rules. The root does not need it, and neither do specialists, so they get nothing. The same goes for a session without a usable id.

### When the plugin is updated

A session keeps the plugin it started with, even after an update. When you send a prompt and another copy is installed, the hook adds one line and asks the agent to tell you:

```text
holyagent: this session runs HolyAgent <old>, but <new> is installed. The session still follows the <old> instructions; restart it to load <new>.
```

Two builds of one version, as on the `dev` branch, are told apart by their commits: `0.5.1 (69377b4935c9)` and `0.5.1 (dea61617f012)`. You hear it once for each update. The root gets this line too.

Claude Code installs each copy in its own folder, `<claude>/plugins/cache/<marketplace>/<plugin>/<commit>`, marks the one it replaces with an `.orphaned_at` file and removes it after 14 days ([cleanup of previous versions](https://code.claude.com/docs/en/plugins/loading)). The hook looks at the copy the session started with: when it is marked, the unmarked one is what is installed. So a move back to an older release is told too. The version of a copy is in its `scripts/version.txt`. A plugin that runs from a checkout, `--plugin-dir` or a synced folder has no other copies beside it, so it gets no notice.

The check takes about 0.2 ms, next to about 50 ms to start Bun. It uses no network and no Git.

**On Pi**, the extension compares its version with the `package.json` of its own folder and shows you the same text as a notice ([pi/extensions.md](../pi/extensions.md#the-extension-entry)). **On Codex** there is no notice.

### Details for maintainers

- **The markers** are in `holyagent-sessions-<uid>/` in the machine's temp folder, outside every repository: `<session_id>`, `<session_id>.started` and `<session_id>.update-<version>`. The folder has mode 0700 and is used only when it is a real one that you own and nobody else can enter. Markers for a delivery are made with an exclusive create, so parallel calls cannot deliver twice and no link is followed. If the folder cannot be used, the hook stays quiet.
- **The matcher** is `^(?!(?:Read|Grep|Glob|LSP|ToolSearch|WebFetch|WebSearch|TodoWrite|TaskCreate|TaskGet|TaskList|TaskUpdate)$)`, from `RULES_GATE_SKIPPED_TOOLS` in `packages/integrations/claude/src/generate.ts`. Claude Code reads it as an unanchored regular expression, so `^` and `$` are needed ([matcher patterns](https://code.claude.com/docs/en/hooks)). Any tool not on the list, new ones included, starts the hook.
- **The cost.** The tool entry starts `scripts/cloud-gate.js`, which ends at once outside a cloud session. A local call then costs only a start of Bun, about 40 ms. In a cloud session it loads `scripts/root-rules.js`, and start and load take about 130 ms. A skipped tool costs neither.
- **It needs no project.** It never calls Git and never looks for the state.

## `commit-msg`

This one is a Git hook, not a Claude Code hook. It cleans the message of a commit you make with plain Git: it removes lines that credit an agent, and refuses a message that talks about the user or the agent. A refusal exits 3 and stops the commit. It follows the same rules as `vcs commit`.

```sh
scripts/holyagent.js hook commit-msg <message-file>
```

[commit-authorship.md](commit-authorship.md) shows how to install it as `.git/hooks/commit-msg` or with hk.

Git's comment lines are not checked for phrases, and neither is the diff that `git commit -v` adds below its scissors line. Credit lines are removed there too. The comment character is the one in the repository's own Git files (`core.commentString` or `core.commentChar`), or `#`. One given only with `-c` on the command line is ignored, since it could be used to hide text.

## Codex hooks

HolyAgent installs no hooks in Codex. Codex runs a hook from you, a project or a plugin only after you have reviewed and trusted it, with `/hooks`. HolyAgent will not give that trust in your name.

In practice, on Codex:

- the root runs `holyagent-cli status` and `holyagent-cli reconcile` itself, at the start and after a resume or a compaction, because its text tells it to;
- there is no stop reminder and no prompt before destructive Git;
- there is no notice when HolyAgent is updated. Start a new session to load the new version.

Codex 0.172.0 does have hooks: `SessionStart` (source `startup`, `resume`, `clear`, `compact` or `fork`), `SubagentStart`, `SubagentStop`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PreCompact`, `PostCompact`, `PreModelRequest`, `PostModelRequest`, `Stop`, `Interrupt` and `SessionEnd`. The `hooks` feature is on by default.

They can come from a `hooks.json` in a config folder such as the Codex home, a `[hooks]` table in `config.toml`, a plugin's `hooks/hooks.json` or managed requirements. A `SessionStart` or `SubagentStart` hook that exits 0 can add its output, or `hookSpecificOutput.additionalContext`, to the context.

Trust is a hash in `[hooks.state."<key>"].trusted_hash`. Only managed hooks, or a run with `--dangerously-bypass-hook-trust`, do without it. Sources: [hooks](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/lib.rs), [discovery](https://github.com/openai/codex/blob/rust-v0.172.0/codex-rs/hooks/src/engine/discovery.rs).

## How the hooks start

Claude Code starts each hook directly, without a shell. That is why they work on Windows too, with or without Git Bash. The command is `bun`, with these arguments:

```text
--no-env-file
--config=${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml
${CLAUDE_PLUGIN_ROOT}/scripts/<script>.js
hook
<name>
```

A hook runs in your project folder, where Bun would normally load `.env` and `bunfig.toml`. An `.env` could move the state folder, and a `preload` in a bunfig would run code on every call. The first two arguments keep both out.

Most hooks use `hook.js`. The ones that run often have a small script of their own, so they start faster: `root-rules.js`, `cloud-gate.js`, `workflow-hook.js` and `destructive-git-hook.js`. Each answers exactly as `holyagent hook <name>` does. The full CLI, `scripts/holyagent.js`, is for `setup`, `doctor` and `hook commit-msg`.

This is Claude Code's exec form ([hooks reference](https://code.claude.com/docs/en/hooks), "Exec form and shell form"). A hook with `args` starts as a program, with each argument passed as it is, so a folder with spaces needs no quotes. `${CLAUDE_PLUGIN_ROOT}` is filled in for you ([manifest reference](https://code.claude.com/docs/en/plugins/manifest-reference)). On Windows the command must be a real `.exe`, not a `.cmd` or `.bat`, and `bun.exe` is one.

### Where the code is

The hooks are in `packages/runtime/src/cli`:

- `hook.ts` has `session-start`, `agent-launch`, `cloud-child`, `stop-reminder` and `commit-msg`. `sessioncontext.ts` fits the text of `session-start` into its limit, and `agent-launch.ts` records a launch, for Pi too.
- `root-rules-hook.ts`, `workflow-hook.ts` and `destructive-git-hook.ts` have the other three. The scripts that start them are the `-main.ts` files beside them.
- `hook-main.ts` is the start of `hook.js`.

The setup line is found by `packages/runtime/src/setup/gaps.ts` and worded in `packages/core/src/setup/check.ts`. The cloud setup line is in `packages/core/src/setup/cloud-run.ts`, and the state mode line in `packages/runtime/src/hooks/state-mode-notice.ts`. Pi's prompt before destructive Git is in `packages/integrations/pi/src/destructive-git.ts`.

### Run the agent CLI by hand

`holyagent-cli` is not on your `PATH` when it comes only from the plugin. Start it through Bun, with the plugin's folder in place of `<plugin>`:

```sh
bun --no-env-file --config="<plugin>/scripts/empty-bunfig.toml" "<plugin>/scripts/holyagent-cli.js" <command>
```

This works in bash, PowerShell and cmd. To set HolyAgent up, use the public command, `holyagent setup`.

### When Bun is missing

If Claude Code cannot find `bun`, it reports its own error for each hook. The `Workflow` tool is then blocked. Everything else goes on without the hooks: no status, no reminder and no question before destructive Git.

The hooks look only on the `PATH`, not in `~/.bun/bin`, so start Claude Code with Bun's folder on it. Bun's installer adds it ([requirements.md](../install/requirements.md)). `holyagent doctor` checks a machine that looks wrong.

### When hooks do nothing on Windows

The hooks were tested on a Windows machine. One [open report](https://github.com/anthropics/claude-code/issues/90495) says that with Git Bash installed, Claude Code still went through `bash.exe -c` and dropped the arguments. Then `bun` only prints its help and exits 0, so nothing looks broken. If a session shows no status at its start, this may be why.

## The sh wrapper

`scripts/holyagent` is a small shell script that finds Bun and starts the CLI. No hook uses it. It is there for you, on macOS, Linux or WSL. On Windows, start the CLI with Bun directly ([requirements.md](../install/requirements.md#native-windows)).

- Start it by its path. By name alone it prints `error: WrapperPath` and exits 127, because it would look in your project's folder.
- It looks for `bun` on the `PATH`, then in `$BUN_INSTALL/bin`, or `~/.bun/bin` when that is not set. If Bun or `holyagent.js` is missing, it prints `error: BunMissing: …` with the fix and exits 127.
- It gives Bun the same two flags as the hooks.

## Telemetry

Each hook run leaves one line in a local record: which hook ran, how long it took and how it ended. It never changes what the hook does, and nothing leaves your machine until you set it up to. [telemetry.md](telemetry.md) says what is in the line and how to turn it off.

## Removed from the predecessor

HolyClaude, the project before this one, had more hooks: a guard on Bash and file writes, a guard on dispatch, reminders about version control, and hooks that watched subagents. They are gone, and those rules are now part of the agents' instructions. No hook runs when a specialist starts (`SubagentStart`): its role file already holds its rules. [decisions.md](../reference/decisions.md) has the reasons and the figures.
