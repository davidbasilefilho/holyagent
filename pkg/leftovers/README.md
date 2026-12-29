# leftovers

What agent sessions leave on the disk, and the daily run that removes the part that is finished or that a tool makes
again. When anything is in doubt, it stays.

```blood
leftovers.note_work_tree(folder, path, maker, since)?     // after an agent's `git worktree add`
if leftovers.is_due(folder) { /* start the run apart */ }
leftovers.clean_daily(folder, scratch, transcripts)?      // the run
```

The start of a Claude Code session starts the run in the background, at the lowest priority, when the last one began a
day ago or more, or was stopped; then it only ends what that one began. The first run ever, and one after more than 30 days or a clock that went back, only starts the count.
`holyagent settings set leftovers.enable false` turns all of it off.

## What is removed

1. **A work tree that an agent's command made**, once GitHub merged a pull request of its branch at exactly its commit,
   unless that branch was merged before or pull requests were made to it, as to `dev`, or the session that made it is
   still open. It has to be clean, with no stash of its branch and no commit that the branch or its log lacks. Its
   branch stays.
2. **Folders that a tool makes again:** `node_modules`, `__pycache__`, and an environment named `.venv` or `venv` with
   its `pyvenv.cfg`. A `CACHEDIR.TAG` makes no difference: environments of any name and the `target` of Cargo have one,
   and people keep scripts and results there. They go from the scratch folder of an ended Claude Code session, and from
   a merged work tree that has more than that in it, where git has to ignore them.

Both only when nothing in the work tree or the session's folder changed for 3 days and no process works there. A session
has ended when its transcript is as old and Claude Code does not list it as open.

## What stays

- A work tree whose branch is only pushed, or that has any other file git ignores: `.env`, or an ignored `dist`,
  `build`, `target`, `coverage` or `out`, where people keep results too.
- A work tree in the folder of T3 Code, `~/.t3`, which T3 Code removes by its own settings.
- A work tree that is locked, has submodules, or whose repository or person uses a content filter other than Git LFS,
  since a filter can hide a change from git.
- Everything else in a scratch folder: files of any size, clones and all that is in them, and work trees. Git never runs
  there, as an unpacked repository could make it start any program.
- A folder with a repository, a mounted folder or another file system in it, and whatever a symbolic link leads to.
- What was written down on another machine or in another container.
- Everything, when the system does not say what its processes do or which sessions are open.

## How something is removed

It first gets the name `<name>.holyagent-removing`, so nobody can reach it by its own. Then its contents and the
processes are looked at again: when anything changed, it gets its name back. After that its removal is certain. A run
that is stopped leaves it under that name until the next session starts, and one that cannot remove a file until the
next day.

`<folder>` is `~/.holyagent/leftovers`: `log.jsonl` lists what was removed, `last-run` has the time of the last run, and
a folder for each machine or container has `work-trees/` and `removing/`.

## Limits

- Programs of another account, and those in a container that the machine does not show, are not seen.
- A clock that jumps ahead by 3 to 30 days makes something new look old. The other checks still hold.
- What somebody changed by hand inside a folder of the second kind goes with it.
- A work tree that a background command made, or at a path with a shell variable, is not written down.
- Turned off right after a run was stopped, nothing gives a work tree its name back: rename it, without
  `.holyagent-removing`.
- GitHub is asked through `gh`. Where it is missing or not signed in, no work tree is touched.
