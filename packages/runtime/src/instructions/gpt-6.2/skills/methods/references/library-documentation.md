# Library documentation

When the task turns on a library fact that may have changed (an API, flag, default or version), check it against the documentation for the version the project pins, found in its manifest, lockfile or source. Where the role has shell access, use `ctx7 library <name> "<question>"`, then `ctx7 docs <library-id> "<question>" --tag <version>` with the matching ID and version, unless the user chose another documentation provider. Without a shell, or if the lookup is blocked, use primary documentation, source or release notes available through permitted tools. Context7 can return a neighboring tag, so check relevant claims against the project's pinned version. Cite the source and version, and separate what they establish from the missing Context7 check and any unresolved gap.

Use read-only unauthenticated lookup. It needs no account, API key, login or setup. Keep credentials and private project details out of queries.

Run the verified executable in a disposable HOME, USERPROFILE and XDG context without inherited Context7 auth or endpoint overrides. If the host cannot isolate the lookup, use primary sources and mark Context7 unverified.

If `ctx7` is missing and the role has shell access and can edit files, run `holyagent doctor --fix` to install it, then continue. A role that cannot edit files reports the missing `ctx7` instead of installing it, since an install writes to the machine, and uses primary documentation, source or release notes. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
