# Instructions

This file defines the loop that changes HolyAgent's own instructions and measures the change as an ablation. Save it on a clone with `holyagent-cli hillclimb save --from benchmark/instructions-hillclimb.md`: that approves it there and generates the skill `hillclimb-instructions`, which the next session loads when it is asked to audit, prune, fix, or extend the instructions. `docs/guide/hillclimbs.md` describes the format and the commands, `docs/maintain/ablation.md` the arms, the registration, the blinding, and the prune rule this loop calls, and `evals/run.sh` how root cases run against a built plugin. A change to this file changes the loop, so save it again afterwards.

An audit or behavior change is two arms of the same ablation: the base commit and the trial commit, each with the `full` filter, run on the same registered cases. Name them with `--arm before=full:<base ref>` and `--arm after=full:<trial ref>`; the three-arm ablation (full, domain-only and minimal at one commit) is the same tool with `--ref <ref>`.

## Name

instructions

## Use when

the work is to change HolyAgent's instructions (the shared text, skills, catalog descriptions, T3 Code rules, or family overrides) and prove the change with evidence: agents do something wrongly and the text should make them act right on their own, an audit deletes or moves rules, a rule is added or rewritten, or the root or domain layer is pruned

## Objective

Make HolyAgent's instructions smaller or sharper without hurting the work they steer, or fix behavior where agents act wrongly so the text makes them act right on their own. For a behavior change, a gain is a case that fails on the old text and passes on the new one while the other cases do not fall. Write a trial from the facts in a clean room: give the writer (Gemini 4 Neon at high effort) a brief stating what went wrong, what is wanted and why, and every fact, limit, and command the section must hold, without showing the present text; the writer produces only the sections concerned, and the result is checked fact by fact against the brief and the old section so nothing is lost. Where only one idea changes in a text that is otherwise sound, the writer reads it and rewrites that idea. Generalize any correction before writing it: state a principle that holds for other subjects and adapts to context, placed in the one text every reader who needs it opens, never a fixed number or rule drawn from one incident. Write new behavioral cases before measuring the text, by someone other than its writer, with prompts naming only the task and never the tested behavior; run each new case against the old text first, since one that already passes cannot show a gain. Register the measurement before any run (`mise run ablation:arms`, `register`, `verify`), rebuild and commit the plugin for each trial, and run the trial commit against the base commit blind on the same cases. A rule goes only when the registered prune rule says every citing case lost less than the margin and the arm without it is smaller; the tie keeps the rule. The loop ends when the maintainer approves the result.

## Criteria

- Quality holds or improves: for a behavior change, new cases fail on the before arm and pass on the after arm; on all other registered cases, the after arm's pass rate is not below the before arm's by the registered margin, and the registered quality metric (the revert rate, with the fix-follow-up rate as its companion) does not rise.
  - kind: metric
  - checks: k2, k3
- Speed does not suffer: the registered speed metric (the median hours from first commit to merge) does not rise, and the eval cost and turns per run of the after arm are not above the before arm's.
  - kind: metric
  - checks: k2, k3
- Size stays disciplined: a prune or sharpening trial has fewer words than the before arm, or the same, in total and in each file it touched; a trial that adds behavior may grow the text modestly when it states how much and what for, never growing back by patches and never trimming required text to fit a host's cap (text that must be read whole goes where the host reads it whole; 0.5.2 cut what the root reads from 48,933 to 8,231 characters by rewriting).
  - kind: metric
  - checks: k4
- When the trial touches T3 Code visual rules, most closing answers of root sessions in T3 Code come with a visual.
  - kind: observation
  - checks: k8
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
- New behavioral cases and trial rewrites follow clean-room discipline: cases are written before measuring by someone other than the text's writer, name only the task in their prompt, and fail on the base text first; rewrites are checked fact by fact against the brief and old section, and corrections are generalized into contextual principles placed in the single text every reader who needs them opens.
  - why: guardrail
  - kind: check
  - checks: k9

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
- k8: What share of closing answers in real T3 Code root sessions include an `html_render` visual, grouped by the rule version each session started with.
  - how: observation
  - cost: Eval sandboxes have no T3 Code, so this is read from real sessions afterwards. Prior readings: 1 of 846 without a rule, 21 of 162 (13%, still too few) with a rule that gave its reason, and 0 of 196 after a rewrite lost the reason; the aim is that most answers have one.
- k9: Whether new behavioral cases and the trial text meet the authoring guardrail: task-only cases written before measuring by someone other than the text's writer and failing on the base text via `evals/run.sh`, fact-checked clean-room or single-idea rewrites, and corrections generalized into contextual principles in the single text every reader who needs them opens.
  - how: observation
  - cost: Checked before registering the run. Behavioral cases include `evals/root/advice-without-a-standing-service`, `evals/root/command-reports-its-own-result`, `evals/root/heavy-check-takes-the-shared-line`, and `evals/root/waits-in-line-and-does-the-rest`.

## Levers

- The instruction sources the arms are built from: shared text and skills in `packages/runtime/src/instructions/shared/`, skill descriptions in `packages/runtime/src/instructions/skill-catalog.ts`, T3 Code rules in `packages/runtime/src/instructions/t3-code.md`, and per-family folders under `packages/runtime/src/instructions/` holding only files that must differ for that family, regenerated with `mise run build`.
- Clean-room rewrites of the sections concerned (Gemini 4 Neon at high effort from a factual brief without seeing the present text) or single-idea edits on otherwise sound text.
- The trial commit the after arm names with `--arm after=full:<trial ref>`: a change counts only once its built plugin is committed, because an arm is extracted from its commit and the working tree is never read.
- Which layer or rule a trial removes, as the prune rule's candidates from k5 say.

## Frozen

- The registration of a run: its arms, cases (with their hashes and the rules they cite), repeats, margin, metrics, judge model, prune unit and tie rule, committed before the run and never changed. A change to any of them is a new registration with a new id.
- The eval cases and their graders (`evals/`), the shared fixtures (`evals/lib`), and the eval tool during a run: a loop that edits its own cases only optimizes them. New behavioral cases are added before registration by someone other than the text's writer, verified to fail on the base text first, and frozen once registered.
- The blinding: labels come from a seeded shuffle, the key is sealed by its hash in the registration and opens only after results/scores.json exists. Program graders carry the decision, since a transcript names its skills and an LLM grader can infer the arm.
- The maintainer's approval: no result is called good without it.

## Stop

- no gain: 3
- ceiling: the registered cost ceiling stopped the eval tool (exit code 2) more than once, which needs the maintainer before another try

## Record

benchmark/ablation
