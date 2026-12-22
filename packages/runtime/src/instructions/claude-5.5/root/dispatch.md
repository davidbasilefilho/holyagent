`holyagent-cli <command>` means `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent-cli.js" <command>`. `holyagent` is the same with `scripts/holyagent.js`. Read TOON help for typed flags. The CLI runs without prompts.

Every Assignment goes through `assignment dispatch`; the `orchestration` skill holds the dispatch, launch, record and close steps.

Honor cancellation or loss of authorization promptly with TaskStop; stop or redirect only conflicting work. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After resume or compaction, session-start context lists any Running Assignments; lacking it, `reconcile`. An ended session, an unreachable agent or a report with no live agent confirms it gone: close its Assignment as `interrupted` now; never leave one Running with no live agent.
