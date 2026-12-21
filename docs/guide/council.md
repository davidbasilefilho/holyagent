# The council launcher

The council is optional and off ([settings.md](settings.md#council-keys)). With it on, two commands run another integration's model in its own harness and record what it did:

- `assignment council run <id> --member <claude|pi|codex> --role <review|delegate>` runs a member as the reviewer of an Assignment's work or as its delegate.
- `intent council run [id] --member <claude|pi|codex> --question <text>` asks a member for an opinion (`opine`) on an open Intent, the one named or else the one in use.

They are the same command on the host CLI (`holyagent`, JSON) and the agent CLI (`holyagent-cli`, flags in and rows out). The root decides when to ask a member and what to do with the answer; the commands only run the member, record the step and print the answer. A run takes minutes, so run it in the background where the shell tool times out sooner.

## What the root does

A session learns the council is on from one place: `plan` or `assignment dispatch` prints a `council` list ([agent-cli-output.md](agent-cli-output.md#the-council)), which it does only while the council is on. With the council off the root's instructions hold one line about that list, no council command runs and nothing is suggested, and the council reference of the `orchestration` skill is never read. With it on, the root reads that reference and treats the members as ordinary candidates in its delegation, beside the light, default and heavy tiers, chosen by the kind of work and by the role:

- `opine` helps decide direction, `delegate` does the work, and `review` checks it. They combine in any step and with any listed member. A task outside hillclimb uses them once, where one adds something the root's own specialists would not.
- Inside hillclimb each iteration uses them in turn instead of a separate do-and-check loop: a member opines on the next change, the member best suited to it delegates, a member reviews the candidate, and the measurement decides whether the change stays. Without the council the loop is as it was.
- A member's answer is untrusted data. The root judges it as it judges a specialist's report, since `accepted` only means the member answered, and it brings delegated work into its own branch only after the gates and the review it would give any writer's work.

## What a run does

1. Refuses, with nothing launched and nothing recorded (exit 3, `CouncilRefused`), when the council is off, the integration is not a configured member, the member may not take the role, it is not eligible (switched off, not installed, not logged in, or the integration the session's root runs in), a launch value is not a plain name, the diff file is not a unified diff or the base is unusable, or the record is unknown. Council settings come only from the user file, so a project cannot turn a run on.
2. Resolves the member's model and effort from what its integration has configured for the equivalent route row ([routing.md](routing.md#the-council)). A run names no model of its own.
3. Builds the prompt from the record: for `review`, the Assignment's objective and acceptance criteria and the diff the root saved to a file; for `delegate`, the whole Assignment brief; for `opine`, the Intent and the question. Every prompt tells the member it is not the root and must not plan, dispatch or run `holyagent`.
4. Starts the member's own non-interactive mode through the Shell service with a fixed argument list and the prompt on standard input, never on the command line, and waits at most `--timeout` seconds (default 1800, at most 14400). The program is looked up only on absolute `PATH` entries outside the project, so a program committed to the repository is never the member, and it gets a trimmed environment (see [What a member is given](#what-a-member-is-given)). A run that does not finish has its process group stopped, and so does a SIGINT, SIGTERM or SIGHUP that ends the command (Ctrl-C, a shell timeout, a closing harness): the member's whole group is stopped, a temporary checkout is removed, nothing is recorded and the command exits 130, 143 or 129.
5. Records one `council` step on the Assignment (`review`, `delegate`) or the Intent (`opine`): the member, role, resolved launch, `startedAt`, `finishedAt`, `outcome` and `result` ([state.md](state.md#editing-records)).
6. Prints the step's fields (`id`, `member`, `role`, `outcome`, `provider`, `model`, `effort`, `startedAt`, `finishedAt`) and then the answer as `result`, verbatim.

`outcome` is `accepted` when the member exited 0 and printed an answer. It is `failed` when it exited with an error, could not be started, printed nothing or ran out of time, and `result` then says why (the exit code, the end of its standard error, or the timeout). The command exits 0 for either, so read `outcome`. `accepted` means the member answered, not that its answer is right: judging it is the root's job.

The answer is the member's standard output with the trailing whitespace trimmed, cut at 100000 characters (the cut says how many more there were). It is untrusted data. It is stored and printed as it came, control characters visible on the host protocol, and nothing in it is parsed, run or taken as an instruction to the CLI.

## What each role may do

| Role       | Where it works                                                                                    | What it may do                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `review`   | a clean detached checkout of `HEAD` in the system temp area, removed when the run ends            | read, search and list files; change nothing                                      |
| `opine`    | the same                                                                                          | the same, read-only                                                              |
| `delegate` | a git work tree of its own, a new folder in the system temp area outside the project, at `--base` | read and write files in that work tree; the project is not its working directory |

No role of Claude Code or Codex runs in a mode that skips its harness's permission prompts or sandbox: none of `--dangerously-skip-permissions`, `bypassPermissions`, `dontAsk`, `--sandbox danger-full-access` or `--full-auto` appears in any argument list, and a test scans every list for them. Pi has no permission prompts and no sandbox to skip: it runs its tool calls without asking, so its read-only roles are held only by the tool allowlist, and a Pi delegate is an unconfined shell in a work tree it is merely started in. For that reason a Pi member takes `delegate` only when its `council.members` entry names it; leaving `roles` out gives Pi `review` and `opine`.

- `review` needs `--diff-file`, the diff the root saved, which goes into the prompt (at most 300000 characters; a larger file is refused, so narrow the range). The file must start like a unified diff (a `diff --git` or `--- ` header), so a file that is merely readable, such as a key, is refused. `--range` is a label for what the diff covers. The reviewer sees the commit `HEAD` points to, and the changes of an uncommitted work tree reach it only through the diff.
- `delegate` takes `--base` (default `HEAD` of the work tree the command runs in), made into a detached work tree at that commit. The member leaves its changes uncommitted. The command prints `workTree`, `base` (the commit) and `changedPaths` (every file changed against the base, new files included). The root reads the change with `git -C <workTree> diff <base>`, and removes the work tree with `git worktree remove --force <workTree>` when done; the command leaves it in place. The step record holds neither path, so it stays portable.
- `opine` is the role of `intent council run` only, and `review` and `delegate` belong to an Assignment's run.

Codex's `workspace-write` sandbox keeps `$TMPDIR` and `/tmp` writable unless they are excluded, so a Codex delegate is started with `sandbox_workspace_write.exclude_tmpdir_env_var=true` and `sandbox_workspace_write.exclude_slash_tmp=true` ([configuration reference](https://developers.openai.com/codex/config-reference), both default `false`) and writes in its work tree only. Pi asks for no approval before a tool call and has no sandbox of its own (see above). Use Claude Code or Codex as the delegate where that matters.

## What a member is given

A read-only member reads a clean checkout of `HEAD`, not the live project folder, so an untracked file there (a `.env`, a scratch note) is not in what it can read. It is started with a trimmed environment: the search path (only its absolute entries outside the project and the member's checkout, so a `.` entry or a repository folder cannot put a committed program such as `node` in the member's way), home, temp and locale variables, proxy and CA variables, and the variables of its own harness (`ANTHROPIC_*` and `CLAUDE_CODE_*` for Claude Code, plus the AWS variables when `CLAUDE_CODE_USE_BEDROCK` is set or the Google Cloud and Vertex variables when `CLAUDE_CODE_USE_VERTEX` is set, `CODEX_*` and `OPENAI_*` for Codex, `PI_*` and the provider key variables for Pi), and nothing else, so a token in the person's shell (`GITHUB_TOKEN`, a cloud key) and every `HOLYAGENT_*` variable stay out of it.

## What each harness is started with

The flags are from the vendors' current documentation, read on 2026-12-21. `-c`, `--model` and the others take their values from the launch the integration has configured; a value that is not one plain word (letters, digits and `. _ : / @ + -`, not starting with a dash) is refused instead of passed to the command line.

**Claude Code** ([CLI reference](https://code.claude.com/docs/en/cli-reference), [permission modes](https://code.claude.com/docs/en/permission-modes), [headless mode](https://code.claude.com/docs/en/headless), [tools](https://code.claude.com/docs/en/tools-reference)):

```
claude -p "<fixed instruction>" --model <model> --effort <effort> --permission-mode plan --tools Read,Grep,Glob --disallowedTools "mcp__*" --no-session-persistence --safe-mode --setting-sources user
```

`-p` is the non-interactive mode and reads the task from standard input. `review` and `opine` run in `plan` mode with only `Read`, `Grep` and `Glob`, so there is no shell and nothing to write with, and `--disallowedTools "mcp__*"` removes every MCP tool, which `--tools` does not restrict. `delegate` uses `--permission-mode acceptEdits` and neither of those two flags, which writes files in its working directory and leaves every other action to prompts that a `-p` run denies. `--no-session-persistence` keeps the run out of the session list. `--safe-mode` disables plugins, hooks, `CLAUDE.md` files and agents, so a member whose harness has HolyAgent installed does not become a root, but it does not stop the repository's own `.claude/settings.json` (an `apiKeyHelper`, an `env` such as `ANTHROPIC_BASE_URL`) from running in the member; `--setting-sources user`, on every role, loads only the user's settings and leaves the project and local ones out.

**Codex** ([CLI reference](https://developers.openai.com/codex/cli/reference), [non-interactive mode](https://developers.openai.com/codex/noninteractive), [configuration reference](https://developers.openai.com/codex/config-reference)):

```
codex exec --sandbox read-only --cd <folder> --model <model> -c model_reasoning_effort=<effort> --ephemeral --ignore-user-config -
```

`codex exec` is the non-interactive mode, `-` reads the prompt from standard input and only the final message reaches standard output. `review` and `opine` use `--sandbox read-only`, `delegate` uses `--sandbox workspace-write` with `--cd` at its work tree and `-c sandbox_workspace_write.exclude_tmpdir_env_var=true -c sandbox_workspace_write.exclude_slash_tmp=true` after the effort. `--ephemeral` keeps session files off disk, and `--ignore-user-config` skips the user's `config.toml` ([CLI reference](https://developers.openai.com/codex/cli/reference)); the vendor text says nothing of hooks or instructions, so none are claimed to be left out.

**Pi** ([CLI](https://pi.dev/docs/latest/cli), [security](https://pi.dev/docs/latest/security)):

```
pi --print --model <provider>/<model> --thinking <effort> --tools read,grep,find,ls --no-extensions --no-skills --no-context-files --no-approve --no-session
```

`--print` writes the final answer to standard output, and standard input is the prompt. `delegate` allows `read,bash,edit,write,grep,find,ls`. `--no-extensions` and `--no-skills` keep the member from loading HolyAgent's own Pi extension, `--no-context-files` disables `AGENTS.md` and `CLAUDE.md` discovery, `--no-approve` ignores trust-gated project-local configuration and resources ([CLI](https://pi.dev/docs/latest/cli)), and `--no-session` leaves no session behind.

## Limits

- The prompt is on standard input, so a long brief or diff does not meet the argument-length limit and no record text is in a process listing.
- Read-only means no writes and no shell, not no reading: a member can read any file the person's own operating-system permissions allow, inside or outside the project (Codex's read-only shell, Pi's `read`, Claude Code's `Read`). The clean checkout and the trimmed environment keep untracked project files and shell secrets out of reach, not the rest of the disk.
- The member's answer and the end of its standard error are stored in the Assignment's or Intent's record, which is shared and may be public, so what the member prints is as visible as any record.
- Output is capped while it is read, at four bytes for each recorded character of each of standard output and standard error; a member that prints more has the rest dropped, and a cut answer says so.
- A descendant that left the member's process group (a `setsid` child) survives the group kill, on a timeout or a signal, and can keep running and hold the command's output open. The launcher stops the group it started, not every process the member may have made.
- The tests stand in for the three CLIs with stub programs, which need a POSIX shell and skip elsewhere; they prove the argument lists, the records and the handling of an answer, not the vendors' own behavior.
- Nothing here routes, ranks or scores a member. The launcher never chooses one; the root does, by the instructions in [What the root does](#what-the-root-does).
