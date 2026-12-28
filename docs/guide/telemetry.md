# Telemetry

HolyAgent notes how its own hooks and commands behave: which one ran, how long it took and whether it failed. The notes stay on your machine, in a git repository of their own. Nothing leaves it until you give that repository a remote, and even then the background sync stays off until you turn it on.

If you use more than one computer, they can share one remote. You then see all of them in one report.

## What you can do

| You want to                             | Run                                              |
| --------------------------------------- | ------------------------------------------------ |
| See what is on, and where the notes are | `holyagent-cli telemetry`                        |
| See what is slow or fails               | `holyagent-cli telemetry report`                 |
| Stop recording                          | `holyagent settings set telemetry.enable false`  |
| Share the notes between machines        | `holyagent-cli telemetry remote <url>`           |
| Send and fetch them now                 | `holyagent-cli telemetry sync`                   |
| Do that in the background               | `holyagent settings set telemetry.autosync true` |

To delete the notes, delete the folder that `holyagent-cli telemetry` shows. The [full list of commands](#commands) is further down.

## What is recorded

Each run adds one line of JSON:

| Field     | Content                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `at`      | The UTC time the run ended                                                                              |
| `command` | The command or hook name, such as `hook session-start` or `intent show`; `help`, `version` or `unknown` |
| `ms`      | How long the process ran, startup included                                                              |
| `exit`    | The exit code                                                                                           |
| `version` | The HolyAgent version                                                                                   |
| `harness` | `claude`, `pi` or `codex`                                                                               |
| `os`      | The platform, such as `linux`, `darwin` or `win32`                                                      |
| `machine` | The random id of the machine that made the run (see [Machines](#machines))                              |
| `error`   | Only on a failed run that ended with an error: its name from a fixed list, or `Other`                   |

Nothing else is kept: no message, argument, path, host name, user name, environment value, input or output. A mistyped command is saved as `unknown`, not as what you typed.

The error is a name such as `StaleRevision` or `InvalidDraft`, never its message, which could hold a path. Only HolyAgent's own error names are used (`ERROR_NAMES` in `packages/runtime/src/telemetry/errors.ts`). Anything else is saved as `Other`. A command that only passes on the exit code of the program it ran has no `error`. The report does not use this field.

### Which runs count

Every hook and every `holyagent` or `holyagent-cli` run that starts from the plugin counts. The public `holyagent` installer does not, and neither do the hooks that Pi runs inside its own process.

On Codex only the commands your agent runs are recorded, because HolyAgent installs no hooks there ([Codex hooks](hooks.md#codex-hooks)). The harness is the one `HOLYAGENT_HOST` names. Pi's launcher sets it, and `setup codex` sets it to `codex` through `shell_environment_policy.set` in the profile's `config.toml`.

### What it costs

About 0.1 ms per run, after the output is written. The first run ever takes a few milliseconds, to make the folder and the id. No Git process starts, and a failure to record is ignored, so a run ends the same way with or without telemetry.

## Opting out

```sh
holyagent settings set telemetry.enable false
```

This stops recording on your account. Notes already made stay. Recording is on by default.

To decide for one agent only, set `claude.telemetry.enable`, `pi.telemetry.enable` or `codex.telemetry.enable`. It wins over the shared setting for that agent ([settings.md](settings.md)).

Only your user config decides. A project's `.holyagent/config.json` can turn recording neither on nor off. If your config cannot be read, recording stays on, and `holyagent-cli telemetry` warns you.

### With an environment variable

`HOLYAGENT_TELEMETRY=off` stops recording and syncing for every process that has it, whatever the settings say. Upper and lower case and spaces around it do not matter. Any other value leaves telemetry on. `telemetry` then shows `recording: false`.

A variable in your shell profile does not reach the background job, which starts with a bare environment. The job goes on until a HolyAgent run that has the variable, such as `holyagent setup` or `telemetry sync`, removes it. To stop the job for certain, use the settings. With `telemetry.enable` false it skips that agent, and with `telemetry.autosync` false it is removed at its next run.

## Choosing at setup

`holyagent setup` for Claude Code, Pi and Codex asks three things, once:

1. **Record?** The recommended answer is yes. If you say no, the questions end.
2. **Where to share?** Nowhere is recommended: the notes stay on this machine. You can also give a repository you have, or let it make a new private one.
3. **Sync in the background?** The recommended answer is yes, with a job that runs every 30 minutes. It asks only when there is a remote.

An empty answer takes the recommendation. If the input ends before you answer, the setting stays as it was.

Setup stops asking once you have made a choice. Setting `telemetry.enable` or `telemetry.autosync` counts, for one agent too, and so does setting a remote. `HOLYAGENT_TELEMETRY=off` also stops the questions.

On the terminal, setup asks right after your review is applied. In Claude Code, a line at the start of the session names the open question. `/holyagent:setup` then runs `holyagent-cli setup status`, asks you, and runs setup again with your answers.

`setup status` only reads. A missing choice is never an error, and `holyagent doctor` does not mention it.

### With flags

Setup that cannot ask, with `--no-tui`, `--non-interactive`, in CI or in a pipe, takes only flags. A flag you leave out keeps what is set. When nothing is set, recording is on, there is no remote and the background sync is off.

| Choice                       | Flag                                     |
| ---------------------------- | ---------------------------------------- |
| Record telemetry             | `--telemetry true\|false`                |
| Where the records are shared | `--telemetry-remote create\|<url>\|none` |
| Background sync              | `--telemetry-autosync true\|false`       |

- `--telemetry` writes `telemetry.enable`, or the agent's own value when your file has one.
- `create` makes a private repository named `holyagent-telemetry` in the account `gh` is signed in to, and sets it as the remote. It never makes a public one, never pushes, and never reuses a repository that exists. If the name is taken, check that the repository is private and pass its URL.
- A URL must pass the [rules for a remote](#which-remotes-are-accepted).
- `none` forgets the saved URL and removes the remote of the agent you are setting up. It also removes the remote of any other agent that took over that same URL. The notes stay on this machine.
- `--telemetry-autosync` writes `telemetry.autosync`, and adds or removes the [background job](#background-sync).

The remote is set for the agent you are setting up, since Claude Code, Pi and Codex each have a repository of their own.

### When a step cannot run

Setup prints a `!` line with the fix and goes on with the other choices. This happens when `gh` is not installed or not signed in (`gh auth login`), when the repository name is taken, or when `gh` refuses for another reason.

A URL that is not accepted is a usage error. Setup exits 2 before it writes anything. In a cloud run (`--cloud` or `CLAUDE_CODE_REMOTE=true`) it prints the same lines and exits 0, so the session still starts.

- `--dry-run` prints what each choice would do (`~ telemetry: would ...`), writes nothing and never runs `gh`.
- `--undo` takes no telemetry flag and leaves the settings alone. At the user scope it removes the background job. A later setup adds it again while `telemetry.autosync` is on.

Every setup run also checks the background job and prints one line: `+` added, `-` removed, `=` unchanged, `~` cannot be scheduled and why, `!` the scheduler failed. If you want no job and have none, it prints nothing.

### Reusing what is found

When you set up a second machine, setup looks for the `holyagent-telemetry` repository of your GitHub account, so you do not have to answer everything again. It does this only when `gh` is signed in to github.com.

- **It is private and other machines record into it.** Setup asks you to confirm in one line (`Yes, record and share into it`), and then asks only about the background sync. If you say no, it asks the three questions.
- **It is private but has no other machine's notes.** Setup asks the three questions, and offers it as the remote instead of making a new one.
- **It is not private.** Setup tells you, and does not offer it.
- **There is none, or `gh` is missing or signed out.** Setup asks the three questions.

The lookup only reads, with `gh auth status`, `gh api user`, `gh repo view <login>/holyagent-telemetry` and `gh api repos/<login>/holyagent-telemetry/contents`, the last also for its `events` folder. It sends nothing but the name of your own repository. Any failure counts as nothing found. The agent sees your GitHub login, the repository's name and visibility, and how many other machines use it, but not their ids.

Setup looks just before it asks, and `holyagent-cli setup status` looks when the skill runs it. The hook at the start of a session never does.

### Asking once per environment

Your answers are in `~/.holyagent/config.json`, so each computer asks once. A claude.ai cloud session is different. Its container is thrown away at the end, and your answers with it.

So the setup skill also saves them in the setup script of the claude.ai environment, as flags on the setup line:

```sh
(cd ~ && bunx --bun holyagent@latest setup claude --cloud --non-interactive --telemetry true --telemetry-remote <url> --telemetry-autosync true) || true
```

If the session has a tool for the environment, you approve a card. If not, you get the line to paste. Until it is saved, every new cloud session asks again. If you chose another [release channel](../install/claude-code.md#the-release-channel), the line has `holyagent@<channel>` and `--channel <channel>`.

The line holds the URL of the repository, never `create`, because `create` would fail in the second container.

**Your container must be able to push.** Give the environment a credential for that repository, such as a token behind a credential helper, or an ssh key for an `ssh://` or `user@host:path` URL. HolyAgent only sets the remote. It neither supplies nor checks a credential. Without one, every background sync fails and the notes are lost with the container.

## Sharing between machines

Set the same remote on each machine, a repository you control, and sync:

```sh
holyagent-cli telemetry remote <url>
holyagent-cli telemetry sync
```

Each machine writes to its own folder, so their notes never collide. Upgrade every machine before you share a remote. Versions before 0.4.5 used a layout that cannot be told apart ([older records](#records-from-older-versions)).

### Which remotes are accepted

- `https://host/path`, with no user name, password, query or fragment
- `ssh://[user@]host[:port]/path`
- `user@host:path`

`file://`, `http://`, `git://`, `ext::`, local and relative paths, and a host that starts with `-` are refused. So is any character other than letters, digits and `. _ ~ : / @ % + = , -`, because the URL may end up on a setup line.

The push uses your own ssh key or credential helper.

### If your `main` is protected

When `main` refuses the push, the sync pushes a branch for the machine instead and opens a pull request to `main`. The branch is `machines/<machine id>`, with `-pi` or `-codex` at the end for those two.

The pull request needs a github.com remote and `gh` signed in (`gh auth login`). One that is already open is reused. Otherwise the branch is still pushed, and the status tells you what is left to do. No other GitHub host is used.

- **You can merge it any way you like.** After a squash or a rebase, the next sync sees the same notes twice and keeps each once. The branch goes on from there, so the next pull request has only what is new.
- **Merge one agent's pull request at a time.** Claude Code, Pi and Codex on one machine each open their own, and all touch the same files. After you merge one, GitHub may show a conflict on the others. Leave it: each agent's next sync clears its own. Then merge the next.
- **Before you upgrade from a version where Pi or Codex had an id of its own,** merge or close their open pull requests. Merged later, they bring the old id back, and the report counts those runs twice.

### Background sync

The background sync is **opt-in**:

```sh
holyagent settings set telemetry.autosync true
```

Use `claude.telemetry.autosync`, `pi.telemetry.autosync` or `codex.telemetry.autosync` for one agent only. The next `holyagent setup`, or the next session start, adds a job on your machine. It syncs whether or not a session is open. A repository with no remote sends nothing.

It runs every 30 minutes. To change that, set `telemetry.syncInterval` to one of 1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30, 60, 120, 180, 240, 360, 480, 720 or 1440 minutes. Every system can keep these evenly. Any other value is refused by `settings set`, and read as 30 if it is already in the file. Only your user file sets it, and it is the same for every agent.

One job serves Claude Code, Pi and Codex. If one of them fails to sync, the others still do. The job is named `holyagent-telemetry-sync`, and Bun registers it (`Bun.cron`): in your crontab on Linux, as a LaunchAgent on macOS and as a Task Scheduler task on Windows. It needs a Bun that has `Bun.cron`. Without one, setup says so and schedules nothing.

`holyagent-cli telemetry` shows the state of the job in its `schedule` line:

- `on, but no job is registered yet`: the next setup or session start adds it.
- `on, but no job is registered: <reason>`: it cannot be added here.
- `on, but registering the job failed: <reason>`: it was tried. Claude Code also shows this at the start of a session. It is tried again after the next period, or at once with `holyagent setup`.

The job is removed when no agent has `telemetry.autosync` on, at the next setup, sync or run of the job. A change of `telemetry.syncInterval` takes effect in the same way.

#### In the cloud

A cloud container has no scheduler and is lost with the session, so no job is added. While `telemetry.autosync` is on, notes leave in two ways:

- **At the end of a turn**, when there is something new to send and somewhere to send it. In Claude Code the `Stop` hook starts the sync. In Codex the next HolyAgent command does. At most one starts per minute. Pi has no such moment.
- **In a loop.** The environment's setup line (`holyagent setup ... --cloud`) starts a process that syncs every `telemetry.syncInterval` minutes for as long as the container lives. There is one per container. It runs from the home folder with no `.env` and an empty `bunfig.toml`, so the repository that setup started in adds nothing to it. Whether the process survives the setup script is up to the host. The sync at the end of a turn does not depend on it.

This applies to claude.ai sessions (`CLAUDE_CODE_REMOTE=true`) and to Codex Cloud. Codex Cloud gives no signal of its own, so `setup codex --cloud` saves a `cloud.json` to mark it.

#### After an upgrade

You do not have to run anything. If `telemetry.autosync` is on and the job is missing, has another period or was registered with a Bun that is gone, the first session start in Claude Code, or the first command in Pi or Codex, adds it in the background. This is tried at most once per period.

The job starts Bun by its full path, which names one version when a tool such as mise installed it (`…/installs/bun/1.5.0/bin/bun`). When an upgrade of Bun removes that folder, the job stops until this repair, and the `schedule` line says so.

## Machines

Each computer gets a random id, twelve hex digits, the first time it records. The id says nothing about you or the computer. Claude Code, Pi and Codex on one computer share it, so the report shows one machine.

To see a name instead of the id:

```sh
holyagent settings set telemetry.machineName "work laptop"
```

The next sync shares the name with everyone who can read the remote. HolyAgent never uses your host name or user name.

The id is in `~/.holyagent/telemetry/machine.json`, or under `HOLYAGENT_HOME` when that is set. **Keep `.holyagent/telemetry/` out of a dotfiles repository or a synced home folder.** Otherwise two computers get the same id and the report counts them as one. No note is lost. To fix it, delete the file on the copy, and it makes its own.

## A directory that keeps its own

You can keep the notes of one project apart from the rest. Make a folder in it:

```sh
mkdir .holyagent-telemetry
```

Every run in that directory or below it then records there and nowhere else. The nearest such folder wins. It must be a real folder, not a link. For a hook, the project folder (`CLAUDE_PROJECT_DIR`) counts too, since the agent may have moved.

- The notes have the same format, but a machine id of their own. Your account's folder, id and config are not read or written.
- There is no Git repository, no remote and no sync. If the directory is in a repository, committing the notes is up to you.
- The folder replaces `telemetry.enable` for that directory. `HOLYAGENT_TELEMETRY=off` still stops it.
- Only the folder does this, never a setting in a project file. A repository that has the folder committed records into your checkout, where only you can read it.
- `holyagent-cli telemetry` and its report do not show these notes. Read them as JSON lines, or with `loadRecords` in `packages/runtime/src/telemetry/load.ts`.

The frontend benchmark uses this to keep each run's notes apart ([benchmark.md](../maintain/benchmark.md#telemetry-of-a-run)).

## The report

`holyagent-cli telemetry report` reads the notes of every machine in the folder and shows:

- the slowest commands and the slowest hooks, by p95, with their p50;
- the failures by exit code, with the commands that failed most;
- commands that run another command, such as `lease run`, apart from the rest, since their time is that of the other command;
- each HolyAgent version, with its runs, p50 and p95, and how the p95 of a command changed between versions;
- each machine, with its name and id, runs, p50, p95, failures and last run. Notes from older versions appear as `legacy`.

`--top N` lists N commands and N hooks instead of 10. `--machine <id|name>` shows one machine. The case of a name does not matter, two machines with the same name are both shown, and no match is an error that lists the machines. `--json` prints JSON.

The report only reads local files.

A remote can hold anything, so the report is careful:

- A line it cannot read, or one longer than 4096 characters, is counted as skipped.
- A run file over 16 MiB is left out with a warning. So are machines beyond 1,000, run files beyond 20,000 and anything beyond 256 MiB in all.
- Links are never followed, and a machine's folder decides whose notes they are.
- A machine name must be letters, digits, space and `._-`, at most 40 characters. Otherwise the id is shown.
- A command or version must be letters, digits, space and `._:@-`, at most 100 characters. Otherwise it is listed as `unknown`. The same goes for anything that looks like a credential.

## Token usage

`holyagent-cli telemetry usage` adds up the tokens your agents have used. It reads the session files they already keep, contacts nobody and writes nothing.

- **Claude Code:** the transcripts under `projects` in `CLAUDE_CONFIG_DIR`, or in `~/.claude`.
- **Pi:** the session files under `sessions` in `PI_CODING_AGENT_DIR`, where a leading `~` works, or in `~/.pi/agent`.
- **Codex:** not yet. It is named in the report, but its session files are not read.

You get a total, and for each provider and model the uncached input, cache read, cache write and output tokens, the number of responses ("turns"), the average per turn, and the images and videos sent. A running total by turn is included, as a sample in the text. `--json` prints all of it.

What appears in two files counts once, such as a subagent's copy of its parent's messages. A file is counted and skipped when it is not a regular file, is over 128 MiB or cannot be opened. A line that cannot be read is skipped too, and the text says how many.

The output holds only counts, times, and provider and model names. No message, path, command or tool input appears. A model name is shown only when it looks like one: letters, digits and `._:-`, at most one `namespace/` in front, at most 64 characters, and nothing like a key or a URL. Otherwise it is `unknown`.

## Context size

`holyagent-cli telemetry context` measures how much text HolyAgent adds at the start of a session, for each model family and agent. It reads only the text that ships with HolyAgent, and `--json` prints JSON.

- **Claude Code:** the root's text, the line that sends a session to it and the cloud identity.
- **Pi:** the root's text.
- **Codex:** the root text in the profile's `AGENTS.md`, in bytes against Codex's own limit, `project_doc_max_bytes` (32 KiB). Above it Codex warns, but cuts nothing from that file.

The rows for Claude Code and Pi count characters, and leave out the root's own prompt. You see the size of each part, the total, what the limit leaves for the status, and whether the total fits. At least 1,000 characters must stay free for the status.

Some parts hold the path of the installed plugin or package. The command fills it in from `CLAUDE_PLUGIN_ROOT` or from where it runs. When it cannot, it measures the placeholder, and says so for Claude Code.

## Commands

All of these start with `holyagent-cli`.

| Command                  | What it does                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `telemetry`              | Shows whether recording is on, the folder, this machine's id and name, how many machines and runs there are, how many runs are not committed, the remote, the schedule and the last sync |
| `telemetry off` / `on`   | Writes `telemetry.enable`, or the agent's own value when your file has one                                                                                                               |
| `telemetry remote <url>` | Sets the remote and saves it for the other agents on the machine. It sends nothing, and prints how to turn the background sync on while it is off                                        |
| `telemetry sync`         | Commits now and, with a remote, merges and pushes. Works with the background sync off. Exits 4 when it fails                                                                             |
| `telemetry report`       | [The report](#the-report)                                                                                                                                                                |
| `telemetry usage`        | [Token usage](#token-usage)                                                                                                                                                              |
| `telemetry context`      | [Context size](#context-size)                                                                                                                                                            |
| `telemetry register`     | Adds the background job if it is wanted and missing, or has another period. Exits 0 even when that fails, and keeps the reason as one line                                               |
| `telemetry scheduled`    | What the job runs: a sync for every agent with the background sync on. Exits 4 when one fails, and names it                                                                              |

`telemetry off` and `on` change a setting, so they need `--user-answer "<the user's words>"`, which an agent fills with what you told it. The setting itself is simpler to change yourself ([Opting out](#opting-out)). `on` also removes the `off` marker that an older version may have left, which still counts until then.

The runs of `register` and `scheduled` are never recorded.

## How it works inside

You do not need this part to use telemetry. It is here for when something looks wrong, and for whoever changes the code.

### Where the files are

The repository is the folder `telemetry/` in the agent's own data folder. It is never in your project, and never in the install folder, which an update replaces. Each machine has a folder with its id for a name:

```
README.md                         the totals of every machine
summary.json                      the same totals, for programs
<machine id>/
  README.md, summary.json         the totals of this machine
  meta.json                       its name
  <UTC day>.jsonl                 its notes
  sessions/<YYYY-MM>/             its sessions, each with a file and a page
```

The pages and the session files need sessions, which no version collects yet. Until then a machine's folder has only its notes and its name. Once there are sessions, the sync writes `README.md` and `summary.json` at the root and replaces the ones you keep there, so put your own text in another file. Do not edit a page: the next sync makes it again. When a machine's folder is close to its limit, the pages of its oldest sessions are left out, and the sessions still count.

- **Claude Code:** `${CLAUDE_PLUGIN_DATA}`, which is `~/.claude/plugins/data/<plugin>-<marketplace>`.
- **Pi:** `holyagent/telemetry` in `PI_CODING_AGENT_DIR`, or in `~/.pi/agent`.
- **Codex:** `holyagent/telemetry` in `CODEX_HOME`, or in `~/.codex`.

In Claude Code, commands do not get `CLAUDE_PLUGIN_DATA`, so an installed script works the folder out from its place in the plugin cache. A script outside the cache, such as the public CLI, looks in `~/.claude/plugins/data` for the folder the hooks use:

1. the first `holyagent-*` folder, by name, whose `telemetry` holds a repository or a `push.json`;
2. or else the first that holds a `machine.json`;
3. or else `~/.claude/plugins/data/holyagent`.

Notes that an earlier version wrote to `holyagent` while the hooks used another folder stay there and are not synced.

### How a remote reaches the hooks

In a cloud container, setup runs before Claude Code has made the plugin's folder. So setup and `telemetry remote` save the URL in `~/.holyagent/telemetry/remote.json` too. An agent's repository with no `origin` takes it over at the next sync, session start or command, in a separate process. That is tried at most once in five minutes. A repository that has an `origin` keeps it. A saved URL that breaks the [rules](#which-remotes-are-accepted) is ignored.

### Syncing

A sync does this:

1. **Commit.** The new lines are committed under your own name and email, the `user.name` and `user.email` of your Git configuration. In a cloud container they come from the project's clone. Without them, or when they are an agent's, the commit says `HolyAgent telemetry`. Your name is only in the commits, never in a file.
2. **Check the remote.** Every URL that Git would use for `origin` must be safe: the form, scheme and host, no credentials, no `ext::`, no leading dash. `insteadOf` rewrites and extra push URLs are checked too. The rule about characters is not applied here, so a remote that an earlier version accepted keeps working.
3. **Fetch and merge** `origin/main`, even if the histories have nothing in common. The pages are then made again from the merged data.
4. **Push** `main`. If another machine pushed in between, it fetches, merges and pushes again, three times at most.
5. **Use a branch** if `main` refuses for another reason, as [above](#if-your-main-is-protected). If that branch has commits this machine lacks, they are merged first, three times at most.

Every fetch, push and `gh` call has 60 seconds. The result is kept in `push.json` and shown as `lastSync`: `ok`, `failed` with the step and the reason, or `on machines/<id>` with the pull request. After a failure, the next sync tries again.

**What the remote can put on your disk.** Only files with a name and a place from [the list above](#where-the-files-are) are written to the folder, and those under `events/` from older versions. Anything else, such as a `.gitattributes` or a program, stays inside Git. Links are never made. In the same way, only such files leave your machine: anything else you put in the folder is not sent.

**What a remote cannot take away.** If someone removes this machine's notes or sessions from the remote, shortens a file of notes or replaces it with one too large to read, the next sync puts back what this machine has and sends it again. To delete them for good, delete the folder on this machine too.

A remote over one of these limits is not merged at all, and the sync says which:

| What                         | Files   | Size    |
| ---------------------------- | ------- | ------- |
| One machine's folder         | 40,000  | 256 MiB |
| `events/`, of older versions | 21,000  | 256 MiB |
| The whole remote             | 100,000 | 1 GiB   |

The last line counts every file in the remote, and the size of those that HolyAgent knows. A remote is not merged either when a link, a submodule or a folder stands where one of these files belongs, or a file stands where a machine's folder belongs. Your own folder is checked the same way before it is sent, so a sync never sends what the next one would refuse. The older commits that a merge compares with are checked too, so a remote cannot hide a tree of any size there, and a merge that takes over 2 minutes is stopped. In each case your notes stay on the machine, and the sync goes on once the problem is gone from the remote.

**How Git and `gh` are run.** They are started by absolute path, found only on absolute entries of `PATH`, from a folder the remote cannot write to. They get a short environment and no prompts. Git's hooks, file system monitor, redirects and links are off, and so is the `file` transport.

**Conflicts.** A file of notes only ever grows, so when two copies meet, every line is kept once, in time order. Of two copies of a session, the one that got further stays. For a machine's `meta.json`, your own copy wins for this machine and the remote's for any other. A page is made again. Any other conflict stops the merge, leaves the folder as it was and fails the sync with the reason.

**Runs that land during a sync** are committed right before the merge, which is tried three times at most. If they keep coming, the sync fails, loses nothing and sends them next time.

**A sync that was killed** is repaired by the next one, before it commits:

- A merge left open is finished or undone. If `git merge --abort` refuses, `git reset --hard` is used, and the notes recorded since are put back.
- Git's conflict markers are taken out of the files of notes, every line between them is kept, and `note` in the output says how many were found.
- A lock file that Git left behind (`.git/index.lock`, `HEAD.lock`, `ORIG_HEAD.lock`, `packed-refs.lock`, `config.lock` or the lock of a ref) is removed once it is more than an hour old. A younger one may be in use, so it stays, and syncs fail with "File exists" until then.

If a merge can be neither finished nor undone, nothing is committed or pushed, and `lastSync` says why.

### What the background job runs

The job starts a small launcher, `sync.ts` in `~/.holyagent/telemetry`. The launcher finds the newest installed HolyAgent and runs `telemetry scheduled` with it, from your home folder. It looks in Claude Code's plugin cache (the `holyagent` plugin of the `holyagent` marketplace), in Pi's packages and in Bun's global install. So an upgrade needs no new job, and no agent has to be running.

Setup also saves the path of the CLI that added the job, as `cli` in `schedule.json`. The launcher uses it only when it finds nothing else, for example when HolyAgent is installed only for Codex or with `bun add -g`. Only `holyagent setup` and a `telemetry register` that you run yourself save it. A CLI outside your home, such as the copy that `bunx` keeps in the temp folder, is not saved.

One sync runs at a time, held by `sync.lock`. A sync may take 15 minutes at most. A lock whose process is gone is taken over. An older HolyAgent never replaces a newer launcher.

### Only you decide what the job runs

A project must not be able to slip its own program into a job that runs as you. So the launcher trusts very little.

**Where it looks.** Only in `~/.claude`, `~/.pi/agent` and `~/.bun`, under the home folder that the system's account database gives. `HOME`, `CLAUDE_CONFIG_DIR`, `BUN_INSTALL`, `PI_CODING_AGENT_DIR` and `CODEX_HOME` never change that, and neither do a project's settings or a plugin of the same name from another marketplace. If your folders are elsewhere, there is no setting for it yet. The job then uses the saved CLI.

**Which CLI it accepts.** Everything the CLI loads must be yours alone:

- Its path is absolute and, after links are followed, inside your home, in a folder of its own.
- You own the script, the folders above it up to your home, everything in its folder and the `package.json` beside it. None of the files it loads is a link.
- Nobody else can write to any of them. Your group cannot either, unless it is your private group, the primary one named like your user. For a shared group such as `staff` or `users`, close the file with `chmod g-w`.
- Its folder holds at most 2,000 files and folders.

These checks run when the path is saved and again before each run. The launcher also refuses a `schedule.json` or a `sync.ts` that someone else owns or can write. The CLI gets the scheduler's bare environment and nothing from `schedule.json`.

**When it refuses,** it writes one line to `schedule-failed`, such as:

```text
launcher refused: the saved CLI (something it loads is writable by others), the installed CLI 0.9.0 (a folder above it is owned by another account)
```

The `schedule` line of `telemetry` shows it, and so does the start of a Claude Code session, until a sync refuses nothing. The possible reasons are: not absolute, outside your home, owned by another account, writable by others, writable by its group, a link, and too many files. The line holds no path and no control characters, and at most 200 characters. A path that no longer exists is not a refusal.

A failed registration is kept in the same file, also in at most 200 characters, with your home shown as `~`.

**What protects the folder.** `~/.holyagent/telemetry` has mode `0700`. The launcher, `schedule.json`, `schedule-failed` and `cloud.json` have mode `0600`. If something opened them, the next run closes them again. No write follows a link.

**Homes that are not your account's own.** If `HOLYAGENT_HOME` is set, or `HOME` is not your account's home, no job is added and nothing in the folder is changed. The scheduler would start the job with your real home, not that one. An empty `HOLYAGENT_HOME` counts as not set. One that is not an absolute path gets no telemetry folder at all.

**Undoing it.** `setup --undo` removes the job even when its files are already gone, so no broken entry stays behind.

### How agents came to share an id

Pi and Codex used to have ids of their own. Now the first agent to record makes the shared id. Pi and Codex take Claude Code's id if they find one, and otherwise keep their own.

They look for it in `${CLAUDE_PLUGIN_DATA}`, and in `plugins/data` under `CLAUDE_CONFIG_DIR` or `~/.claude`, in the folders `holyagent` and `holyagent-<marketplace>`. If two folders have different ids, the one with a repository or notes wins. If both have them, the first wins: the folder Claude Code would use, then the others by name.

An agent that had another id takes the shared one at its next run, and its files move with it. If both ids have the same day, the files are joined, unless the result would pass 16 MiB. Then the old one stays where it is. The old `meta.json` is dropped. Moved lines keep the old id in their `machine` field, but the report goes by the folder.

Each telemetry folder keeps a copy of the id in its own `machine.json`. A damaged copy is repaired from the shared file, and a damaged shared file from a copy. If there is no home folder, or the shared file cannot be written, the folder's own id is used.

### Records from older versions

Versions before 0.5.3 wrote `events/<machine id>/<UTC day>.jsonl`. The first sync of a newer version moves this machine's files into its own folder, here and on the remote, and keeps every note. A later sync does it again if an agent you have not upgraded still writes there. The report reads both places and counts each note once.

**Upgrade HolyAgent on every machine that shares the remote.** An older version reads only `events/`, so its report shows only the machines that are not upgraded either. An older agent on a machine where another one is upgraded can also fail its sync. Its notes then wait on the machine until you upgrade it.

Versions before 0.4.5 wrote `events/<UTC day>.jsonl`, with no folder for the machine. These files still count, as the machine `legacy`.

At its first sync, a newer version moves the files this machine wrote into the machine's folder. It does this only in a repository that has never fetched. After a fetch, nobody can tell whose files they are, so they stay `legacy`. The same goes for a file that a machine you have not upgraded pushes later.

### In the tests

The repository's tests set `HOLYAGENT_TELEMETRY=off` for each command and hook they start, so they never touch a real folder. The telemetry tests set it to `on` themselves.
