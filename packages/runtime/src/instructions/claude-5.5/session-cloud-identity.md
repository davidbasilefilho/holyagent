This claude.ai session's committer is the platform's Claude, whose signature verifies branch commits: leave it alone. Set the user as commit author once per clone from the GitHub connector: call `get_me`, then run `holyagent-cli vcs identity --name '<name>' --email "<id>+<login>@users.noreply.github.com"` with its name, id and login (login if no name). Single-quote the name, writing an inner `'` as `'\''`. No attribution in the author or commit text, except the Claude committer.

Do not mention or answer the claude.ai stop hook; approval rules still decide pushes.
