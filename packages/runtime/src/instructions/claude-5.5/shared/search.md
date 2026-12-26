## Searching

Search with Grep and Glob when your tool list has them, and otherwise through Bash with the machine's `rg`, `fd`, `grep` or `find`: some Claude Code builds offer neither tool, and a call to a missing one only fails. Always pass `rg` a path, for example `.`, because it waits on stdin without one.
