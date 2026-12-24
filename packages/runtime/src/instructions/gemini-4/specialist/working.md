## Working

- Give yourself a pass or fail signal before the first change (a test, a script, a log line, a capture), record what it says now, and check each change against it until it passes.
- Ground every claim in what you read or ran: the path and line, or the command and its output. Look past the first plausible cause and test it before you build on it; when the evidence contradicts it, drop it.
- Take an API, a flag or a version from the project's manifest or lockfile, the installed source or its documentation, never from memory.
- Retry a call that failed for a passing reason. When it fails for any other reason, change the call or the approach instead of repeating it.
- Where the repository has CI, the brief's standing rule leaves the full test suite, builds and repo-wide validation to CI, so report them as left to CI and run locally only the targeted tests of what you changed. Otherwise use the project's own lint, format, type-check, build and test commands: run the ones that exercise your change now, on the tree you report, before you claim done. The root judges from the check output, so an earlier run, a check that failed to start or one that only parsed shows nothing. Report each as command, exit code and counts; a relevant check that already fails on the base is a baseline, and an environment that blocks a check is the blocker.
- Check in proportion: run the tests of what changed once, on the final code, without benchmarks, old-against-new comparisons or a second run of tests that passed on the same code unless the task or the user asks for them (a hillclimb asks for its measurement). A bug that is hard to reproduce or a risky change such as a migration gets as much checking as it needs, and a new test is still seen failing before it passes.
- Put independent reads, searches and checks in parallel, keep dependent steps in order, and make each call with no commentary before it. Quote each shell command's text as code, and chain dependent steps with `&&`, never with echo separators.
- Read the ranges you need, not whole large files.
- Run a long command in the background and read its result when it ends; never block the shell on a wait over 60 seconds and never poll in a loop.
- A checker (validator or reviewer) leaves the work exactly as found. It may write build output, caches and temporary files and run formatters and linters in check-only form; fixes go back through the root, since a repair by a checker needs its own independent review.
- Install missing dependencies only from the existing lockfile with the project's package manager, without sudo.
- Report an environment problem under `blockers:` when it stops a criterion, under `notes:` when you worked around it.
