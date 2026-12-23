# Agent CLI

`holyagent-cli` is the automation interface for Intents, Assignments, state and agent operations. For T3 Code installation and maintenance, use [`holyagent`](usage.md#install).

## Input

Run `holyagent-cli -h` or `holyagent-cli --help` for the command list. For a command's typed flags, run its help, for example `holyagent-cli assignment dispatch --help`. Repeat list flags once for each value. Pass specialist reports through `--report-file` to preserve their text, or take them from the agent with `assignment close --from-agent`. The agent CLI does not read stdin or open a terminal prompt. Use the host's question tool for a decision that belongs to the user.

```sh
holyagent-cli intent create --objective 'Fix the release installer' --requirement 'Preserve existing state'
holyagent-cli assignment dispatch --role-task Explorer.lookup --role 'build log reader for the failed check' --objective 'Find the failed check' --criterion 'blocking:tests:Identify the failing command'
holyagent-cli assignment close <id> --outcome success --report-file <path>
```

Each `--criterion` uses `<blocking|advisory>:<dimension>:<text>`. The dimensions are `behavior`, `regressions`, `tests`, `scope`, `style` and `repo-standards`. Supply only `--id` (with `--work-tree` if needed) to dispatch an existing Ready Assignment. The role task and the dimension are read without regard to case (`worker.implementation` is `Worker.implementation`); an unknown one is refused with every valid spelling. `--role '<name>[ for <focus>]'` states, in the root's own words, the role the agent will have; `--role-task` still routes. Without it the role is derived from the role task, so every Assignment has one. The CLI checks flags and validates JSON state on read and write. Keep existing state files in place when switching to the new command.

`assignment create --id-only` prints the new id alone on one line instead of the TOON record, so a shell step that needs only the id takes it from the same call, with a failure of either step stopping the chain:

```sh
id=$(holyagent-cli assignment create --role-task Worker.implementation --objective 'Add the index' --criterion 'blocking:behavior:Queries use it' --ownership-path src/search.ts --id-only) \
  && holyagent-cli assignment dispatch --id "$id"
```

`assignment dispatch` starts several Assignments in one call: repeat `--id` for Ready ones, or give `--file <path>` a JSON array in which each item is `{"id": "<id>"}` or a new draft (`roleTask`, `objective`, `criteria`, with an optional `workTree`). The items are checked first and then started in order, each against the Assignments already running. The result is `dispatched`, `launches` (one row per Assignment with the fields a single dispatch prints and its `prompt`) and, for an item that could not start (an ownership overlap, the writer budget), `failed` rows with `item`, `id`, `tag` and `message`; the others still start. When no item starts, the first refusal is the result, as for a single dispatch. One `--id` is a single dispatch, and an array of any length (a one-item `--file` included) prints the several-form result. A word that names an outcome without being one (`accepted`, `done`, `cancelled`) is read as `success` or `stopped` and the result says so in `hints` (`accepted` also reminds you that acceptance needs `--accept <rationale>`); `--role-task implementation` is read as `Worker.implementation` when only one role has that task, and one that several share (`visual`, `lookup`) is refused naming them.

`assignment close <id> --outcome success --from-agent` takes the report from the agent itself, so the root never retypes it: it reads the final report of the Assignment's recorded agent from its Claude Code transcript (the `SubagentHandback` message, else the text of its last response, only once it ends with no further tool call), and `--accept` matches the criteria and labels against that original text. It is refused, naming why and recording nothing, when the Assignment has no recorded agent, the transcript is not readable (a workflow's agent has none, and other hosts keep no transcript the CLI reads) or the agent has returned no final report yet; a non-success outcome closes without a report instead. It cannot be combined with `--report-file` or `--report-json`. `assignment record` for an agent that the launch hook already recorded, with no `--type` or `--effort`, prints `alreadyRecorded: true` and writes nothing.

`render detect` finds a browser for a render target: it tries, in order, the executables named by `CHROME_BIN`, `CHROME_PATH`, `GOOGLE_CHROME_BIN` and `PUPPETEER_EXECUTABLE_PATH`, Playwright's Chromium and headless shell (in `PLAYWRIGHT_BROWSERS_PATH`, then Playwright's default cache, newest revision first), and Chrome, Chromium and Edge on `PATH` or at their usual places. Each is started once, headless and without a sandbox as Playwright starts it, on an empty page; the first that exits 0 and prints the page ends the search. The result is `launch` (`executablePath` and `source`, with a note that Playwright finds its own install without an `executablePath` when the library's revision matches) and the `attempts` before it, each with `source`, `target`, `ok` and the `reason` it failed (the signal that ended it, its exit code and last stderr line, or a timeout of 20 seconds). With no working browser `launch` is `none`, the attempts are the evidence of the blocker, and nothing is installed. It reads no state and needs no Intent.

Closing an Assignment with `--accept` reads the `evidence:` block of the report. The brief numbers the Assignment's criteria (`1. [blocking] ...`) and asks the specialist to key each criterion line by its number (`1: <support>`), and a line names a criterion by its number (`1`, `#1`, `criterion 1`), by its text (or the text before its first colon), by a start of its text that no other criterion shares, or by its meaning when its content words fit exactly one criterion clearly more than any other (the key's words are mostly in it, and it leads the runner-up by a margin; an ambiguous line names none). Goal criteria keep their ids (`c1`), which a bare number never names. Every blocking criterion and required label still needs a line with a support; a refusal (`InsufficientAcceptance`, exit 3, nothing recorded) lists what has none, the blocking criteria left uncovered by number and the report lines that matched nothing.

## Goal

An Intent may carry a locked goal, the one definition of "better" that every candidate is judged against. An Intent without one behaves as before; no stored state changes.

```sh
holyagent-cli intent create --objective 'Make search faster' \
  --criterion '[metric|p95 -10%] p95 latency of /search drops' \
  --criterion 'no new test failures' \
  --addition 'bundle size stays flat:guardrail' \
  --assumption 'the benchmark box is quiet'
holyagent-cli intent baseline --summary 'p95 is 480ms' --evidence bench/before.txt --sha abc1234
holyagent-cli intent update --edit-criterion 'c1=[metric|p95 -20%]' --remove-criterion c2 --material
holyagent-cli intent update --assumption 'no cold starts'
holyagent-cli intent update --status 'PR 12 open; next: merge it once CI is green'
holyagent-cli intent update --ship 0.5.2
holyagent-cli intent update --clear-ship
holyagent-cli assignment create --role-task Worker.implementation --objective 'Add the index' --criterion 'blocking:behavior:Queries use it' --ownership-path src/search.ts --serves c1,c3
```

- A criterion has an id (`c1`, `c2`, ... in order, never reused within the Intent), its text, a `source` and a `kind`: `metric`, `check`, `rubric` or `observation` (default `check`), with an optional threshold. `--criterion` is the user's own. `--addition '<text>:checkable|guardrail'` is the root's and must say why. A text is stored exactly as given; to set the kind and threshold, start it with the marker `[<kind>]` or `[<kind>|<threshold>]` (the marker is not part of the text). Criteria whose text differs only in case, spacing, hyphens, underscores or trailing punctuation are duplicates and are refused. Over JSON, `criteria`, `additions` (with `why`), `assumptions`, `editCriteria`, `removeCriteria` and `serves` carry the same.
- On `intent update`, `--criterion` always adds. `--edit-criterion 'c1=<new text>'` replaces a criterion's text, and `--edit-criterion 'c1=[metric|p95 -20%]'` changes only its kind or threshold (a text after the marker replaces the text as well; what an edit does not name stays). An edit that changes nothing is refused. Any change to the criteria (add, edit, remove) is material: it needs `--material`, moves the revision, which makes open work stale, and clears the baseline. Editing or removing a user criterion without `--material` is refused as `CriterionLocked`, any other criteria change as `CriteriaChangeNotMaterial`. Assumptions are appended (and edited one at a time, see below), are not material and keep the baseline.
- `--status '<text>'` on `intent update` sets the Intent's one status (the next action, open pull requests and blockers) and each call replaces it whole; it is not material, an Intent without one has none, a record written before the field decodes as before, and `intent close` drops it. `intent show` and `status` print it, so a session that resumes reads current work, not a log. Assumptions stay for real assumptions.
- `--ship <version|future|whenever>` on `intent create` and `intent update` sets when the Intent is meant to ship, and `--clear-ship` on `intent update` removes it (`"ship": null` over JSON). It is optional and not material; `intent show`, `intent list` and `status` print it, and `status` orders the open Intents by it. A project that sets `intents.requireShip` refuses `intent create` without it (`ShipRequired`, exit 2, naming the accepted values) and `status` marks the open Intents without one.
- `intent baseline` records where the criteria stand once per revision (`BaselineAlreadyRecorded` after the first; a criteria change clears the baseline and a new revision allows another) and needs goal criteria (`NoGoalCriteria`). `intent update` and `intent baseline` take an optional Intent id before the flags; without it they act on the Intent in use.
- `intent show` prints each criterion with its id, source (`user` or `addition: <why>`), kind and threshold, the assumptions, and the baseline or `no baseline yet`. `status` prints the same criteria and baseline but gives the assumptions (and the requirements) as counts on the Intent's row, since the lists grow with the work and `intent show` holds them.
- `--serves` names the criteria an Assignment advances. An id the Intent does not hold, or any id on an Intent without a goal, is refused at creation (`UnknownCriterion`). Closing it with `--accept` then needs a line in the report's `evidence:` block for each served criterion, by its id or its text (matched like the other criteria; where the text is also one of the Assignment's own criteria or labels, only the id names it, so one line never supports both); a missing one refuses the acceptance and names it. The acceptance records the support for each. A served criterion the user has since removed needs none.

## Editing records and syncing state

Change one field or one list item without resending the record or the list; the call applies together or not at all (see [state.md](state.md#editing-records) for what never changes and what the lifecycle forbids).

```sh
holyagent-cli intent update --add-requirement 'Keep the CLI output stable' --remove-requirement-at 2 --replace-requirement '1=Preserve existing state'
holyagent-cli intent update --remove-assumption 'the benchmark box is quiet'
holyagent-cli assignment edit <id> --objective 'Build the lexer' --add-scope 'its tests' --remove-evidence lint --replace-criterion '2=blocking:tests:Cover the refusal'
holyagent-cli assignment edit <id> --add-serves c1,c3 --clear-follow-up-of --no-screen
holyagent-cli state sync
```

- Item flags exist for every list: `--add-<list>`, `--remove-<list>` (exact text), `--remove-<list>-at <position>` and `--replace-<list> <position=item>`, each repeatable. The lists are `requirement` and `assumption` (appended by `--assumption`) on `intent update`, and `scope`, `constraint`, `criterion` (`<blocking|advisory>:<dimension>:<text>`), `evidence`, `ownership-path`, `operational-path`, `dependency`, `independent-from` and `serves` on `assignment edit`. `--requirement` and `--clear-requirements` keep replacing and clearing the whole requirement list and cannot be combined with item flags.
- `--role` is editable on a Ready Assignment, like `--objective`.
- `assignment record <id> --agent <agentId> [--type <agentType>] [--effort <level>]` records the launch as it ran: the base agent (`--type`, for example `heavy-reader`; the route's allowed agents only), its model and the effort passed (`low`, `medium`, `high`, `xhigh` or `max`). Without `--type` the tier and kind stay unknown and the route's model and effort stand; a known recorded agent keeps its launch. Under Pi and Codex the model and effort are that host's, with or without `--type`: the effort passed, and otherwise the route or profile the host runs the role on; what is not known is left out ([state.md](state.md#editing-records)). `--type` and `--effort` need `--agent`.
- `assignment raise <id> --reason <text>` records, on a Running Assignment and before its launch, why the specialist runs above the tier `assignment dispatch` printed. The record keeps that `dispatchedTier` beside the launched `tier`; `assignment show --full` prints both and the `raiseReason`. Without a reason, the launch hook says so when the launch is above the dispatched tier. It informs only. A repeat replaces the reason, and direct work or an Assignment that is not Running is refused.
- `assignment list` filters with `--role <text>` (a substring of the role's name or focus) and `--kind <reader|writer|visual|inspector>` (a visual review records `inspector`). `show`, `list` and `status` print each Assignment's `role` and, once started, its `launch` (`<tier>-<kind> <model> <effort>`, `direct` for work the root did itself); a record without them prints `unknown`. A launch on Pi or Codex prints that host's model and effort (`default-writer gpt-6.3-astra xhigh`), without the base agent when it is not known and with `unknown` for a model or effort that is not, and `show --full` adds its `host`. Where `assignment close` measured the agent's transcript (Claude Code), `assignment show` adds `spend` (`--full` too): `input`, `cacheRead`, `cacheWrite` and `output` tokens, `calls` and `apiEquivalentUsd`, the cost the same tokens would have at API list prices, not a bill (`unpricedCalls` appears when a model has no listed price). `status` and `intent show` print the sum over an Intent's Assignments as `spend`, with `agents`, the number of measured agents; nothing prints it before an Assignment is measured. The figures only measure: nothing in the instructions or routing reads them.
- A flag for a field that never changes (`--id`, `--slug`, `--state`, `--role-task`, `--acceptance`, ...) is accepted only to be refused with its reason (exit 2). `assignment edit` on a Running or finished Assignment, or one planned against an older revision, exits 3.
- `state sync` fetches the state branch, brings the remote's commits in, pushes what the remote lacks and prints `mode`, `branch`, `remote`, `pulled`, `pushed`, `how`, `head` and `note`. It never forces: a rejected push, histories that conflict or a missing `origin` exit 3 with the cause, and a network failure exits 4. In `work` and `local` mode it says there is nothing to carry and exits 0.

## The council

The council is optional and off; the user turns it on in their own config ([settings.md](settings.md#council-keys)). Its commands and output change nothing while it is off.

- With it on, `plan` and `assignment dispatch` add `council`, a row for each member that can take part and each role it may take: `member`, `role`, `assignment` (the Assignment the row is for; none for `opine`, which helps decide direction), `provider`, `model` and `effort`. They are what the member's integration has configured for the equivalent role ([routing.md](routing.md#the-council)). `plan` lists the rows of the Assignments it recommends, `dispatch` those of the Assignment it started. A row is a plan for the root to run in the member's own harness, not something HolyAgent runs, and the list is apart from `routing` and its candidates, which describe this host.
- `councilSkipped` lists each configured member that is left out, with its reason: it is the integration the session's root runs in, it is switched off (`<integration>.enable`) or it is not logged in (the reason names the login command). A list with nothing in it is left out, so a council with every member eligible prints no `councilSkipped`. Checking the logins runs each integration's status command once per `plan` or `dispatch`, and only while the council is on.
- `setup status` lists `council` among the open items, with the question and the flags that record each answer, only while no answer is saved and at least one integration could take part; with none, nothing is asked. With the council on and a member that cannot take part, it adds `councilSkipped`. The agent changes these settings only with the user's permission (`settings set` needs the user's answer quoted).
- The root records what a member did with `assignment council <id>` or `intent council [id]` (an open Intent, `opine` only), one step per run, as flags: `--member <claude|pi|codex> --role <delegate|review|opine> --provider <name> --model <name> --effort <level> [--profile <normal|fast>] --started-at <UTC time> [--finished-at <UTC time>] --outcome <accepted|rejected|failed|stopped> --result <text>`. The launch's host is the member. The result is the record's `council` list, as rows of `member`, `role`, `provider`, `model`, `effort`, `outcome`, `startedAt`, `finishedAt` and `result`; `assignment show --full` and `intent show` print the same list. See [state.md](state.md#editing-records) for the record.

## Output

Every invocation writes one TOON document to stdout. This includes help, errors and `-v` or `--version`, which return a `version` field. Read the dispatch response's decoded `prompt` field to obtain the original prompt. Its `workTree` field names the checkout the brief sends the specialist to, which is the one dispatch ran in (with its branch); to name another work tree of the same repository without leaving the current folder, pass `--work-tree <path>` (`workTree` in the JSON input of `holyagent-cli assignment dispatch`; also on `assignment start`). The path must be an existing work tree of the clone (`git worktree list`), absolute or relative to the current folder, else `InvalidDraft` lists the clone's work trees; the brief, the ownership paths and the check against Running writers then use it, while the state, the Intent in use and the brief file stay with the folder the command ran in. An unknown command or subcommand gets a `Did you mean ...` hint with the closest commands (`assignment plan` names `plan`), and `version` is read as `--version`. Failures carry an `error` record with a tag, a message, a hint and an exit code. Exit code 2 means invalid arguments, 3 means a refused operation and 4 means a state or I/O failure.

The bundled host entry handles hook JSON and browser server MCP messages for the integrations.

## Host

The CLI words its help, plan and dispatch output for the host that runs it, which `HOLYAGENT_HOST` names: `claude` (the default), `pi` or `codex`. Any other value is a usage error. The agent CLI each integration ships sets the variable itself: Claude's always answers as `claude`, and the one Pi and Codex share answers as `codex` when the variable is exactly `codex` and as `pi` otherwise. Under `codex`:

- `assignment dispatch` prints the profile name `holyagent-<agent>`, such as `holyagent-worker-implementation`, to pass as `spawn_agent`'s `agent_type`, and no model or effort: the profile that `setup codex` writes as `agents/<name>.toml` in the Codex home pins both. The prompt has the specialist read its brief with the shell.
- `reconcile` confirms an agent is gone with `wait_agent` or its transcript.
- Codex has no workflow tool, so workflows are never available (`HOLYAGENT_WORKFLOWS` and Claude's settings do not change that) and `plan` launches direct subagents. `HOLYAGENT_ROUTING_PROFILE` selects nothing, because the profile pins the model. `assignment record` takes the id `spawn_agent` returns as it is and refuses the workflow forms, and `assignment reports`, `vcs identity` and Claude's hooks are not listed.

`setup codex` makes the commands Codex runs see `HOLYAGENT_HOST=codex` ([the host variable](../../packages/integrations/codex/README.md#the-host-variable)).

HolyCodex v0.16.12 is the precedent for shipping separate executables and validating options before running an agent operation. HolyAgent applies that separation with typed flags, TOON results and its existing JSON state schemas. [HolyCodex bin manifest](https://github.com/davidbasilefilho/holycodex/blob/a56aa726c39347e610d1e2430ac49ab4ef62aad6/packages/cli/package.json#L9-L12), [HolyCodex option validation](https://github.com/davidbasilefilho/holycodex/blob/a56aa726c39347e610d1e2430ac49ab4ef62aad6/packages/agent/src/index.ts#L364)

## Managed Codex Cloud setup

The public `holyagent setup codex --cloud [--non-interactive] [--dry-run]` is the one-line route: a line in the environment's Install script ([the line](../install/codex-cloud.md#the-setup-script-line)) prepares the profile at `CODEX_HOME`, else `~/.codex`, and prints report lines rather than TOON; like `setup claude --cloud`, it exits 0 beside a failed step so the environment still starts. The commands below are the agent CLI's older Install-script route, which stays beside it; both are untested in a real Codex Cloud environment.

Use `holyagent-cli setup codex cloud` or `--instructions` for read-only preparation steps. With the verified Cloud startup profile already supplied in `CODEX_HOME`, use `--apply` for non-interactive native profile setup or `--apply --dry-run` to preview. A successful apply returns `profile-configured`, not managed runtime activation. See the [managed Cloud guide](../install/codex-cloud.md).

## Export a local skills archive

Use explicit `--output` to export a portable skills ZIP from the installed package for inspection. Choose a new filename in an existing directory, outside Codex profile directories.

```sh
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip --dry-run
holyagent-cli setup codex cloud --output ./holyagent-cloud.zip
```

The dry run writes nothing. Both invocations return TOON with the export status, path, package version and next steps. The ZIP contains the portable plugin manifest and bundled skills. Use the `skills/<name>/SKILL.md` entries in the exported ZIP as the inventory for that package version. It contains no local profiles, credentials, launchers or permission settings. [Plugin package format](https://developers.openai.com/plugins/build/plugins#plugin-structure)

The export reports `cloudActivation: unverified`. It only writes a local archive and does not install or activate anything. For Cloud setup, use the [personal environment's Install script](../install/codex-cloud.md#personal-account-prepare-the-existing-environment).
