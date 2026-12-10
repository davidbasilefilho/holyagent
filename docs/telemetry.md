# Telemetry

HolyAgent records how its hooks and CLI behave in a git repository on your machine. Nothing leaves the machine until you give the repository a remote.

## What is recorded

One line of JSON per hook run or CLI run, appended to `events/<UTC day>.jsonl`:

| Field     | Content                                                                                                 |
| --------- | ------------------------------------------------------------------------------------------------------- |
| `at`      | The UTC time the run ended                                                                              |
| `command` | The command or hook name, such as `hook session-start` or `intent show`; `help`, `version` or `unknown` |
| `ms`      | How long the process ran, startup included                                                              |
| `exit`    | The exit code                                                                                           |
| `version` | The HolyAgent version                                                                                   |
| `harness` | `claude` or `pi`                                                                                        |
| `os`      | The platform, such as `linux`, `darwin` or `win32`                                                      |

No argument, path, environment value, payload or output is recorded. The name is the command path only, so a mistyped word becomes `unknown`.

Recording covers `holyagent` hook and CLI runs, from every entry of the plugin: `scripts/holyagent.js`, `scripts/holyagent-cli.js`, `scripts/hook.js`, `scripts/root-rules.js` (which `scripts/cloud-gate.js` starts in a cloud session; outside one the gate exits before loading anything and records nothing) and `scripts/workflow-hook.js`. The small entries import only the record module, never the repository module that runs git, so `root-rules.js` and the gate neither load the sync nor start git; `hook.js` carries the `telemetry` commands, because the background sync the session-start hook starts runs `hook.js telemetry sync`, and loads the repository module only when one of them runs. It does not cover the public `holyagent` installer or Pi's in-process extension hooks.

## Where it lives

The repository is `telemetry/` inside the harness's persistent data folder, never in the versioned install folder, which a plugin update replaces, and never in your project:

- Claude Code: `${CLAUDE_PLUGIN_DATA}` (`~/.claude/plugins/data/<plugin>-<marketplace>`). The Bash of the main thread has no `CLAUDE_PLUGIN_DATA`, so an installed script derives the same folder from its own place in the plugin cache; a script outside the cache uses `~/.claude/plugins/data/holyagent`.
- Pi: `holyagent/telemetry` in the agent folder (`PI_CODING_AGENT_DIR`, else `~/.pi/agent`).

`holyagent-cli telemetry` shows the folder, whether recording is on, how many runs it holds, how many are not committed yet, the remote and the outcome of the last push.

## Cost

A run appends one line after its output is written: a few tens of microseconds (0.02 ms measured in process, 0.35 ms for the first call that makes the folder), with no git process and no read of the repository. The run's output and exit code do not depend on it; every failure to record is ignored.

## Committing and pushing

Committing and pushing happen in a separate, detached process that the `session-start` hook starts at most once an hour (`holyagent-cli telemetry sync` does the same on request). It makes the repository on the first run, commits the new lines as `HolyAgent telemetry`, and pushes `main` to `origin` only when you set a remote. Starting it costs the hook about 10 ms once an hour. A push has 60 seconds; a failure is kept in the folder, shown by `telemetry`, and retried by the next sync, and it never changes the exit code or output of the run that started it.

## Opting out

The setting `telemetry.enable` in your user config (`holyagent settings set telemetry.enable false`, or `telemetry off`) stops recording. It is on by default. `claude.telemetry.enable`, `pi.telemetry.enable` and `codex.telemetry.enable` override it for one integration, and the override wins for that integration ([settings.md](settings.md)). Only your user file decides it: a project's `.holyagent/config.json` cannot switch recording on or off. The recorder reads that one small file and no schema (about the cost of one file read per run, a missing file meaning the default); a config that cannot be read leaves recording on, because a run never fails on telemetry. `telemetry.autosync` (default `false`) is the opt-in for automatic background sync; it is stored and shown by `settings` and nothing reads it yet.

Set `HOLYAGENT_TELEMETRY=off` in the environment (case and surrounding spaces do not matter; any other value leaves telemetry on). A run with it records nothing and starts no background sync, `telemetry sync` does nothing, and `telemetry` shows `recording: off`. It overrides `telemetry on`, and nothing is made in the data folder. The repository's tests set it for every CLI or hook they spawn, so test runs never write to a real data folder; the telemetry tests set it to `on` themselves.

## Commands

| Command                                | Effect                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `holyagent-cli telemetry`              | Show status and folder                                                                                                                                                                                                                                                                                                                                                                                         |
| `holyagent-cli telemetry remote <url>` | Set the remote; nothing is sent before this. Accepted forms: `https://host/path` (no username, password, query or fragment), `ssh://[user@]host[:port]/path` and `user@host:path`. `file://`, `http://`, `git://`, local and relative paths, `ext::` transports and a host that starts with `-` are refused, and the push never uses the `file` transport. The push uses your own ssh key or credential helper |
| `holyagent-cli telemetry off` / `on`   | Stop or resume recording by writing `telemetry.enable` (the integration's own value when your file sets one); `on` also removes the `off` marker an older install wrote, which stays honoured; records already made stay                                                                                                                                                                                       |
| `holyagent-cli telemetry sync`         | Commit now and push when a remote is set; exits 4 when the push fails                                                                                                                                                                                                                                                                                                                                          |
| `holyagent-cli telemetry report`       | Report the recorded runs (see [The report](#the-report))                                                                                                                                                                                                                                                                                                                                                       |
| `holyagent-cli telemetry usage`        | Total the tokens the hosts record (see [Token usage](#token-usage))                                                                                                                                                                                                                                                                                                                                            |
| `holyagent-cli telemetry context`      | Measure what a session start injects (see [Context size](#context-size))                                                                                                                                                                                                                                                                                                                                       |

To share the records, set the remote to a repository you control. To remove them, delete the folder.

## The report

`holyagent-cli telemetry report` reads the run files in the folder above and prints, over every record: the slowest commands and the slowest hooks by p95 with their p50 (nearest-rank percentiles), the failures by exit code with the commands that failed most, and a comparison between HolyAgent versions (each version's runs and p50 and p95, and the commands that appear in two or more versions with the change in p95). `--top N` lists N commands and N hooks instead of 10; `--json` prints the same report as JSON. A line of a run file that cannot be read (not JSON, a missing field, or a time that is not a date) is counted as skipped and never stops the report. A command or version that is not a short plain name (letters, digits, space and `._:@-`, at most 100 characters), or that looks like a credential, is listed as `unknown`, and times are printed as ISO timestamps. The command only reads local files; it is also available as `holyagent telemetry report` and through the hook bundle.

## Token usage

`holyagent-cli telemetry usage` (and `holyagent telemetry usage`) totals the usage the hosts already write to their own session files, and calls no provider and no network:

- Claude Code: the transcripts below `projects` in `CLAUDE_CONFIG_DIR`, else `~/.claude`.
- Pi: the session files below `sessions` in `PI_CODING_AGENT_DIR` (a leading `~` is expanded, as `setup` and `doctor` do), else `~/.pi/agent`.

The report gives the total and, for each provider and model, the uncached input, cache read, cache write and output tokens, the model responses ("turns") and the per-turn averages, the images and videos the inputs carried, and the cumulative total by turn (the text shows a sample of the points). A response or input that two files both hold, such as a subagent transcript that repeats its parent's, counts once, and a file that cannot be read is counted and skipped: a file that is not a regular file (a FIFO or a device, or a symlink to one), is over 128 MiB or is denied. A line of a session file that cannot be read (not JSON, or without the fields the host always writes) is skipped too. The text output names the unreadable files and skipped lines when there are any, and says so when no usage is found. The decoders accept fields beyond the ones they read, because the files belong to the host and gain fields between its versions. `--json` prints the full report, series included.

The output holds counts, timestamps and provider and model names only. No message text, path, command, tool input or other content of a session reaches it, and a model name is kept only when it has the shape of a model id (letters, digits and `._:-`, with at most one `namespace/` prefix, at most 64 characters, and nothing that looks like a key or a URL), else it is listed as `unknown`. Timestamps are printed as ISO timestamps. The command writes nothing.

## Context size

`holyagent-cli telemetry context` measures the text a session start injects, for each model family and harness, against the context budget: Claude Code's hook adds the root core, the takeover line, the cloud identity and the session reminder; Pi's extension adds a family's core and its reminder. Each part's size is in characters, with the static total, what the budget leaves for the status (the static parts keep 1,000 characters free) and whether the total is within it. Pi's core carries the path of the installed package, so the command uses the package folder it runs from when that is a Pi install, and the unfilled placeholder otherwise. Claude Code's root core and takeover line carry `${CLAUDE_PLUGIN_ROOT}`, which the hook fills with the plugin folder: the command fills it from `CLAUDE_PLUGIN_ROOT`, or from the folder of the plugin it runs from, and otherwise measures the placeholder and says the Claude row is unfilled. `--json` prints the same measurements as JSON. The command reads only the instruction text shipped with HolyAgent.
