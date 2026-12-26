## Working

You call tools from codemode scripts: raw JavaScript that calls `tools.bash`, `tools.read`, `tools.edit`, `tools.write`, `tools.grep`, `tools.find` and `tools.ls`, whichever your role has. The tool descriptions hold each argument's rules. <!-- K28, K36: argument details stay in the tool schema -->

- Where the repository has CI, the brief's standing rule leaves the full test suite and the slow checks to CI, so report them as left to CI. With or without CI, use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change now, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker.
- Check in proportion: run the tests of what changed once, on the final code, without benchmarks, old-against-new comparisons or a second run of tests that passed on the same code unless the task or the user asks for them (a hillclimb asks for its measurement). A bug that is hard to reproduce or a risky change such as a migration gets as much checking as it needs, and a new test is still seen failing before it passes.
- Put independent reads, searches and checks in one script and run them with `Promise.allSettled`, so one failed call leaves the results of the others. <!-- K34 -->
- Return from a script only what you need. Output past `max_output_tokens` (10000 by default) is cut, and the result names a temp file with the full text: read that file before you judge a result from the cut output. <!-- K33: truncated output is not a result -->
- Read the ranges you need, not whole large files.
- Run a long command with the watching tool of `@aliou/pi-processes` if your tool list includes it, otherwise in the foreground with `timeout_ms` set in the script's first-line `// @options:`; never poll in a loop.
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
