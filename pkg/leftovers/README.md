# leftovers

What agent sessions leave on the disk, and the daily run that removes the part nobody needs. When anything is in doubt,
it stays.

```blood
leftovers.note_work_tree(folder, path, since)?            // after an agent's `git worktree add`
if leftovers.is_due(folder) { /* start the run apart */ }
leftovers.clean_daily(folder, scratch, transcripts)?      // the run
```

The start of a Claude Code session starts the run in the background, at the lowest priority, when the last one began a
day ago or more. A lock that the system frees with its process keeps two runs apart. `holyagent settings set
leftovers.enable false` turns all of it off.

## What is removed

| What                                                | When                                                                                                                                                                                                               |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A work tree that an agent's command made            | It is clean, its branch has no stash, a remote has every commit that was ever checked out in it or GitHub merged its pull request at the same commit, no process works in it, and nothing in it changed for 3 days |
| In the scratch folder of an old Claude Code session | The transcript and the folder did not change for 3 days, Claude Code does not list the session as open, and no process has its id or works in the folder                                                           |

Of a scratch folder only these go: a clone with nothing of its own, `node_modules`, `__pycache__`, a Python environment
(`pyvenv.cfg`, with nothing beside what Python puts there) and a folder with a `CACHEDIR.TAG`. A session can go on after
days, so everything else stays for as long as the host keeps it, large files too: nothing tells a result from what a
build left.

## What always stays

- A work tree that was not written down as an agent command made it, and every branch.
- A repository with a change, an untracked file, an ignored file that no build makes (such as `.env`, or anything in
  `out/`), a stash, a tag with a message, another work tree, or a commit that no remote has now, one that was amended or
  rebased away included. Once the pull request is merged, the log of the branch is enough for those. The remotes are asked each time, so one that does not answer keeps it. When a remote is ahead,
  the new commits of its main branch are fetched to compare, and no branch or remote branch moves.
- Whatever a symbolic link leads to.
- Everything, when the system does not say what its processes do.

## How something is removed

It first gets the name `<name>.holyagent-leaving`, so nobody can reach it by its own. Then its contents and the
processes are looked at again: when anything changed, it gets its name back. Git moves and removes the work trees,
without force. A run that was stopped leaves that name, and the next run gives the thing its own again. In a scratch
folder, what passed that second look is named `<name>.holyagent-removing`, and the next run removes the rest of it.

`<folder>` is `~/.holyagent/leftovers`: `log.jsonl` lists what was removed, `work-trees/` the work trees agents made, and
`last-run` has the time of the last run. Linux tells about processes in `/proc`, macOS through `lsof` and `ps`.

## What the hosts do themselves

- **Claude Code** removes a session's scratch folder with its transcript, after `cleanupPeriodDays`, and the work trees
  it made for subagents. This package takes what can be made again out of the scratch folder earlier.
- **Codex** gives a session no scratch folder, and its app keeps its latest 15 work trees.
- **Antigravity** keeps one for each conversation, which stays small, so it is left alone.
- **Pi** has none.
