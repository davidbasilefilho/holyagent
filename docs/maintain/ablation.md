# The ablation

The ablation tests whether HolyAgent's instructions earn their place by running identical eval cases against different plugin versions (arms) under pre-registered, blinded scoring. It powers [`benchmark/instructions-hillclimb.md`](../../benchmark/instructions-hillclimb.md); code lives in `scripts/ablation/`.

## Commands

Only `ablation:run` invokes real model sessions (never part of `verify` or CI):

```sh
mise run ablation:arms -- --ref <ref> --out <dir>
mise run ablation:register -- --id <id> --ref <ref> --case <dir> ... --scratch <dir> --max-cost-usd <n>
mise run ablation:verify -- --registration <file> [--arms <dir>] [--key <file>]
mise run ablation:run -- --registration <file> --scratch <dir>
mise run ablation:report -- --registration <file> [--key <file>]
```

## Arms and filters

Each arm pairs a Git ref (read via `git archive` from `packages/integrations/claude/dist`, never the working tree) with a filter:

- `full`: complete generated root plugin (agents, hooks, scripts, skills).
- `domain-only`: standalone category skills (`design`, `iteration`, `delivery`, `prompting`) only—no root, hooks, CLI, or state skills.
- `minimal`: empty plugin manifest (no HolyAgent instructions) so `claude plugin eval` runs identically.

Use `--ref <ref>` for a three-filter comparison, `--arm before=full:<base> --arm after=full:<trial>` for an instruction change, or `--without <arm>=<rule>` for leave-one-out pruning. `ablation:arms` writes Markdown word counts to `size.json` at zero model cost.

## Registration, blinding, and verification

`ablation:register` writes `benchmark/ablation/<id>/registration.json` (commit before running; immutable afterwards), recording arm hashes and word counts, `evals/` case hashes and cited rules (`--cite`), `evals/lib` hash, models, `repeats` (default 3), required `maxCostUsd`, prune margin (`delta`, default 10 pp; tie keeps the rule), history metric definitions (speed median hours, 14-day revert & fix-follow-up rates, window starting at PR #376 / 2026-12-19T17:52Z, ≥ 30 PRs), and `keyHash` (SHA-256 of the shuffled label key stored only in `<scratch>/arms.key.json`).

`ablation:verify` (safe for CI) checks all arm/case hashes, key hash, and that the registration commit strictly precedes the results commit.

## Running and reporting

`ablation:run` lays each arm out under `<scratch>/run/<label>` (random labels `A`, `B`, ...), runs `claude plugin eval <dir> --eval-dir evals --ablation none --scaffold --trust-plugin --no-publish --threshold 0 --runs <repeats> --max-cost-usd <ceiling> --concurrency 2 --allow-tools Bash Write Edit --json <raw>`, and writes blinded `results/scores.json`. Raw outputs stay in `<scratch>/raw`; hitting the cost ceiling exits 2 without saving results.

`ablation:report` generates deterministic `results/report.md`. Passing `--key` unblinds once `results/scores.json` exists and applies `scripts/ablation/prune.ts`:

- **Layer pruning:** `domain-only` within `delta` of `full` flags the root layer; `minimal` within `delta` of `domain-only` flags the domain layer.
- **Single-rule pruning:** requires every citing case to lose strictly less than `delta` points AND strictly fewer words in the arm without it (ties keep the rule; uncited rules are never pruned).

Note: model-based graders can infer arms from loaded `holyagent:*` skill names in transcripts, so program graders (`tool_used`, `regex`) carry the decision.

## Cases and first-run checks

Register only cases with a verified `proof` in `source.json` (failed before the fix, passed after; see [history metrics](history-metrics.md#cases-mined-from-the-candidates)). `evals/history/` cases export `FIXTURE_ROOT_AGENT=none` so they run across all three arms; check `evals/root/` fixtures before three-arm runs.

### The eval tool's output

`claude plugin eval --json` has no published schema and has not been run live yet; `scripts/ablation/fixtures/eval-result.json` models the expected shape. On the first live run, compare `<scratch>/raw` against `EvalOutput` in `scripts/ablation/schema.ts` (requires `cases[].name`, `runs[]` with `passed` or 0–1 `score`, optional `cost_usd` and `turns`; ignores unknown fields) and verify plugin loading on `evals/history/` cases.
