## Library documentation

When the task turns on a library fact that may have changed (an API, flag, default or version), check it against the documentation for the version the project pins, found in its manifest, lockfile or source. With a shell, run `ctx7 library <name> "<question>"`, then `ctx7 docs <library-id> "<question>" --tag <version>` for the matching ID and version, unless the user selected another documentation provider. Without a shell, or when the lookup is blocked, read primary documentation, source or release notes. A nearby indexed tag does not establish the requested version. Cite the source and version, and report the missing Context7 check and anything still unverified.

Use read-only unauthenticated queries only and keep credentials and private project details out of them. Do not sign in, request an account or API key, or run Context7 setup.

Run Context7 through a trusted host shell with disposable HOME, USERPROFILE and XDG paths and no inherited Context7 auth or endpoint overrides. If the host cannot isolate the command, use permitted primary sources and say that Context7 was not verified.

If `ctx7` is missing and the role has shell access, run `holyagent doctor --fix` (in full: `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" doctor --fix`) to install it, then continue. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
