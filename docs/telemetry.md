# Telemetry

HolyAgent records how its hooks and CLI behave in a git repository on your machine. Nothing leaves the machine until you give the repository a remote, and the background sync that uses it is off until you turn it on. Several machines can share one remote: each keeps its records apart, so they merge without conflicts, also when the host squashes or rebases a machine's pull request into `main` ([Syncing](#syncing)).

## What is recorded

One line of JSON per hook run or CLI run, appended to `events/<machine id>/<UTC day>.jsonl`:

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

No argument, path, host name, user name, environment value, payload or output is recorded. The name is the command path only, so a mistyped word becomes `unknown`.

Recording covers `holyagent` hook and CLI runs, from every entry of the plugin: `scripts/holyagent.js`, `scripts/holyagent-cli.js`, `scripts/hook.js`, `scripts/root-rules.js` (which `scripts/cloud-gate.js` starts in a cloud session; outside one the gate exits before loading anything and records nothing) and `scripts/workflow-hook.js`. The small entries import only the record module, never the repository module that runs git, so `root-rules.js` and the gate neither load the sync nor start git; `hook.js` carries the `telemetry` commands, because the background sync the session-start hook starts runs `hook.js telemetry sync`, and loads the repository module only when one of them runs. It does not cover the public `holyagent` installer or Pi's in-process extension hooks.

The harness is the CLI's host (`HOLYAGENT_HOST`): Pi's launcher sets `pi`, and `setup codex` sets `codex` for the commands Codex runs through `shell_environment_policy.set` in the profile's `config.toml`, so the CLI runs an agent makes under Codex are recorded under `codex`. HolyAgent registers no Codex hook (Codex has lifecycle hooks, but runs one that is not managed only after the person has reviewed and trusted it; see [Codex hooks](hooks.md#codex-hooks)), so those CLI runs are all it records.

## Where it lives

The repository is `telemetry/` inside the harness's persistent data folder, never in the versioned install folder, which a plugin update replaces, and never in your project:

- Claude Code: `${CLAUDE_PLUGIN_DATA}` (`~/.claude/plugins/data/<plugin>-<marketplace>`). The Bash of the main thread has no `CLAUDE_PLUGIN_DATA`, so an installed script derives the same folder from its own place in the plugin cache; a script outside the cache uses `~/.claude/plugins/data/holyagent`.
- Pi: `holyagent/telemetry` in the agent folder (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`).
- Codex: `holyagent/telemetry` in the Codex home (`CODEX_HOME`, else `~/.codex`).

`holyagent-cli telemetry` shows the folder, whether recording is on, this machine's id and name, how many machines the folder holds, whether the background sync is on, how many runs it holds, how many are not committed yet, the remote and the outcome of the last sync.

## Machines

Each machine makes a random id the first time it records: twelve hex digits from a random UUID, kept in `machine.json` in the telemetry folder (never committed). It names no person, host or path, and it is stable. Records go to `events/<machine id>/<UTC day>.jsonl` and carry the id in their `machine` field. Because two machines never write the same path, their histories merge without conflicts, whatever each did and on whichever day; the data stays separated by machine, in the repository and in the report. The one case where a path meets itself is a machine's own branch coming back through a squash or rebase merge, which the sync settles (see [Syncing](#syncing)).

A machine can have a readable name: `holyagent settings set telemetry.machineName "work laptop"` ([settings.md](settings.md)). Unset, the name is the id. The name is not in the records: the sync writes it to `events/<machine id>/meta.json`, so every machine that shares the remote can show it. The host name and the user name are never recorded, by default or otherwise.

Pi and Codex each keep their own telemetry folder, so Pi, Codex and Claude Code on one computer are separate machines to the report until a later release shares one id between them.

### Records from before machine folders

Versions before 0.4.5 wrote flat `events/<UTC day>.jsonl` files. They stay readable and the report attributes them to the machine `legacy`. The first sync of a version that has machine folders, before it has merged anything, moves the flat files that this machine wrote into its own folder, so they count for this machine from then on (and a day on which two machines each kept a flat file cannot conflict). A flat file that arrives from the remote later, pushed by a machine that was not upgraded, stays flat and stays `legacy`. Upgrade every machine before you share a remote.

## Cost

A run appends one line after its output is written: about 0.1 ms measured in process (the user config and `machine.json` are two small file reads, then the append; the first call ever also makes the folder and the machine id, a few milliseconds), with no git process and no read of the repository. The run's output and exit code do not depend on it; every failure to record is ignored.

## Syncing

`holyagent-cli telemetry sync` shares the records now, whether or not the background sync is on. With a remote set, it:

1. makes the repository on the first run and commits the new lines as `HolyAgent telemetry`, with a fixed identity (never yours);
2. checks the remote: every URL git would use for `origin` (as set, with `insteadOf` rewrites applied, and for a push, each of several) must pass the same rule as `telemetry remote`, so a remote set by other means is held to it;
3. fetches `origin/main` and merges it (unrelated histories too, for two machines that each made their own repository, or for a `main` that the host rebuilt by squash). Only the remote's `events/` tree reaches the folder: any other top-level file of the remote (a README the hosting site made, a `.gitattributes`, a program, a file named like the folder's own `off`, `machine.json` or `push.json` in any letter case) stays in git's objects and is never written next to the records, where a reader or a program could pick it up. Links are never made in the folder, and the reader never follows one. A conflict is settled in the sync when it can only be two copies of one run file: a run file is append-only, so the merge keeps every line of both sides once, in time order, and a machine's `meta.json` keeps this machine's own copy or, for another machine, the remote's. Any other conflict aborts the merge, the folder stays as it was and the sync fails with the reason;
4. pushes `main`. If the push is refused because another machine pushed in between, it fetches, merges and pushes again (three times at most);
5. if `main` refuses the push for any other reason (a protected branch, no permission), pushes the machine's own branch, `machines/<machine id>`, which is only ever added to, and opens a pull request from it to `main`. The pull request is made through the GitHub API with `gh api` when the remote is on github.com and `gh` is installed and signed in (`gh auth login`); a pull request already open from that branch is reused. Without `gh`, without a sign-in or for a remote that is not on github.com, the branch is still pushed and the status says what is left for you to do. Only github.com is used, never another GitHub host.

Fetches, pushes and each `gh` call have 60 seconds. The `file` transport is off for every one of them. git and gh are started by absolute path, found on the absolute entries of `PATH`, from a folder the remote cannot write to and against the telemetry folder with `git -C`; they get a short environment (the paths, proxy, certificate and sign-in variables they need, English messages, no prompts) and git runs with hooks, the file system monitor, redirects and links off. The outcome is kept in `push.json` and shown by `telemetry` as `lastSync`: `ok`, `failed` with the step and the reason, or `on machines/<id>` with the pull request and a note. `telemetry sync` exits 4 when the sync fails, and the next one tries again.

#### A branch the host squashes or rebases

When `main` is protected, the records go to `machines/<machine id>` and a pull request proposes them. If the host merges that pull request by squash or rebase, `main` gets the same files as new commits, and this machine's next sync meets its own run files twice: its commits and the host's copies, with no common history. That is the one conflict the sync settles by itself, as step 3 says: both copies hold the same records, plus the ones recorded since, so the result is the union, each record once. The branch keeps growing from the merge, so the next pull request carries only what is new. A merge commit on the host needs none of this.

### Background sync

The background sync is **opt-in**. With `telemetry.autosync` on (`holyagent settings set telemetry.autosync true`, or `claude.telemetry.autosync` for Claude Code alone), the `session-start` hook starts a separate, detached `telemetry sync` at most once an hour; with it off, which is the default, the hook starts nothing and only `telemetry sync` shares records. Starting it costs the hook about 10 ms once an hour. A failure never changes the exit code or output of the run that started it.

Versions before this one started the sync on their own once `telemetry remote` was set. After an upgrade, enable `telemetry.autosync` to keep that; `telemetry remote` prints the command while the setting is off.

## Opting out

The setting `telemetry.enable` in your user config (`holyagent settings set telemetry.enable false`, or `telemetry off`) stops recording. It is on by default. `claude.telemetry.enable`, `pi.telemetry.enable` and `codex.telemetry.enable` override it for one integration, and the override wins for that integration ([settings.md](settings.md)). Only your user file decides it: a project's `.holyagent/config.json` cannot switch recording on or off. The recorder reads that one small file and no schema (about the cost of one file read per run, a missing file meaning the default); a config that cannot be read leaves recording on, because a run never fails on telemetry; `telemetry` shows a warning when the file cannot be parsed. `telemetry.autosync` (default `false`) is the opt-in for the background sync, with the same override rule; `telemetry.machineName` names this machine ([Machines](#machines)). The recorder reads them the same way, from the same small file.

Set `HOLYAGENT_TELEMETRY=off` in the environment (case and surrounding spaces do not matter; any other value leaves telemetry on). A run with it records nothing and starts no background sync, `telemetry sync` does nothing, and `telemetry` shows `recording: off`. It overrides `telemetry on`, and nothing is made in the data folder. The repository's tests set it for every CLI or hook they spawn, so test runs never write to a real data folder; the telemetry tests set it to `on` themselves.

## Commands

| Command                                | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `holyagent-cli telemetry`              | Show status and folder, this machine's id and name, whether the background sync is on and the last sync outcome                                                                                                                                                                                                                                                                                                                                                                   |
| `holyagent-cli telemetry remote <url>` | Set the remote; nothing is sent before this. Accepted forms: `https://host/path` (no username, password, query or fragment), `ssh://[user@]host[:port]/path` and `user@host:path`. `file://`, `http://`, `git://`, local and relative paths, `ext::` transports and a host that starts with `-` are refused, and the push never uses the `file` transport. The push uses your own ssh key or credential helper. It also prints how to turn the background sync on while it is off |
| `holyagent-cli telemetry off` / `on`   | Stop or resume recording by writing `telemetry.enable` (the integration's own value when your file sets one); `on` also removes the `off` marker an older install wrote, which stays honoured; records already made stay                                                                                                                                                                                                                                                          |
| `holyagent-cli telemetry sync`         | Commit now and, when a remote is set, merge the remote's `main` and push (see [Syncing](#syncing)); exits 4 when the sync fails                                                                                                                                                                                                                                                                                                                                                   |
| `holyagent-cli telemetry report`       | Report the recorded runs of every machine (see [The report](#the-report)); `--machine <id\|name>` limits it to one                                                                                                                                                                                                                                                                                                                                                                |
| `holyagent-cli telemetry usage`        | Total the tokens the hosts record (see [Token usage](#token-usage))                                                                                                                                                                                                                                                                                                                                                                                                               |
| `holyagent-cli telemetry context`      | Measure what a session start injects (see [Context size](#context-size))                                                                                                                                                                                                                                                                                                                                                                                                          |

To share the records between your machines, set the same remote on each (a repository you control, one for all of them) and sync. To remove them, delete the folder.

## The report

`holyagent-cli telemetry report` reads the run files of every machine in the folder above and prints, over every record: the slowest commands and the slowest hooks by p95 with their p50 (nearest-rank percentiles), the failures by exit code with the commands that failed most, and a comparison between HolyAgent versions (each version's runs and p50 and p95, and the commands that appear in two or more versions with the change in p95), and a breakdown by machine (each machine's runs, p50, p95, failures and last run, with its name and id; `legacy` for the flat files of older versions). `--top N` lists N commands and N hooks instead of 10; `--machine <id|name>` limits the report to one machine, by its id or by its name (ignoring case; two machines that share a name are both kept; no match is an error that lists the machines); `--json` prints the same report as JSON. A machine's folder is read as that machine's whatever its records say, and only regular files are read, so a link a remote holds is never followed. A name that is not a plain label (letters, digits, space and `._-`, at most 40 characters) or that looks like a credential is shown as the id. A line of a run file that cannot be read (not JSON, a missing field, a time that is not a date, or longer than 4096 characters) is counted as skipped and never stops the report. A run file over 16 MiB, and machine folders or run files beyond 1,000 and 20,000, are left out with a warning (on stderr for the report, under `warnings` in the status), because a remote can carry anything. A command or version that is not a short plain name (letters, digits, space and `._:@-`, at most 100 characters), or that looks like a credential, is listed as `unknown`, and times are printed as ISO timestamps. The command only reads local files; it is also available as `holyagent telemetry report` and through the hook bundle.

## Token usage

`holyagent-cli telemetry usage` (and `holyagent telemetry usage`) totals the usage the hosts already write to their own session files, and calls no provider and no network:

- Claude Code: the transcripts below `projects` in `CLAUDE_CONFIG_DIR`, else `~/.claude`.
- Pi: the session files below `sessions` in `PI_CODING_AGENT_DIR` (a leading `~` is expanded, as `setup` and `doctor` do), else `~/.pi/agent`.

Codex is named as a source (`codex`, with no images or videos counted) but no reader of its session files exists yet, so a Codex session's tokens are not in the report.

The report gives the total and, for each provider and model, the uncached input, cache read, cache write and output tokens, the model responses ("turns") and the per-turn averages, the images and videos the inputs carried, and the cumulative total by turn (the text shows a sample of the points). A response or input that two files both hold, such as a subagent transcript that repeats its parent's, counts once, and a file that cannot be read is counted and skipped: a file that is not a regular file (a FIFO or a device, or a symlink to one), is over 128 MiB or is denied. A line of a session file that cannot be read (not JSON, or without the fields the host always writes) is skipped too. The text output names the unreadable files and skipped lines when there are any, and says so when no usage is found. The decoders accept fields beyond the ones they read, because the files belong to the host and gain fields between its versions. `--json` prints the full report, series included.

The output holds counts, timestamps and provider and model names only. No message text, path, command, tool input or other content of a session reaches it, and a model name is kept only when it has the shape of a model id (letters, digits and `._:-`, with at most one `namespace/` prefix, at most 64 characters, and nothing that looks like a key or a URL), else it is listed as `unknown`. Timestamps are printed as ISO timestamps. The command writes nothing.

## Context size

`holyagent-cli telemetry context` measures the text a session start injects, for each model family and harness, against the context budget: Claude Code's hook adds the root core, the takeover line, the cloud identity and the session reminder; Pi's extension adds a family's core and its reminder; HolyAgent registers no Codex hook, so its row is the root text of the profile's `AGENTS.md` (Pi and Claude Code carry theirs as the root prompt and the agent file, which this command leaves out), with no status on top, counted in bytes against Codex's own `project_doc_max_bytes` (32 KiB), above which Codex warns at load and cuts nothing from the profile's file. Each part's size is in characters (bytes on the Codex row), with the static total, what the budget leaves for the status (the static parts keep 1,000 characters free) and whether the total is within it. Pi's core carries the path of the installed package, so the command uses the package folder it runs from when that is a Pi install, and the unfilled placeholder otherwise. Claude Code's root core and takeover line carry `${CLAUDE_PLUGIN_ROOT}`, which the hook fills with the plugin folder: the command fills it from `CLAUDE_PLUGIN_ROOT`, or from the folder of the plugin it runs from, and otherwise measures the placeholder and says the Claude row is unfilled. `--json` prints the same measurements as JSON. The command reads only the instruction text shipped with HolyAgent.
