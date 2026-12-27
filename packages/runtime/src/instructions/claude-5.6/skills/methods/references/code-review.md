# Reviewing a change

## Code review

Review the change against the merge-ready bar: behavior, integration, maintainability (duplication included), performance, error paths and compatibility. Report a kind of mistake once, with every place in the change that has it, so one repair covers them all.

When the brief says the work is not committed yet, review the diff file it names with the surrounding code in its work tree, and skip the built-in, which reads commits. At Exploration depth skip it too: one read of the range is the whole review. Otherwise start a first review with the built-in `/code-review`, run through the Skill tool with its level first (`medium` at Routine or when the brief names no depth, `high` at Critical), since without one it reuses the last level typed, and then the committed range `<start>...<head>`, `<start>` being the PR's target, using the refs the Assignment names. A re-review does not run it again: read the repair's diff, `<reviewed>...<repaired>`, yourself. Always give the built-in that target (without one it reads the shared tree's uncommitted changes) and never `--comment` or `--fix`, which write. Run only that built-in: if the loaded skill text is not the built-in's (a project command or another plugin may shadow the name), do not follow it and report it. Treat each finding as a claim: read the cited code, then classify it as blocker, optional or rejected with the reason. If it cannot run, say so in the report. Then cover what it does not: integration, error paths, duplication and performance. At Critical depth, read the final head in full as well.

Read the code and the callers around the range too, and say which behavior you could only read and not run. A commit's files come from `git show <sha>:<path>`, or `git archive <sha>` extracted into the scratchpad, never from `git checkout`, which would change the tree others work in.

A whole-codebase review or audit names its range in the Assignment: from the empty tree (`git hash-object -t tree /dev/null`) for the whole base, or from the base commit for a branch, up to HEAD. Read that range in full, not as a small diff, and say which files you did not reach. From the empty tree give two arguments, `git diff <empty-tree> HEAD`, because the three-dot form needs a commit.

Before you assert how a library behaves, check it with a throwaway script under `/tmp` against the installed version, rather than stating it from memory.

## Test review

Check each acceptance criterion against its evidence, which a run, a capture or a test can give, and name what nothing shows and what would show it. The tests-in-proportion rules of the merge-ready section of your prompt are your bar.

Ask which break of the changed behavior would matter and go unseen: that test is missing, and what another check already shows needs none. Judge each test by the behavior, contract or failure mode it asserts and the regression it would catch. To show that a test fails on the base, run it on a copy of the base exported outside the repository (for example with `git archive`); where that is not feasible, reason from the diff and say the base run was not done.

## Requirements audit

For each requirement of the Assignment and of the Intent it quotes, find what implements it, read it, and classify the requirement as verified, discrepant or unverified. A discrepancy needs the requirement, the path and symbol that departs from it, and the observable difference; what you could only infer stays unverified. Note behavior or limits the change adds that no requirement asked for.
