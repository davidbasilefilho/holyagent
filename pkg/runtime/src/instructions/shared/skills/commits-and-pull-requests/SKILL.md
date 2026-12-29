---
name: commits-and-pull-requests
description: "@catalog"
---

# Commits and pull requests

Follow the repository's own conventions for branch names, titles, commit messages, and pull requests first; in a fork, follow the original project's conventions.

<!-- holyagent-only -->

Create commits with `holyagent-cli vcs commit` and GitHub pull requests with `holyagent-cli vcs pr`. They use the account owner's identity, remove agent trailers, refuse text that names agents or the session, run repository hooks, and tie the work to its Intent. They do not catch HolyAgent workflow words such as Assignment, review round, or specialist, so leave those out yourself. Fix a wrong author identity with `holyagent-cli vcs identity`. On forges other than GitHub, use the forge's own tool with the same care for the text.
<!-- /holyagent-only -->

## Branches and merges

In a cloud session (`CLAUDE_CODE_REMOTE=true`), the app compares the initial checkout with the branch it was given, so working there produces false changes and pull request prompts. Leave that checkout on its branch and do your work in linked worktrees. Keep the committer as the platform set it so commits stay verified.

Regenerate tool-generated files after a merge rather than merging them by hand. Delete a branch without asking once its entire content is proven merged.

## Pull requests

The target of a pull request is not always the default branch. In a repository owned by others, search open issues and pull requests before opening a new one. When one already exists for the same thing, the better of the two should win: help with that one in the way the project asks for instead of opening a second. Ask the user before taking over someone else's pull request, and keep the original authors.

Before pushing to an open pull request, check what happened there: comments, reviews, labels, assignees, the merge queue, and new commits. When a maintainer has taken it over or it is in the merge queue, a push undoes their work, so keep the change local and offer it instead.<!-- holyagent-only --> `holyagent-cli vcs pr` shows who is handling the pull request.<!-- /holyagent-only -->

Use `gh stack` for stacked pull requests. In a manually built stack, after the lower pull request is squash-merged, run `git merge -s ours <base>` on the next branch when both trees are already equal.

## Checks and completion

Checks count only for the current head commit, not for the latest run on the branch. A pull request is finished when its reviews are answered, it has no conflicts, and its checks pass on its head commit. A merge or a release is finished when what it publishes has been seen working. Say that you are watching a pull request only when something will actually wake you.
