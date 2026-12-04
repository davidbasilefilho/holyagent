## Library documentation

When a library fact matters, find the library and version in the project's manifest, lockfile or source. Context7 CLI is a required standard dependency. With shell access, verify its own version with `ctx7 --version`. For a focused lookup run `ctx7 library <name> "<question>"`, then `ctx7 docs <library-id> "<question>" --tag <version>` for the matching library and project version. Honor a user-selected documentation provider. Do not treat a nearby tag as proof of the exact version.

Check decisive claims against the project's code or the library's primary docs or releases. If shell access, Context7 or its query is blocked, use primary sources available to the role and name the unverified Context7 check. Use unauthenticated read-only lookup, with no account, API key, login or setup. Keep credentials and private project details out of queries. Cite the sources and versions that support the answer and report any remaining gap.

For the Context7 commands, use a disposable HOME, USERPROFILE and XDG configuration with no inherited Context7 auth or endpoint override. If isolated lookup is unavailable, use the approved primary source and mark Context7 unverified.

If `ctx7` is missing and the role has shell access, run `holyagent doctor --fix` to install it, then continue. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
