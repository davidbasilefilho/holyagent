# Saved hillclimbs

A saved hillclimb is a hillclimb loop kept for reuse: its objective, its criteria with the checks that judge them, what a trial may change, what stays fixed, the stop rule and where trials are recorded. It is a template, not a run. `holyagent-cli hillclimb start <name>` makes a run from it, which is an ordinary Intent, and the generated skill tells the model how to loop.

The first saved hillclimb is the frontend benchmark loop, defined by [`benchmark/hillclimb.md`](../../benchmark/hillclimb.md) and described in [benchmark.md](../maintain/benchmark.md): run a round with the runner, judge it blind, change HolyAgent's instructions to fix what the judge found, run the next round, and stop when the maintainer approves a result.

The second is the instructions loop, defined by [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md) and described in [ablation.md](../maintain/ablation.md): change HolyAgent's instructions, measure the change as arms of a registered, blinded ablation against the base commit, prune only by the registered rule, and stop when the maintainer approves a result.

## The record

A record is `hillclimbs/<name>.json` in the state folder (see [state.md](state.md)), one file per hillclimb, validated with Effect Schema: an unknown field, a bad name or a broken rule is refused when it is saved and again when it is read. `holyagent-cli` is the only way to write one.

| Field                                | Holds                                                                                                                                          |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `name`                               | Lower-case words joined by hyphens, at most 54 characters, without `claude` or `anthropic`; the skill is `hillclimb-<name>`                    |
| `title`, `trigger`, `objective`      | The heading, the situation that loads the skill (the rest of "Use when ..."), and what the loop is for                                         |
| `criteria`                           | Each is a `user` criterion in the user's words or an `addition` with its `why`, a `kind`, an optional threshold and the checks that judge it   |
| `checks`                             | `k1`, `k2`, ...: a `command` (named), a `rubric` (judged against the criterion's rubric) or an `observation`; `repeat` and `cost` are optional |
| `levers`, `frozen`                   | What a trial may change, and what stays fixed because changing it changes the judge                                                            |
| `stop`                               | A `target`, a number of trials with `noGain`, or both, and an optional `ceiling` at which to ask the user                                      |
| `record`                             | The repository path where trials are logged                                                                                                    |
| `revision`, `createdAt`, `updatedAt` | Bookkeeping: saving a changed hillclimb moves the revision, saving the same one changes nothing                                                |

Every criterion names checks the record lists, so none is left that nothing can judge. The user's criteria come before the additions, which gives them the ids `c1`, `c2` and so on that `intent create` gives them. A text may not name a folder in a user's home, because a record can be shared.

## The definition file

`hillclimb save --from <file>` reads a Markdown definition, so a hillclimb can be committed in the repository and reviewed like any other file. The grammar is strict: an unknown section, an unknown field or a repeated one is refused with its line.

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

`## Criteria` takes the nested fields `kind` (`metric`, `check`, `rubric` or `observation`, `check` when left out), `threshold` and `checks`; `## Additions` also takes `why` (`checkable` or `guardrail`). `## Stop` takes `target`, `no gain` and `ceiling`. Text between the title and the first section is ignored, which is where a definition says how to use itself.

## Commands

| Command                                                    | Does                                                                                               |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| `hillclimb save --from <file> [--force]`                   | Validates the definition, writes the record, approves it on this clone and generates its skill     |
| `hillclimb list`                                           | Lists the records: approved or pending, the size of each description and where each skill stands   |
| `hillclimb show <name>`                                    | Prints one record in full                                                                          |
| `hillclimb approve <name> --user-answer <words> [--force]` | Approves a record that came from another clone, with the user's own words, and generates its skill |
| `hillclimb remove <name> [--force]`                        | Removes the record, this clone's approval and the generated skills of this work tree               |
| `hillclimb start <name> [--force]`                         | Makes sure the skill exists in this work tree and creates the Intent of a run                      |

The agent CLI takes flags and one name; there is no JSON input. The native Pi tools (`holyagent_hillclimb_save`, `_list`, `_show`, `_remove`, `_start`) take the hillclimb as fields or as `from`. Approval is CLI-only, because it needs the user's own words.

## Trust

A record's text becomes instructions a model follows, so a record that arrives from elsewhere does nothing until the user approves it on this clone.

- Each clone keeps its approvals in `holyagent/hillclimb-approvals.json` of its git common directory (`.git/holyagent/` in a plain checkout; every work tree of the clone shares it), never in the state folder. No checkout, fetched state branch or work commit can supply that file, so a tracked or fetched approvals file approves nothing, and only a command run on this clone writes it. A folder that is not a git repository keeps them in `local/hillclimb-approvals.json` of the state folder. An approval holds the SHA-256 of the record's bytes, so a record that changes after it was approved is pending again. Approvals an earlier build wrote to `local/` of a git clone are not read.
- `save` approves the record it writes: the hillclimb was made on this clone. Saving the same content again to a record that is pending approves it too, without a second revision and without any user words, so a model that can run `save` can approve a record whose content it has.
- `--user-answer` is honor-based. It makes `approve` require words and keeps them as an audit trail; nothing checks that the user wrote them. The protection is that a record that arrives from elsewhere is pending until some command on this clone approves it, and that the record shows in `show` and `list` before any skill is generated.
- A pending record is listed with its state, produces no skill and is refused by `start` (`HillclimbPending`, exit 3). The model shows it to the user with `show` and runs `approve` with the user's answer, which is recorded with the approval.

## The state mode

The record travels the way the state does: committed on the state branch in `branch` mode, with the work commits in `work` mode, and kept in the clone in `local` mode. A clone with no mode chosen saves as `local`, and `save` adds a notice that the hillclimb does not travel to other clones until the mode is chosen (see the `state-mode` skill). Only the record travels; the generated skills never do, in any mode.

## The generated skills

Each approved record is generated as `hillclimb-<name>/SKILL.md` to the Agent Skills standard (the folder's name, a description that starts "Use when ...", `metadata`, a body under 500 lines) in two folders of the work tree: `.claude/skills/` for Claude Code and `.agents/skills/` for Pi and Codex. One neutral body serves every host, and the skill loads on its description, like any other.

- Both folders are excluded from git through `.git/info/exclude` in every state mode, before the first file is written. The patterns stay when a hillclimb is removed, since other work trees of the clone may hold skills.
- The frontmatter records a SHA-256 of the whole file (with the hash zeroed). A skill the next save would replace is `current`, `outdated` (generated and untouched), `edited` (generated, then changed by hand) or `foreign` (not generated from a hillclimb). A save or start that would overwrite an `edited` skill is refused with `HillclimbSkillRefused` (exit 3) before any record is written, and `--force` replaces it. A `foreign` skill is never overwritten, even with `--force`. `remove` deletes only the generated `SKILL.md` and its folder when nothing else is in it, and reports what it kept.
- Another work tree of the clone gets its skills from `hillclimb approve <name>` or `hillclimb start <name>`, which generate whatever is missing there.
- Every path a skill is written to or removed from is resolved to its real location first, and one that leaves the repository's real `.claude/skills` and `.agents/skills` folders (a `.claude/skills`, `.agents/skills`, skill folder or `SKILL.md` that is a link to somewhere else, a link to another folder of the repository, or a link that dangles) is refused with `StateIo` (exit 4) before anything is written, `--force` or not. A link between the two skill folders still works, such as this repository's `.agents/skills -> ../.claude/skills`. `list` reports a skill behind a leaving link as `outside`, and `remove` keeps it.
- `hillclimbs/` of the state folder must be a real directory. A link or a file in its place is refused with `StateIo` (exit 4) before any read or write, as `local/` is, because a write through it would leave the state folder.

## Using a skill at once

A harness lists skills when a session starts, so the output of `save`, `approve` and `start` names the file to read now (`read`) and what the host does next (`next`), and the running session follows it without waiting.

| Host        | Reads                | The skill is listed                                                 |
| ----------- | -------------------- | ------------------------------------------------------------------- |
| Claude Code | `.claude/skills/...` | From the next turn; if it is still missing, `/reload-skills`        |
| Pi          | `.agents/skills/...` | After a reload that HolyAgent's extension starts once the turn ends |
| Codex       | `.agents/skills/...` | From a later turn                                                   |

`skillChanged: true` in the output means a skill file was written or removed. The Pi extension watches for it in the output of `holyagent-cli hillclimb save|approve|remove|start` and of the native tools, and when the turn settles it sends `/holyagent-reload-skills`, which runs Pi's own reload. A specialist session, a session with HolyAgent switched off and an aborted run send nothing.

## Starting a run

`hillclimb start <name>` creates an ordinary Intent: the objective, one requirement that names the saved hillclimb and its revision, the user's criteria verbatim and the additions with their why. The skill then tells the model to enter the starting state with `intent baseline`, log trials in the record path, and close the Intent with `intent close` once each criterion has evidence against the baseline.

On Codex, `start` also prints `goal`: the text to paste after `/goal` to run the hillclimb persistently to its stop rule. It points at the skill, the Intent and the record, and stays within Codex's 4,000-character limit because the schema bounds every field it quotes. HolyAgent cannot turn the persistent mode on, and no other host gets a goal.

## The 20-hillclimb warning

Every approved hillclimb is a skill whose description every session lists. `save`, `approve` and `list` warn once more than 20 are approved on a clone, and suggest removing the ones no longer used. Pending records do not count. The warning is advice; nothing is refused.

## The benchmark hillclimb

`benchmark/hillclimb.md` is the committed definition of the frontend benchmark loop, with the real commands of [`scripts/benchmark`](../../scripts/benchmark) as its checks: `mise run benchmark -- run` for a round, `mise run benchmark -- capture` for a run whose capture could not run, `mise run benchmark -- view` for the maintainer's side-by-side look, and `mise run verify` for the instruction change. The blind judge is a rubric check, run by a judge that did not write the changes under test. Its criteria are the maintainer's: a judge who is not told the conditions gives HolyAgent's runs a higher mean than the baseline's on the 0 to 1000 scale of rubric `web-v1` (`scripts/benchmark/rubrics/web-v1.ts`, scores in each round's `judge/scores.json`), with reference sites anchoring about 800, and the maintainer approves the round's result.

Save it on a clone with `holyagent-cli hillclimb save --from benchmark/hillclimb.md`, and save it again after changing the file; the revision moves and the generated skill follows. Trials are recorded under `benchmark/rounds`, next to the benchmark's other results.
