import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { CLAUDE_WORDS } from "../../../pkg/core/src/domain/host.ts"
import { describeFailure } from "../../../pkg/runtime/src/cli/errors.ts"
import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { bloodProgram } from "../../../scripts/blood-program.ts"
import { type Mode, stateFolder } from "./state.ts"
import { CLIMB, filesIn, ID, steady } from "./steady.ts"

// The commands about the records and version control in Blood against those in JavaScript: the same
// calls on equal projects at the same path have to print the same, end the same and leave the same
// files and commits, but for random ids and times. The packages have the rules of each change in
// their own tests; here is what the command line makes of them.
const BUNDLE = await cliBundle("agent")
const MODES = ["local", "work", "branch"] as const
const DATE = "2026-01-02T03:04:05Z"

setDefaultTimeout(120_000)
afterAll(() => setDefaultTimeout(30_000))

let program: string
beforeAll(async () => {
  program = await bloodProgram()
}, 300_000)

let root: string
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-records-")))
})
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

type Env = Readonly<Record<string, string>>
type Side = "Blood" | "JavaScript"

interface Call {
  /** `$name` stands for the id that an earlier call with this `as` printed first. */
  readonly words: ReadonlyArray<string>
  readonly as?: string
  readonly stdin?: string
  readonly env?: Env
  /** The folder of the call inside the project. */
  readonly cwd?: string
  /** Files of the project that are written before the call. */
  readonly files?: Readonly<Record<string, string>>
  /** Whether the JavaScript is the one to answer; `either` where that is up to the mode. */
  readonly handed?: boolean | "either"
}

const call = (line: string, more: Omit<Call, "words"> = {}): Call => ({
  words: [...line.matchAll(/'([^']*)'|(\S+)/g)].map(([, quoted, word]) => quoted ?? word ?? ""),
  ...more,
})
/** Makes the place of the records ready, which some modes leave to the JavaScript. */
const FIRST = call("intent create --objective 'Be first' --criterion 'it is fast'", {
  as: "first",
  handed: "either",
})
const handed = (line: string, more: Omit<Call, "words"> = {}) =>
  call(line, { ...more, handed: true })

const environment = (more: Env = {}): Env => ({
  PATH: `${join(root, "bin")}:${process.env["PATH"]}`,
  HOME: join(root, "home"),
  TMPDIR: root,
  HOLYAGENT_TELEMETRY: "off",
  CLAUDE_CODE_SESSION_ID: "s1",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_ALLOW_PROTOCOL: "file",
  GIT_AUTHOR_DATE: DATE,
  GIT_COMMITTER_DATE: DATE,
  ...more,
})

const git = (...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(join(root, "project")).env(environment()).quiet()

/** An empty repository with a remote, a person to commit as, and a `gh` that answers for GitHub. */
const make = async (mode?: Mode) => {
  for (const name of await readdir(root)) await rm(join(root, name), { recursive: true })
  await mkdir(join(root, "home"), { recursive: true })
  await mkdir(join(root, "project/src"), { recursive: true })
  await mkdir(join(root, "remote"))
  await Bun.write(
    join(root, "home/.gitconfig"),
    "[user]\n\tname = Octo\n\temail = 42+octo@users.noreply.github.com\n[init]\n\tdefaultBranch = main\n[commit]\n\tgpgsign = false\n",
  )
  const pull = {
    number: 7,
    html_url: "https://github.com/octo/project/pull/7",
    head: { ref: "main" },
  }
  await Bun.write(
    join(root, "bin/gh"),
    `#!/bin/sh\nprintf '%s ' "$@" >> ${root}/gh-calls\ncat >> ${root}/gh-calls\necho '${JSON.stringify(pull)}'\n`,
  )
  await chmod(join(root, "bin/gh"), 0o755)
  await Bun.write(
    join(root, "plugin/scripts/script"),
    `#!/bin/sh\n: > ${root}/asked\nexec ${process.execPath} ${BUNDLE} "$@"\n`,
  )
  await chmod(join(root, "plugin/scripts/script"), 0o755)
  await Bun.write(join(root, "plugin/scripts/version.txt"), "9.9.9\n")
  await $`git init -q --bare`.cwd(join(root, "remote")).env(environment()).quiet()
  await git("init", "-q")
  await Bun.write(join(root, "project/src/a.txt"), "a\n")
  await git("add", ".")
  await git("commit", "-q", "-m", "x")
  await git("remote", "add", "origin", join(root, "remote"))
  if (mode !== undefined) await git("config", "holyagent.stateMode", mode)
}

const start = async (
  command: ReadonlyArray<string>,
  words: ReadonlyArray<string>,
  { stdin = "", env, cwd = "" }: Partial<Call>,
) => {
  const ran = await $`${command} ${words} < ${new Response(stdin)}`
    .cwd(join(root, "project", cwd))
    .env(environment(env))
    .quiet()
    .nothrow()
  return { code: ran.exitCode, stdout: ran.stdout.toString(), stderr: ran.stderr.toString() }
}

/** The command line of a side as its caller starts it. */
const commandOf = (side: Side) => {
  const script = join(root, "plugin/scripts/script")
  return side === "JavaScript" ? [script] : [program, "cli", join(root, "data"), script, "--"]
}

/** Runs the calls by one side in a new project, and tells all that came of them. */
const play = async (side: Side, calls: ReadonlyArray<Call>, mode?: Mode) => {
  await make(mode)
  const names = new Map<string, string>()
  const ids: Array<string> = []
  const by: Array<Side> = []
  const told: Array<unknown> = []
  for (const each of calls) {
    for (const [name, text] of Object.entries(each.files ?? {}))
      await Bun.write(join(root, "project", name), text)
    const words = each.words.map((word) =>
      word.replaceAll(/\$([a-z]\w*)/g, (_, name: string) => names.get(name) ?? name),
    )
    await rm(join(root, "asked"), { force: true })
    const ran = await start(commandOf(side), words, each)
    by.push((await Bun.file(join(root, "asked")).exists()) ? "JavaScript" : "Blood")
    for (const [whole, id = ""] of ran.stdout.matchAll(ID)) {
      if (!ids.includes(id)) ids.push(id)
      if (each.as !== undefined && !names.has(each.as)) names.set(each.as, whole)
    }
    told.push({ words: each.words, ...ran })
  }
  const place = stateFolder(root, mode)
  const log = async (branch: string) =>
    (await git("log", "--format=%an <%ae> %cn <%ce> %B", "--name-status", branch).nothrow()).text()
  const left = {
    records: await filesIn(place),
    notes: await filesIn(join(root, "home/.holyagent")),
    settings: (await git("config", "--local", "--list")).text(),
    global: await readFile(join(root, "home/.gitconfig"), "utf8"),
    status: (await git("status", "--porcelain")).text(),
    approvals: await readFile(
      join(root, "project/.git/holyagent/hillclimb-approvals.json"),
      "utf8",
    ).catch(() => ""),
    skills: [
      await filesIn(join(root, "project/.claude")),
      await filesIn(join(root, "project/.agents")),
    ],
    exclude: await readFile(join(root, "project/.git/info/exclude"), "utf8").catch(() => ""),
    log: await log("main"),
    // The names of files of one commit are in the order of random ids.
    state: (await log("holyagent/state")).split("\n").toSorted(),
    remote: (
      await $`git for-each-ref --format=${"%(refname)"}`
        .cwd(join(root, "remote"))
        .env(environment())
        .quiet()
    ).text(),
    github: await readFile(join(root, "gh-calls"), "utf8").catch(() => ""),
  }
  return {
    by,
    result: steady({ told, left }, ids) as {
      told: Array<{ stdout: string }>
      left: Record<string, unknown>
    },
  }
}

/** Holds both sides against each other, and against who has to answer. */
const both = async (calls: ReadonlyArray<Call>, mode?: Mode) => {
  const javascript = await play("JavaScript", calls, mode)
  const blood = await play("Blood", calls, mode)
  expect(blood.result).toEqual(javascript.result)
  const wrong = calls.flatMap((each, i) =>
    each.handed === "either" || blood.by[i] === (each.handed ? "JavaScript" : "Blood")
      ? []
      : [`${blood.by[i]}: ${each.words.join(" ")}`],
  )
  expect(wrong).toEqual([])
  return blood.result
}

const REPORT = `All of it works.

evidence:
works: ran it
1. The second one: seen in the log
diff-file: a.diff
c1: measured
`

const PLAN =
  "assignment create --role-task Worker.implementation --ownership-path src --criterion blocking:behavior:works"

describe.each(MODES)("in the mode %s", (mode) => {
  test("an Intent from its start to its end", () =>
    both(
      [
        FIRST,
        call("intent close --reason 'it was'"),
        call(
          "intent create --objective 'Search  is\n fast' --ship 0.9.0 --requirement one --requirement=two --criterion '[metric|p95 -10%|p95 -20%] p95 of /search' --criterion 'no: errors' --addition '[check] it holds:guardrail' --assumption 'a cache'",
          { as: "fast" },
        ),
        call("intent create --objective 'Another in ~/work'", { as: "other" }),
        call("intent list"),
        call("intent use $fast"),
        call("intent show"),
        call("intent show --status"),
        call("intent update --status 'first line\nsecond line\n'"),
        call("intent show --status"),
        call(
          "intent update --add-status-line third --remove-status-line-at 1 --replace-status-line '2=2nd'",
        ),
        call("intent update $other --requirement three --add-requirement four --ship future"),
        call(
          "intent update $other --clear-requirements --requirement 'only this' --clear-ship --full",
        ),
        call(
          "intent update --material --edit-criterion 'c1=[metric|p95 -30%] p95 of /find' --remove-criterion c2 --criterion 'a new one'",
        ),
        handed("intent update --edit-criterion 'c1=other words'"),
        call("intent update --assumption x --remove-assumption 'a cache'"),
        call(
          "intent update $fast --objective 'All at once' --add-status-line x --ship whenever --add-requirement y --criterion a --addition b:checkable --edit-criterion 'c3=[rubric]' --remove-criterion c1 --assumption z --remove-assumption-at 1 --material",
        ),
        call("intent baseline --summary 'p95 is 80 ms' --evidence 'bench.txt'"),
        handed("intent baseline --summary again --evidence again"),
        call("intent snooze --stops 3 --user-answer ' later '"),
        call("intent park --reason 'waits for hardware' --user-answer 'yes, park it'"),
        call("intent list"),
        call("intent resume $fast"),
        handed("intent show intent-nobody"),
        call("intent close --reason 'done here' --cancel 'not needed'"),
        call("intent reopen $fast"),
        call("intent use $other"),
        call("status"),
        call("reconcile"),
      ],
      mode,
    ))

  test("an Assignment from its plan to its acceptance", () =>
    both(
      [
        FIRST,
        call(
          `${PLAN} --criterion 'advisory:tests:The second one: has a colon' --objective 'Write it' --scope src --constraint 'no network' --evidence diff-file --serves c1 --role 'parser writer for the search'`,
          { as: "one" },
        ),
        call(`${PLAN} --objective 'Write more' --dependency $one --id-only`, { as: "two" }),
        call(
          `assignment create --role-task Reviewer.code --objective 'Review it' --criterion 'Advisory:scope:reads well' --independent-from $one`,
          { as: "review" },
        ),
        call(
          "assignment update $two --add-scope 'src/a.txt' --replace-criterion '1=blocking:style:reads well' --objective 'Write even more'",
        ),
        call("assignment update $two --clear-follow-up-of --screen --full"),
        call(
          "assignment update $two --role 'tester for all' --add-constraint a --add-evidence b --add-ownership-path lib/ --remove-dependency $one --add-independent-from $one --add-serves c1 --follow-up-of $one --no-screen",
        ),
        call(
          "assignment update $two --remove-serves c1 --add-dependency $one --remove-independent-from-at 1 --clear-follow-up-of",
        ),
        call("assignment list"),
        call("assignment list --kind reader"),
        call("assignment list --role SEARCH --all --full"),
        call("assignment list --state Running"),
        handed("assignment start $review"),
        handed("assignment start $two"),
        call("assignment start $one", { cwd: "src" }),
        call("reconcile"),
        call("status"),
        call("assignment show $one"),
        call("assignment show $one --full"),
        handed("assignment record $one --agent a1"),
        handed("assignment raise $one --reason why"),
        call(
          "assignment close $one --outcome success --report-file report.txt --accept 'It works'",
          {
            files: { "report.txt": REPORT.replace("diff-file: a.diff\n", "") },
            handed: true,
          },
        ),
        call(
          "assignment close $one --outcome success --report-file report.txt --accept 'It works'",
          {
            files: { "report.txt": REPORT },
          },
        ),
        call("assignment show $one --full"),
        call("assignment start $two --work-tree ."),
        call("assignment snooze $two --stops 2 --user-answer ok"),
        call("assignment close $two --outcome Failure --report-file report.txt"),
        handed("assignment close $two --outcome stopped"),
        call("assignment close $review --outcome stopped"),
        call("intent update --material --requirement 'one more'"),
        call("assignment accept $one --rationale 'it still holds' --carry-forward"),
        handed("assignment accept $one --rationale 'it still holds' --carry-forward"),
        handed("assignment close assignment-nobody --outcome stopped"),
        call("intent show"),
        call("status"),
      ],
      mode,
    ))

  test("an Assignment of an agent", () => {
    const review = (name: string) =>
      call(
        `assignment create --role-task Reviewer.code --objective '${name}' --criterion blocking:behavior:works --evidence diff-file`,
        { as: name },
      )
    const spent = JSON.stringify({ type: "assistant", message: { usage: { output_tokens: 1 } } })
    return both(
      [
        FIRST,
        review("one"),
        review("two"),
        review("three"),
        handed("assignment dispatch --id $one"),
        handed("assignment dispatch --id $two"),
        handed("assignment dispatch --id $three"),
        call("assignment raise $one --reason 'a subtle case'"),
        call("assignment record $one --agent a1"),
        call("assignment record $one --agent a1"),
        call("assignment record $two --failed"),
        handed("assignment record $three --agent a3 --type holyagent:heavy-reader"),
        handed("assignment record $three --agent thread:delegated-task:1"),
        call("assignment record $three --agent a3"),
        call("reconcile"),
        call("assignment show $one --full"),
        call("assignment close $one --outcome success --report-file report.txt", {
          files: { "report.txt": "Done, though not yet shown.\n" },
        }),
        handed("assignment accept $one --rationale fine"),
        call("assignment accept $one --rationale fine --report-file report.txt", {
          files: { "report.txt": REPORT },
        }),
        // What the agent spent is measured from what Claude Code kept of it.
        handed("assignment close $three --outcome success --report-file report.txt", {
          files: { "../home/.claude/projects/p/s1/subagents/agent-a3.jsonl": `${spent}\n` },
        }),
        call("assignment accept $three --rationale fine"),
        call("assignment show $three"),
        call("assignment list --full"),
        call("status"),
      ],
      mode,
    )
  })

  test("a commit and a pull request, on the Intent in use or on none", () =>
    both(
      [
        call("vcs commit -m 'before any record' -- src", {
          handed: "either",
          files: { "src/a.txt": "b\n" },
        }),
        FIRST,
        call("vcs commit -m 'Change a' -m 'As it was wrong.' -- src/a.txt", {
          files: { "src/a.txt": "c\n" },
        }),
        call("vcs commit -m 'Change nothing' -- src/a.txt"),
        call("vcs commit -m 'As the user asked' -- src/a.txt", { files: { "src/a.txt": "d\n" } }),
        call("vcs commit -m 'Change a again' -- src/a.txt", {
          env: { GIT_AUTHOR_NAME: "Claude", GIT_AUTHOR_EMAIL: "noreply@anthropic.com" },
        }),
        call("vcs commit --message='Add b' -- src/b.txt src/a.txt", {
          files: { "src/b.txt": "b\n" },
        }),
        call("vcs pr --base main --title 'Add b'"),
        call("intent show"),
        call("intent create --objective 'And another'"),
        call("intent close --reason done"),
        call("intent close --reason done"),
        call("vcs commit -m 'Change a again' -- src/a.txt", { files: { "src/a.txt": "e\n" } }),
      ],
      mode,
    ))
})

/** The work tree with a definition, and what another call changes of it. */
const DEFINED = { files: { "climb.md": CLIMB } }
const RECORD = ".holyagent/hillclimbs/fast-search.json"
const SKILL = ".claude/skills/hillclimb-fast-search/SKILL.md"

describe.each(MODES)("a hillclimb in the mode %s", (mode) => {
  test("from its definition to its end", () =>
    both(
      [
        FIRST,
        call("hillclimb list"),
        call("hillclimb save --from climb.md", DEFINED),
        call("hillclimb save --from climb.md"),
        call("hillclimb list"),
        call("hillclimb show fast-search"),
        call("hillclimb start fast-search"),
        call("intent show"),
        call("hillclimb save --from climb.md", {
          files: { "climb.md": CLIMB.replace("two hours", "one hour") },
        }),
        handed("hillclimb save --from climb.md", {
          files: { "climb.md": CLIMB.replace("two hours", "a day"), [SKILL]: "mine\n" },
        }),
        call("hillclimb show fast-search"),
        call("hillclimb remove fast-search"),
        handed("hillclimb remove fast-search"),
        handed("hillclimb show fast-search"),
        call("hillclimb list"),
      ],
      mode,
    ))
})

test("a hillclimb from elsewhere becomes a skill only with the words of the person", async () => {
  const changed = CLIMB.replace("two hours", "one hour")
  const saved = await both([
    FIRST,
    call("state mode work --scope clone"),
    call("hillclimb save --from climb.md", DEFINED),
  ])
  const record = JSON.parse(
    (saved.left["records"] as Record<string, string>)["hillclimbs/fast-search.json"] ?? "",
  ) as Record<string, unknown>
  const foreign = {
    [RECORD]: `${JSON.stringify({ ...record, createdAt: `${DATE.slice(0, -1)}.000Z`, updatedAt: `${DATE.slice(0, -1)}.000Z`, stop: { ceiling: "from elsewhere" } }, undefined, 2)}\n`,
  }
  const { told, left } = await both(
    [
      FIRST,
      call("hillclimb save --from climb.md", { files: { "climb.md": changed } }),
      call("hillclimb show fast-search", { files: foreign }),
      handed("hillclimb start fast-search"),
      handed("hillclimb approve fast-search"),
      handed("hillclimb approve fast-search --user-answer ' '"),
      call("hillclimb list"),
      call("hillclimb approve fast-search --user-answer ' yes, use it '"),
      call("hillclimb approve fast-search --user-answer again"),
      call("hillclimb start fast-search"),
    ],
    "work",
  )
  expect(told[2]?.stdout).toContain("state: pending")
  expect(told[6]?.stdout).toContain("pending")
  expect(told[7]?.stdout).toContain("state: approved")
  expect(left["approvals"]).toContain('"answer": "yes, use it"')
})

test("records a pull request on the Intent in use", async () => {
  const url = "git@github.com:octo/project.git"
  const after = async (side: Side) => {
    await make("local")
    await git("remote", "set-url", "origin", url)
    const command = commandOf(side)
    const said = []
    for (const line of [
      FIRST,
      call("vcs pr --base main --title 'Add b' --body 'Because.'"),
      call("vcs pr --update 7 --title 'Add c'"),
      call("vcs pr --base main --title 'As the user asked'"),
      call("intent show"),
    ])
      said.push(await start(command, line.words, {}))
    const ids = [...(said[0]?.stdout ?? "").matchAll(ID)].map(([, id = ""]) => id)
    return steady({ said, calls: await readFile(join(root, "gh-calls"), "utf8") }, ids)
  }
  const javascript = await after("JavaScript")
  expect(await after("Blood")).toEqual(javascript)
})

test("the hooks of the repository run, and one that refuses stops the commit", async () => {
  const hook = (text: string) => ({ ".hooks/pre-commit": `#!/bin/sh\n${text}\n` })
  const calls = [
    FIRST,
    call("vcs commit -m 'Change a' -- src/a.txt", {
      files: { "src/a.txt": "b\n", ...hook("echo no $GIT_EDITOR >&2; exit 1") },
    }),
    call("vcs commit -m 'Change a' -- src/a.txt", { files: hook("echo ran >> src/hook.log") }),
  ]
  const seen = async (side: Side) => {
    await make("local")
    await git("config", "core.hooksPath", ".hooks")
    const said = []
    for (const { words, files = {} } of calls) {
      for (const [name, text] of Object.entries(files)) {
        await Bun.write(join(root, "project", name), text)
        if (name.startsWith(".hooks")) await chmod(join(root, "project", name), 0o755)
      }
      said.push(await start(commandOf(side), words, {}))
    }
    const ids = [...(said[0]?.stdout ?? "").matchAll(ID)].map(([, id = ""]) => id)
    return steady({ said, hook: await readFile(join(root, "project/src/hook.log"), "utf8") }, ids)
  }
  const javascript = await seen("JavaScript")
  expect(await seen("Blood")).toEqual(javascript)
})

test("where the records are, the way to their remote and the notes of the machine", async () => {
  const mode = await both([
    call("state mode"),
    call("state branch"),
    FIRST,
    call("state sync"),
    call("state mode work --scope clone"),
    call("state sync"),
    call("state mode local --scope clone"),
    call("state branch 'no branch'"),
    call("state branch records --scope clone"),
    call("state branch holyagent/state --scope clone"),
    call("state mode branch"),
    call("note add 'keep the build  ' --path ../build", { cwd: "src" }),
    call("note add another"),
    call("intent show"),
    call("note list"),
    handed("note remove note-nobody"),
  ])
  expect(mode.told[0]?.stdout).toContain("local")
})

test("carries the branch of the records to its remote and back", () =>
  both(
    [
      FIRST,
      call("state sync"),
      call("state sync"),
      call("intent update --status one"),
      call("state sync"),
      call("state branch other"),
    ],
    "branch",
  ))

test("has the hints and the exit codes that the JavaScript has", async () => {
  const text = await Bun.file(join(import.meta.dir, "../../../pkg/core/blood/failure.blood")).text()
  const tags = [...text.matchAll(/^ {8}\.\w+.* => "(\w+)"$/gm)].map(([, tag = ""]) => tag)
  expect(tags.length).toBeGreaterThan(20)
  const wrong = /fn is_wrong_request[^}]*?\{([\s\S]*?)\n\}/.exec(text)?.[1] ?? ""
  for (const tag of [
    ...tags,
    "StateLocked",
    "StateIo",
    "StateSyncRefused",
    "StateModeRefused",
    "StateConfigReadOnly",
  ]) {
    const { hint, code } = describeFailure(
      { _tag: tag, message: "", id: "$id" },
      { ...CLAUDE_WORDS },
    )
    // The agent's command line has its own hint for these two, which it leaves to the JavaScript to tell.
    if (tag !== "InvalidDraft" && tag !== "InsufficientAcceptance")
      expect(text).toContain(`"${hint}"`)
    if (tags.includes(tag)) expect([tag, wrong.includes(`.${tag}`) ? 2 : 3]).toEqual([tag, code])
  }
})

// What a call that is not right to the letter leaves to the JavaScript, with what it needs on the
// standard input still there.
const WRONG: ReadonlyArray<Call> = [
  handed("intent"),
  handed("intent nothing"),
  handed("intent create"),
  handed("intent create --help"),
  handed("intent create --objective"),
  handed("intent create --objective --ship 1.0.0"),
  handed("intent create --objective ' '"),
  handed("intent create --objective x --ship soon"),
  handed("intent create --objective x --addition 'y'"),
  handed("intent create --objective x --objective y"),
  handed("intent create --input -", { stdin: '{"objective":"From the input"}' }),
  handed("intent update"),
  handed("intent update --add-assumption x"),
  handed("intent update --clear-ship --ship 1.0.0"),
  handed("intent update --edit-criterion 'x'"),
  handed("intent snooze --stops 0 --user-answer x"),
  handed("intent show a b"),
  handed("intent show --stat"),
  handed(
    "assignment create --role-task implementation --objective x --criterion blocking:tests:y --ownership-path src",
  ),
  handed("assignment create --role-task Worker.implementation --objective x --criterion y"),
  handed(
    "assignment create --role-task Worker.implementation --objective x --criterion blocking:tests:y --ownership-path /etc",
  ),
  handed(
    "assignment create --role-task Worker.implementation --objective x --criterion blocking:tests:y",
  ),
  handed(
    "assignment create --role-task Reviewer.code --objective x --criterion blocking:tests:y --role ' '",
  ),
  handed(
    "assignment create --role-task Reviewer.code --objective x --criterion blocking:tests:y --scope ''",
  ),
  handed(
    "assignment create --role-task Reviewer.code --objective x --criterion blocking:tests:y --serves c0",
  ),
  handed("intent update --requirement ' '"),
  handed("intent update --status ''"),
  handed("intent update --objective ' ' --edit-criterion c9=x"),
  handed("intent baseline --summary x --evidence y --sha ' '"),
  handed("intent use Intent-1"),
  handed("assignment update assignment-a1"),
  handed("assignment close assignment-a1 --outcome done"),
  handed("assignment close assignment-a1 --outcome success"),
  handed("assignment close assignment-a1 --outcome success --report-file nowhere.txt"),
  handed("assignment close assignment-a1 --outcome stopped --accept x"),
  handed("assignment record assignment-a1"),
  handed("assignment record assignment-a1 --agent x --failed"),
  handed("assignment list --state Done"),
  handed("status --full"),
  handed("status --help"),
  handed("state mode elsewhere"),
  handed("state mode --scope all"),
  handed("state sync now"),
  handed("note add ' '"),
  handed("vcs commit -m x"),
  handed("vcs commit -- src"),
  handed("vcs commit -m '  ' -- src"),
  handed("vcs pr --title x"),
  handed("vcs pr --base main --title x --body a --body-file b"),
  handed("vcs pr --update 0"),
  handed("hillclimb"),
  handed("hillclimb save"),
  handed("hillclimb save --from nowhere.md"),
  handed("hillclimb show"),
  handed("hillclimb start a b"),
  handed("hillclimb approve x --user-answer yes"),
  handed("operation pi status"),
]

test("leaves a wrong call to the JavaScript", () => both([FIRST, ...WRONG], "local"))

test("does nothing for a call it leaves to the JavaScript, and reads none of its input", async () => {
  const seen: Array<string> = []
  await make("local")
  await start(commandOf("JavaScript"), FIRST.words, {})
  const whole = async () => ({
    project: await filesIn(join(root, "project")),
    home: await filesIn(join(root, "home")),
  })
  const before = await whole()
  await Bun.write(join(root, "plugin/scripts/script"), '#!/bin/sh\necho "asked"\ncat\n')
  for (const { words } of WRONG) {
    const { stdout, stderr, code } = await start(commandOf("Blood"), words, { stdin: "the input" })
    if (stdout !== "asked\nthe input" || stderr !== "" || code !== 0)
      seen.push(`${words.join(" ")}: ${stdout}${stderr}`)
  }
  expect(seen).toEqual([])
  expect(await whole()).toEqual(before)
})
