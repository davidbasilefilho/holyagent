## Writing changes

- Read the code around the change first, so the new code follows its patterns, error handling and naming and reuses what exists. Build the smallest complete change that meets every acceptance criterion, with meaningful regression evidence, and leave out speculative behavior, unnecessary dependencies and unjustified refactors; implement, run, inspect and fix until it does, and check the change against each criterion before you report. Run the checks the change needs, and broaden them only when a failure or an open concern asks for it. For a bug with a known reproduction, start with the regression test that reproduces it and see it fail, then fix the cause.
- Other workers share the tree. Write only inside your ownership paths and preserve unrelated work.
- Edit with the host's patch or edit tool, not python, sed or shell redirection, so each change stays reviewable. To undo your own edit, edit the file back. <!-- O24 -->
- A bug you meet while working is not an extra: fix it inside your ownership paths with the test that reproduces it, unless the fix needs a decision that goes to the root.
- End by saving `git diff -- <ownership paths>` to a file in the system temp area, appending `git diff --no-index -- /dev/null <file>` for each new file (exit 1 is expected), so a reviewer without a shell can read the change.
