# The ablation

The ablation measures HolyAgent's instructions as arms of one experiment: the same eval cases run against different builds of the plugin, the arms are blinded, the measurement is registered before any run, and a registered rule says which parts of the instructions may be pruned. It is the measuring half of the saved hillclimb [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md) (see [hillclimbs.md](../guide/hillclimbs.md)); the code is in `scripts/ablation/`. `mise run verify` runs its tests, which need no model, and never a run.

## Arms

An arm is a git ref and a filter. The arm is built from the plugin as that commit committed it (`packages/integrations/claude/dist`, which the build and CI keep equal to `generate()`), read with `git archive`, so the working tree is never read and a run measures the commit it names. Arms are written to a folder outside the repository, one folder per arm, and the repository's own dist is never touched. An arm folder that exists is refused.

| Filter        | What the arm holds                                                                                                                                                                         |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `full`        | The generated root plugin, byte for byte: agents, hooks, scripts, settings and every skill                                                                                                 |
| `domain-only` | The standalone category skills (`design`, `iteration`, `delivery`, `prompting`) side by side in one plugin: no agents, hooks, settings or CLI, and no skill that needs the root            |
| `minimal`     | No HolyAgent: a plugin folder with only a manifest, so a session loads no instructions. It is a plugin folder because `claude plugin eval` runs a plugin, and it makes every arm run alike |

The first stage is one ref with three filters (`--ref <ref>` names the arms `full`, `domain-only` and `minimal`). An audit of an instruction change is two refs with the same filter and the same cases: `--arm before=full:<base ref> --arm after=full:<trial ref>`. A leave-one-out arm for the second stage is a ref whose commit lacks one rule, named with `--without <arm>=<rule>`; the baseline arm is the one the others are compared with.

`mise run ablation:arms -- --ref <ref> --out <folder outside the repository>` builds the arms and prints each one's name, commit, hash and words. It also writes `size.json` there, with the words of every file.

### Size

The size of an arm is the words of its Markdown files (agents, skills and their references), which is what a session reads. Hooks, manifests and the bundled CLI are not prompt text and are not counted. An audit that deletes or moves rules shows in these words, in the total and per file, and costs no model.

## The registration

`mise run ablation:register -- --id <id> --ref <ref> --case <folder> ... --scratch <folder outside the repository> --max-cost-usd <n>` writes `benchmark/ablation/<id>/registration.json`. The maintainer commits it before any run, and it never changes afterwards; a changed measurement is a new registration with a new id. It holds:

| Field                       | Holds                                                                                                                             |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `arms`                      | Each arm's name, the ref asked for, the commit it resolved to, the filter, the hash of the built folder, its words and `without`  |
| `baseline`                  | The arm the leave-one-out arms are compared with                                                                                  |
| `cases`, `support`          | Each case folder below `evals/` with its hash and the rules it cites (`--cite <folder>=R-001,R-002`), and the hash of `evals/lib` |
| `model`, `judgeModel`       | The models of the runs and of the graders, or null for the eval tool's own                                                        |
| `repeats`, `maxCostUsd`     | The runs per case (3 by default) and the cost ceiling the eval tool gets for each arm; the ceiling has no default                 |
| `delta`, `pruneUnit`, `tie` | The margin in percentage points of pass rate (10), the unit a prune names (`requirement-id` or `file-section`) and the tie rule   |
| `metrics`                   | The speed metric, the quality metric with its companion, the companions and the window they are read in                           |
| `keyHash`                   | The SHA-256 of the sealed arm key; never the key                                                                                  |

The registered metrics default to the median hours from a pull request's first commit to its merge for speed, and the revert rate within 14 days for quality, with the fix-follow-up rate (a fix pull request within 14 days touching the same files) as its registered companion. The companions are pull requests per Intent, Reviewer Assignments per Intent and merge commits per pull request. The window starts at the merge of the pull-request stacking rule (#376, 2026-12-19T17:52Z) and is read at 30 or more pull requests. The ablation does not measure these metrics; its report lists their definitions, and they are read from the repository's history.

`mise run ablation:verify -- --registration <file> [--arms <folder>] [--key <file>]` is safe in CI. It fails when:

- a case or `evals/lib` hashes differently from the registration;
- an arm rebuilt from its registered commit and filter hashes or counts differently, or an arm folder about to run (`--arms`) does;
- the key (`--key`) does not hash to `keyHash`;
- the registration is not committed, or changed after the commit that added it;
- the registration commit is not an ancestor of the commit that added the results (`git merge-base --is-ancestor`), or is the same commit. While the results are not committed, HEAD stands in for that commit.

It lists every problem it finds, not the first.

## Blinding

The arms get labels `A`, `B`, ... from a shuffle seeded with a random seed. The key, the seed and each label's arm, is written to `arms.key.json` in the scratch folder, outside the repository, and its SHA-256 goes into the registration. The seed is part of the key, so the hash cannot be guessed from the few possible orders.

`ablation:run` writes only labelled results, and the report names no arm until it opens the key. The key opens only when `results/scores.json` exists and its text hashes to the registered `keyHash`, so a key written after the fact is refused. This mirrors the benchmark, which unblinds only after the scores are written.

Limit: a transcript names the skills a session loaded (`holyagent:...`), so an LLM grader can infer the arm. Program graders (`tool_used`, `regex`) are blind by construction and carry the decision.

## Running

`mise run ablation:run -- --registration <file> --scratch <folder>` starts real agent sessions, a full session for every case and repeat of every arm, on the maintainer's login. It is never part of `verify` and never runs in CI. It:

1. verifies the registration against the arms and key in the scratch folder, and stops if it does not hold;
2. lays each arm out as a plugin under `<scratch>/run/<label>` with the registered cases and `evals/lib` in its `evals/` folder;
3. runs `claude plugin eval <folder> --eval-dir evals --ablation none --scaffold --trust-plugin --no-publish --threshold 0 --runs <repeats> --max-cost-usd <ceiling> --json <raw file>` once per arm, in label order, modeled on `evals/run.sh`, with the registered models;
4. writes `results/scores.json` next to the registration, one row per run, under labels only.

The eval tool's own output is kept in `<scratch>/raw`, outside the repository, since it can name the plugin. The tool's exit code 2 is its cost ceiling: nothing is kept as a result, and a finished ablation is never rerun or rewritten.

### The eval tool's output

The shape of `claude plugin eval --json` is not documented, and no run was made while this was written. The ablation therefore reads it through one schema (`EvalOutput` in `scripts/ablation/schema.ts`) that ignores fields it does not know, the one place in the ablation that does; every other record refuses an unknown field. It insists on what a score needs and nothing else: `cases`, each with a `name` (the case folder's name) and `runs`, each with `passed` or a `score` from 0 to 1, and optionally `cost_usd` and `turns`. A run passes on `passed`, or on a score of 1 when there is none. An output without these, a case that is not registered, or a registered case with no run, stops the run with an error that names the raw file.

The report is tested from a fixture of this shape (`scripts/ablation/fixtures/eval-result.json`), which is an assumption. Before the first real run is trusted, compare the raw file the tool writes with the fixture; if they differ, change `EvalOutput` and the fixture together.

## The report and the prune rule

`mise run ablation:report -- --registration <file> [--key <file>]` writes `results/report.md` from `registration.json` and `results/scores.json`. It needs no model, holds no time or machine path, and writes the same bytes on every rerun. Without the key it is blind: labels only, with the pass rate, cost and turns per run, and the pass rate by case. With the key, which opens only after the scores exist, it names the arms and adds the words, the first stage's tiers and the second stage's prune verdicts.

A pass rate is the mean over the cases of the share of runs that passed. The prune rule is the registered one, in `scripts/ablation/prune.ts`:

- **First stage.** The root layer becomes a candidate when `domain-only` is within `delta` points of `full`, and the domain layer when `minimal` is within `delta` points of `domain-only`.
- **Second stage.** A rule is pruned only when every case that cites it lost less than `delta` points of pass rate without it and the arm without it has fewer words. It is kept when no case cites it, when a citing case lost more than `delta` points, when one lost exactly `delta` (the tie keeps the rule), and when the arm without it is not smaller.

With 3 repeats a case's pass rate moves in thirds, so a single lost run is 33 points and keeps the rule at a margin of 10. The tie is read as "a loss of exactly the margin"; a loss of zero is below it and allows a prune. A rule that no case cites is never pruned, so a prune is only as wide as the cases are.

## Cases from history

[`evals/history/`](../../evals/history) holds cases mined from the history baseline's candidates (see [history-metrics.md](history-metrics.md#cases-mined-from-the-candidates)). Each has a `source.json` whose `proof` is `null` until a budgeted run shows that the case fails on the arm or commit before the fix and passes after it. Register only cases whose proof is recorded (`--case evals/history/<slug>`): a case that passes in the `minimal` arm, or fails in `full`, does not tell the instructions apart, and a case with no proof has not been shown to. `scripts/evals.test.ts` checks every case's shape in CI and the proof's own rule (the pass rate after the fix is higher than before it); it cannot check a run, so reading the proof before registering is the maintainer's step.

## Commands

| Command                                                                   | Does                                                      | Needs a model |
| ------------------------------------------------------------------------- | --------------------------------------------------------- | ------------- |
| `mise run ablation:arms -- --ref <ref> --out <folder>`                    | Builds the arms and prints their hashes and words         | No            |
| `mise run ablation:register -- --id <id> --ref <ref> --case <folder> ...` | Hashes the arms and cases, seals the key, writes the file | No            |
| `mise run ablation:verify -- --registration <file>`                       | Checks the registration still holds                       | No            |
| `mise run ablation:run -- --registration <file> --scratch <folder>`       | Runs every arm and writes `results/scores.json`           | Yes           |
| `mise run ablation:report -- --registration <file> [--key <file>]`        | Writes `results/report.md`                                | No            |

## Limits

- The cases in `evals/root` set up a workspace that names HolyAgent's root agent (`evals/lib/fixture.sh` writes `agent: holyagent:holyagent` and enables the `holyagent` plugin). An arm without that agent may not run them as they are: for the three-arm ablation, check that cases run in every arm, with a fixture that does not name the agent where they do not. The case hash covers whatever the cases hold, so such a change is part of the registration.
- The cases in `evals/history` are the ones written for this: their `setup.sh` exports `FIXTURE_ROOT_AGENT=none`, so the settings name neither the root agent nor the plugin, and their prompts name no plugin, so each arm runs under the plugin folder the eval tool is given. Their graders are program checks, which are blind by construction. Whether the eval tool then loads an arm's plugin without a `plugins` entry is read from the first real run's raw output, like the output shape above.
- The first real run's results should be read beside the raw output once, as above.
- Leave-one-out arms are refs with a rule removed; the ablation does not generate them from the requirements.
