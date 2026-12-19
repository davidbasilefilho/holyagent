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
const hook = (command: string, tool = "Bash") =>
  Effect.runPromise(
    run(
      ["hook", "destructive-git"],
      host(
        JSON.stringify({
          hook_event_name: "PreToolUse",
          tool_name: tool,
          tool_input: { command },
          cwd: project,
        }),
      ),
      "host",
    ),
  )

/** What the hook answered: the permission decision and its reason, or undefined for silence. */
const asked = async (command: string, tool?: string) => {
  const result = await hook(command, tool)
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

/** Records a commit on `branch` for the Intent, and a pull request when `pull` is given. */
const record = (
  intentId: string,
  branch: string,
  pull?: { readonly number: number; readonly base?: string },
) =>
  Effect.runPromise(
    Effect.gen(function* () {
      const id = yield* newId("branch")
      const pullId = yield* newId("pull")
      const at = new Date().toISOString()
      yield* updateState(state(), (snapshot) =>
        linkBranch(snapshot.project, {
          id,
          intentId,
          branch,
          commit: "abc123",
          committedAt: at,
        }),
      )
      if (pull !== undefined)
        yield* updateState(state(), (snapshot) =>
          linkPull(snapshot.project, {
            id: pullId,
            intentId,
            number: pull.number,
            url: `https://github.com/octo/project/pull/${pull.number}`,
            branch,
            ...(pull.base === undefined ? {} : { base: pull.base }),
            created: true,
            recordedAt: at,
          }),
        )
    }),
  )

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
    [
      "cd app && git -C ../app reset --hard",
      "git reset --hard discards uncommitted changes in tracked files",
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
