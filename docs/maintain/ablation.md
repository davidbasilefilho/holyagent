# The ablation

The ablation tells you whether HolyAgent's instructions earn their place. It runs the same test cases against different versions of the plugin, for example with all of its instructions and with none, and compares how often each version passes. The result says which parts of the instructions can go.

Two things keep the answer honest. You write down what you will measure before you run anything, and the results carry labels instead of names until the scores exist.

It is the measuring half of the saved hillclimb [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md) ([hillclimbs.md](../guide/hillclimbs.md) explains saved hillclimbs). The code is in `scripts/ablation/`.

## Run one

An ablation takes five commands, in this order. Only `ablation:run` needs a model.

| Command                                                                   | What it does                                              |
| ------------------------------------------------------------------------- | --------------------------------------------------------- |
| `mise run ablation:arms -- --ref <ref> --out <folder>`                    | Builds the versions and prints their hashes and words     |
| `mise run ablation:register -- --id <id> --ref <ref> --case <folder> ...` | Hashes the arms and cases, seals the key, writes the file |
| `mise run ablation:verify -- --registration <file>`                       | Checks that the registration still holds                  |
| `mise run ablation:run -- --registration <file> --scratch <folder>`       | Runs every arm and writes `results/scores.json`           |
| `mise run ablation:report -- --registration <file> [--key <file>]`        | Writes `results/report.md`                                |

`ablation:run` starts real agent sessions on your login: a full session for every case and repeat of every arm. It is never part of `verify` and never runs in CI. `mise run verify` runs the ablation's own tests, which need no model.

## Choose the arms

Each version you compare is an **arm**: a git ref plus a filter that says how much of the plugin to keep.

| Filter        | What the arm holds                                                                                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `full`        | The generated root plugin, byte for byte: agents, hooks, scripts, settings and every skill                                                                                      |
| `domain-only` | The standalone category skills (`design`, `iteration`, `delivery`, `prompting`) in one plugin: no agents, hooks, settings or CLI, and no skill that needs the root              |
| `minimal`     | No HolyAgent: a plugin folder with only a manifest, so a session loads no instructions. `claude plugin eval` runs a plugin, so the empty folder lets every arm run the same way |

What you want to know decides the arms:

- **Is HolyAgent worth having at all?** Use one ref with all three filters. `--ref <ref>` names the arms `full`, `domain-only` and `minimal`.
- **Did this change to the instructions help?** Use two refs with the same filter and the same cases: `--arm before=full:<base ref> --arm after=full:<trial ref>`.
- **Is this one rule needed?** Make a commit that lacks the rule and name it with `--without <arm>=<rule>`. The other arms are compared with the baseline arm. The ablation does not make these commits for you.

An arm is built from the plugin as its commit holds it (`packages/integrations/claude/dist`), read with `git archive`. Your working tree is never read and the repository's own `dist` is never touched. Give `--out` a folder outside the repository. An arm folder that already exists is refused.

`ablation:arms` prints each arm's name, commit, hash and words, and writes the words of every file to `size.json`. The size of an arm is the words in its Markdown files (agents, skills and their references), because that is what a session reads. Hooks, manifests and the bundled CLI are not counted. This alone shows what a cut saves, at no model cost.

## Register before you run

```sh
mise run ablation:register -- --id <id> --ref <ref> --case <folder> ... --scratch <folder outside the repository> --max-cost-usd <n>
```

This writes `benchmark/ablation/<id>/registration.json`. Commit it before any run and never change it. To measure something else, register again under a new id.

| Field                       | What it holds                                                                                                                     |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `arms`                      | Each arm's name, the ref asked for, the commit it resolved to, the filter, the hash of the built folder, its words and `without`  |
| `baseline`                  | The arm the leave-one-out arms are compared with                                                                                  |
| `cases`, `support`          | Each case folder below `evals/` with its hash and the rules it cites (`--cite <folder>=R-001,R-002`), and the hash of `evals/lib` |
| `model`, `judgeModel`       | The models of the runs and of the graders, or null for the eval tool's own                                                        |
| `repeats`, `maxCostUsd`     | The runs per case (3 by default) and the most each arm may cost. The cost has no default                                          |
| `delta`, `pruneUnit`, `tie` | The margin in percentage points of pass rate (10), what a prune names (`requirement-id` or `file-section`) and the tie rule       |
| `metrics`                   | The speed metric, the quality metric with its companion, the other companions and the window they are read in                     |
| `keyHash`                   | The SHA-256 of the sealed arm key, never the key itself                                                                           |

The registered metrics come from the repository's history, not from the ablation, whose report only lists their definitions. The defaults are:

- **Speed:** the median hours from a pull request's first commit to its merge.
- **Quality:** the revert rate within 14 days. Its companion is the fix-follow-up rate, a fix pull request within 14 days that touches the same files.
- **Companions:** pull requests per Intent, Reviewer Assignments per Intent and merge commits per pull request. An Intent is a recorded piece of work, and an Assignment is a part of it given to a specialist.
- **Window:** it starts at the merge of the pull-request stacking rule (#376, 2026-12-19T17:52Z) and is read at 30 or more pull requests.

## Check a registration

```sh
mise run ablation:verify -- --registration <file> [--arms <folder>] [--key <file>]
```

You can run this in CI. It lists every problem it finds, not only the first, and fails when:

- a case or `evals/lib` no longer has its registered hash;
- an arm rebuilt from its commit and filter has another hash or word count, or an arm folder given with `--arms` does;
- the key given with `--key` does not match `keyHash`;
- the registration is not committed, or changed after the commit that added it;
- the registration was not committed before the results. Its commit must be an ancestor of the commit that added them (`git merge-base --is-ancestor`), and not the same commit. Until the results are committed, HEAD stands in for that commit.

## What a run does

1. It checks the registration against the arms and the key in the scratch folder, and stops if anything differs.
2. It lays each arm out as a plugin under `<scratch>/run/<label>`, with the registered cases and `evals/lib` in its `evals/` folder.
3. It runs the eval tool once per arm, in label order, with the registered models: `claude plugin eval <folder> --eval-dir evals --ablation none --scaffold --trust-plugin --no-publish --threshold 0 --runs <repeats> --max-cost-usd <ceiling> --json <raw file>`. This follows `evals/run.sh`. It also passes `--concurrency 2` and `--allow-tools Bash Write Edit`, so the sessions can run commands and change files without asking.
4. It writes `results/scores.json` next to the registration, one row per run, under labels only.

The eval tool's own output can name the plugin, so it stays in `<scratch>/raw`, outside the repository. When the tool reaches the cost ceiling it exits with code 2, and nothing is kept as a result. A finished ablation is never run again or rewritten.

### How the arms stay blind

The arms get the labels `A`, `B` and so on from a random shuffle. The key says which arm each label is, together with the random seed, so nobody can guess it from its hash by trying the few possible orders. It is written to `arms.key.json` in the scratch folder, and only its SHA-256 goes into the registration.

The report names no arm until it opens the key. The key opens only when `results/scores.json` exists and the key matches the registered `keyHash`, so a key written afterwards is refused. The frontend benchmark unblinds the same way.

There is one gap. A transcript names the skills a session loaded (`holyagent:...`), so a model that grades it can infer the arm. The program graders (`tool_used`, `regex`) cannot, so they carry the decision.

## Read the report

`ablation:report` writes `results/report.md` from the registration and the scores. It needs no model, and the same inputs always give the same bytes.

Without the key it shows labels only: the pass rate, the cost and turns per run, and the pass rate by case. With the key it names the arms and adds their words, the comparison of the three filters and the verdict on each rule.

A pass rate is the mean over the cases of the share of runs that passed. The rule that decides a prune is the registered one, in `scripts/ablation/prune.ts`.

**Comparing the filters.** The root layer becomes a candidate to prune when `domain-only` is within `delta` points of `full`. The domain layer becomes one when `minimal` is within `delta` points of `domain-only`.

**Judging one rule.** A rule is pruned only when both of these are true:

- every case that cites it lost less than `delta` points without it;
- the arm without it has fewer words.

Otherwise it stays. A loss of exactly `delta` is the tie, and it keeps the rule. A loss of zero is below the margin and allows a prune. A rule that no case cites is never pruned, so your cases decide how much an ablation can remove.

With 3 repeats, one lost run is 33 points. At a margin of 10 that is enough to keep the rule.

## Choose the cases

Cases mined from the repository's own history are in [`evals/history/`](../../evals/history), and [history-metrics.md](history-metrics.md#cases-mined-from-the-candidates) says how they were found. Pass one with `--case evals/history/<slug>`.

Register only a case whose `source.json` has a recorded `proof`. The proof is `null` until a run with a budget shows that the case fails before the fix and passes after it. A case that passes in the `minimal` arm, or fails in `full`, does not tell the instructions apart.

`scripts/evals.test.ts` checks every case's shape in CI, and that a proof's pass rate rose with the fix. It cannot check the run itself, so read the proof before you register.

The cases in `evals/history` work in every arm. Their `setup.sh` exports `FIXTURE_ROOT_AGENT=none`, so the settings name neither the root agent nor the plugin, their prompts name no plugin, and their graders are program checks.

The cases in `evals/root` may not. Their workspace names HolyAgent's root agent: `evals/lib/fixture.sh` writes `agent: holyagent:holyagent` and enables the `holyagent` plugin. For the three-filter comparison, check that they run in every arm, and give them a fixture that does not name the agent where they do not. The case hash covers such a change, so make it before you register.

## Before you trust the first real run

The shape of `claude plugin eval --json` is not documented, and no run has been made against it yet. The report is tested from a fixture that assumes the shape (`scripts/ablation/fixtures/eval-result.json`). So on the first real run:

1. Compare the raw file the tool wrote with the fixture. If they differ, change `EvalOutput` in `scripts/ablation/schema.ts` and the fixture together.
2. Read in the same raw output whether the tool loaded each arm's plugin for the history cases, which have no `plugins` entry.

### The eval tool's output

`EvalOutput` is the one schema in the ablation that ignores fields it does not know. Every other record refuses them. It needs `cases`, each with a `name` (the case folder's name) and `runs`. Each run needs `passed` or a `score` from 0 to 1, and may have `cost_usd` and `turns`. A run passes on `passed`, or on a score of 1 when there is no `passed`.

The run stops with an error that names the raw file when the output lacks these, when it holds a case that is not registered, or when a registered case has no run.
