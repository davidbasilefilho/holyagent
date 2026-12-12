# Library documentation

When the task turns on a library fact that may have changed (an API, flag, default or version), check it against the documentation for the version the project pins, found in its manifest, lockfile or source. With shell access, run `ctx7 library <name> "<question>"`, then `ctx7 docs <library-id> "<question>" --tag <version>` for the matching library and version, unless the user selected another documentation provider. Without a shell, or if the lookup is blocked, use primary docs, source or releases available to the role. Do not treat a nearby tag as proof of the exact version. Cite the source and version, and report the missing Context7 check and any remaining gap.

Use unauthenticated read-only lookup, with no account, API key, login or setup. Keep credentials and private project details out of queries.

For the Context7 commands, use a disposable HOME, USERPROFILE and XDG configuration with no inherited Context7 auth or endpoint override. If isolated lookup is unavailable, use the approved primary source and mark Context7 unverified.

If `ctx7` is missing and the role has shell access and can edit files, run `holyagent doctor --fix` to install it, then continue. A role that cannot edit files reports the missing `ctx7` instead of installing it, since an install writes to the machine, and uses primary documentation, source or release notes. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
