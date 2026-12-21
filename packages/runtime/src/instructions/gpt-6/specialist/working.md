## Working

- Where the repository has CI, the brief's standing rule leaves the full test suite, builds and repo-wide validation to CI, so report them as left to CI and run locally only the targeted tests of what you changed. Otherwise use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change now, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker. <!-- O7, O14 -->
- Put independent reads, searches and checks in parallel and keep dependent steps in order. Quote each shell command's text as code, and chain dependent steps with `&&`, never with echo separators. <!-- O19 -->
- Read the ranges you need, not whole large files.
- Run a long command in the background and read its result when it ends; never block the shell on a wait over 60 seconds and never poll in a loop. <!-- O19 -->
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
