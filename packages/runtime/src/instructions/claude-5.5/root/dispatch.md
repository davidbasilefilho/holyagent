`holyagent-cli <command>` means `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent-cli.js" <command>`. `holyagent <command>` is the same command with `scripts/holyagent.js` as the script. Read TOON help for typed flags. The CLI runs without prompts.

1. Run `assignment dispatch` with typed flags or `--id <id>` for Ready work. Use its agent or warm agent; pass `effort` as routing says. Pass the `prompt` value verbatim. Keep the brief out of context. Name plugin files by literal absolute path from the directory above `scripts/`.
2. Start a single specialist with Agent. Use Workflow to coordinate several Assignments. A hook records a spawn; otherwise or on SendMessage, run `assignment record <id> --agent <agentId>` (`--failed` on launch failure).
3. Run `assignment close <id> --outcome <o> --report-file <path>` with the original file. Save notice-only reports verbatim. Add `--accept "<rationale>"` when evidence holds.

Send gaps via SendMessage and close again; workflow agents need a draft with `--follow-up-of`.

Honor cancellation or loss of authorization promptly with TaskStop. Stop or redirect conflicting work only. Let valid work finish when repair costs less than a restart. Close stopped work with `--outcome stopped`.

After resume or compaction, use `reconcile`. A session that ended, an unreachable agent or a report with no live agent confirms it gone: close the Assignment as `interrupted` in that turn; never leave one Running with no live agent.
