<!-- holyagent-only -->

# Saved hillclimbs

Reusable hillclimbs travel in state (`hillclimbs/<name>.json`) and generate host skill files so future sessions can re-run the same evaluation loop cleanly. Use `holyagent-cli hillclimb` (`save`, `list`, `show`, `approve`, `remove`, `start`; `help` for exact flags).

A saved hillclimb stays reusable by holding one `Objective` and no goals of its own: the definition file keeps `Objective`, `Criteria` and `Additions` (each with `kind` and `checks` only), `Checks`, `Levers`, `Frozen`, optional `Stop` (`no gain` and `ceiling`), and `Record`, refusing any target or stretch written inside it with its line number. Running `holyagent-cli hillclimb start <name>` creates an Intent from those criteria without goals; once you record the baseline, set each measured or observed criterion's target and stretch with `holyagent-cli intent update --material --edit-criterion 'c1=[<kind>|<target>|<stretch>]'` (which preserves the criterion text and baseline; yes/no checks need neither, and a stretch requires a target). The run continues past targets toward stretches while a change still has a real chance, ending when all goals are met or after `no gain` consecutive trials without gain, and asking the person upon reaching `ceiling`.

## Definition traps to avoid

The Markdown file passed to `hillclimb save --from` is parsed strictly—only `#` and `##` headings are allowed, and any unknown or duplicate section or field is refused with its line number. Required shape: `# <title>`, `## Name`, `## Use when`, `## Objective`, `## Criteria` (`- <text>` with nested `kind`, `checks`), `## Additions` (plus `why: checkable|guardrail`), `## Checks` (`- k1: ...` with `how: command|rubric|observation`, `command` required iff `how` is `command`, `repeat`, `cost`), `## Levers`, `## Frozen`, `## Stop` (optional `no gain` and `ceiling`), and `## Record` (relative path).

- Keep `name` lowercase hyphenated, at most 54 characters, and free of `claude` or `anthropic`.
- Put user criteria before additions, and keep home-directory paths out of every field.
- Watch the soft limit of 20 approved hillclimbs—every approved description loads into every session.

## Trust boundary and starting

Definitions travel with state, whereas approvals stay local to each clone (`holyagent/hillclimb-approvals.json` in the git common directory) so an untrusted change from another clone cannot run unreviewed. Any definition arriving from elsewhere or edited since approval is `pending` and refuses to start until you show `holyagent-cli hillclimb show <name>` to the person and run `hillclimb approve <name> --user-answer <text>` (re-saving identical content onto a pending record approves it directly).

Generated skills live at `.claude/skills/hillclimb-<name>/SKILL.md` (Claude Code) and `.agents/skills/hillclimb-<name>/SKILL.md` (Pi and Codex), excluded via `.git/info/exclude`. Hand-edited generated files refuse overwrite without `--force`, and foreign skill folders are never overwritten.

`holyagent-cli hillclimb start <name>` creates an Intent from the saved criteria and prints a `read` path—read that file immediately, because the session only lists newly generated skills on a later turn. On Codex, output also includes `goal` (within Codex's 4,000-character `/goal` limit) for the person to paste after `/goal`. On Pi, `skillChanged: true` triggers an extension reload after the turn ends.
<!-- /holyagent-only -->
