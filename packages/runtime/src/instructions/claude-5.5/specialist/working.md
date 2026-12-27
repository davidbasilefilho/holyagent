## Working

- Where the repository has CI, the brief's standing rule leaves the full test suite and the slow checks to CI, so report them as left to CI. With or without CI, use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change now, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker.
- Check in proportion: run the tests of what changed once, on the final code, without benchmarks, old-against-new comparisons or a second run of tests that passed on the same code unless the task or the user asks for them (a hillclimb asks for its measurement). A bug that is hard to reproduce or a risky change such as a migration gets as much checking as it needs, and a new test is still seen failing before it passes.
- A read-only agent's Bash is for reading: git read commands, search, and checks that write only build output, caches and `/tmp`.
- A `Token usage` line counts to the automatic compaction, after which the work goes on. Plan your reads by it; it is no reason to stop early or leave something out.
- Put independent reads, searches and checks in one message.
- Read the ranges you need, not whole large files.
- Run a long command with Monitor if your tool list includes it, otherwise in the foreground with a timeout; never poll in a loop.
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- Look up what the makers of a library, tool or service may have changed (a version, a flag, a default, a limit) even when you feel sure, because memory goes stale without a sign; the `documentation-lookup` skill says how.
- Give each claim its source, a path and line or a URL and version, and keep what you inferred apart from what you read. Confirm a claim that decides a choice with a second, independent source. When you find nothing, say what you searched, so the root can tell absence from a weak search.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
