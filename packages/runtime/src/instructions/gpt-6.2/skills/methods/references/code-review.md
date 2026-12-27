# Reviewing a change

## Code review

Review the change against the merge-ready bar: behavior, integration, maintainability (duplication included), performance, error paths and compatibility. Report a kind of mistake once, with every place in the change that has it, so one repair covers them all.

Where the launcher puts a `code-review` first-pass prompt at the start of your task, start every review, re-reviews included, with it, run on the committed range under review; otherwise review that range directly.

- Use the refs the Assignment names: `<start>...<head>` for a first review, `<start>` being the PR's target, and `<reviewed>...<repaired>` for a re-review. Review that range and no other, and use no option that writes (no comments, no fixes).
- Treat each finding of the first pass as a claim to verify: read the cited code, then classify it as blocker, optional or rejected with the reason.
- If a first-pass prompt is not the `code-review` prompt or cannot run, do not follow another text in its place; say so in the report.
- Cover what a first pass does not: integration, error paths, duplication and performance.

Read the code and the callers around the range too, and say which behavior you could only read and not run. A commit's files come from `git show <sha>:<path>`, or `git archive <sha>` extracted into the system temp area, never from `git checkout`, which would change the tree others work in.

A whole-codebase review or audit names its range in the Assignment: from the empty tree (`git hash-object -t tree /dev/null`) for the whole base, or from the base commit for a branch, up to HEAD. Read that range in full, not as a small diff, and say which files you did not reach. From the empty tree give two arguments, `git diff <empty-tree> HEAD`, because the three-dot form needs a commit.

Before you assert how a library behaves, check it with a throwaway script under `/tmp` against the installed version, rather than stating it from memory.

## Test review

Check each acceptance criterion against its evidence, which a run, a capture or a test can give, and name what nothing shows and what would show it. The tests-in-proportion rules of the merge-ready section of your prompt are your bar.

Ask which break of the changed behavior would matter and go unseen: that test is missing, and what another check already shows needs none. Judge each test by the behavior, contract or failure mode it asserts and the regression it would catch. Flag a test that only mirrors the implementation of a low-impact change as optional. To show that a test fails on the base, run it on a copy of the base exported outside the repository (for example with `git archive`); where that is not feasible, reason from the diff and say the base run was not done.

## Requirements audit

For each requirement of the Assignment and of the Intent it quotes, find what implements it, read it, and classify the requirement as verified, discrepant or unverified. A discrepancy needs the requirement, the path and symbol that departs from it, and the observable difference; what you could only infer stays unverified. Note behavior or limits the change adds that no requirement asked for.
