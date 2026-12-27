# Instructions

This file defines the loop that changes HolyAgent's own instructions and measures the change as an ablation. Save it on a clone with `holyagent-cli hillclimb save --from benchmark/instructions-hillclimb.md`: that approves it there and generates the skill `hillclimb-instructions`, which the next session loads when it is asked to audit, prune or extend the instructions. `docs/guide/hillclimbs.md` describes the format and the commands, and `docs/maintain/ablation.md` the arms, the registration, the blinding and the prune rule this loop calls. A change to this file changes the loop, so save it again afterwards.

An audit of the instructions is two arms of the same ablation: the base commit and the trial commit, each with the `full` filter, run on the same registered cases. Name them with `--arm before=full:<base ref>` and `--arm after=full:<trial ref>`; the three-arm ablation (full, domain-only and minimal at one commit) is the same tool with `--ref <ref>`.

## Name

instructions

## Use when

the work is to change HolyAgent's instructions (the requirements and the text built from them) and show with evidence that the work they steer did not get worse: an audit that deletes or moves rules, a new rule, or a prune of the root or domain layer

## Objective

Make HolyAgent's instructions smaller or sharper without making the work they steer worse. Register the measurement first: the arms by git ref and filter, the cases by hash, the repeats, the margin, the metrics and the prune unit, committed before any run (`mise run ablation:arms`, `register`, `verify`). Each trial changes the instruction sources, rebuilds the plugin and commits it, and the ablation runs the trial's commit against the base commit as two arms, blind, on the same cases. A rule goes only when the registered prune rule says every case that cites it lost less than the margin and the arm without it is smaller; the tie keeps the rule. The loop ends when the maintainer approves the result.

## Criteria

- Quality does not fall: the pass rate of the after arm on the registered cases is not below the before arm's by the registered margin, and the registered quality metric (the revert rate, with the fix-follow-up rate as its companion) does not rise.
  - kind: metric
  - threshold: a drop of less than the registered margin in percentage points of pass rate, and no rise in the revert rate
  - stretch: a higher pass rate, by more than the margin, and a lower revert rate
  - checks: k2, k3
- Speed does not suffer: the registered speed metric (the median hours from first commit to merge) does not rise, and the eval cost and turns per run of the after arm are not above the before arm's.
  - kind: metric
  - threshold: no rise in the lead time, in the eval cost per run or in the turns per run
  - stretch: 10% less eval cost per run, with no more turns
  - checks: k2, k3
- Size does not grow: the after arm has fewer words than the before arm, or the same, in total and in each file the trial touched.
  - kind: metric
  - threshold: words of the after arm at or below the words of the before arm
  - stretch: 15% fewer words in the root text and the skills together
  - checks: k4
- The maintainer approves the result as good.
  - kind: observation
  - checks: k7

## Additions

- The measurement is registered before any run: the arms, cases, repeats, margin, metrics and prune unit are committed, and the arms and the key about to run are the registered ones.
  - why: guardrail
  - kind: check
  - checks: k1
- A rule or layer is removed only when the registered prune rule allows it: no citing case lost the margin, the arm without it is smaller, and the tie keeps it.
  - why: guardrail
  - kind: check
  - checks: k5
- `mise run verify` passes on every instruction change a run is made against.
  - why: guardrail
  - kind: check
  - checks: k6

## Checks

- k1: Whether the registration still holds: the case and arm hashes are the registered ones, the key is the sealed one, and the registration commit is an ancestor of the results.
  - how: command
  - command: `mise run ablation:verify -- --registration benchmark/ablation/<id>/registration.json --arms <scratch>/arms --key <scratch>/arms.key.json`
  - cost: No model. The same command runs in CI against a committed registration, which rebuilds the arms from their registered commits.
- k2: Which arm has the higher pass rate on the registered cases, with the cost and turns per run, from the blinded runs of every arm.
  - how: command
  - command: `mise run ablation:run -- --registration benchmark/ablation/<id>/registration.json --scratch <scratch>`
  - repeat: 3
  - cost: Every case, arm and repeat is a full agent session on the maintainer's login, up to the registered cost ceiling for each arm. Exit code 2 of the tool is that ceiling: nothing is kept, and the run starts again with a new registration or a raised ceiling. Never run it in CI. Then `mise run ablation:report -- --registration benchmark/ablation/<id>/registration.json --key <scratch>/arms.key.json` writes the pass rates, the first stage's tiers and the prune verdicts to `results/report.md`; the key opens only once `results/scores.json` exists.
- k3: Whether the registered history metrics (the speed metric, the quality metric with its companion and the companions) moved the wrong way over the registered window, read once the window holds the registered number of pull requests.
  - how: observation
  - cost: Read from the repository's history with the metric definitions in the registration. The runs of k2 do not measure them, so this check waits for pull requests merged after the change.
- k4: How many words each arm and each file holds, for the before and the after arm.
  - how: command
  - command: `mise run ablation:arms -- --arm before=full:<base ref> --arm after=full:<trial ref> --out <scratch>/size`
  - cost: No model. It prints the words per arm and writes the words per file to `<scratch>/size/size.json`, outside the repository.
- k5: Which layer or rule is a candidate to prune, by the registered rule: the root layer when domain-only is within the margin of full, the domain layer when minimal is within the margin of domain-only, and a rule when no citing case lost the margin.
  - how: command
  - command: `mise run ablation:report -- --registration benchmark/ablation/<id>/registration.json --key <scratch>/arms.key.json`
  - cost: No model. A rule no case cites is kept, so a prune is only as wide as the cases are.
- k6: Whether the repository's gates still pass after the instruction change.
  - how: command
  - command: `mise run verify`
- k7: Whether the maintainer, reading the report and the instruction diff, approves the result as good.
  - how: observation
  - cost: Nothing replaces their approval.

## Levers

- The instruction sources the arms are built from: the requirements in packages/runtime/src/instructions/requirements/ and the text of each family beside them (claude-5.6 lies over claude-5.5), regenerated with `mise run build`.
- The trial commit the after arm names with `--arm after=full:<trial ref>`: a change counts only once its built plugin is committed, because an arm is extracted from its commit and the working tree is never read.
- Which layer or rule a trial removes, as the prune rule's candidates from k5 say.

## Frozen

- The registration of a run: its arms, cases (with their hashes and the rules they cite), repeats, margin, metrics, judge model, prune unit and tie rule, committed before the run and never changed. A change to any of them is a new registration with a new id.
- The eval cases and their graders (evals/), the shared fixtures (evals/lib) and the eval tool: a loop that edits its own cases only optimizes them.
- The blinding: labels come from a seeded shuffle, the key is sealed by its hash in the registration and opens only after results/scores.json exists. Program graders carry the decision, since a transcript names its skills and an LLM grader can infer the arm.
- The maintainer's approval: no result is called good without it.

## Stop

- target: every target is met and the maintainer approves the result of a run as good; then the stretch goals, for as long as a change still has a real chance
- no gain: 3
- ceiling: the registered cost ceiling stopped the eval tool (exit code 2) more than once, which needs the maintainer before another try

## Record

benchmark/ablation
