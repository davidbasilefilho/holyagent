import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { mkdtemp, readdir, realpath, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { newId } from "@holyagent/core/domain/ids.ts"
import { linkBranch, linkPull } from "@holyagent/core/domain/links.ts"
import { DROP_WINDOW_MS } from "@holyagent/core/state/drops.ts"
import { updateState } from "@holyagent/core/state/store.ts"
import { decode } from "@toon-format/toon"
import { Effect } from "effect"

import { StdinMissing } from "../src/cli/errors.ts"
import { run } from "../src/cli/program.ts"
import { CAPABILITIES } from "../src/native/catalog.ts"

setDefaultTimeout(process.platform === "win32" ? 60_000 : 30_000)
afterAll(() => setDefaultTimeout(30_000))

let project: string
let home: string

beforeEach(async () => {
  project = await realpath(await mkdtemp(join(tmpdir(), "holyagent-destructive-")))
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-destructive-home-")))
})
afterEach(() =>
  Promise.all([
    rm(project, { recursive: true, force: true, maxRetries: 5 }),
    rm(home, { recursive: true, force: true, maxRetries: 5 }),
  ]),
)

const host = (stdin?: string) => ({
  cwd: project,
  env: { HOME: home },
  stdin:
    stdin === undefined
      ? Effect.fail(new StdinMissing({ reason: "no stdin in this test" }))
      : Effect.succeed(stdin),
})

/** The agent CLI, flags only. */
const holy = (...argv: Array<string>) => Effect.runPromise(run(argv, host(), "agent"))
const data = (result: Awaited<ReturnType<typeof holy>>): Record<string, unknown> => {
  expect(result.stderr).toBe("")
  expect(result.code, result.stdout).toBe(0)
  return decode(result.stdout) as Record<string, unknown>
}

/** The `destructive-git` hook of the host protocol, with a shell call of `tool` for `command`. */
const hook = (command: string, tool = "Bash", mode: unknown = "default") =>
  Effect.runPromise(
    run(
      ["hook", "destructive-git"],
      host(
        JSON.stringify({
          hook_event_name: "PreToolUse",
          tool_name: tool,
          tool_input: { command },
          cwd: project,
          permission_mode: mode,
        }),
      ),
      "host",
    ),
  )

/** What the hook answered: the permission decision and its reason, or undefined for silence. */
const asked = async (command: string, tool?: string, mode?: unknown) => {
  const result = await hook(command, tool, mode)
  expect(result.stderr).toBe("")
  expect(result.code).toBe(0)
  if (result.stdout === "") return undefined
  const { hookSpecificOutput } = JSON.parse(result.stdout) as {
    hookSpecificOutput: Record<string, string>
  }
  expect(hookSpecificOutput["hookEventName"]).toBe("PreToolUse")
  return {
    decision: hookSpecificOutput["permissionDecision"],
    reason: hookSpecificOutput["permissionDecisionReason"],
  }
}

const state = () => join(project, ".holyagent")

/** Records a pull request of the Intent from `branch`, created by it unless `created` is false. */
const recordPull = (
  intentId: string,
  branch: string,
  pull: { readonly number: number; readonly base?: string; readonly created?: boolean },
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const id = yield* newId("pull")
      yield* updateState(state(), (snapshot) =>
        linkPull(snapshot.project, {
          id,
          intentId,
          number: pull.number,
          url: `https://github.com/octo/project/pull/${pull.number}`,
          branch,
          ...(pull.base === undefined ? {} : { base: pull.base }),
          created: pull.created ?? true,
          recordedAt: new Date().toISOString(),
        }),
      )
    }),
  )

/** Records a commit on `branch` for the Intent, and a pull request from it when `pull` is given. */
const record = async (
  intentId: string,
  branch: string,
  pull?: { readonly number: number; readonly base?: string },
) => {
  await Effect.runPromise(
    Effect.gen(function* () {
      const id = yield* newId("branch")
      yield* updateState(state(), (snapshot) =>
        linkBranch(snapshot.project, {
          id,
          intentId,
          branch,
          commit: "abc123",
          committedAt: new Date().toISOString(),
        }),
      )
    }),
  )
  if (pull !== undefined) await recordPull(intentId, branch, pull)
}

const create = async (objective = "Ship the report") =>
  String(data(await holy("intent", "create", `--objective=${objective}`))["id"])

const REQUEST = "catch up on the report and drop it if it no longer matters"
const drop = (...extra: Array<string>) => holy("intent", "drop", ...extra)

const ASK_PREFIX = "Destructive Git: "

describe("the destructive-git hook asks and never decides", () => {
  test.each([
    ["git reset --hard HEAD~1", "git reset --hard discards uncommitted changes in tracked files"],
    ["git clean -fd", "git clean -f deletes untracked files for good"],
    [
      "git checkout -- src/a.ts",
      "git checkout overwrites uncommitted changes in the files it restores",
    ],
    [
      "git restore src/a.ts",
      "git restore overwrites uncommitted changes in the working tree files",
    ],
    ["git stash drop", "git stash drop deletes a stash for good"],
    ["git stash clear", "git stash clear deletes every stash for good"],
    ["git branch -D feat/x", "git branch -D deletes a branch even when its commits are not merged"],
    ["git push --force origin main", "a forced git push overwrites commits on the remote branch"],
    [
      "git push --force-with-lease origin main",
      "a forced git push overwrites commits on the remote branch",
    ],
    ["git push -f origin main", "a forced git push overwrites commits on the remote branch"],
    ["git push origin +main", "a forced git push overwrites commits on the remote branch"],
    ["git push origin --delete main", "git push --delete removes a branch from the remote"],
    ["git push --delete origin main", "git push --delete removes a branch from the remote"],
    ["git push origin :main", "git push --delete removes a branch from the remote"],
    [
      "git checkout HEAD~1 src/a.ts",
      "git checkout overwrites uncommitted changes in the files it restores",
    ],
    [
      "timeout 30 git reset --hard",
      "git reset --hard discards uncommitted changes in tracked files",
    ],
    [
      "sudo -u root git reset --hard",
      "git reset --hard discards uncommitted changes in tracked files",
    ],
    [
      "cd app && git -C ../app reset --hard",
      "git reset --hard discards uncommitted changes in tracked files",
    ],
    [
      "gh pr merge 12 --squash --delete-branch",
      "gh pr merge --delete-branch deletes the pull request's branch on the remote and in this clone",
    ],
    [
      "gh pr merge 12 -d",
      "gh pr merge --delete-branch deletes the pull request's branch on the remote and in this clone",
    ],
  ])("%s asks, with a one-line reason naming the effect", async (command, effect) => {
    expect(await asked(command)).toEqual({
      decision: "ask",
      reason: `${ASK_PREFIX}${effect}. Allow it only if you asked for it.`,
    })
  })

  test("the reason is one line, and one for every step of a compound command", async () => {
    const answer = await asked("git reset --hard && git clean -fd; git reset --hard")
    expect(answer?.decision).toBe("ask")
    expect(answer?.reason).toBe(
      `${ASK_PREFIX}git reset --hard discards uncommitted changes in tracked files; git clean -f deletes untracked files for good. Allow it only if you asked for it.`,
    )
    expect(answer?.reason).not.toContain("\n")
  })

  test("PowerShell calls are read the same way", async () => {
    expect((await asked("git reset --hard", "PowerShell"))?.decision).toBe("ask")
  })

  test.each([
    [
      "an apostrophe in a heredoc body",
      "git commit --amend -F - <<'MSG'\nfix: don't drop the retry\nMSG\ngit push --force-with-lease origin feat/x",
    ],
    [
      "an apostrophe in a heredoc written to a file",
      "cat > notes.md <<'EOF'\nIt doesn't matter\nEOF\ngit reset --hard",
    ],
    ["an escaped quote in an ANSI-C string", "echo $'a\\'b'; git reset --hard"],
    [
      "an odd double quote in a heredoc inside a substitution",
      `git commit --amend -m "$(cat <<'EOF'\nfix: handle the "quoted value\nEOF\n)" && git push --force-with-lease origin feat/x`,
    ],
    ["a stray apostrophe", "echo it's done; git reset --hard"],
    ["a stray double quote", 'echo "oops; git reset --hard'],
    ["a substitution in double quotes", 'echo "$(git reset --hard)"'],
    ["an assigned substitution in double quotes", 'OUT="$(git clean -fdx)"'],
    ["backticks in double quotes", 'echo "`git reset --hard`"'],
    ["a wrapped command in nested quotes", `bash -c "echo 'x' && git reset --hard"`],
    ["pwsh -Command", 'pwsh -Command "git reset --hard"'],
    ["powershell -Command", 'powershell -NoProfile -Command "git clean -fd"'],
    ["cmd /c", 'cmd /c "git reset --hard"'],
  ])("through the hook, %s still asks", async (_, command) => {
    expect((await asked(command))?.decision).toBe("ask")
  })

  test.each([
    ["a backtick continuation of a push", "git push `\n  --force-with-lease origin feat/x"],
    ["a backtick continuation of a reset", "git reset `\n --hard"],
    ["a backtick continuation of a clean", "git clean `\n -fd"],
    ["a backtick continuation of a branch delete", "git branch `\n -D feat/x"],
    ["a result stored in a variable", "$out = git clean -fd"],
    ["a result stored without spaces", "$out=git clean -fd"],
    ["a subexpression in a string", 'Write-Host "x $(git reset --hard)"'],
    ["a script block", "Get-Item . | ForEach-Object {git reset --hard}"],
    ["a Windows path to git", '& "C:\\Program Files\\Git\\bin\\git.exe" reset --hard'],
    ["a here-string with an apostrophe", "$m = @'\nit's here\n'@\ngit reset --hard"],
  ])("through the PowerShell tool, %s asks", async (_, command) => {
    expect((await asked(command, "PowerShell"))?.decision).toBe("ask")
  })

  test("ordinary commands with heredocs, quotes and continuations pass without a word", async () => {
    for (const command of [
      "git commit -F - <<'MSG'\nfix: don't drop the retry\nMSG",
      `git commit -m "$(cat <<'EOF'\nfix: it's "quoted"\nEOF\n)"`,
      'echo "$(date)" && git status',
      "git log --oneline",
    ])
      expect(await asked(command)).toBeUndefined()
    for (const command of ["git status `\n -s", "$out = git status", "git log `\n --oneline"])
      expect(await asked(command, "PowerShell")).toBeUndefined()
  })

  test.each([
    "git status",
    "git log --oneline -5 && git diff",
    "git add -A && git commit -m wip",
    "git reset --soft HEAD~1",
    "git clean -n",
    "git checkout main",
    "git checkout -b feat/x",
    "git restore --staged a.ts",
    "git stash push -m x",
    "git branch -d merged",
    "git push origin feat/x",
    "git push -u origin feat/x",
    "echo 'git reset --hard'",
    "ls",
  ])("%s passes without a word", async (command) => {
    expect(await asked(command)).toBeUndefined()
  })

  test("a call of another tool, or without a command, passes without a word", async () => {
    expect(await asked("git reset --hard", "Edit")).toBeUndefined()
    expect(await asked("git reset --hard", "Workflow")).toBeUndefined()
    const empty = await Effect.runPromise(
      run(
        ["hook", "destructive-git"],
        host(JSON.stringify({ tool_name: "Bash", tool_input: {} })),
        "host",
      ),
    )
    expect(empty).toMatchObject({ stdout: "", stderr: "", code: 0 })
  })

  test("a payload that cannot be read is a failure line and exit 1, never a decision", async () => {
    const result = await Effect.runPromise(
      run(["hook", "destructive-git"], host("not json"), "host"),
    )
    expect(result.stdout).toBe("")
    expect(result.code).toBe(1)
    expect(result.stderr).toStartWith("holyagent hook destructive-git: ")
  })

  test("with no Intent in use, or no state at all, every destructive step still asks", async () => {
    expect((await asked("git branch -D feat/x"))?.decision).toBe("ask")
    await create()
    expect((await asked("git branch -D feat/x"))?.decision).toBe("ask")
  })

  test.each([
    "git reset --hard",
    "git clean -fd",
    "git checkout -- src/a.ts",
    "git restore src/a.ts",
    "git switch --discard-changes main",
    "git stash drop",
    "git branch -D feat/x",
    "cd ../app && git reset --hard",
  ])("in auto mode, %s is left to the host's classifier", async (command) => {
    expect(await asked(command, "Bash", "auto")).toBeUndefined()
  })

  test.each([
    "git push --force origin feat/x",
    "git push --force-with-lease origin feat/x",
    "git push origin +feat/x",
    "git push origin --delete feat/x",
    "git push origin :feat/x",
    "bash -c 'git push -f origin feat/x'",
    "gh pr merge 12 --squash --delete-branch",
  ])("in auto mode, %s still asks, since it changes the remote", async (command) => {
    expect((await asked(command, "Bash", "auto"))?.decision).toBe("ask")
  })

  test("in auto mode, a command that also changes the remote asks about every step", async () => {
    const answer = await asked("git reset --hard && git push -f origin feat/x", "Bash", "auto")
    expect(answer?.reason).toContain("git reset --hard discards")
    expect(answer?.reason).toContain("a forced git push overwrites")
  })

  test.each(["default", "acceptEdits", "plan", "dontAsk", "bypassPermissions", 1])(
    "in mode %p, a local step still asks",
    async (mode) => {
      expect((await asked("git reset --hard", "Bash", mode))?.decision).toBe("ask")
    },
  )
})

describe("a catch-up drop of the Intent in use", () => {
  /** An Intent in use with a branch and a pull request recorded, and a drop marked. */
  const dropping = async () => {
    const id = await create()
    await record(id, "feat/report", { number: 7, base: "main" })
    await record(id, "feat/report-spike")
    data(await drop(`--user-request=${REQUEST}`))
    return id
  }

  test("marking it lists what the clean-up may touch and needs the user's request", async () => {
    const id = await create()
    await record(id, "feat/report", { number: 7, base: "main" })
    await record(id, "main")

    for (const flags of [[], ["--user-request="], ["--user-request=   "]]) {
      const refused = await drop(...flags)
      expect(refused.code).not.toBe(0)
      expect(refused.stdout + refused.stderr).toContain("--user-request")
    }
    expect(await readdir(join(state(), "local")).catch(() => [])).not.toContain("drops")

    // A pull request's base is where the work went, not something the task made.
    expect(data(await drop(`--user-request=${REQUEST}`))).toMatchObject({
      intent: id,
      revision: 1,
      branches: ["feat/report"],
      pulls: [{ number: 7, url: "https://github.com/octo/project/pull/7" }],
      minutes: 60,
    })
  })

  test("marking it with no Intent in use is refused", async () => {
    const result = await drop(`--user-request=${REQUEST}`)
    expect(result.code).not.toBe(0)
    expect(result.stdout + result.stderr).toContain("No Intent is open")
  })

  test("is not offered to the native tools, since it lifts a prompt on the user's words", () => {
    expect(CAPABILITIES["intent drop"]?.kind).toBe("unsupported")
    expect(CAPABILITIES["hook destructive-git"]?.kind).toBe("unsupported")
  })

  test("a step whose every target is a recorded branch runs without the prompt", async () => {
    await dropping()
    expect(await asked("git branch -D feat/report")).toBeUndefined()
    expect(await asked("git branch -D feat/report feat/report-spike")).toBeUndefined()
    expect(await asked("git branch -D -r feat/report")).toBeUndefined()
    expect(await asked("git push --force origin feat/report")).toBeUndefined()
    expect(await asked("git push origin +HEAD:feat/report")).toBeUndefined()
  })

  test("any other target still asks", async () => {
    await dropping()
    // A branch the Intent did not record, with a recorded one beside it.
    expect((await asked("git branch -D feat/other"))?.decision).toBe("ask")
    expect((await asked("git branch -D feat/report feat/other"))?.decision).toBe("ask")
    // The base of the pull request is where the work went.
    expect((await asked("git branch -D main"))?.decision).toBe("ask")
    // A step that names no branch, or one it cannot place.
    expect((await asked("git branch -D"))?.decision).toBe("ask")
    expect((await asked("git push --force"))?.decision).toBe("ask")
    expect((await asked("git push --force origin HEAD"))?.decision).toBe("ask")
    expect((await asked("git push --force origin feat/report HEAD"))?.decision).toBe("ask")
    // Other destructive Git has no branch to cover, whatever it runs against.
    expect((await asked("git reset --hard"))?.decision).toBe("ask")
    expect((await asked("git clean -fd"))?.decision).toBe("ask")
    expect((await asked("git checkout -- feat/report"))?.decision).toBe("ask")
    expect((await asked("git stash drop"))?.decision).toBe("ask")
    // Git pointed at another repository could hold a branch of the same name.
    expect((await asked("git -C ../other branch -D feat/report"))?.decision).toBe("ask")
    expect((await asked("git --git-dir=../other/.git branch -D feat/report"))?.decision).toBe("ask")
  })

  test("a merge that deletes the pull request's branch asks even for a recorded one", async () => {
    await dropping()
    expect((await asked("gh pr merge 7 --squash --delete-branch"))?.decision).toBe("ask")
    expect((await asked("gh pr merge 7 -d"))?.decision).toBe("ask")
    // Merging without deleting the branch is not destructive.
    expect(await asked("gh pr merge 7 --squash")).toBeUndefined()
  })

  test("a command line asks for the steps the drop does not cover, and names only those", async () => {
    await dropping()
    expect(await asked("git branch -D feat/report && git reset --hard")).toEqual({
      decision: "ask",
      reason: `${ASK_PREFIX}git reset --hard discards uncommitted changes in tracked files. Allow it only if you asked for it.`,
    })
    expect(await asked("git branch -D feat/report; git push --force origin feat/report")).toBe(
      undefined,
    )
  })

  test("a shared, default or base branch is never covered, whatever the Intent recorded", async () => {
    // The repository's default branch where Git knows it.
    await writeFile(join(home, ".gitconfig"), "[init]\n\tdefaultBranch = trunk\n")
    const id = await create()
    await record(id, "feat/report")
    // A release pull request (head dev, base main) and a commit made on main and on the default.
    await recordPull(id, "dev", { number: 9, base: "main" })
    await record(id, "main")
    await record(id, "master")
    await record(id, "trunk")
    // The base of a pull request that another Intent opened.
    await record(id, "feat/stack")
    const other = await create("Another task")
    await recordPull(other, "feat/next", { number: 10, base: "feat/stack" })
    await holy("intent", "use", id)

    expect(data(await drop(`--user-request=${REQUEST}`))["branches"]).toEqual(["feat/report"])
    for (const branch of ["dev", "main", "master", "trunk", "feat/stack"]) {
      expect((await asked(`git branch -D ${branch}`))?.decision).toBe("ask")
      expect((await asked(`git push --force origin ${branch}`))?.decision).toBe("ask")
      expect((await asked(`git push origin +HEAD:${branch}`))?.decision).toBe("ask")
      expect((await asked(`git push origin --delete ${branch}`))?.decision).toBe("ask")
    }
    expect(await asked("git branch -D feat/report")).toBeUndefined()
  })

  test("a branch of another author's pull request is never covered", async () => {
    const id = await create()
    await record(id, "feat/report")
    // `vcs pr --update` of someone else's pull request, and commits on a branch it adopted.
    await recordPull(id, "alice/their-fix", { number: 11, created: false })
    await record(id, "alice/adopted")
    await recordPull(id, "alice/adopted", { number: 12, created: false })
    expect(data(await drop(`--user-request=${REQUEST}`))["branches"]).toEqual(["feat/report"])
    expect((await asked("git push --force origin alice/their-fix"))?.decision).toBe("ask")
    expect((await asked("git branch -D alice/adopted"))?.decision).toBe("ask")
    expect(await asked("git branch -D feat/report")).toBeUndefined()
  })

  test("a branch recorded after the mark is not covered", async () => {
    const id = await dropping()
    expect(await asked("git branch -D feat/report")).toBeUndefined()
    await record(id, "feat/late")
    await record(id, "dev")
    expect((await asked("git branch -D feat/late"))?.decision).toBe("ask")
    expect((await asked("git push --force origin dev"))?.decision).toBe("ask")
    // Marking again freezes what is recorded by then.
    expect(data(await drop(`--user-request=${REQUEST}`))["branches"]).toEqual([
      "feat/report",
      "feat/report-spike",
      "feat/late",
    ])
    expect(await asked("git branch -D feat/late")).toBeUndefined()
    expect((await asked("git push --force origin dev"))?.decision).toBe("ask")
  })

  test("deleting a recorded branch on the remote is covered like deleting it here", async () => {
    await dropping()
    expect(await asked("git push origin --delete feat/report")).toBeUndefined()
    expect(await asked("git push --delete origin feat/report feat/report-spike")).toBeUndefined()
    expect(await asked("git push origin :feat/report")).toBeUndefined()
    expect((await asked("git push origin --delete feat/other"))?.decision).toBe("ask")
    expect((await asked("git push origin :feat/report :feat/other"))?.decision).toBe("ask")
  })

  test("a step that may run elsewhere, or reaches past its refspecs, still asks", async () => {
    await dropping()
    for (const command of [
      "GIT_DIR=../other/.git git branch -D feat/report",
      "export GIT_WORK_TREE=../other && git branch -D feat/report",
      "env GIT_DIR=../other/.git git branch -D feat/report",
      "cd ../other && git branch -D feat/report",
      "pushd ../other; git branch -D feat/report",
      "env -C ../other git branch -D feat/report",
      "git push --force origin feat/report --tags",
      "git push --force --all origin feat/report",
      "git push --mirror --force origin feat/report",
      "git push --delete --tags origin feat/report",
    ])
      expect((await asked(command))?.decision, command).toBe("ask")
    expect(
      (await asked("$env:GIT_DIR = '../other/.git'; git branch -D feat/report", "PowerShell"))
        ?.decision,
    ).toBe("ask")
    expect(
      (await asked("Set-Location ../other; git branch -D feat/report", "PowerShell"))?.decision,
    ).toBe("ask")
    // Still this repository: wrappers that only prefix the command.
    expect(await asked("sudo -u root git branch -D feat/report")).toBeUndefined()
    expect(await asked("timeout 30 git branch -D feat/report")).toBeUndefined()
  })

  test("it covers the Intent in use alone", async () => {
    const first = await dropping()
    const second = await create("Another task")
    await record(second, "feat/another")
    expect(data(await holy("intent", "use", second))["id"]).toBe(second)
    expect((await asked("git branch -D feat/another"))?.decision).toBe("ask")
    expect((await asked("git branch -D feat/report"))?.decision).toBe("ask")
    await holy("intent", "use", first)
    expect(await asked("git branch -D feat/report")).toBeUndefined()
  })

  test("it ends when the Intent closes, changes materially or the hour passes", async () => {
    const id = await dropping()
    expect(await asked("git branch -D feat/report")).toBeUndefined()

    // An hour after the mark.
    const marks = join(state(), "local", "drops")
    const mark = join(marks, `${id}.json`)
    const aged = JSON.parse(await Bun.file(mark).text()) as { at: number }
    await writeFile(mark, JSON.stringify({ ...aged, at: Date.now() - DROP_WINDOW_MS - 1 }))
    expect((await asked("git branch -D feat/report"))?.decision).toBe("ask")
    data(await drop(`--user-request=${REQUEST}`))
    expect(await asked("git branch -D feat/report")).toBeUndefined()

    // A material change moves the revision the mark was made for.
    data(await holy("intent", "update", "--material", "--add-requirement=new rule"))
    expect((await asked("git branch -D feat/report"))?.decision).toBe("ask")
    data(await drop(`--user-request=${REQUEST}`))
    expect(await asked("git branch -D feat/report")).toBeUndefined()

    // Settling the Intent ends it.
    data(await holy("intent", "close", "--reason=dropped"))
    expect((await asked("git branch -D feat/report"))?.decision).toBe("ask")
  })

  test("a mark that cannot be read leaves the prompt in place", async () => {
    const id = await dropping()
    await writeFile(join(state(), "local", "drops", `${id}.json`), "not json")
    expect((await asked("git branch -D feat/report"))?.decision).toBe("ask")
  })
})
