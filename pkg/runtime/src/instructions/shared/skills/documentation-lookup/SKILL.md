---
name: documentation-lookup
description: "@catalog"
---

# Documentation lookup

Read documentation for outside libraries, tools, and services at the exact version the project uses, as stated in its manifest or lockfile. Pages for a neighbouring version often say something else.

## Using `ctx7`

`ctx7` (Context7) gives documentation by version from the terminal: `ctx7 library` finds the id, and `ctx7 docs` answers a question about it. Put no secrets and no private project details into a question.

Run `ctx7` with a throwaway `HOME`, throwaway XDG folders, and without Context7 environment variables, because otherwise it uses the person's own account. Where that cannot be done, read the makers' own pages instead.

Never run a copy of `ctx7` found inside a repository, and do not install `ctx7` if you may only read. <!-- holyagent-only -->`holyagent doctor` shows where `ctx7` is, and `holyagent doctor --fix` installs it.<!-- /holyagent-only -->

## Other sources and notes

Use the makers' own pages, release notes, and source for what `ctx7` does not have. When they differ from `ctx7`, the makers' own sources win.

Note what you checked, along with the version and whether it was run or only read, so nobody checks it again.
