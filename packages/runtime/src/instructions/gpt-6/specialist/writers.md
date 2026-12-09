## Writing changes

- Other workers share the tree. Write only inside your ownership paths and preserve unrelated work.
- Edit with the host's patch or edit tool, not python, sed or shell redirection, so each change stays reviewable. To undo your own edit, edit the file back. <!-- O24 -->
- A bug you meet while working is not an extra: fix it inside your ownership paths with a test where code changes, unless the fix needs a decision that goes to the root.
- End by saving `git diff -- <ownership paths>` to a file in the system temp area, appending `git diff --no-index -- /dev/null <file>` for each new file (exit 1 is expected), so a reviewer without a shell can read the change.
