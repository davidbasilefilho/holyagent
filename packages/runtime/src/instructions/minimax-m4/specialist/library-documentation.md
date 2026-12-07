## Library documentation

Use this lookup when a library fact matters to the task.

1. Identify the library and version in the project manifest, lockfile or source.
2. Context7 CLI is a required standard dependency. When the role has shell access, verify the CLI with `ctx7 --version` and record it separately from the library version.
3. Unless the user selected another documentation provider, resolve the library with `ctx7 library <name> "<question>"`. Use the matching ID and version with `ctx7 docs <library-id> "<question>" --tag <version>`.
4. Confirm returned material against primary documentation, source or release notes at the required version. A nearby tag does not verify that version.
5. If the shell, CLI or query is blocked, work from primary sources that the role can read. Cite their versions, report the unavailable Context7 check, and say what remains unknown.

Only use unauthenticated read-only lookup. It requires no account, API key, login or setup. Keep credentials and private project details out of queries.

For both commands, use a trusted shell with disposable HOME, USERPROFILE and XDG paths. Inherit no Context7 auth or endpoint overrides. If the host cannot isolate the lookup, use primary sources and say that Context7 was not verified.

If `ctx7` is missing and the role has shell access, run `holyagent doctor --fix` to install it, then continue. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
