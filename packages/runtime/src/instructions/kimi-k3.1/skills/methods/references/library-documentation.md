# Library documentation

Use this lookup when a library fact that may have changed (an API, flag, default or version) matters to the task.

1. Identify the library and the version the project pins in its manifest, lockfile or source.
2. Unless the user selected another documentation provider, and when the role has shell access, resolve the library with `ctx7 library <name> "<question>"`. Use the matching ID and version with `ctx7 docs <library-id> "<question>" --tag <version>`.
3. Confirm returned material against primary documentation, source or release notes at the required version. A nearby tag does not verify that version.
4. If the shell, CLI or query is blocked, work from primary sources that the role can read. Cite their versions, report the missing Context7 check, and say what remains unknown.

Only use unauthenticated read-only lookup. It requires no account, API key, login or setup. Keep credentials and private project details out of queries.

For both commands, use a trusted shell with disposable HOME, USERPROFILE and XDG paths. Inherit no Context7 auth or endpoint overrides. If the host cannot isolate the lookup, use primary sources and say that Context7 was not verified.

If `ctx7` is missing and the role has shell access and can edit files, run `holyagent doctor --fix` to install it, then continue. A role that cannot edit files reports the missing `ctx7` instead of installing it, since an install writes to the machine, and uses primary documentation, source or release notes. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
