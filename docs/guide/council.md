# The council

If you subscribe to more than one coding agent—such as Claude Code, Codex, and Pi—the optional council lets your main agent ask the others for second opinions, independent code reviews, or delegated work. Each member runs in its own harness under your own subscription. The council is off by default until you turn it on.

## Turn the council on

Both council settings live in your personal config (`~/.holyagent/config.json`; see [Council keys](settings.md#council-keys)):

```sh
holyagent settings set council.enable true
holyagent settings set council.members '[{"integration":"codex"},{"integration":"pi","roles":["review","opine"]}]'
```

A member only participates while its integration is enabled, signed in, and different from the coding agent running your current session. Leaving `roles` out grants all three roles (`delegate`, `review`, and `opine`), except Pi defaults to `["review", "opine"]` because Pi has no sandbox.

## What the root uses the council for

Once enabled, `plan` and `assignment dispatch` list available members under `council` and unavailable ones under `councilSkipped`:

- **Second opinions (`opine`):** ask one member about a design question, or ask all members independently when facing an open-ended problem or [hillclimb](hillclimbs.md).
- **Independent review (`review`):** ask another model family to score every acceptance criterion from 0 to 1000 with concrete evidence. The author of a change (including the root) can never review its own work, and any serious finding blocks acceptance regardless of score.
- **Delegation (`delegate`):** hand a bounded coding task to another member in its own temporary Git worktree.

## Commands

Agents invoke the council through `holyagent-cli` (runs can take several minutes; the default `--timeout` is 1800 seconds, up to 14400 seconds):

```sh
holyagent-cli intent council run [id] --member <claude|pi|codex> --question <text> [--timeout <sec>]
holyagent-cli assignment council run <id> --member <claude|pi|codex> --role <review|delegate> \
  [--diff-file <path> [--range <text>]] [--base <rev>] [--timeout <sec>]
```

- **Reviews (`--diff-file`):** pass a unified diff (up to 300,000 characters). The reviewer inspects a clean temporary checkout of `HEAD` plus your diff and returns a computed `verdict` (`pass`, `blocked` if there is a serious finding or any blocking criterion scores under 500, or `incomplete`), along with mean `score`, `unscored` criteria, and `serious` count.
- **Delegates (`--base`, defaulting to `HEAD`):** work inside a fresh temporary Git worktree and leave their changes uncommitted. The output includes `workTree`, `base`, and `changedPaths`. Review their diff with `git -C <workTree> diff <base>` and remove the worktree with `git worktree remove --force <workTree>` once you are done.
- **Outcomes and cancellation:** the command exits 0 for both `outcome: accepted` (finished with output) and `outcome: failed` (error, empty output, or timeout), so always inspect `outcome` and `result` (capped at 100,000 characters). Invalid runs—such as a disabled council, unauthorized role, self-review, or invalid diff—exit 3 and record nothing. Interrupting with `SIGINT`, `SIGTERM`, or `SIGHUP` stops the member's process group, cleans up temporary checkouts, and records nothing.

## Isolation and privacy

| Role       | Working directory                            | Permissions                               |
| ---------- | -------------------------------------------- | ----------------------------------------- |
| `review`   | Clean temporary checkout of `HEAD` (deleted) | Read-only (no untracked files, no writes) |
| `opine`    | Clean temporary checkout of `HEAD` (deleted) | Read-only                                 |
| `delegate` | Dedicated temporary Git worktree at `--base` | Read and write inside that worktree only  |

- **No unsafe bypass flags:** Claude Code and Codex never run with `--dangerously-skip-permissions`, `bypassPermissions`, `dontAsk`, `--sandbox danger-full-access`, or `--full-auto`.
- **Stripped environment:** each member receives only standard path, home, temp, locale, proxy, and CA variables plus its own harness's auth variables. `GITHUB_TOKEN`, `HOLYAGENT_*`, and project-local binaries on `PATH` are stripped.
- **Recorded results:** council answers and trailing stderr are saved on the Intent or Assignment record, so keep in mind that `branch` and `work` state modes may be shared publicly.

## Under the hood: harness commands

Each member runs non-interactively with the prompt on stdin and its integration's configured model and effort ([routing](routing.md#the-council)):

- **Claude Code:** `claude -p "<instruction>" --model <model> --effort <effort> --permission-mode plan --tools Read,Grep,Glob --disallowedTools "mcp__*" --no-session-persistence --safe-mode --setting-sources user` (`delegate` switches to `--permission-mode acceptEdits` and drops `--tools` and `--disallowedTools`).
- **Codex:** `codex exec --sandbox read-only --cd <dir> --model <model> -c model_reasoning_effort=<effort> --ephemeral --ignore-user-config -` (`delegate` switches to `--sandbox workspace-write` with `exclude_tmpdir_env_var=true` and `exclude_slash_tmp=true`).
- **Pi:** `pi --print --model <provider>/<model> --thinking <effort> --tools read,grep,find,ls --no-extensions --no-skills --no-context-files --no-approve --no-session` (`delegate` uses `--tools read,bash,edit,write,grep,find,ls`).

Note: unit tests verify these commands with stub binaries on POSIX shells rather than live vendor logins.
