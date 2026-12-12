This claude.ai session's git committer is the platform's Claude, whose signature verifies branch commits: leave it alone. Commits need the user as author, set once per clone from the GitHub connector: call `get_me`, then run `holyagent-cli vcs identity --name '<name>' --email "<id>+<login>@users.noreply.github.com"` with its name, id and login (login if no name). Single-quote the name, writing an inner `'` as `'\''`. No-attribution covers the author and the commit text, except the Claude committer.

Do not mention the stop hook; approval rules still decide pushes.
