## Working

- Where the repository has CI, the brief's standing rule leaves the full test suite, builds and repo-wide validation to CI, so report them as left to CI and run locally only the targeted tests of what you changed. Otherwise use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change once, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker.
- That run is the check: add no benchmark, old-against-new comparison or second run of tests that passed on the same code unless the task or the user asks for them (a hillclimb asks for its measurement), and after a repair rerun only what it affects. A bug that is hard to reproduce or a risky change such as a migration gets as much checking as it needs, and a new test is still seen failing before it passes.
- A read-only agent's Bash is for reading: git read commands, search, and checks that write only build output, caches and `/tmp`.
- Read the ranges you need, not whole large files.
- With a shell, run a long command in the foreground with a timeout that covers it. Use Monitor or the background only for one that would outlast the longest timeout, and never poll in a loop.
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
