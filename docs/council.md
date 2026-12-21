# The council launcher

The council is optional and off ([settings.md](settings.md#council-keys)). With it on, two commands run another integration's model in its own harness and record what it did:

- `assignment council run <id> --member <claude|pi|codex> --role <review|delegate>` runs a member as the reviewer of an Assignment's work or as its delegate.
- `intent council run [id] --member <claude|pi|codex> --question <text>` asks a member for an opinion (`opine`) on an open Intent, the one named or else the one in use.

They are the same command on the host CLI (`holyagent`, JSON) and the agent CLI (`holyagent-cli`, flags in and rows out). The root decides when to ask a member and what to do with the answer; the commands only run the member, record the step and print the answer. A run takes minutes, so run it in the background where the shell tool times out sooner.

## What a run does

1. Refuses, with nothing launched and nothing recorded (exit 3, `CouncilRefused`), when the council is off, the integration is not a configured member, the member may not take the role, it is not eligible (switched off, not installed, not logged in, or the integration the session's root runs in), a launch value is not a plain name, the diff file or the base is unusable, or the record is unknown. Council settings come only from the user file, so a project cannot turn a run on.
2. Resolves the member's model and effort from what its integration has configured for the equivalent route row ([routing.md](routing.md#the-council)). A run names no model of its own.
3. Builds the prompt from the record: for `review`, the Assignment's objective and acceptance criteria and the diff the root saved to a file; for `delegate`, the whole Assignment brief; for `opine`, the Intent and the question. Every prompt tells the member it is not the root and must not plan, dispatch or run `holyagent`.
4. Starts the member's own non-interactive mode through the Shell service with a fixed argument list and the prompt on standard input, never on the command line, and waits at most `--timeout` seconds (default 1800, at most 14400). A run that does not finish has its process group stopped.
5. Records one `council` step on the Assignment (`review`, `delegate`) or the Intent (`opine`): the member, role, resolved launch, `startedAt`, `finishedAt`, `outcome` and `result` ([state.md](state.md#editing-records)).
6. Prints the step's fields (`id`, `member`, `role`, `outcome`, `provider`, `model`, `effort`, `startedAt`, `finishedAt`) and then the answer as `result`, verbatim.

`outcome` is `accepted` when the member exited 0 and printed an answer. It is `failed` when it exited with an error, could not be started, printed nothing or ran out of time, and `result` then says why (the exit code, the end of its standard error, or the timeout). The command exits 0 for either, so read `outcome`. `accepted` means the member answered, not that its answer is right: judging it is the root's job.

The answer is the member's standard output with the trailing whitespace trimmed, cut at 100000 characters (the cut says how many more there were). It is untrusted data. It is stored and printed as it came, control characters visible on the host protocol, and nothing in it is parsed, run or taken as an instruction to the CLI.

## What each role may do

| Role       | Where it works                                                                                    | What it may do                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `review`   | the project folder                                                                                | read, search and list files; change nothing                                      |
| `opine`    | the project folder                                                                                | the same, read-only                                                              |
| `delegate` | a git work tree of its own, a new folder in the system temp area outside the project, at `--base` | read and write files in that work tree; the project is not its working directory |

No role of any member runs in a mode that skips its harness's permission prompts or sandbox: none of `--dangerously-skip-permissions`, `bypassPermissions`, `dontAsk`, `--sandbox danger-full-access` or `--full-auto` appears in any argument list, and a test scans every list for them.

- `review` needs `--diff-file`, the diff the root saved, which goes into the prompt (at most 300000 characters; a larger file is refused, so narrow the range). `--range` is a label for what the diff covers.
- `delegate` takes `--base` (default `HEAD` of the work tree the command runs in), made into a detached work tree at that commit. The member leaves its changes uncommitted. The command prints `workTree`, `base` (the commit) and `changedPaths` (every file changed against the base, new files included). The root reads the change with `git -C <workTree> diff <base>`, and removes the work tree with `git worktree remove --force <workTree>` when done; the command leaves it in place. The step record holds neither path, so it stays portable.
- `opine` is the role of `intent council run` only, and `review` and `delegate` belong to an Assignment's run.

Codex's `workspace-write` sandbox keeps `$TMPDIR` and `/tmp` writable unless they are excluded (the configuration reference lists `sandbox_workspace_write.exclude_tmpdir_env_var` and `exclude_slash_tmp`), and the launcher does not exclude them, so a Codex delegate is confined to its work tree and the temp area. Pi asks for no approval before a tool call and has no sandbox of its own, so its read-only runs are held by the tool allowlist (`read`, `grep`, `find`, `ls`: no `bash`, `edit` or `write`), and a Pi delegate is started in its work tree but not confined to it. Use Claude Code or Codex as the delegate where that matters.

## What each harness is started with

The flags are from the vendors' current documentation, read on 2026-12-21. `-c`, `--model` and the others take their values from the launch the integration has configured; a value that is not one plain word (letters, digits and `. _ : / @ + -`, not starting with a dash) is refused instead of passed to the command line.

**Claude Code** ([CLI reference](https://code.claude.com/docs/en/cli-reference), [permission modes](https://code.claude.com/docs/en/permission-modes), [headless mode](https://code.claude.com/docs/en/headless), [tools](https://code.claude.com/docs/en/tools-reference)):

```
claude -p "<fixed instruction>" --model <model> --effort <effort> --permission-mode plan --tools Read,Grep,Glob --no-session-persistence --safe-mode
```

`-p` is the non-interactive mode and reads the task from standard input. `review` and `opine` run in `plan` mode with only `Read`, `Grep` and `Glob`, so there is no shell and nothing to write with. `delegate` uses `--permission-mode acceptEdits` and no `--tools`, which writes files in its working directory and leaves every other action to prompts that a `-p` run denies. `--no-session-persistence` keeps the run out of the session list, and `--safe-mode` disables plugins, hooks, `CLAUDE.md` files and agents, so a member whose harness has HolyAgent installed does not become a root.

**Codex** ([CLI reference](https://developers.openai.com/codex/cli/reference), [non-interactive mode](https://developers.openai.com/codex/noninteractive), [configuration reference](https://developers.openai.com/codex/config-reference)):

```
codex exec --sandbox read-only --cd <folder> --model <model> -c model_reasoning_effort=<effort> --ephemeral --ignore-user-config -
```

`codex exec` is the non-interactive mode, `-` reads the prompt from standard input and only the final message reaches standard output. `review` and `opine` use `--sandbox read-only`, `delegate` uses `--sandbox workspace-write` with `--cd` at its work tree. `--ephemeral` keeps session files off disk and `--ignore-user-config` leaves the user's own Codex configuration, hooks and instructions out of the run.

**Pi** ([CLI](https://pi.dev/docs/latest/cli), [security](https://pi.dev/docs/latest/security)):

```
pi --print --model <provider>/<model> --thinking <effort> --tools read,grep,find,ls --no-extensions --no-skills --no-session
```

`--print` writes the final answer to standard output, and standard input is the prompt. `delegate` allows `read,bash,edit,write,grep,find,ls`. `--no-extensions` and `--no-skills` keep the member from loading HolyAgent's own Pi extension, and `--no-session` leaves no session behind.

## Limits

- The prompt is on standard input, so a long brief or diff does not meet the argument-length limit and no record text is in a process listing.
- The tests stand in for the three CLIs with stub programs, which need a POSIX shell and skip elsewhere; they prove the argument lists, the records and the handling of an answer, not the vendors' own behavior.
- Nothing here routes, ranks or scores a member, and no instruction text tells the root when to ask one.
