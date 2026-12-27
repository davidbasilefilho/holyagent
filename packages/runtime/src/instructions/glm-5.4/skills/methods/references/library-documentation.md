# Library documentation

Use this lookup when a fact about a library, tool or service that its makers may have changed, such as an API, flag, default, version or limit, matters to the task.

1. Identify the library and the version the project pins in its manifest, lockfile or source.
2. Unless the user selected another documentation provider, and when the role has shell access, use the Context7 CLI: `ctx7 library` to resolve the library, then `ctx7 docs` for the matching ID and version (its help has the flags).
3. Confirm returned material against primary documentation, source or release notes at the required version. A nearby tag does not verify that version.
4. If the shell, CLI or query is blocked, work from primary sources that the role can read. Cite their versions, report the missing Context7 check, and say what remains unknown.

Query read-only and unauthenticated from a trusted shell with disposable HOME, USERPROFILE and XDG paths and no inherited Context7 auth or endpoint overrides, with no credentials or private project details in the query, no sign-in and no setup. If the host cannot isolate the lookup, use primary sources and say that Context7 was not verified.

If `ctx7` is missing and the role has shell access and can edit files, run `holyagent doctor --fix` to install it, then continue; a role that cannot edit files reports it missing, since an install writes to the machine, and uses primary sources. If it is installed but not on PATH, use the trusted absolute launcher that `holyagent doctor` or the install receipt reports before switching to the disposable home. Do not search the checkout for a replacement.
