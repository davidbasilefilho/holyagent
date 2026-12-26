# Work outside the project

Some work changes files outside the repository, such as a tool's configuration folder. So that two agents do not write to the same place, an Assignment (one bounded piece of work) says up front which places it will change.

It does that with `operationalResources`:

```json
[{ "kind": "local-path", "target": "/absolute/path" }]
```

The path is absolute, in the system's own form on Windows. For files inside the project, the Assignment uses `ownershipPaths` instead: relative paths, without `..`. The single path `.` means the whole work tree and overlaps everything in it.

An Assignment that writes needs at least one of the two, and can have both.

## Which places are accepted

HolyAgent follows links to the real location and checks both the path you gave and where it leads. It does this when the Assignment is created and again when it starts, because paths can change.

| The target                                                  | Result                                  |
| ----------------------------------------------------------- | --------------------------------------- |
| Is a registered worktree, or is inside one                  | Accepted, as the place the work happens |
| Contains a worktree, or enters or leaves one through a link | Refused                                 |
| Is inside a `.holyagent` folder or the git directory        | Refused                                 |
| Is a broken link, or cannot be resolved                     | Refused                                 |

A path that does not exist yet is checked through its closest existing parent. The git directory is the main checkout's `.git`. The state worktree under `.git/holyagent` is part of it, so it is refused even though Git lists it as a worktree.

Upper and lower case count as the same everywhere, to be on the safe side.

## When two writers collide

A writer with an outside target cannot start while a Running one:

- has a target that overlaps, or
- owns project files that the target falls inside, or
- comes from another work tree whose location was not recorded.

Writers in different worktrees with unrelated targets run together, up to the machine's limit on writers. Assignments that write only inside the project follow the usual overlap rules.

## What this does not protect

This is a reservation between Assignments that share the same task records. It is not a lock on the disk. It does not:

- know about other programs, or Assignments recorded elsewhere;
- notice that two mounts or machines point at the same data;
- stop a path from changing after the work starts;
- enforce file permissions, or prove that you approved the work.

If it is unclear whether a Running worker is still alive, it stays Running until that is [confirmed](usage.md#long-or-interrupted-work).
