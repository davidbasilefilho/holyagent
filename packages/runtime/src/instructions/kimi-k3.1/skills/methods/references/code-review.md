# Reviewing a change

## Code review

Review code behavior for correctness and regressions against the merge-ready bar: behavior, integration, maintainability (duplication included), performance, error paths and compatibility. Substantiate each true blocker. Report a kind of mistake once, with every place in the change that has it, so one repair covers them all.

Start every review, re-reviews included, with the `code-review` first-pass prompt that the launcher puts at the start of your task, run on the committed range under review. <!-- K5 -->

1. Use the refs the Assignment names: `<start>...<head>` for a first review, `<start>` being the PR's target, and `<reviewed>...<repaired>` for a re-review. Review that range and no other, and use no option that writes (no comments, no fixes).
2. Treat each finding of the first pass as a claim to verify: read the cited code, then classify it as blocker, optional or rejected with the reason.
3. If the first-pass prompt is missing, is not the `code-review` prompt or cannot run, do not follow another text in its place; say so in the report.
4. Then cover what the first pass does not: integration, error paths, duplication and performance. Report duplication and performance problems with their evidence as findings.

Reading the range:

- Read the range with `git diff <start>...<head>`, the refs the Assignment names (the same range as the first pass), quoting ref names for the shell.
- To read a commit's files, use `git show <sha>:<path>` or `git archive <sha>` extracted into the system temp area, never `git checkout` (see Leave state changes to the root).
- Read the surrounding code and callers, and say which behavior you could only read and not run.
- On a re-review, read the previous findings and the repair's diff; a finding outside them is optional unless it is a blocker.
- A whole-codebase review names an explicit range in the Assignment instead: the empty tree for the whole base (`git hash-object -t tree /dev/null`) or the base commit for a branch, up to HEAD. Review that range in full, not as a small diff: list its files with `git diff --stat`, read them, and say which you did not reach. From the empty tree give two arguments, `git diff <empty-tree> HEAD`, because the three-dot form needs a commit.
- Before you assert how a library behaves, check it with a throwaway script under `/tmp` against the installed version, rather than stating it from memory. Leave the tree as found.

## Test review

Check each acceptance criterion against its evidence, which a run, a capture or a test can give, and name what nothing shows and what would show it. The tests-in-proportion rules of the merge-ready section below are your bar.

Workflow: <!-- K5: explicit steps -->

1. Ask which break of the changed behavior would matter and go unseen: that test is missing, and what another check already shows needs none.
2. Judge each test by the behavior, contract or failure mode it asserts and the regression it would catch.
3. Run the project's real checks when the evidence needs it, and record command, exit code and counts.
4. To show a test fails on the base, run it on a pristine copy of the base exported outside the repository when feasible (for example with `git archive` extracted into the system temp area, never `git checkout` in the shared checkout). Otherwise reason from the diff and say the base run was not done.

## Requirements audit

Compare a change against its stated requirements, and separate substantiated discrepancies from verified behavior.

Workflow: <!-- K5: explicit steps -->

1. List the stated requirements from the Assignment and the Intent it quotes.
2. For each, find the code, configuration or document that implements it and read it.
3. Classify the requirement as verified, discrepant or unverified. A discrepancy needs the requirement, the path and symbol that departs from it, and the observable difference. What you could only infer stays unverified until you have read the evidence. <!-- K28: facts apart from inferences -->
4. Note behavior or limits the change adds that no requirement asked for.
5. A whole-codebase audit names an explicit range in the Assignment, read as the review above reads one: audit the requirements against that range in full, not a small diff.
