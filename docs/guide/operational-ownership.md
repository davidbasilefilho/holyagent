# Work outside the project

Most Assignments edit files inside the current repository using `ownershipPaths`. When an Assignment needs to edit files outside the repository—such as a user config directory—declare those targets in `operationalResources` so parallel writers do not edit the same files at the same time:

```json
[{ "kind": "local-path", "target": "/absolute/path" }]
```

Every writing Assignment must declare at least one `ownershipPaths` entry (repository-relative paths, or `.` for the whole work tree) or at least one `operationalResources` entry (an absolute path, in native format on Windows).

## Accepted and refused targets

HolyAgent resolves symlinks (falling back to the nearest existing parent directory if the target does not exist yet) both when an Assignment is created and when it starts, comparing paths case-insensitively:

- **Accepted:** paths inside a registered Git worktree or completely outside the repository.
- **Refused:** paths that contain a worktree, cross a worktree boundary through a symlink, point inside `.holyagent/` or the clone's `.git/` (including `.git/holyagent`), or follow broken or unresolvable symlinks.

## Coordination rules and limits

A writer with an external target cannot start while another Running writer overlaps that target, owns repository paths that contain it, or runs in another worktree whose path was not recorded.

This check coordinates Assignments that share the same `.holyagent/` state records—it is not an OS filesystem lock. It does not coordinate with external programs, cross-mount aliases, paths renamed after launch, OS permissions, or your own authorization. Keep any uncertain Running worker open until you confirm it has stopped ([How a session works](usage.md#how-a-session-works)).
