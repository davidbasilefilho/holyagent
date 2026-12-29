# Saved hillclimbs

A **hillclimb** is an iterative improvement loop: measure a starting baseline, try one small change, keep it only when measurements improve without hurting anything else, and repeat. Saving a hillclimb lets you reuse the same goal, checks, and stopping rules across future runs, while each run sets its own target and stretch goals once its baseline is measured.

```sh
holyagent-cli hillclimb save --from faster-build.md   # validate, save, approve locally, generate skill
holyagent-cli hillclimb list                          # list saved hillclimbs and approval status
holyagent-cli hillclimb start faster-build            # start a new run and create its Intent
```

This repository ships four examples: [`benchmark/hillclimb.md`](../../benchmark/hillclimb.md) for the frontend [benchmark](../maintain/benchmark.md), [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md) for instruction [ablation](../maintain/ablation.md), and [`benchmark/speed-hillclimb.md`](../../benchmark/speed-hillclimb.md) and [`benchmark/cleanup-hillclimb.md`](../../benchmark/cleanup-hillclimb.md), which run before a stable release.

## Built-in codebase cleanup and past conversations

- **Codebase cleanup:** you do not need a saved definition to clean up a repository—just ask in plain words (such as "clean up this code" or "remove redundant tests"). The built-in `hillclimb` skill removes dead code, duplication, redundant comments, and tests proven redundant by another test, landing small pull requests and reporting before-and-after size.

### Learn from past conversations

Instruction hillclimbs can scan past sessions on your machine for places where an agent stalled or failed, turning those cases into failing-then-passing tests before trimming instruction rules one at a time. Conversations stay strictly on your machine and nothing from them is copied into tests. Claude Code deletes local transcripts after 30 days unless you extend `cleanupPeriodDays` ([conversation history](usage.md#claude-codes-git-instructions-and-conversation-history)).

## Writing a hillclimb file

Describe a reusable hillclimb in a Markdown file using these exact section headings (unknown headings, duplicate sections, or home-directory paths fail validation with line numbers; text between the title and the first `##` heading is ignored):

```markdown
# Faster build

## Name

faster-build

## Use when

the build is slow and the work is to make it faster

## Objective

Cut the build time without changing what it produces.

## Criteria

- The build of a clean checkout takes less time.
  - kind: metric
  - checks: k1

## Additions

- The test suite still passes.
  - why: guardrail
  - kind: check
  - checks: k2

## Checks

- k1: the build time
  - how: command
  - command: `bun run build`
  - repeat: 3
- k2: the tests
  - how: command
  - command: `bun test`

## Levers

- the bundler options

## Frozen

- the source files

## Stop

- no gain: 5

## Record

docs/faster-build
```

- **`Name`:** lowercase letters, digits, and hyphens, up to 54 characters, never containing `claude` or `anthropic`. Saving it generates a skill named `hillclimb-<name>`.
- **`Use when`:** the condition completing `"Use when ..."`, so agents know when to pick the skill.
- **`Criteria` and `Additions`:** set `kind` (`check` by default, or `metric`, `rubric`, `observation`), list the `checks` ids (`k*`) that measure it, and set `why` (`checkable` or `guardrail`) on additions. Do not hardcode `threshold`, `stretch`, or stop `target` values in the reusable file—each run sets those after measuring its baseline.
- **`Checks`:** set `how` (`command`, `rubric`, or `observation`), plus optional `repeat` and `cost`.
- **`Levers`, `Frozen`, `Stop`, and `Record`:** list what trials may change (`Levers`), what must stay untouched (`Frozen`), optional stop limits (`no gain`, `ceiling`), and a repository-relative folder for notes (`Record`).

## Commands

| Command                                                    | What it does                                                                         |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `hillclimb save --from <file> [--force]`                   | Validates the file, saves `hillclimbs/<name>.json`, approves locally, makes skill    |
| `hillclimb list`                                           | Lists saved hillclimbs, whether each is approved locally, and skill status           |
| `hillclimb show <name>`                                    | Prints one saved hillclimb in full                                                   |
| `hillclimb approve <name> --user-answer <words> [--force]` | Approves a hillclimb pulled from another clone and generates its skill               |
| `hillclimb remove <name> [--force]`                        | Removes the saved record, local approval, and generated skill files in this checkout |
| `hillclimb start <name> [--force]`                         | Ensures the skill exists, creates an Intent from the definition, and names the skill |

On Pi, `save`, `list`, `show`, `remove`, and `start` are also available as [native `holyagent_hillclimb_*` tools](native-tools.md). `approve` stays CLI-only because it requires `--user-answer`.

## Running a hillclimb and setting goals

Running `hillclimb start <name>` creates an Intent from the saved objective, criteria, and additions, and prints the generated skill path for the agent to read immediately. (In Claude Code and Codex the skill loads automatically on the next turn; Pi reloads skills automatically after the turn settles, and Codex also prints a `/goal` prompt.)

After measuring and recording the baseline with `intent baseline`, set a **target** (a worthwhile win over baseline) on each criterion that is measured or observed. The output of `intent baseline` names them, with the command that sets them (`next`):

```sh
holyagent-cli intent update --material --edit-criterion 'c1=[metric|under 30 seconds]'
```

The loop stops once the goals that were set are met or trials stop producing gains.

A **stretch** goal after the target, as in `[metric|under 30 seconds|under 15 seconds]`, makes the run go on past the target. It costs more usage, so runs ask for one only with [`intents.requireStretch`](settings.md) on. You can always set one yourself.

## Approvals and generated skills

- **Clone-local approval:** hillclimbs synced from another machine or clone start as `pending` and cannot run until you approve them with `hillclimb approve`. Each approval is tied to the exact SHA-256 of the saved definition and stored locally in `.git/holyagent/hillclimb-approvals.json` (or `.holyagent/local/hillclimb-approvals.json` outside Git).
- **Generated skill files:** HolyAgent writes `.claude/skills/hillclimb-<name>/SKILL.md` and `.agents/skills/hillclimb-<name>/SKILL.md` and hides them in `.git/info/exclude` (refusing symlink escapes). Each skill is tracked as `current`, `outdated` (replaced automatically), `edited` (kept unless `--force` is passed), or `foreign` (never overwritten). Past 20 approved hillclimbs on one clone, the CLI suggests pruning ones you no longer use.
