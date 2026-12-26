# Fast search with fff

On Pi, HolyAgent replaces the `find` and `grep` tools with [fff](https://github.com/dmtrKovalenko/fff), a file finder that keeps an index of your project. Searches do not start a new `fd` or `rg` process each time, files you use often rank higher, and `find` forgives typos. The root and the specialists both use it.

It is on by default and comes from the Pi package `@ff-labs/pi-fff` (MIT). Claude Code is not affected: its agents use the platform's own search ([decisions.md](../reference/decisions.md)).

## Turn it on or off

```sh
holyagent setup --fff true
holyagent setup --fff false
```

This writes `pi.features.fff` to your config and installs or removes the package in the same run. With it off, Pi's own `find` and `grep` come back. It works with or without a display and needs nothing else on your system ([configuration.md](configuration.md#capabilities)).

`holyagent doctor` shows the package on its `pi capability fff` line. A `~ tool settings` line names any key that setup manages and that is missing from `pi-fff.json`. If you chose a home scanning setting yourself, it does not count as missing.

## Where it searches

**Open Pi in the project you want to search.** Projects and worktrees below your home folder are indexed as usual. The home folder itself is not: a session started there keeps Pi's built-in `find` and `grep`, and HolyAgent does not pick another folder for you.

To index the home folder as well, use any of these:

- `enableHomeDirScanning: true` in `pi-fff.json`
- the flag `--fff-enable-home-scan`
- `FFF_ENABLE_HOME_SCAN=1`

To switch it off for one run, leave the flag out and set `FFF_ENABLE_HOME_SCAN=0`. Writing `--fff-enable-home-scan=false` does not work: Pi 1.5.0 reads the flag as on. The separate `warnOnHomeDirScan` setting only controls the warning you see when home is indexed, and setup leaves it alone.

**Links to other folders are followed.** This helps with worktrees and stow layouts, and it differs from `rg` and `fd`. A link inside your repository to a folder outside it, such as `docs -> ~/.ssh`, becomes searchable. To keep the index inside the real folder tree, set `followSymlinks: false` in `pi-fff.json`, and setup will keep it. For one run, use `--fff-follow-symlinks` or `FFF_FOLLOW_SYMLINKS`.

If you upgraded from 0.3.1, check that setting. That version wrote `followSymlinks: false` itself, and the next setup removes the value it had written. Set it again after that run if you want links left alone.

## The settings file

fff reads one file, `pi-fff.json`, in `~/.pi/agent` or in `PI_CODING_AGENT_DIR`. It reads no copy from a project, so project and local setup skip it.

A user-level setup adds `mode: "override"` and `enableHomeDirScanning: false` when they are missing, and keeps any value you already have. Turning fff off, or running `holyagent setup --undo`, removes only what setup wrote and you have not changed.

A command-line flag wins over an environment variable, and both win over the file. For the mode those are `--fff-mode` and `PI_FFF_MODE`.

## The tools an agent sees

In `override` mode the tools are named `grep`, `find` and `multi_grep`. HolyAgent uses this mode so that each agent has one set of search tools, under the names Pi already uses.

fff's own default, `tools-and-ui`, adds `fffind`, `ffgrep` and `fff-multi-grep` next to Pi's tools instead. HolyAgent's instructions call the last one `fff_multi_grep`, an alias the extension registers ([native-tools.md](../guide/native-tools.md)).

Agents call these through codemode, Pi's script tool. When fff is off or not available on the machine, specialists fall back to Pi's `find` and `grep` through codemode. The root uses `rg` and `fd` in the shell, or the system's `grep` and `find` when those are missing. An fff tool that should be there but is missing or failing is reported as a setup problem.

## Where it runs

fff needs a native library, which exists for these systems:

| System  | Processors                       |
| ------- | -------------------------------- |
| macOS   | arm64, x64                       |
| Linux   | arm64, x64 (each glibc and musl) |
| Windows | arm64, x64                       |
| Android | arm64                            |

Anywhere else the capability is not offered. Setup installs and writes nothing for it, and Pi keeps its own `find` and `grep`. Doctor says so in a line that is not a failure: `~ pi capability fff: not offered ... (its native library does not cover <host>, only ...)`.

If your system is supported but the library failed to install, neither setup nor doctor notices. You see an error when the session starts, and the tools then return errors.

## What else to know

These come from the [pi-fff 0.11.0 source](https://github.com/dmtrKovalenko/fff/tree/95fd777c2529fc7b4d7572dabff64cc07268f2c5/packages/pi-fff) and its dependency `@ff-labs/fff-node@0.11.0`:

- A session started from `$HOME` or `/` without indexing keeps the names `ffgrep` and `fffind`, so Pi's built-in tools stay reachable. Left alone, fff would index `$HOME` and show a warning; HolyAgent's setup turns that off.
- It keeps two LMDB databases, for how often you use files and for past queries, in `~/.pi/agent/fff/`. If you have an fff.nvim database, it uses that one.

Two things are not confirmed: whether each specialist starts an index of its own, and whether tools registered late in a session's start are visible before a reload.
