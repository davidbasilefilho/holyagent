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
