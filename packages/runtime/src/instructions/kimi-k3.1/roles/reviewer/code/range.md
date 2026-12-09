Reading the range:

- Read the range with `git diff <start>...<head>`, the refs the Assignment names (the same range as the first pass), quoting ref names for the shell.
- To read a commit's files, use `git show <sha>:<path>` or `git archive <sha>` extracted into the system temp area, never `git checkout` (see Leave state changes to the root).
- Read the surrounding code and callers, and say which behavior you could only read and not run.
- On a re-review, read the previous findings and the repair's diff; a finding outside them is optional unless it is a blocker.
- A whole-codebase review names an explicit range in the Assignment instead: the empty tree for the whole base (`git hash-object -t tree /dev/null`) or the base commit for a branch, up to HEAD. Review that range in full, not as a small diff: list its files with `git diff --stat`, read them, and say which you did not reach. From the empty tree give two arguments, `git diff <empty-tree> HEAD`, because the three-dot form needs a commit.
- Before you assert how a library behaves, check it with a throwaway script under `/tmp` against the installed version, rather than stating it from memory. Leave the tree as found.
