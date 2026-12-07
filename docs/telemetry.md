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

Set `HOLYAGENT_TELEMETRY=off` in the environment (case and surrounding spaces do not matter; any other value leaves telemetry on). A run with it records nothing and starts no background sync, `telemetry sync` does nothing, and `telemetry` shows `recording: off`. It overrides `telemetry on`, and nothing is made in the data folder. The repository's tests set it for every CLI or hook they spawn, so test runs never write to a real data folder; the telemetry tests set it to `on` themselves.

## Commands

| Command                                | Effect                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `holyagent-cli telemetry`              | Show status and folder                                                                                                                                                                                                                                                                                                                                                                                         |
| `holyagent-cli telemetry remote <url>` | Set the remote; nothing is sent before this. Accepted forms: `https://host/path` (no username, password, query or fragment), `ssh://[user@]host[:port]/path` and `user@host:path`. `file://`, `http://`, `git://`, local and relative paths, `ext::` transports and a host that starts with `-` are refused, and the push never uses the `file` transport. The push uses your own ssh key or credential helper |
| `holyagent-cli telemetry off` / `on`   | Stop or resume recording; records already made stay                                                                                                                                                                                                                                                                                                                                                            |
| `holyagent-cli telemetry sync`         | Commit now and push when a remote is set; exits 4 when the push fails                                                                                                                                                                                                                                                                                                                                          |

To share the records, set the remote to a repository you control. To remove them, delete the folder.
