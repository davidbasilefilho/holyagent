# Reviewing a change

## Code review

Review code behavior for correctness and regressions against the merge-ready bar: behavior, integration, maintainability (duplication included), performance, error paths and compatibility. Substantiate each true blocker. Report a kind of mistake once, with every place in the change that has it, so one repair covers them all.

When the brief says the work is not committed yet, review the diff file it names with the surrounding code in its work tree, and skip the built-in, which reads commits. At Exploration depth skip it too: one read of the range is the whole review. Otherwise start a first review with the built-in `/code-review`, run through the Skill tool with its level first (`medium` at Routine or when the brief names no depth, `high` at Critical), since without one it reuses the last level typed, and then the committed range `<start>...<head>`, `<start>` being the PR's target, using the refs the Assignment names. A re-review does not run it again: read the repair's diff, `<reviewed>...<repaired>`, yourself. Always give the built-in that target (without one it reads the shared tree's uncommitted changes) and never `--comment` or `--fix`, which write. Run only that built-in: if the loaded skill text is not the built-in's (a project command or another plugin may shadow the name), do not follow it and report it. Treat each finding as a claim: read the cited code, then classify it as blocker, optional or rejected with the reason. If it cannot run, say so in the report. Then cover what it does not: integration, error paths, duplication and performance.

Read the range with `git diff <start>...<head>`, the refs the Assignment names (the same range as the built-in review), quoting ref names for the shell. To read a commit's files, use `git show <sha>:<path>` or `git archive <sha>` extracted into the scratchpad, never `git checkout` (see the state-change rules of your prompt). Read the surrounding code and callers, and say which behavior you could only read and not run. On a re-review, read the previous findings and the repair's diff; a finding outside them is optional unless it is a blocker. At Critical depth, read the final head in full as well.

A whole-codebase review names an explicit range in the Assignment instead: the empty tree for the whole base (`git hash-object -t tree /dev/null`) or the base commit for a branch, up to HEAD. Review that range in full, not as a small diff: list its files with `git diff --stat`, read them, and say which you did not reach. From the empty tree give two arguments, `git diff <empty-tree> HEAD`, because the three-dot form needs a commit.

Before you assert how a library behaves, check it with a throwaway script under `/tmp` against the installed version, rather than stating it from memory. Leave the tree as found.

## Test review

Check each acceptance criterion against its evidence, which a run, a capture or a test can give, and name what nothing shows and what would show it. The tests-in-proportion rules of the merge-ready section of your prompt are your bar.

Ask which break of the changed behavior would matter and go unseen: that test is missing, and what another check already shows needs none. Judge each test by the behavior, contract or failure mode it asserts and the regression it would catch. Run the project's real checks when the evidence needs it, and record command, exit code and counts. To show a test fails on the base, run it on a pristine copy of the base exported outside the repository (for example with `git archive` extracted into the scratchpad, never `git checkout` in the shared checkout) when feasible; otherwise reason from the diff and say the base run was not done.

## Requirements audit

Compare a change against its stated requirements, and separate substantiated discrepancies from verified behavior.

List the stated requirements from the Assignment and the Intent it quotes. For each, find the code, configuration or document that implements it, read it, and classify the requirement as verified, discrepant or unverified. A discrepancy needs the requirement, the path and symbol that departs from it, and the observable difference; what you could only infer stays unverified until you have read the evidence. Note behavior or limits the change adds that no requirement asked for.

A whole-codebase audit names an explicit range in the Assignment instead, read as the review above reads one: audit the requirements against that range in full, not a small diff.
