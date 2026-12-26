# The council

If you subscribe to more than one coding agent, the council lets HolyAgent ask the others for help. Claude Code can have Codex review its work, for example. Each member runs in its own program, on its own subscription.

The council is off until you turn it on.

## Turn it on

Turn it on, then name the members:

```sh
holyagent settings set council.enable true
holyagent settings set council.members '[{"integration":"codex"},{"integration":"pi","roles":["review","opine"]}]'
```

A member can join only when it is installed, logged in and not switched off. The agent you are working in is never a member of its own council. Only your user config counts, so a project you clone cannot turn the council on. [settings.md](settings.md#council-keys) has both keys in full.

## What the root does

The root is the main agent, the one you talk to. When the council is on, its members are candidates for work, next to HolyAgent's own specialists. The root picks one when it adds something a specialist would not, and it can ask three things:

- **An opinion** on which way to go (`opine`).
- **The work itself**, done in a separate copy of the project (`delegate`).
- **A review** of work someone else did (`review`).

You talk only to the root, but it is a member too, with a view of its own. How much of the council it uses depends on what you ask:

| What you ask                                                             | Who takes part                                                                                         |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Something clear                                                          | The root and its own specialists                                                                       |
| Something with one doubt that changes the direction                      | One member gives its opinion                                                                           |
| A change where a mistake costs a lot, such as data or a public interface | One does the work, and another model reviews it                                                        |
| An open problem, or a [hillclimb](hillclimbs.md)                         | Every member gives its opinion without seeing the others', the best suited does it, another reviews it |

In a hillclimb the measurement still decides whether a change stays.

### How the work is judged

- **The criteria come first.** The root writes them from what you asked for, before any work starts. Each one is something you can observe or measure.
- **Every score has evidence.** A reviewer scores each criterion from 0 to 1000 and says what it saw: a file and line, or an output. What it could not check gets no score.
- **Whoever did the work does not score it.** That holds for the root too, and the command refuses a member that tries.
- **A serious problem keeps the work out**, whatever the score.

When the members disagree, a measurement settles it if one can. If not, a member that took no part in either option decides. The root decides only on work it did not do. If it is still open, the root takes the option that is easiest to undo and shows you both sides.

Whatever a member answers is checked like any other report. Its work reaches your branch only after the same tests and review as everyone else's.

The root learns that the council is on from the `council` list that `plan` and `assignment dispatch` print ([agent-cli-output.md](agent-cli-output.md#the-council)). When the council is off, nothing about it runs or is suggested.

## Run a member

The root normally runs these commands, and you can run them too. An Intent is the record of what you asked for. An Assignment is one piece of that work.

- `assignment council run <id> --member <claude|pi|codex> --role <review|delegate>` asks for a review of an Assignment's work, or for the work itself.
- `intent council run [id] --member <claude|pi|codex> --question <text>` asks for an opinion on an open Intent. Without an id it uses the Intent in use.

Run both with `holyagent-cli`, which takes flags and prints rows. The public `holyagent` command does not have them.

A run takes minutes. Start it in the background if your shell tool times out sooner. The member has `--timeout` seconds to finish: 1800 by default and at most 14400.

### Ask for a review

Save the diff to a file and pass it with `--diff-file`. It goes into the member's prompt.

- The diff may hold at most 300000 characters. A larger one is refused, so narrow the range.
- It must start like a unified diff, with a `diff --git` or `--- ` header. This keeps a file that is merely readable, such as a key, out of the prompt.
- `--range` is only a label that says what the diff covers.

The reviewer sees the commit `HEAD` points to. Changes you have not committed reach it only through the diff.

### Hand over the work

A delegate works in its own git work tree, a new folder in the system temp area. It starts from the commit `--base` names, which defaults to the `HEAD` of the work tree you run the command in.

The member leaves its changes uncommitted. The command prints where they are (`workTree`), the commit they started from (`base`) and every file that changed, new ones included (`changedPaths`). Read the change, and remove the work tree when you are done with it:

```sh
git -C <workTree> diff <base>
git worktree remove --force <workTree>
```

The command never removes that work tree for you. The saved record leaves both paths out, so it reads the same on another machine.

### Read the answer

The command prints `id`, `member`, `role`, `outcome`, `provider`, `model`, `effort`, `startedAt` and `finishedAt`, then the answer as `result`.

Read `outcome`, because the command exits 0 either way:

- `accepted` means the member exited 0 and printed an answer. It does not mean the answer is right.
- `failed` means it exited with an error, could not start, printed nothing or ran out of time. `result` then says why: the exit code, the end of its error output or the timeout.

A review that was accepted also prints what its scores add up to:

- `verdict` is `pass`, `blocked` or `incomplete`. A serious problem blocks, and so does a score under 500 on a criterion marked as blocking. It is `incomplete` when a criterion has no score, or when the answer has no readable scorecard.
- `score` is the mean of the criteria that were scored.
- `unscored` lists the numbers of the criteria that were not.
- `serious` is how many serious problems the reviewer found.

The command works these out itself. The reviewer only gives the score of each criterion.

The answer is saved and printed as it came, with trailing whitespace trimmed. It is cut at 100000 characters, and the cut says how many more there were. Nothing in it is run or taken as an instruction. The host protocol shows control characters visibly.

The run is saved as one `council` step on the Assignment or the Intent ([state.md](state.md#editing-records)).

## When a run is refused

A refused run starts nothing, saves nothing and exits 3 with `CouncilRefused`. It happens when:

- the council is off, or the record is unknown;
- the integration is not one of your members, or may not take that role;
- the member is switched off, not installed, not logged in, or the integration the root runs in;
- the member did the work of the Assignment it is asked to review;
- its model, provider or effort is not one plain word: letters, digits and `. _ : / @ + -`, not starting with a dash;
- the diff file is not a unified diff, or the base cannot be used.

## When a run is stopped

Ctrl-C, a shell timeout or a closing agent stops the member too, with every process in its group. A temporary checkout is removed and nothing is saved. The command exits 130 for SIGINT, 143 for SIGTERM and 129 for SIGHUP.

A run that reaches its own timeout is stopped the same way, but it is saved, as `failed`.

A process that left the member's group, such as a `setsid` child, survives both. It can keep running and hold the command's output open.

## What each role may do

| Role       | Where it works                                                                | What it may do                              |
| ---------- | ----------------------------------------------------------------------------- | ------------------------------------------- |
| `review`   | A clean checkout of `HEAD` in the system temp area, removed when the run ends | Read, search and list files; change nothing |
| `opine`    | The same                                                                      | The same                                    |
| `delegate` | A git work tree of its own, outside the project, at `--base`                  | Read and write files in that work tree      |

Claude Code and Codex never run in a mode that skips their permission prompts or sandbox. `--dangerously-skip-permissions`, `bypassPermissions`, `dontAsk`, `--sandbox danger-full-access` and `--full-auto` appear in no command, and a test checks every one.

**Pi is different.** It has no permission prompts and no sandbox. Its read-only roles are held only by the list of tools it gets, and a Pi delegate has an unconfined shell that merely starts in the work tree. So Pi takes `delegate` only when its `council.members` entry names that role. If you leave `roles` out, Pi gets `review` and `opine`. Use Claude Code or Codex as the delegate where this matters to you.

## What a member can see

A member that only reads gets a clean checkout, not your project folder. An untracked file there, such as a `.env` or a scratch note, is not in it.

Read-only does not mean locked in, though. A member can read any file on the disk that your own account can read, inside the project or outside it. What read-only takes away is writing. It also takes away the shell, except in Codex, whose shell is read-only too.

Every member starts with a short list of environment variables:

- the search path, home, temp and locale variables, and the proxy and CA variables;
- for Claude Code, `ANTHROPIC_*` and `CLAUDE_CODE_*`, plus the AWS variables when `CLAUDE_CODE_USE_BEDROCK` is set, or the Google Cloud and Vertex ones when `CLAUDE_CODE_USE_VERTEX` is set;
- for Codex, `CODEX_*` and `OPENAI_*`;
- for Pi, `PI_*` and the provider key variables.

Nothing else is passed on. A `GITHUB_TOKEN`, a cloud key or a `HOLYAGENT_*` variable in your shell stays out.

The search path keeps only absolute folders outside the project and the member's checkout. The member's own program is looked up outside the project too. So a program committed to the repository never runs as the member, or as the `node` it needs.

**What a member prints is as public as your records.** Its answer and the end of its error output are saved in the Assignment or Intent, which other people may see.

## What the member is told

The prompt comes from the record. A reviewer gets the Assignment's objective, its acceptance criteria, how to score them and your diff. A delegate gets the whole Assignment brief. For an opinion, the member gets the Intent and your question.

Every prompt also says that the member is not the root and must not plan, dispatch or run `holyagent`. The prompt travels on standard input, so a long brief fits and no record text shows in a list of processes.

The model and effort are what the member's integration has configured for the equivalent role ([routing.md](routing.md#the-council)). A run cannot name its own. The command never picks a member either: the root does.

## The commands behind each member

These are the read-only commands, used for `review` and `opine`. What `delegate` changes comes after each. The flags follow the vendors' documentation, read on 2026-12-21.

### Claude Code

```
claude -p "<fixed instruction>" --model <model> --effort <effort> --permission-mode plan --tools Read,Grep,Glob --disallowedTools "mcp__*" --no-session-persistence --safe-mode --setting-sources user
```

- `-p` runs without a person and reads the task from standard input.
- `plan` mode with only `Read`, `Grep` and `Glob` leaves no shell and nothing to write with. `--tools` does not cover MCP tools, so `--disallowedTools "mcp__*"` removes them.
- `--no-session-persistence` keeps the run out of your session list.
- `--safe-mode` turns off plugins, hooks, `CLAUDE.md` files and agents, so a member that has HolyAgent installed does not become a root.
- `--setting-sources user` loads only your own settings. Without it, the repository's `.claude/settings.json` could still run an `apiKeyHelper` or set `ANTHROPIC_BASE_URL`.

`delegate` uses `--permission-mode acceptEdits` and drops `--tools` and `--disallowedTools`. It writes files in its folder. Any other action would need a prompt, which a `-p` run denies.

Sources: [CLI reference](https://code.claude.com/docs/en/cli-reference), [permission modes](https://code.claude.com/docs/en/permission-modes), [headless mode](https://code.claude.com/docs/en/headless), [tools](https://code.claude.com/docs/en/tools-reference).

### Codex

```
codex exec --sandbox read-only --cd <folder> --model <model> -c model_reasoning_effort=<effort> --ephemeral --ignore-user-config -
```

- `codex exec` runs without a person, and `-` reads the prompt from standard input. Only the final message reaches standard output.
- `--ephemeral` keeps session files off the disk.
- `--ignore-user-config` skips your `config.toml`. The documentation does not say whether hooks or instructions are skipped too, so do not count on it.

`delegate` uses `--sandbox workspace-write`, with `--cd` at its work tree. That sandbox normally leaves `$TMPDIR` and `/tmp` writable. Two settings, both `false` by default in Codex, close them so the delegate writes only in its work tree. They follow the effort:

```
-c sandbox_workspace_write.exclude_tmpdir_env_var=true -c sandbox_workspace_write.exclude_slash_tmp=true
```

Sources: [CLI reference](https://developers.openai.com/codex/cli/reference), [non-interactive mode](https://developers.openai.com/codex/noninteractive), [configuration reference](https://developers.openai.com/codex/config-reference).

### Pi

```
pi --print --model <provider>/<model> --thinking <effort> --tools read,grep,find,ls --no-extensions --no-skills --no-context-files --no-approve --no-session
```

- `--print` writes the final answer to standard output. Standard input is the prompt.
- `--no-extensions` and `--no-skills` keep the member from loading HolyAgent's own extension.
- `--no-context-files` skips `AGENTS.md` and `CLAUDE.md`.
- `--no-approve` ignores project configuration and resources that need your trust.
- `--no-session` leaves no session behind.

`delegate` gets the tools `read,bash,edit,write,grep,find,ls`.

Sources: [CLI](https://pi.dev/docs/latest/cli), [security](https://pi.dev/docs/latest/security).

## Other limits

- Output is capped while it is read, at four bytes for each character that can be recorded. Standard output and the error output each have that cap. The rest is dropped, and a cut answer says so.
- The tests use stub programs in place of the three real ones. They prove the commands, the records and how an answer is handled, not how the vendors' programs behave. They need a POSIX shell and are skipped elsewhere.
