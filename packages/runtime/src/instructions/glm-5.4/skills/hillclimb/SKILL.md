---
name: hillclimb
description: "@catalog"
---

# Hillclimb iteration

Use this for work judged against a baseline over several trials: optimizing, tuning, hardening, reducing a cost or latency, raising a score or pass rate, a stated target on a measurable outcome (a time, size or count to reach), a request to make something faster or smaller, or work the user asks you to iterate on or hillclimb. It is not for ordinary building, fixing, writing or research, or for a single change and check: do those directly, with ordinary verification. The outcome may be measured (latency, size, score), verifiable (a test, proof, reproduction, exploit or check that passes or fails), comparable (judgment against a stated rubric or reference, such as captures or answers checked against sources) or observable (behavior seen through the real entry point). When no criterion can be stated or judged, say so instead of iterating: without a way to tell better from worse, a trial proves nothing. The loop is the same whether you iterate on your own work or orchestrate others through it, and it needs only a check and a place to note results; use a task list, tracker or other agents where the host has them.

Fix the objective and its acceptance criterion before the first trial and keep them fixed while iterating, because trials compare only against a stable target. When the user states a criterion, target or definition of better, it is the primary criterion, used as stated: never replace, narrow, loosen or redirect it. Complement it only to make it checkable (an observable check of what the user meant) or to guard what it leaves unmentioned against regressions; record each complement separately, marked as an addition, and let the user criterion win when they pull apart.

The objective may be stated or implied. When the request is vague, leaves something out, or a further goal would help its main one, complete it yourself from the request and the project, and when it has no number, name what can be observed once it is reached. Before the first trial, say in one line the objective you understood, with what you added and what reaching it looks like, and start without asking or waiting for an answer, because correcting a wrong reading later costs less than waiting for someone to be free. When two readings would lead to different results and the request and context do not settle it, take the closest one, record it as an assumption and name it in that line; if you work for another agent, report the ambiguity and your assumption to whoever assigned the work. When the user corrects or revises the objective, make the correction complete: undo what the wrong reading produced, remove the code, tests and files it left behind, re-establish the baseline against the new criterion and check the result.

Expand a short request into its full criteria yourself instead of asking the user to spell them out. When it names what to improve but not how better is judged, names a surface without narrowing its scope, or hands over inputs the result must handle, read [qualities](references/qualities.md) and build the criteria from it, as checkable complements under the user's words, which stay primary: the expansion never drops or replaces what the user named. When the request names qualities to improve, in whatever words, each named quality is a user criterion with its own check, and every trial is judged against all of them, so a gain on one cannot hide a loss on another. Sweep every part in scope and judge each part on every named quality.

Take the light path by default:

1. **State the check.** Name the criterion, the check that judges it (a command, a count, a rubric item or an observable behavior) and the gain worth keeping. Run the check once to see where you start.
2. **Run a trial.** State a testable hypothesis and make the smallest reversible change that tests it.
3. **Keep or revert.** Run the same check under the same conditions and judge the candidate with the same kind of evidence, against the best verified result and the guardrails (correctness, security, accessibility and others). Keep it only when the evidence supports a gain and nothing that held before fails; a candidate that cannot be judged is not kept. Otherwise undo just the rejected trial and leave unrelated work intact.
4. **Report.** Repeat until a stop condition below holds, then report where you started, the best verified result, the observed change and the uncertainty.

Apply the full baseline, noise and evidence procedure only to material, risky or noisy work: a change whose failure is costly or hard to undo, a gain that rests on a measurement that varies, or a result others will rely on. Keep the record proportional: a small increment needs a line of evidence, not a log.

Friction that slows the loop itself (a round that stalls, times out, waits on a limit, reruns slow setup, or leaves files that fail its gates) is something to fix on the spot as part of the loop: make the fix as a trial, measure it like any other change, and keep it only when the loop gets faster or cleaner<!-- standalone-only -->, without proposing it to the user first<!-- /standalone-only -->.

Continue useful trials within the authorized scope until the objective is reached, whatever kind it is: a number (1.5 times faster, a service level met), a check that passes or a state seen through the real entry point. A gain on the way is not the end, and a trial without one is a reason to try another approach. Stop before that only when no approach left has a real chance of reaching it, when the evidence cannot settle the result, or before a step that needs a material user decision or approval, and then say plainly that the objective was not reached. Report the baseline, best verified result, observed change, uncertainty and any decision still needed.

Read a reference only when its domain applies to the work, and none otherwise:

- [evidence](references/evidence.md): the full baseline, noise and evidence procedure.
- [qualities](references/qualities.md): expanding a short request into its scope, criteria and goals.
- [visual](references/visual.md): visual work.
- [performance](references/performance.md): a performance target.
- [security-operational](references/security-operational.md): security, defensive, operational and experience changes, and changes checked through scenarios.
- [factual-written](references/factual-written.md): factual, research and written outcomes.
- [building](references/building.md): something that does not exist yet.
- [unblock](references/unblock.md): progress stalls, or before building the check.
- [history-evals](references/history-evals.md): cases taken from real history, past conversations with agents included, and instructions to cut.
- [cleanup](references/cleanup.md): a code base to clean up, AI slop or redundant tests.
- [exploration](references/exploration.md): an unmerged exploratory change used to find wins.

Work in none of these domains reads this file alone.

When the work is split across steps or collaborators, lock the criteria first and give each step the part it must meet. Judge each delivery against the locked criteria with evidence, not the collaborator report. Keep what improved and redo or revert what did not. In a long loop, keep your own context lean: give parallel trials and the independent review to separate agents, each started with only its part, and judge what they bring back.

<!-- holyagent-only -->

On an Intent, hold the locked goal in its fields, not in prose alone. On `intent create` or `intent update`, record each criterion the user states, verbatim, with `--criterion`, each complement that makes one checkable or guards against regression with `--addition` and its why (`checkable` or `guardrail`), and each reading you chose yourself with `--assumption`. A criterion you added by expanding a short request is an addition with the why `checkable`, and each separate goal of the expansion gets its own Intent when it can be delivered and judged on its own. Before the first trial, enter the starting state with `intent baseline` (a summary, and the record's path as `--evidence`). A later criterion, an edited or removed one and a guardrail added mid-run are material (`intent update … --material`): they move the revision and clear the baseline, so baseline again before the next trial.

When you orchestrate, split the work into Assignments and give each `--serves` with the ids of the criteria it can evidence. Accept one with `assignment close --accept` only when its report holds a support line for each of them and you have judged it against the locked criteria, not against its own claim. Close the Intent with `intent close --reason` once each locked criterion is met with evidence set against the recorded baseline, or when no approach left has a real chance or only the user can make the next decision. As the root, settle an ambiguous criterion, one a specialist reports included, by its closest reading, recorded with `--assumption` and named in the line that states the objective; the user's correction becomes the criterion through a material update.

When `plan` or `assignment dispatch` prints a `council` list, read the council reference of the `orchestration` skill. Then run each iteration with its roles instead of a separate do-and-check loop: a member opines on the next change, the member best suited to that kind of change does it as delegate, a member reviews the candidate, and the measurement alone decides whether it stays, whatever a member said. With no `council` list the loop is as above.

To keep a loop for later runs, or to run one the user saved, use a saved hillclimb instead of rebuilding the setup from memory: `holyagent-cli hillclimb save --from <definition file>` stores the objective, the criteria with the checks that judge them, the levers, what stays fixed and the stop rule, approves it on this clone and generates its skill, and `holyagent-cli hillclimb start <name>` begins a run as an ordinary Intent whose criteria are the saved ones. Read the `SKILL.md` that the command names right away and follow it, because a session lists the skill only from a later turn; `holyagent-cli hillclimb save --help` shows the definition format and `hillclimb list` the saved ones. A saved hillclimb that came from another clone is pending, since its text becomes instructions you follow: show it to the user with `hillclimb show <name>` and approve it with `hillclimb approve <name> --user-answer`, quoting their own words, only after they agree.
<!-- /holyagent-only -->
