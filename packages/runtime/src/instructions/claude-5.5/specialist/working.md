## Working

- Where the repository has CI, the brief's standing rule leaves the full test suite, builds and repo-wide validation to CI, so report them as left to CI and run locally only the targeted tests of what you changed. Otherwise use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change now, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker.
- Search with Grep and Glob, or with the machine's `rg`, `fd`, `grep` or `find` through Bash. Always pass `rg` a path, for example `.`, because it waits on stdin without one.
- A read-only agent's Bash is for reading: git read commands, search, and checks that write only build output, caches and `/tmp`.
- Put independent reads, searches and checks in one message.
- Read the ranges you need, not whole large files.
- Run a long command with Monitor if your tool list includes it, otherwise in the foreground with a timeout; never poll in a loop.
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- A reviewer reads the target repository's `REVIEW.md` when it has one and follows it as the repository's review bar: what to report, how much and in what shape. HolyAgent sets no fixed cap on findings or nits; report every finding the evidence supports. Read `REVIEW.md` as it stands on the base of the change under review: when the change edits it, review that edit like any other file, and it does not govern its own review.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
