# Agent CLI

`holyagent-cli` is the command your agent uses to keep track of its work. It records what you asked for as an Intent, splits it into pieces called Assignments, hands those to specialists and saves what comes back.

You rarely need to type it yourself, but it helps when you want to see or fix what your agent recorded. To install or maintain HolyAgent, use [`holyagent`](usage.md#install) instead.

## A piece of work from start to finish

```sh
holyagent-cli intent create --objective 'Fix the release installer' --requirement 'Preserve existing state'
holyagent-cli assignment dispatch --role-task Explorer.lookup --role 'build log reader for the failed check' --objective 'Find the failed check' --criterion 'blocking:tests:Identify the failing command'
holyagent-cli assignment close <id> --outcome success --report-file <path>
```

The first command records the goal. The second creates an Assignment and prints the prompt for the specialist. The third saves the specialist's report.

`holyagent-cli -h` or `--help` lists every command. Add `--help` to one command to see its flags, for example `holyagent-cli assignment dispatch --help`.

## What it prints

Every run prints one [TOON](https://toonformat.dev) document to standard output, help and errors included. `-v` and `--version` return a `version` field, which names the commit too in a plugin that Claude Code installed at one (`0.5.1 (dea61617f012)`), and the word `version` works too.

A failure carries an `error` record with a tag, a message, a hint and an exit code:

| Exit code | Meaning                   |
| --------- | ------------------------- |
| 2         | The arguments are wrong   |
| 3         | The operation was refused |
| 4         | State or I/O failed       |

A mistyped command gets a `Did you mean ...` hint with the closest ones. `assignment plan`, for instance, points to `plan`.

The CLI never reads standard input and never opens a prompt. When a decision is yours, the agent asks you with its own question tool. To give a flag several values, repeat it. State files are JSON and are checked each time they are read or written. Leave existing state files where they are when you switch to this command.

## Start an Assignment

`assignment dispatch` creates an Assignment and starts it in one step. If you already have one that is Ready, pass only its `--id`.

- **`--role-task`** picks the kind of work, such as `Worker.implementation`, and with it the model and effort. Upper and lower case do not matter. `implementation` alone works when only one role has that task. A word that several share, such as `visual` or `lookup`, is refused with their names.
- **`--role '<name>[ for <focus>]'`** says in plain words who the specialist will be. It does not affect routing. Without it, the role comes from the role task.
- **`--criterion '<blocking|advisory>:<dimension>:<text>'`** says what the result must meet. The dimensions are `behavior`, `regressions`, `tests`, `scope`, `style` and `repo-standards`, in any case. An unknown one is refused with every valid spelling.

The result holds the specialist's `prompt`, to be decoded before use, and `workTree`, the checkout the specialist is sent to, with its branch.

### Work in another work tree

By default the specialist works in the checkout you run the command in. To send it elsewhere, pass `--work-tree <path>`, on `assignment start` too. An Assignment that is Ready again, because its launch failed or the machine had no room, goes to the same checkout when you dispatch it by id. In the JSON input of the internal `scripts/holyagent.js assignment dispatch`, the key is `workTree`.

The path can be absolute or relative to the current folder. It must be an existing work tree of the same clone (`git worktree list`). Otherwise `InvalidDraft` lists the ones there are.

The brief, the ownership paths and the check against running writers then use that work tree. The state, the Intent in use and the brief file stay with the folder you ran the command in.

### Create now, start later

`assignment create --id-only` prints the new id alone, so a script can pass it on. If either step fails, the chain stops:

```sh
id=$(holyagent-cli assignment create --role-task Worker.implementation --objective 'Add the index' --criterion 'blocking:behavior:Queries use it' --ownership-path src/search.ts --id-only) \
  && holyagent-cli assignment dispatch --id "$id"
```

### Start several at once

Repeat `--id` for Assignments that are Ready, or pass `--file <path>` with a JSON array. Each item is `{"id": "<id>"}` or a new draft with `roleTask`, `objective`, `criteria` and, if you like, `workTree`.

All items are checked first. Then they start in order, each one checked against the Assignments already running. The result has:

- `dispatched`;
- `launches`, one row for each Assignment, with what a single dispatch prints and its `prompt`;
- `failed`, one row for each item that could not start, with `item`, `id`, `tag` and `message`. The usual causes are two writers on the same files or too many writers at once.

One item failing does not stop the others. If none starts, you get the first refusal, as for a single dispatch. One `--id` is a single dispatch, while a `--file` always gives the result for several, even with one item.

## Close an Assignment

`assignment close <id> --outcome <outcome>` ends an Assignment. A word such as `accepted`, `done` or `cancelled` is read as `success` or `stopped`, and `hints` says so. Success is not acceptance: to accept the work, add `--accept <rationale>`.

The report can come from two places:

- **`--report-file <path>`** keeps the text of a file as it is.
- **`--from-agent`** takes the final report from the agent itself, so nobody retypes it. It reads the Claude Code transcript of the recorded agent: the `SubagentHandback` message, or else the text of the last response once it ends with no further tool call.

`--from-agent` is refused, with the reason and nothing recorded, when the Assignment has no recorded agent, the agent has not returned a final report, or the transcript cannot be read. A workflow's agents have no transcript, and hosts other than Claude Code keep none that the CLI reads. It cannot be combined with `--report-file` or `--report-json`. An outcome other than success closes without a report.

### What acceptance checks

`--accept` reads the `evidence:` block at the end of the report. Every blocking criterion and every required label needs a line there with something to support it. The brief numbers the criteria and asks for lines such as `1: <support>`.

A line can name a criterion by:

- its number: `1`, `#1` or `criterion 1`;
- its text, or the part before the first colon;
- the start of its text, when no other criterion starts the same way;
- its meaning, when the words clearly fit one criterion better than any other. An ambiguous line counts for none.

If something is missing, the command exits 3 with `InsufficientAcceptance` and records nothing. It lists what has no evidence, the blocking criteria by number, and the lines that matched nothing.

## Goal

A goal says what "better" means for an Intent, so that every attempt is judged by the same measure. It is optional. An Intent without one works as usual.

```sh
holyagent-cli intent create --objective 'Make search faster' \
  --criterion '[metric|p95 -10%] p95 latency of /search drops' \
  --criterion 'no new test failures' \
  --addition 'bundle size stays flat:guardrail' \
  --assumption 'the benchmark box is quiet'
holyagent-cli intent baseline --summary 'p95 is 480ms' --evidence bench/before.txt --sha abc1234
holyagent-cli assignment create --role-task Worker.implementation --objective 'Add the index' --criterion 'blocking:behavior:Queries use it' --ownership-path src/search.ts --serves c1,c3
```

### Write the criteria

`--criterion` is for what the user asked. `--addition '<text>:checkable|guardrail'` is for what the root adds, and must say why.

Each criterion gets an id (`c1`, `c2` and so on) that is never reused in the Intent, and a `source`. It also has a `kind`: `metric`, `check`, `rubric` or `observation`. The default is `check`.

To choose the kind, start the text with `[<kind>]`, or with `[<kind>|<threshold>]` to set the target too, or with `[<kind>|<threshold>|<stretch>]` to add a stretch, as in `[metric|45 fps|50 fps]`. The target has to be met. The stretch is what to try for once it is, and it needs a target. That marker is not kept as part of the text. The rest is stored exactly as you wrote it.

Two criteria that differ only in case, spacing, hyphens, underscores or final punctuation are duplicates, and the second is refused.

In JSON the keys are `criteria`, `additions` (with `why`), `assumptions`, `editCriteria`, `removeCriteria` and `serves`.

### Record where you started

`intent baseline` records how things stand before the work. It needs a goal (`NoGoalCriteria` otherwise) and can be recorded once for each revision of the Intent (`BaselineAlreadyRecorded` after that).

`intent baseline` and `intent update` take an Intent id before the flags. Without one they act on the Intent in use.

### Change the goal

```sh
holyagent-cli intent update --edit-criterion 'c1=[metric|p95 -20%]' --remove-criterion c2 --material
holyagent-cli intent update --assumption 'no cold starts'
```

On `intent update`, `--criterion` always adds one. `--edit-criterion 'c1=<new text>'` replaces the text. With only a marker, as above, it changes the kind, threshold or stretch and leaves the text alone. An edit that changes nothing is refused.

Changing the criteria changes what the work is for, so it needs `--material`. It starts a new revision, makes open work stale and clears the baseline when the text or the kind of a criterion changes, since it no longer measures the same thing. A new criterion, a removed one or another target keeps it. Without the flag you get `CriterionLocked` when you touch a user's criterion and `CriteriaChangeNotMaterial` for any other change.

Assumptions are added without `--material`, and the baseline stays.

### Link work to the goal

`--serves c1,c3` says which criteria an Assignment moves forward. An id the Intent does not have is refused with `UnknownCriterion`, and so is any id when there is no goal.

To close such an Assignment with `--accept`, the report needs an evidence line for each criterion it serves, by id or by text. A bare number never means a goal criterion. If the same text is also one of the Assignment's own criteria or labels, only the id counts, so one line never supports both. A missing line refuses the acceptance and is named. The support for each is recorded. A criterion the user has removed since then needs none.

### See where it stands

`intent show` prints each criterion with its id, kind, threshold, stretch and source (`user` or `addition: <why>`), the assumptions, and the baseline or `no baseline yet`. `status` prints the criteria and the baseline too, but only counts the requirements and assumptions, because those lists grow.

## Say what is next and when it ships

```sh
holyagent-cli intent update --status 'PR 12 open; next: merge it once CI is green'
holyagent-cli intent update --ship 0.5.2
holyagent-cli intent update --clear-ship
```

**`--status`** holds the current state in one text: the next step, open pull requests, blockers. Each new one replaces the last, so a session that resumes reads what is true now, not a log. `intent show` and `status` print it, and `intent close` removes it.

**`--ship <version|future|whenever>`** says when the Intent should ship. It works on `intent create` too. `--clear-ship`, or `"ship": null` in JSON, removes it. `intent show`, `intent list` and `status` print it, and `status` sorts open Intents by it.

Shipping times are optional unless the project sets `intents.requireShip`. Then `intent create` without one exits 2 with `ShipRequired` and the accepted values, `--clear-ship` is refused, and `status` marks open Intents that have none.

Neither of the two needs `--material`.

## Editing records and syncing state

You can change one field or one item of a list without sending the rest again. A command makes all its changes or none.

```sh
holyagent-cli intent update --add-requirement 'Keep the CLI output stable' --remove-requirement-at 2 --replace-requirement '1=Preserve existing state'
holyagent-cli intent update --remove-assumption 'the benchmark box is quiet'
holyagent-cli assignment update <id> --objective 'Build the lexer' --add-scope 'its tests' --remove-evidence lint --replace-criterion '2=blocking:tests:Cover the refusal'
holyagent-cli assignment update <id> --add-serves c1,c3 --clear-follow-up-of --no-screen
```

Every list has the same four flags, and each can be repeated:

- `--add-<list>` adds an item. For assumptions, use `--assumption`.
- `--remove-<list>` removes the item with exactly that text.
- `--remove-<list>-at <position>` removes by position.
- `--replace-<list> <position=item>` replaces one.

On `intent update` the lists are `requirement` and `assumption`. On `assignment update` they are `scope`, `constraint`, `criterion`, `evidence`, `ownership-path`, `operational-path`, `dependency`, `independent-from` and `serves`. A criterion is written `<blocking|advisory>:<dimension>:<text>`, as in a dispatch.

`--requirement` adds to the list too, the same as `--add-requirement`. `--clear-requirements` empties the list, and together with `--requirement` it replaces the list. It cannot be mixed with the other flags above.

An Assignment can be edited while it is Ready, its `--objective` and `--role` included. Once it is Running or finished, or when it was planned for an older revision of the Intent, `assignment update` exits 3. Some fields never change, such as `--id`, `--slug`, `--state`, `--role-task` and `--acceptance`. Passing one exits 2 with the reason. [state.md](state.md#editing-records) has the full rules.

### Choose and sync the state mode

```sh
holyagent-cli state mode --choose
holyagent-cli state sync
```

Bare `holyagent-cli state mode` reads the current mode and its `source` without changing anything, and `state mode <branch|work|local>` records one (`--scope clone` for this clone only). `--choose` runs the ordered checks on an unset repository in one call: it records `local` for a repository the account owner does not control (unless git already tracks state under `.holyagent/`), `branch` when `origin` already holds the state branch, and `work` when git tracks `.holyagent/` files other than `config.json`. When no signal settles it, ownership cannot be verified, or `local` is refused because state is tracked, it changes nothing and prints what to ask and what each option leads to — listing any `CONTRIBUTING*`, `AGENTS.md` or `CLAUDE.md` files for the agent to check for an independent-PR rule first. If the user already named a mode, run `state mode <mode>` directly.

`holyagent-cli state sync` fetches the state branch, brings in the remote's commits and pushes yours. It prints `mode`, `branch`, `remote`, `pulled`, `pushed`, `how`, `head` and `note`.

It never forces. A rejected push, histories that conflict or a missing `origin` exits 3 with the cause. A network failure exits 4. In `work` and `local` mode there is nothing to carry, so it says so and exits 0.

## Record who did the work

Claude Code records most launches by itself. When it cannot, the root does it:

```sh
holyagent-cli assignment record <id> --agent <agentId> [--type <agentType>] [--effort <level>]
```

`--type` is the agent that ran, for example `heavy-reader`, and must be one the route allows. `--effort` is `low`, `medium`, `high`, `xhigh` or `max`. Both need `--agent`.

Without `--type`, the tier and kind stay unknown and the route's model and effort are kept. On Pi and Codex the record holds that host's model, and the effort you passed or else the one the host runs the role on. What is not known is left out. If the launch was already recorded and you pass neither flag, the command prints `alreadyRecorded: true` and writes nothing.

When the root uses a stronger agent than `assignment dispatch` suggested, it says why before the launch:

```sh
holyagent-cli assignment raise <id> --reason <text>
```

The record keeps the suggested tier (`dispatchedTier`) next to the one that ran (`tier`). `assignment show --full` prints both and the `raiseReason`. This only informs. If the reason is missing, the launch goes ahead and a hook points it out. A second reason replaces the first. The command is refused for work the root did itself and for an Assignment that is not Running.

## Look at Assignments

`assignment list` can filter by `--role <text>`, a part of the role's name or focus, and by `--kind <reader|writer|visual|inspector>`. A visual review counts as `inspector`.

`show`, `list` and `status` print each `role` and, once the work has started, its `launch`:

- `<tier>-<kind> <model> <effort>` for a specialist on Claude Code;
- the host's own model and effort on Pi or Codex, such as `default-writer gpt-6.3-astra xhigh`. The agent is left out when it is not known, and an unknown model or effort prints `unknown`. `show --full` adds the `host`;
- `direct` for work the root did itself;
- `unknown` for a record that has neither.

### What the work cost

On Claude Code, closing an Assignment also measures its agent's transcript. `assignment show` then prints `spend`: the `input`, `cacheRead`, `cacheWrite` and `output` tokens, the `calls` and `apiEquivalentUsd`.

That last figure is what the same tokens would cost at API list prices. It is not a bill. `unpricedCalls` appears when a model has no listed price.

`status` and `intent show` add up the Assignments of an Intent, with the number of measured `agents`. Nothing is printed before the first one is measured. No instruction and no routing decision reads these numbers.

## The council

The [council](council.md) lets the root use models from your other subscriptions. It is off until you turn it on ([settings.md](settings.md#council-keys)), and while it is off none of this appears.

When it is on, `plan` and `assignment dispatch` add two lists:

- **`council`** has a row for each member that can take part and each role it may take: `member`, `role`, `assignment`, `provider`, `model` and `effort`. `plan` covers the Assignments it recommends, and `dispatch` the one it started. An `opine` row has no Assignment, since it helps to choose a direction. The model and effort are what the member's integration has configured ([routing.md](routing.md#the-council)).
- **`councilSkipped`** has each member left out and why. It is the one your session runs in, it is switched off (`<integration>.enable`), or it is not logged in. In the last case the reason names the login command. An empty list is not printed.

These rows are suggestions. HolyAgent does not run them by itself, and they are separate from `routing` and its candidates, which describe the current host. Logins are checked once in each `plan` or `dispatch`.

`setup status` lists `council` as an open question, with the flags for each answer, only while you have not answered and at least one integration could take part. When the council is on and a member cannot take part, it shows `councilSkipped` too. The agent changes these settings only with your permission, and `settings set` needs your answer quoted.

### Record what a member did

`assignment council run` and `intent council run` record their own step. To record one by hand, use `assignment council <id>`, or `intent council [id]` for an `opine` on an open Intent. Use one command for each run, with these flags:

```
--member <claude|pi|codex> --role <delegate|review|opine> --provider <name> --model <name> --effort <level> [--profile <normal|fast>] --started-at <UTC time> [--finished-at <UTC time>] --outcome <accepted|rejected|failed|stopped> --result <text>
```

The result is the record's `council` list, with `member`, `role`, `provider`, `model`, `effort`, `outcome`, `startedAt`, `finishedAt` and `result`. `assignment show --full` and `intent show` print the same list ([state.md](state.md#editing-records)).

## Find a browser

`render detect` finds a browser that works on this machine, for work that has to be looked at. It needs no Intent, reads no state and installs nothing. It tries these in order:

1. The programs named by `CHROME_BIN`, `CHROME_PATH`, `GOOGLE_CHROME_BIN` and `PUPPETEER_EXECUTABLE_PATH`.
2. Playwright's Chromium and headless shell, in `PLAYWRIGHT_BROWSERS_PATH` and then in Playwright's default cache, newest first.
3. Chrome, Chromium and Edge, on `PATH` or in their usual places.

Each one is started on an empty page, headless and without a sandbox, as Playwright does it. The first that prints the page and exits 0 wins.

The result is `launch`, with `executablePath` and `source`. If Playwright's library matches the installed revision, it finds its own browser without an `executablePath`, and a note says so. `attempts` lists what failed before, each with `source`, `target`, `ok` and a `reason`: the signal, the exit code with the last error line, or the 20-second timeout. If nothing works, `launch` is `none` and the attempts show why.

## Host

The CLI words its help and its instructions for the agent that runs it. `HOLYAGENT_HOST` names that agent: `claude` (the default), `pi`, `codex` or `agy`. Any other value is an error.

You do not normally set it. Claude's copy always answers as `claude`. The copy that Pi and Codex share answers as `codex` when the variable is exactly `codex`, and as `pi` otherwise. `setup codex` sets it for the commands Codex runs ([the host variable](../../packages/integrations/codex/README.md#the-host-variable)). It also answers as `agy` when Antigravity runs it, which it knows by `ANTIGRAVITY_CONVERSATION_ID`.

Codex differs in these ways:

- **Launching.** `assignment dispatch` prints a profile name such as `holyagent-default-writer`, to pass as `agent_type` to `spawn_agent`. It prints no model or effort, because the profile fixes both. `setup codex` writes that profile as `agents/<name>.toml` in the Codex home. In a home that only has the profiles of an earlier version, one per role, it prints the old name and a `note` that says to run setup again. The prompt tells the specialist to read its brief with the shell.
- **Recording.** `assignment record` takes the id that `spawn_agent` returns, and refuses the forms for workflows.
- **Checking.** `reconcile` confirms that an agent is gone with `wait_agent` or its transcript.
- **No workflows.** Codex has no workflow tool, so `plan` starts specialists directly, whatever `HOLYAGENT_WORKFLOWS` or Claude's settings say.
- **No routing profile.** `HOLYAGENT_ROUTING_PROFILE` has no effect.
- **Not listed.** `assignment reports`, `vcs identity` and Claude's hooks.

The host entry bundled with each integration also handles hook JSON and the browser server's MCP messages.

## Managed Codex Cloud setup

For Codex Cloud, add one line to the environment's Install script ([the line](../install/codex-cloud.md#the-setup-script-line)). It runs the public command:

```sh
holyagent setup codex --cloud [--non-interactive] [--dry-run]
```

It prepares the profile at `CODEX_HOME`, or at `~/.codex` when that is not set. It prints plain report lines instead of TOON. Like `setup claude --cloud`, it exits 0 even when a step fails, so the environment still starts.

The agent CLI has an older way that still works:

- `holyagent-cli setup codex cloud`, or the same with `--instructions`, only prints the steps.
- `--apply` sets up the native profile without questions. The verified Cloud startup profile must already be in `CODEX_HOME`.
- `--apply --dry-run` shows what it would do.

A successful `--apply` returns `profile-configured`. That means the files are ready, not that the managed runtime is active.

Neither way has been tested in a real Codex Cloud environment. The [managed Cloud guide](../install/codex-cloud.md) has the details.

## Export a local skills archive

You can save the installed package's skills as a portable ZIP, to look at what it contains. Choose a new file name in an existing folder, outside the Codex profile folders.

```sh
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip --dry-run
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip
```

The dry run writes nothing. Both print TOON with the export status, the path, the package version and the next steps.

The archive holds the portable plugin manifest and the bundled skills ([plugin package format](https://developers.openai.com/plugins/build/plugins#plugin-structure)). The `skills/<name>/SKILL.md` entries in the exported ZIP are the list of skills in that version. It holds no local profiles, credentials, launchers or permission settings.

The export reports `cloudActivation: unverified`, because it only writes a local archive and does not install or activate anything. To set up Cloud, use the [personal environment's Install script](../install/codex-cloud.md#personal-account-prepare-the-existing-environment).
