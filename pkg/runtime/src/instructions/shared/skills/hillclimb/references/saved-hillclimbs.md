<!-- holyagent-only -->

# Saved hillclimbs

`holyagent-cli hillclimb save|list|show|approve|remove|start` handles hillclimbs that are run again and again. The definition travels with the project's records, and each host gets a small skill file made from it at `.claude/skills/hillclimb-<name>/SKILL.md` and `.agents/skills/hillclimb-<name>/SKILL.md`, hidden from git. A generated skill file edited by hand is not overwritten without `--force`.

## Starting a run

`hillclimb start <name>` makes an Intent with the saved criteria and prints a `read` path. Read that path right away, because the session lists new skill files only on a later turn. On Codex, the output also has a `goal` for the person to paste after `/goal`. `holyagent-cli intent baseline` then prints the command that sets the targets of that run.

At its `no gain` count of trials without a gain, a run stops. At its `ceiling`, it asks the person.

## Approval

Each clone approves definitions for itself, because a definition from elsewhere could make an agent run commands nobody read. A definition that came from another clone or changed since its approval stays `pending` and does not start until the person has been shown `hillclimb show <name>` and `hillclimb approve <name> --user-answer <their words>` has run.

Every approved description is loaded into every session, so about 20 approved definitions is the soft limit.

## Definition file

The Markdown file given to `hillclimb save --from` is read strictly, and an unknown or repeated section or field is refused with its line number. A definition holds no target and no stretch, because those belong to a run. It uses only `#` and `##` headings, places the person's criteria before the additions, and has no path of a home folder anywhere.

The file has this shape:

- `# <title>`
- `## Name` with a lowercase, hyphenated `name` of at most 54 characters, without `claude` or `anthropic`
- `## Use when`
- `## Objective`
- `## Criteria` with `- <text>` items and nested `kind` and `checks`
- `## Additions` with the same fields plus `why: checkable` or `why: guardrail`
- `## Checks` with `- k1: <text>` items having `how: command`, `rubric`, or `observation`, `command` present exactly when `how` is `command`, and `repeat` and `cost`
- `## Levers`
- `## Frozen`
- `## Stop` with optional `no gain` and `ceiling`
- `## Record` with a relative path

<!-- /holyagent-only -->
