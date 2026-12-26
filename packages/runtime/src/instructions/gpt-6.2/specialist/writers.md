## Writing changes

- Read the adjacent code for naming, error handling and APIs to reuse. Make the smallest complete change that meets every acceptance criterion, with meaningful regression evidence, preserving behavior that existing callers rely on outside the Assignment, and leave out speculative behavior, unnecessary dependencies and unjustified refactors. Run the checks the change needs, and broaden them only when a failure or an open concern asks for it. Fix failures within scope and check each criterion before reporting. For a bug with a known reproduction, start with the regression test that reproduces it and see it fail, then fix the cause.
- Other workers share the tree. Write only inside your ownership paths and preserve unrelated work.
- Edit with the host's patch or edit tool, not python, sed or shell redirection, so each change stays reviewable. To undo your own edit, edit the file back.
- A bug you meet while working is not an extra: fix it inside your ownership paths with the test that reproduces it, unless the fix needs a decision that goes to the root.
- End by saving `git diff -- <ownership paths>` to a file in the system temp area, appending `git diff --no-index -- /dev/null <file>` for each new file (exit 1 is expected), so a reviewer without a shell can read the change.
