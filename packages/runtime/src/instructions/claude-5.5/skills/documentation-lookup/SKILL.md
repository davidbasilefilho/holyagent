---
name: documentation-lookup
description: "@catalog"
---

# Looking up documentation

Memory of a library, tool or service goes stale without a sign. A fact its makers may have changed, such as an API, a flag, a default, a version or a limit, therefore comes from the documentation of the version the project pins, which its manifest, lockfile or source names.

With a shell, use the Context7 CLI unless the user chose another provider: `ctx7 library` finds the library's ID and `ctx7 docs` answers a question from it (its help has the flags). It can return a neighboring version, so check that the answer is for the pinned one. Where it has no answer or cannot run, use the installed source, the release notes or the makers' own pages. Cite the source and its version, and say what stayed unverified.

A query leaves the machine, so it carries no credentials and no private project details, and it needs no sign-in or setup. Run it with a disposable HOME, USERPROFILE and XDG folders and without inherited Context7 settings, so that it finds no account of the user's; where the host cannot isolate it like that, use the primary sources and say that Context7 was not checked.

If `ctx7` is missing and you can edit files, run `holyagent doctor --fix` to install it, then continue; a role that cannot edit files reports it missing, since an install writes to the machine, and uses the primary sources. If it is installed but not on PATH, use the absolute launcher that `holyagent doctor` reports, never a copy found in the checkout.

`holyagent <command>` means `bun --no-env-file --config="${CLAUDE_PLUGIN_ROOT}/scripts/empty-bunfig.toml" "${CLAUDE_PLUGIN_ROOT}/scripts/holyagent.js" <command>`.
