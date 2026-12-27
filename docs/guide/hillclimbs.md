# Saved hillclimbs

A hillclimb is a loop that makes something better step by step: measure, try a small change, keep it only if the measurement improves, repeat. When you want to run the same loop again, such as "make the build faster", save it. The next run starts from the same goal, the same checks and the same rules for when to stop.

```sh
holyagent-cli hillclimb save --from faster-build.md   # save a loop you described in a file
holyagent-cli hillclimb list                          # see what is saved
holyagent-cli hillclimb start faster-build            # start a run
```

A saved hillclimb is a template. `start` makes a run from it, which is an ordinary Intent (HolyAgent's record of what you asked for), and a generated skill tells the model how to loop.

This repository has two. In both, each measured goal has a target and a stretch, and the maintainer approves the result:

- **The frontend benchmark**, in [`benchmark/hillclimb.md`](../../benchmark/hillclimb.md). It runs a round, judges it blind, fixes HolyAgent's instructions where the judge found problems, and runs the next round ([benchmark](../maintain/benchmark.md), [more below](#the-benchmark-hillclimb)).
- **The instructions loop**, in [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md). It changes the instructions and measures the change against the base commit in a registered, blinded ablation, and prunes only by the registered rule ([ablation](../maintain/ablation.md)).

## Clean up a code base

You do not have to describe this one. Ask for it in your own words, such as "clean up this code" or "remove the redundant tests", and the `hillclimb` skill has the goal ready: less code to read and maintain, with the same behavior.

- It looks for code nothing uses, work done in two places, needless layers and checks, comments that repeat the code, and tests that protect nothing.
- It deletes a test only after it shows that another test catches the same failure.
- It works in small pull requests, with one commit for each kind of cleanup.
- At the end it reports the size before and after, and the doubtful cases it left for you.

## Learn from past conversations

A hillclimb on instructions can start from what went wrong in real use. It searches this project's past conversations on your machine for the places where an agent got stuck or slow, and turns them into tests. A test counts only after it fails the way the conversation did, in the real harness. Once it passes, rules can be cut one at a time, for as long as it keeps passing.

The conversations stay on your machine, and nothing from them is copied into a test. Claude Code deletes them after 30 days, so setup asks once whether to [keep them longer](usage.md#how-long-conversations-are-kept).

## Write one

Describe the loop in a Markdown file. You can commit it and review it like any other file.

```markdown
# Faster build

## Name

faster-build

## Use when

the build is slow and the work is to make it faster

## Objective

Cut the build time without changing what it produces.

## Criteria

- The build takes under 30 seconds on a clean checkout.
  - kind: metric
  - threshold: under 30 seconds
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

- target: the build takes under 30 seconds
- no gain: 5

## Record

docs/faster-build
```

| Section     | What to write                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Name`      | Lower-case words joined by hyphens, at most 54 characters, without `claude` or `anthropic`. The skill is called `hillclimb-<name>`                                                                                                             |
| `Use when`  | The situation that should load the skill. It completes the sentence "Use when ..."                                                                                                                                                             |
| `Objective` | What the loop is for                                                                                                                                                                                                                           |
| `Criteria`  | What you want, in your words. Each takes a `kind` (`metric`, `check`, `rubric` or `observation`; `check` if you leave it out), an optional `threshold` (the target), an optional `stretch` to try for after it, and the `checks` that judge it |
| `Additions` | Criteria that are not from you, with the same fields and a `why`: `checkable` or `guardrail`                                                                                                                                                   |
| `Checks`    | `k1`, `k2` and so on. Each is a `command`, a `rubric` or an `observation`, with optional `repeat` and `cost`                                                                                                                                   |
| `Levers`    | What a try may change                                                                                                                                                                                                                          |
| `Frozen`    | What must stay the same, because changing it would change the judge                                                                                                                                                                            |
| `Stop`      | A `target`, a number of tries with `no gain`, or both. `ceiling` is an optional point at which to ask you                                                                                                                                      |
| `Record`    | The path in the repository where tries are logged                                                                                                                                                                                              |

The format is strict. An unknown section, an unknown field or a repeated one is refused with its line number. Each criterion must name a check that exists, so nothing is left that nobody can judge. The text may not name a folder in someone's home, because the file can be shared. Text between the title and the first section is ignored, so use it to say how to use the file.

## Commands

| Command                                                    | What it does                                                                              |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `hillclimb save --from <file> [--force]`                   | Checks the file, saves the hillclimb, approves it on this clone and generates its skill   |
| `hillclimb list`                                           | Lists them: approved or pending, the size of each description and the state of each skill |
| `hillclimb show <name>`                                    | Prints one in full                                                                        |
| `hillclimb approve <name> --user-answer <words> [--force]` | Approves one that came from another clone, with your own words, and generates its skill   |
| `hillclimb remove <name> [--force]`                        | Removes it, this clone's approval and the generated skills of this work tree              |
| `hillclimb start <name> [--force]`                         | Makes sure the skill exists in this work tree and starts a run                            |

The commands take flags and one name, not JSON. On Pi the same work is done by native tools (`holyagent_hillclimb_save`, `_list`, `_show`, `_remove` and `_start`), which take the hillclimb as fields or as `from`. Approving is only on the CLI, because it needs your words.

Save the file again after you change it. The revision moves and the skill follows. Saving the same content changes nothing.

## Start a run

`hillclimb start <name>` creates an Intent with the objective, the saved criteria unchanged, the additions with their reasons, and one requirement that names the hillclimb and its revision. The skill then has the model record the starting point with `intent baseline`, log each try under the record path, and close the Intent once every criterion has evidence against that starting point.

Coding tools list their skills when a session starts, so a new one may not show up at once. You do not have to wait. The output names the file to `read` now and what happens `next`:

| Tool        | Reads                | When the skill is listed                                 |
| ----------- | -------------------- | -------------------------------------------------------- |
| Claude Code | `.claude/skills/...` | From the next turn. If it is not there, `/reload-skills` |
| Pi          | `.agents/skills/...` | After HolyAgent reloads Pi, once the turn ends           |
| Codex       | `.agents/skills/...` | From a later turn                                        |

`skillChanged: true` in the output means a skill file was written or removed. On Pi, the extension sees it and sends `/holyagent-reload-skills` when the turn settles. A specialist's session, a session with HolyAgent off and an aborted run send nothing.

On Codex, `start` also prints a `goal`: text you can paste after `/goal` to let the hillclimb run until its stop rule. It fits Codex's 4,000-character limit. HolyAgent cannot turn that mode on for you, and other tools get no goal.

## When a hillclimb comes from someone else

A hillclimb becomes instructions a model follows. So one that arrives from another clone does nothing until you approve it here. Until then it is `pending`: it shows in `list` and `show`, has no skill, and `start` refuses it (`HillclimbPending`, exit 3). The model shows it to you and runs `approve` with your answer, which is kept with the approval.

- **Approvals stay on your clone**, in `holyagent/hillclimb-approvals.json` of its git common directory (`.git/holyagent/` in a plain checkout), shared by its work trees. Without a Git repository, they are in the state folder's `local/hillclimb-approvals.json`. No checkout, fetched branch or commit can supply that file. Approvals an earlier build kept in `local/` of a Git clone are not read.
- **An approval covers exact content**, through a SHA-256 of the record. If the record changes, it is pending again.
- **Saving approves.** A hillclimb you save was made here. Saving the same content again also approves a pending one, without asking for your words, so a model that can run `save` can approve a record whose content it has.
- **Your words are not verified.** `--user-answer` makes `approve` require them and keeps them as a trail. Nothing checks that you wrote them.

## Where things are kept

The hillclimb itself is `hillclimbs/<name>.json` in the [state folder](state.md), checked when it is saved and again when it is read. Only `holyagent-cli` writes it. It travels the way your other records do: on the state branch in `branch` mode, with your commits in `work` mode, and not at all in `local`. If you have not chosen a mode, `save` tells you it will not reach other clones.

`hillclimbs/` must be a real directory. A link or a file in its place is refused with `StateIo` (exit 4), because a write through it would leave the state folder.

### The generated skills

Each approved hillclimb becomes `hillclimb-<name>/SKILL.md`, in `.claude/skills/` for Claude Code and `.agents/skills/` for Pi and Codex. The text is the same for all, and it loads on its description like any other skill. Skills never travel. Git ignores both folders through `.git/info/exclude`, and those lines stay after you remove a hillclimb, since another work tree may still need them. In another work tree, `approve` or `start` generates what is missing.

HolyAgent keeps a hash in each skill to know whether you changed it:

| State      | Meaning                               | What a save or start does                                                           |
| ---------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| `current`  | Matches the hillclimb                 | Nothing                                                                             |
| `outdated` | Generated, untouched, now out of date | Replaces it                                                                         |
| `edited`   | You changed it by hand                | Refuses with `HillclimbSkillRefused` (exit 3) before writing; `--force` replaces it |
| `foreign`  | Not made from a hillclimb             | Never overwrites it, even with `--force`                                            |

`remove` deletes only the `SKILL.md` it generated, and the folder when nothing else is in it. It says what it kept.

Every path is resolved to its real location first. One that leads out of the repository's real `.claude/skills` and `.agents/skills` is refused with `StateIo` (exit 4) before anything is written, with or without `--force`. A link between those two folders works, such as this repository's `.agents/skills -> ../.claude/skills`. `list` shows a skill behind a link that leads elsewhere as `outside`, and `remove` keeps it.

### If you have many

Every session lists the description of every approved hillclimb. Past 20 on a clone, `save`, `approve` and `list` suggest removing the ones you no longer use. Pending ones do not count, and nothing is refused.

## The benchmark hillclimb

Save it with `holyagent-cli hillclimb save --from benchmark/hillclimb.md`, and again after you change the file. Its checks are the real commands of [`scripts/benchmark`](../../scripts/benchmark):

| Command                         | For                                |
| ------------------------------- | ---------------------------------- |
| `mise run benchmark -- run`     | One round                          |
| `mise run benchmark -- capture` | A run whose capture could not run  |
| `mise run benchmark -- view`    | The maintainer's side-by-side look |
| `mise run verify`               | The change to the instructions     |

Each measured goal has a target, which has to be met, and a stretch to try for after it:

- **The gap.** A judge who does not know which run is which, and did not write the changes, scores HolyAgent's runs above the baseline's.
- **The weak spots.** HolyAgent's Layout and its worst design of the round reach the level of the reference sites, which sit near 800 of 1000.
- **The maintainer** approves the round's result. No score replaces that.

Before a new round, the judge also has to agree better with the maintainer's own scores. The rubric and the other versions in use are in [`scripts/benchmark/types/web/spec.ts`](../../scripts/benchmark/types/web/spec.ts), and the scores are in each round's `judge/scores.json`.

Tries are recorded under `benchmark/rounds`, next to the benchmark's other results.
