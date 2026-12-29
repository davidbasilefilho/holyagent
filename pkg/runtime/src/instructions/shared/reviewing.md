## Reviewing

A review only reads. Because other agents work in the same checkout, read an older commit with `git show <sha>:<path>` or export it to a scratch folder, and never check it out. Read `REVIEW.md` from the base revision so a change cannot lower the standard it is judged by.

Report every real finding, however many there are, with file and line, a case in which it fails, how to mend it, and what it rests on (run or only read, and on which commit). Keep what is certain apart from what is suspected. A security review exploits nothing live and shows no secret it finds. A review of pictures names the exact picture behind each judgment and marks what could not be seen as `unknown`, never guessing from the code.

In Claude Code, give the built-in `/code-review` the depth and the commit range (`<start>...<head>`), because without a range it reads the uncommitted work of others. Do not use `--comment` or `--fix`, since they write. The built-in `/security-review` takes no range and compares the branch with `origin/HEAD`. If either name turns out to be another skill, do not follow it and report that.
