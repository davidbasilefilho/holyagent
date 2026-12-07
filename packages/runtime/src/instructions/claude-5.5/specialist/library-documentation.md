## Library documentation

When a library fact matters to the task, identify the library and version from the project manifest, lockfile or source. Context7 CLI is a required standard dependency. A role with authorized shell access checks `ctx7 --version` separately from the library version, then uses `ctx7 library <name> "<question>"` and `ctx7 docs <library-id> "<question>" --tag <version>` for the matching ID and project version. Honor an explicitly selected documentation provider. A nearby indexed tag does not establish the requested version.

Cross-check the relevant claim against primary documentation, source or release notes. If the shell, CLI or query is blocked, use primary sources already available through permitted tools. Report the missing Context7 check separately from what those sources establish. Use read-only unauthenticated queries only and keep credentials and private project details out of them. Do not sign in, request an account or API key, or run Context7 setup. Cite sources and versions and name unresolved gaps.

Run Context7 through a trusted host shell with disposable HOME, USERPROFILE and XDG paths and no inherited Context7 auth or endpoint overrides. If the host cannot isolate the command, use permitted primary sources and say that Context7 was not verified.

If `ctx7` is missing and the role has shell access, run `holyagent doctor --fix` (in full: `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" doctor --fix`) to install it, then continue. If it is installed but not on PATH, use the trusted absolute launcher reported by `holyagent doctor` or the install receipt before switching to the disposable home. Do not search the checkout for a replacement.
