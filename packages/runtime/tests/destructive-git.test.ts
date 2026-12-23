import { describe, expect, test } from "bun:test"

import { destructiveGit } from "../src/vcs/destructive.ts"

const reasons = (command: string) => destructiveGit(command).map(({ reason }) => reason)

describe("destructive git: what is asked about", () => {
  test.each([
    ["git reset --hard", "git reset --hard discards uncommitted changes in tracked files"],
    ["git reset HEAD~2 --hard", "git reset --hard discards uncommitted changes in tracked files"],
    ["git clean -fd", "git clean -f deletes untracked files for good"],
    ["git clean -xdf", "git clean -f deletes untracked files for good"],
    ["git clean --force -d", "git clean -f deletes untracked files for good"],
    [
      "git checkout -- src/a.ts",
      "git checkout overwrites uncommitted changes in the files it restores",
    ],
    [
      "git checkout HEAD~1 -- a.ts b.ts",
      "git checkout overwrites uncommitted changes in the files it restores",
    ],
    ["git checkout .", "git checkout overwrites uncommitted changes in the files it restores"],
    [
      "git checkout -f main",
      "git checkout overwrites uncommitted changes in the files it restores",
    ],
    [
      "git switch --discard-changes main",
      "git switch --discard-changes throws away uncommitted changes",
    ],
    [
      "git restore src/a.ts",
      "git restore overwrites uncommitted changes in the working tree files",
    ],
    [
      "git restore --source=HEAD~1 .",
      "git restore overwrites uncommitted changes in the working tree files",
    ],
    [
      "git restore --staged --worktree a.ts",
      "git restore overwrites uncommitted changes in the working tree files",
    ],
    ["git stash drop", "git stash drop deletes a stash for good"],
    ["git stash drop stash@{1}", "git stash drop deletes a stash for good"],
    ["git stash clear", "git stash clear deletes every stash for good"],
    ["git branch -D feat/x", "git branch -D deletes a branch even when its commits are not merged"],
    [
      "git branch -d -f feat/x",
      "git branch -D deletes a branch even when its commits are not merged",
    ],
    [
      "git branch --delete --force feat/x",
      "git branch -D deletes a branch even when its commits are not merged",
    ],
    ["git push --force", "a forced git push overwrites commits on the remote branch"],
    ["git push -f origin main", "a forced git push overwrites commits on the remote branch"],
    ["git push -fu origin main", "a forced git push overwrites commits on the remote branch"],
    [
      "git push --force-with-lease origin main",
      "a forced git push overwrites commits on the remote branch",
    ],
    [
      "git push --force-with-lease=main:abc123 origin main",
      "a forced git push overwrites commits on the remote branch",
    ],
    ["git push origin +main", "a forced git push overwrites commits on the remote branch"],
    ["git push origin +HEAD:main", "a forced git push overwrites commits on the remote branch"],
  ])("%s", (command, reason) => {
    expect(reasons(command)).toEqual([reason])
  })

  test.each([
    "git status",
    "git log --oneline -5",
    "git diff --stat",
    "git add -A && git commit -m 'wip'",
    "git commit --amend --no-edit",
    "git reset",
    "git reset --soft HEAD~1",
    "git reset --mixed",
    "git clean -n",
    "git clean -nfd",
    "git clean --dry-run -fd",
    "git clean",
    "git checkout main",
    "git checkout -b feat/x",
    "git checkout feat/x --",
    "git switch main",
    "git switch -c feat/x",
    "git restore --staged a.ts",
    "git restore -S a.ts",
    "git stash",
    "git stash push -m x",
    "git stash pop",
    "git stash list",
    "git branch",
    "git branch feat/x",
    "git branch -d feat/x",
    "git branch --delete feat/x",
    "git branch -m old new",
    "git push",
    "git push origin main",
    "git push -u origin feat/x",
    "git push --force-if-includes origin main",
    "git push -o ci.skip origin main",
    "git pull --rebase",
    "git rebase main",
    "git worktree remove ../tree",
    "echo 'git reset --hard'",
    "echo git push --force",
    "# git reset --hard",
    "ls",
    "",
  ])("passes %p untouched", (command) => {
    expect(destructiveGit(command)).toEqual([])
  })
})

describe("destructive git: however the command spells git", () => {
  test.each([
    "git -C ../app reset --hard",
    "git -c core.editor=true -C ../app reset --hard",
    "git --git-dir=.git --work-tree=. reset --hard",
    "git --git-dir .git reset --hard",
    "git --no-pager reset --hard",
    "git -P reset --hard",
    "/usr/bin/git reset --hard",
    "git.exe reset --hard",
    '"git" "reset" "--hard"',
    "git reset --'hard'",
    "FOO=1 git reset --hard",
    "env GIT_TRACE=1 git reset --hard",
    "sudo git reset --hard",
    "command git reset --hard",
    "cd app && git reset --hard",
    "git fetch; git reset --hard origin/main",
    "git fetch || git reset --hard",
    "git log | cat & git reset --hard",
    "echo $(git reset --hard)",
    "echo `git reset --hard`",
    "(git reset --hard)",
    "{ git reset --hard; }",
    "if true; then git reset --hard; fi",
    "bash -c 'git reset --hard'",
    'sh -lc "cd app && git reset --hard"',
    "eval 'git reset --hard'",
    "bash -c \"bash -c 'git reset --hard'\"",
    "git status\ngit reset --hard",
    "git status \\\n  && git reset --hard",
    "echo x # note\ngit reset --hard",
    "git -C ../a status && git reset --hard",
  ])("%s", (command) => {
    expect(reasons(command)).toEqual([
      "git reset --hard discards uncommitted changes in tracked files",
    ])
  })

  test("reports each destructive step of one command line", () => {
    expect(reasons("git reset --hard && git clean -fd; git stash drop")).toEqual([
      "git reset --hard discards uncommitted changes in tracked files",
      "git clean -f deletes untracked files for good",
      "git stash drop deletes a stash for good",
    ])
  })

  test("says whether a step points git at another repository or tree", () => {
    const elsewhere = (command: string) => destructiveGit(command).map((step) => step.elsewhere)
    expect(elsewhere("git reset --hard")).toEqual([false])
    expect(elsewhere("git -c a=b reset --hard")).toEqual([false])
    expect(elsewhere("git -C ../app reset --hard")).toEqual([true])
    expect(elsewhere("git --git-dir=../app/.git reset --hard")).toEqual([true])
    expect(elsewhere("git --work-tree ../app reset --hard")).toEqual([true])
  })
})

describe("destructive git: a merge that deletes the pull request's branch", () => {
  const DELETES =
    "gh pr merge --delete-branch deletes the pull request's branch on the remote and in this clone"

  test.each([
    "gh pr merge 12 --squash --delete-branch",
    "gh pr merge --delete-branch",
    "gh pr merge 12 -d",
    "gh pr merge 12 -sd",
    "gh pr merge 12 -ds",
    "gh pr merge 12 --squash --delete-branch=true",
    "gh pr merge --delete-branch=TRUE",
    "gh pr merge https://github.com/octo/project/pull/12 -d -R octo/project",
    "gh pr -R octo/project merge 12 -d",
    "gh pr merge 12 -t 'ship it' -d",
    "gh pr merge 12 --subject x --body y --delete-branch",
    "/usr/bin/gh pr merge 12 -d",
    "gh.exe pr merge 12 -d",
    "env GH_TOKEN=x gh pr merge 12 -d",
    "sudo gh pr merge 12 -d",
    "git push && gh pr merge 12 -d",
    "echo $(gh pr merge 12 -d)",
    "bash -c 'gh pr merge 12 --delete-branch'",
  ])("%s asks", (command) => {
    expect(reasons(command)).toEqual([DELETES])
  })

  test.each([
    "gh pr merge",
    "gh pr merge 12",
    "gh pr merge 12 --squash",
    "gh pr merge 12 --auto --squash",
    "gh pr merge 12 --delete-branch=false",
    "gh pr merge 12 --delete-branch=False",
    "gh pr merge 12 -b 'delete the draft' -s",
    "gh pr merge 12 -t -d",
    "gh pr merge 12 -bd",
    "gh pr merge 12 --body -d",
    "gh pr merge 12 -- -d",
    "gh pr merge 12 -R octo/dev",
    "gh pr close 12 -d",
    "gh pr close 12 --delete-branch",
    "gh pr create -d",
    "gh pr view 12",
    "gh api repos/octo/project/pulls/12/merge -X PUT",
    "echo 'gh pr merge 12 -d'",
    "# gh pr merge 12 -d",
  ])("passes %p untouched", (command) => {
    expect(destructiveGit(command)).toEqual([])
  })

  test("names no branch and runs in this clone unless the shell moved, so a drop never covers it", () => {
    expect(destructiveGit("gh pr merge 12 -d")).toEqual([
      { reason: DELETES, branches: [], elsewhere: false, remote: true },
    ])
    expect(destructiveGit("cd ../other && gh pr merge 12 -d")).toEqual([
      { reason: DELETES, branches: [], elsewhere: true, remote: true },
    ])
  })

  test("sits beside the Git steps of the same command line", () => {
    expect(reasons("gh pr merge 12 -d && git reset --hard")).toEqual([
      DELETES,
      "git reset --hard discards uncommitted changes in tracked files",
    ])
  })

  test.each([
    "gh pr merge $(gh pr view --json number -q .number) --squash --delete-branch",
    "gh pr merge $(echo 12) -d",
    "gh pr merge `echo 12` -d",
    'gh pr merge "$(echo 12)" -d',
    "gh pr merge $(echo $(echo 12)) --delete-branch",
    "gh pr merge $((1 + 11)) -d",
    "env GH_TOKEN=x -- gh pr merge 12 -d",
  ])("%s asks, with the substitution inside the command", (command) => {
    expect(reasons(command)).toEqual([DELETES])
  })
})

describe("destructive git: a substitution or an env -- inside the command", () => {
  const RESET = "git reset --hard discards uncommitted changes in tracked files"
  const FORCE = "a forced git push overwrites commits on the remote branch"
  const BRANCH = "git branch -D deletes a branch even when its commits are not merged"

  test.each([
    ["git push $(echo origin) --force", FORCE],
    ["git push `echo origin` --force", FORCE],
    ["git push origin $(git branch --show-current) --force", FORCE],
    ["git branch $(echo x) -D y", BRANCH],
    ["git branch `echo x` -D y", BRANCH],
    ["env GIT_X=1 -- git reset --hard", RESET],
    ["env A=1 B=2 -- git reset --hard", RESET],
    ["sudo env A=1 -- git reset --hard", RESET],
    ["git reset $(git rev-parse HEAD~1) --hard", RESET],
  ])("%s asks", (command, reason) => {
    expect(reasons(command)).toEqual([reason])
  })

  test("still finds a destructive step inside the substitution itself", () => {
    expect(reasons("echo $(git reset --hard)")).toEqual([RESET])
    expect(reasons("git status $(git reset --hard)")).toEqual([RESET])
  })

  test.each([
    "git push $(echo origin) main",
    "git branch $(echo x) -d y",
    "git status $(git rev-parse HEAD) --short",
    "gh pr merge $(echo 12) --squash",
    "env A=1 -- git status",
    "echo $(echo hi) --force",
  ])("passes %p untouched", (command) => {
    expect(destructiveGit(command)).toEqual([])
  })
})

describe("destructive git: the text around the command", () => {
  const found = (command: string, shell?: "bash" | "powershell") =>
    destructiveGit(command, shell).length

  test("a heredoc body, a stray quote and a quoted substitution hide no later command", () => {
    expect(found("cat <<EOF\nit's\nEOF\ngit reset --hard")).toBe(1)
    expect(found("cat <<-EOF\n\tit's\n\tEOF\ngit reset --hard")).toBe(1)
    expect(found("cat <<'A' <<'B'\nit's\nA\nit's\nB\ngit reset --hard")).toBe(1)
    expect(found('echo "$(git reset --hard)" "`git clean -fd`"')).toBe(2)
    expect(found('echo "$(echo "$(git reset --hard)")"')).toBe(1)
  })

  test("a heredoc that never ends, or arithmetic that looks like one, hides nothing", () => {
    expect(found("cat <<EOF\ngit reset --hard")).toBe(1)
    expect(found("echo $((1<<2))\ngit reset --hard")).toBe(1)
  })

  test("what a heredoc body holds is not a command by itself", () => {
    expect(found("cat <<'EOF'\nuse git reset --hard with care\nEOF")).toBe(0)
    expect(found("git commit -F - <<'MSG'\nfix: don't drop the retry\nMSG")).toBe(0)
  })

  test("PowerShell reads the backtick as the escape and a line joiner", () => {
    expect(found("git reset `\n --hard", "powershell")).toBe(1)
    expect(found("git push `\r\n --force origin feat/x", "powershell")).toBe(1)
    expect(found("$out = git clean -fd", "powershell")).toBe(1)
    expect(found("$out += git clean -fd", "powershell")).toBe(1)
    expect(found("$out=git clean -fd", "powershell")).toBe(1)
    expect(found("echo `git reset --hard`", "powershell")).toBe(0)
    expect(found("echo `git reset --hard`")).toBe(1)
  })

  test("a path checkout with two or more operands asks, one operand is left alone", () => {
    expect(found("git checkout HEAD~1 src/a.ts")).toBe(1)
    expect(found("git checkout src/a.ts src/b.ts")).toBe(1)
    expect(found("git checkout main")).toBe(0)
    expect(found("git checkout src/a.ts")).toBe(0)
    expect(found("git checkout -b feat/x origin/main")).toBe(0)
    expect(found("git checkout -B feat/x origin/main")).toBe(0)
    expect(found("git checkout --orphan feat/x main")).toBe(0)
  })

  test("wrappers are unwrapped with the values their options take", () => {
    for (const command of [
      "sudo -u root git reset --hard",
      "sudo -u root -g wheel git reset --hard",
      "env -u X git reset --hard",
      "env -C /tmp git reset --hard",
      "env -i FOO=1 git reset --hard",
      "nice -n 10 git reset --hard",
      "nice git reset --hard",
      "timeout 30 git reset --hard",
      "timeout -s KILL -k 5 30 git reset --hard",
      "/usr/bin/env git reset --hard",
      "pwsh -Command 'git reset --hard'",
      'powershell -NoProfile -command "git reset --hard"',
      "pwsh -c git reset --hard",
      'cmd /c "git reset --hard"',
      "cmd /d /c git reset --hard",
    ])
      expect(found(command), command).toBe(1)
  })

  test("a step is elsewhere after GIT_DIR, GIT_WORK_TREE, cd, pushd or a wrapper's chdir", () => {
    const elsewhere = (command: string, shell?: "bash" | "powershell") =>
      destructiveGit(command, shell).map((step) => step.elsewhere)
    expect(elsewhere("GIT_DIR=../a/.git git branch -D x")).toEqual([true])
    expect(elsewhere("export GIT_WORK_TREE=../a; git branch -D x")).toEqual([true])
    expect(elsewhere("cd ../a && git branch -D x")).toEqual([true])
    expect(elsewhere("pushd ../a; git branch -D x")).toEqual([true])
    expect(elsewhere("env -C ../a git branch -D x")).toEqual([true])
    expect(elsewhere("sudo -D ../a git branch -D x")).toEqual([true])
    expect(elsewhere("bash -c 'cd ../a && git branch -D x'")).toEqual([true])
    expect(elsewhere("$env:GIT_DIR = '../a'; git branch -D x", "powershell")).toEqual([true])
    expect(elsewhere("Set-Location ../a; git branch -D x", "powershell")).toEqual([true])
    expect(elsewhere("git branch -D x && cd ../a")).toEqual([false])
    expect(elsewhere("sudo -u root git branch -D x")).toEqual([false])
  })
})

describe("destructive git: the branches a step names", () => {
  const branches = (command: string) => destructiveGit(command).map((step) => step.branches)

  test("a branch delete names its branches", () => {
    expect(branches("git branch -D feat/x")).toEqual([["feat/x"]])
    expect(branches("git branch -D a b")).toEqual([["a", "b"]])
    expect(branches("git branch -rD origin/x")).toEqual([["origin/x"]])
    expect(branches("git branch -d -f -- feat/x")).toEqual([["feat/x"]])
    expect(branches("git branch -D")).toEqual([[]])
  })

  test("a forced push names the branches its refspecs overwrite", () => {
    expect(branches("git push --force origin feat/x")).toEqual([["feat/x"]])
    expect(branches("git push origin +feat/x")).toEqual([["feat/x"]])
    expect(branches("git push -f origin HEAD:feat/x")).toEqual([["feat/x"]])
    expect(branches("git push -f origin src:refs/heads/feat/x other")).toEqual([
      ["feat/x", "other"],
    ])
    expect(branches("git push -o ci.skip --force origin feat/x")).toEqual([["feat/x"]])
  })

  test("a push that deletes a remote branch names it", () => {
    const reasons = (command: string) => destructiveGit(command).map((step) => step.reason)
    expect(branches("git push origin --delete feat/x")).toEqual([["feat/x"]])
    expect(branches("git push -d origin feat/x feat/y")).toEqual([["feat/x", "feat/y"]])
    expect(branches("git push origin :feat/x")).toEqual([["feat/x"]])
    expect(branches("git push origin :refs/heads/feat/x")).toEqual([["feat/x"]])
    expect(branches("git push origin --delete")).toEqual([[]])
    expect(reasons("git push origin --delete feat/x")).toEqual([
      "git push --delete removes a branch from the remote",
    ])
    expect(reasons("git push --force origin :feat/x")).toEqual([
      "a forced git push overwrites commits on the remote branch",
    ])
    expect(destructiveGit("git push origin feat/x")).toEqual([])
  })

  test("a push that is widened names none", () => {
    expect(branches("git push --force --tags origin feat/x")).toEqual([[]])
    expect(branches("git push --force origin feat/x --mirror")).toEqual([[]])
    expect(branches("git push origin --delete --prune feat/x")).toEqual([[]])
  })

  test("a push or delete that names no branch, or one it cannot place, names none", () => {
    expect(branches("git push --force")).toEqual([[]])
    expect(branches("git push --force origin")).toEqual([[]])
    expect(branches("git push --force origin HEAD")).toEqual([[]])
    expect(branches("git push --force origin feat/x HEAD")).toEqual([[]])
    expect(branches("git push --force --all origin")).toEqual([[]])
  })

  test("every other step names none", () => {
    expect(branches("git reset --hard")).toEqual([[]])
    expect(branches("git clean -fd")).toEqual([[]])
    expect(branches("git checkout -- feat/x")).toEqual([[]])
    expect(branches("git stash drop")).toEqual([[]])
  })
})
