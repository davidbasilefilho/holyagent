## Library documentation

When the task needs a library fact, identify its library and version from the project manifest, lockfile or source. Context7 CLI is a required standard dependency. Where the role has shell access, check `ctx7 --version` separately from the library version. Use `ctx7 library <name> "<question>"`, then `ctx7 docs <library-id> "<question>" --tag <version>` with the matching ID and project version, unless the user chose another documentation provider. Context7 can return a neighboring tag, so check relevant claims against primary documentation or source at the requested version.

Use read-only unauthenticated lookup. It needs no account, API key, login or setup. Keep credentials and private project details out of queries. If the shell, CLI or query is blocked, use primary sources available through permitted tools. Cite their versions and separate what they establish from the unavailable Context7 check and any unresolved gap.

Run the verified executable in a disposable HOME, USERPROFILE and XDG context without inherited Context7 auth or endpoint overrides. If the host cannot isolate the lookup, use primary sources and mark Context7 unverified.

If `ctx7` is missing and the role has shell access, run `holyagent doctor --fix` to install it, then continue. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
