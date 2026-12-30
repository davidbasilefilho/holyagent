import { describe, expect, test } from "bun:test"
import { chmod, readFile } from "node:fs/promises"
import { join } from "node:path"

import { FinishedPartWaits, VersionRefused } from "../../../pkg/core/src/domain/errors.ts"
import { CLAUDE_WORDS } from "../../../pkg/core/src/domain/host.ts"
import { describeFailure } from "../../../pkg/runtime/src/cli/errors.ts"
import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import {
  both,
  call,
  type Call,
  commandOf,
  DATE,
  FIRST,
  git,
  handed,
  inProjects,
  make,
  root,
  type Side,
  start,
} from "./calls.ts"
import { CLIMB, filesIn, ID, steady } from "./steady.ts"

// The commands about the records and version control. The packages have the rules of each change in
// their own tests; here is what the command line makes of them.
const MODES = ["local", "work", "branch"] as const

inProjects(await cliBundle("agent"))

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
        call("assignment dispatch --id $one"),
        call("assignment dispatch --id $two"),
        call("assignment dispatch --id $three"),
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
        call("assignment accept $one --rationale 'in clearer words' --report-file report.txt", {
          files: { "report.txt": `Clearer. ${REPORT}` },
        }),
        call("assignment show $one"),
        // What the agent spent is measured from what Claude Code kept of it.
        call("assignment close $three --outcome success --report-file report.txt", {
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

const SMALL = '{"intents":{"smallVersions":true}}'
const PERSON = "../home/.holyagent/config.json"
/** An Intent with a version and two requirements, and a finished Assignment. */
const HALF_DONE = [
  FIRST,
  call("intent create --objective 'Half done' --ship 0.9.0 --requirement one --requirement two", {
    as: "half",
  }),
  call(`${PLAN} --objective 'Write it'`, { as: "one" }),
  call("assignment start $one"),
  call("assignment close $one --outcome success --report-file r.txt", {
    files: { "r.txt": "Done.\n" },
  }),
]

test("where versions stay small, work takes no version and a finished part no new wish", async () => {
  const { told } = await both(
    [
      ...HALF_DONE,
      handed("intent create --objective 'With a version' --ship 1.0.0", {
        files: { [PERSON]: SMALL },
      }),
      handed("intent update --ship 1.0.0"),
      handed("intent update --requirement three"),
      handed("intent update --clear-requirements --requirement 1 --requirement 2 --requirement 3"),
      call("intent update --replace-requirement '1=in other words' --remove-requirement two"),
      call("intent update --clear-requirements --requirement 'in yet others'"),
      call("intent update --requirement three --person-insists"),
      call("intent update --status 'goes on'"),
      call("intent show"),
      call("intent create --objective 'Of its own' --ship future", { as: "own" }),
      call("intent update --requirement four"),
      call("intent update --ship whenever"),
    ],
    "local",
  )
  for (const at of [5, 6]) expect(told[at]?.stdout).toContain("VersionRefused")
  for (const at of [7, 8]) expect(told[at]?.stdout).toContain("FinishedPartWaits")
  expect(told[13]?.stdout).toContain("ship: 0.9.0")
  expect(told[13]?.stdout).toContain("three")
})

test("a project alone keeps nobody's versions small", () =>
  both(
    [
      ...HALF_DONE,
      call("intent update --requirement three --ship 1.0.0", {
        files: { ".holyagent/config.json": SMALL },
      }),
      call("intent create --objective 'With a version' --ship 1.0.0"),
    ],
    "local",
  ))

test("both versions refuse to let versions grow in the same words", async () => {
  const text = await Bun.file(join(import.meta.dir, "../../../pkg/state/refused.blood")).text()
  for (const refusal of [new VersionRefused(), new FinishedPartWaits()])
    expect(text).toContain(`"${refusal.message}"`)
})

test("facts about a person stay out of published records, and an answer says so", async () => {
  const { told, left } = await both(
    [
      FIRST,
      handed("intent update --status 'the build is in /home/grace/out/x'"),
      handed("hillclimb save --from climb.md", {
        files: { "climb.md": CLIMB.replace("two hours", "grace@navy.mil says so") },
      }),
      call("note add 'the build is in /home/grace/out/x'"),
      call(`${PLAN} --objective 'Write it'`, { as: "one" }),
      call("assignment start $one"),
      call("assignment close $one --outcome success --report-file r.txt --accept 'It works'", {
        files: { "r.txt": "evidence:\nworks: grace@navy.mil ran /home/grace/out/x\n" },
      }),
      call("assignment show $one --full"),
    ],
    "branch",
  )
  expect(told[1]?.stdout).toContain("PersonalFact")
  expect(told[1]?.stdout).toContain("holyagent-cli note add")
  expect(told[2]?.stdout).toContain("PersonalFact")
  expect(told[6]?.stdout).toContain("The report named an email address and a home folder")
  expect(told[7]?.stdout).toContain("[email] ran ~/out/x")
  expect(JSON.stringify([left["records"], left["state"]])).not.toMatch(/grace/)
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

const TWO_KINDS = "--criterion '[metric] p95' --criterion '[check] tests pass'"
const STRETCHED = '{"intents":{"requireStretch":true}}'
const SPARING = '{"intents":{"requireStretch":false}}'

test.each([
  ["no setting", {}, "off"],
  ["the person asking for it", { [PERSON]: STRETCHED }, "on"],
  ["the project asking for it", { ".holyagent/config.json": STRETCHED }, "on"],
  [
    "the project overruling the person",
    { [PERSON]: STRETCHED, ".holyagent/config.json": SPARING },
    "off",
  ],
] as const)("with %s, a run asks for the goals it needs", async (_, files, stretch) => {
  const { told } = await both(
    [
      FIRST,
      call("hillclimb save --from climb.md", { files: { ...DEFINED.files, ...files } }),
      call("hillclimb start fast-search"),
      call(`intent create --objective 'Faster' ${TWO_KINDS}`),
      call("intent baseline --summary '80 ms' --evidence b.txt"),
    ],
    "local",
  )
  const asked = stretch === "on" ? "set a target and a stretch on c1" : "set a target on c1"
  expect(told[2]?.stdout).toContain(asked)
  expect(told[4]?.stdout).toContain(`stretch: ${stretch}\n`)
  expect(told[4]?.stdout).toContain(`Now ${asked} with`)
})

test("a baseline asks for no goal that is set, and keeps a stretch nobody asked for", async () => {
  const { told } = await both(
    [
      FIRST,
      call("intent create --objective 'Faster' --criterion '[metric|70 ms|60 ms] p95'"),
      call("intent baseline --summary '80 ms' --evidence b.txt"),
    ],
    "local",
  )
  expect(told[2]?.stdout).toContain("60 ms")
  expect(told[2]?.stdout).not.toContain("next:")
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
    expect(said.map(({ stdout }) => stdout.includes("labels: hold"))).toEqual([
      false,
      false,
      true,
      false,
      false,
    ])
    return steady({ said, calls: await readFile(join(root, "gh-calls"), "utf8") }, ids)
  }
  const javascript = await after("JavaScript")
  expect(await after("Blood")).toEqual(javascript)
})

test("a long status ends at a line for who does not ask for all of it, and says its time", async () => {
  const steps = Array.from({ length: 40 }, (_, i) => `step ${i}: done and proven here`).join("\n")
  const { told } = await both(
    [
      FIRST,
      call(`intent update --status '${steps}'`),
      call("status"),
      call("intent show"),
      call("intent show --status"),
    ],
    "local",
  )
  expect(told[2]?.stdout).toMatch(/proven here \(rest: `holyagent-cli intent show --status`\)/)
  for (const { stdout } of told.slice(2, 4)) expect(stdout).toMatch(/statusAt[\s\S]*<time>/)
  expect(told[4]?.stdout).toBe(`${steps}\n`)
})

test("a commit goes to no Intent while another session uses the only open one", async () => {
  const mine = { env: { CLAUDE_CODE_SESSION_ID: "s2" } }
  const after = async (side: Side) => {
    await make("branch")
    await git("worktree", "add", "-q", join(root, "other"))
    await Bun.write(join(root, "other/src/a.txt"), "b\n")
    const said = []
    for (const { words, env, cwd } of [
      FIRST,
      call("vcs commit -m 'Not mine' -- src/a.txt", { ...mine, cwd: "../other" }),
      call("intent show"),
    ])
      said.push(await start(commandOf(side), words, { ...(env && { env }), ...(cwd && { cwd }) }))
    const ids = [...(said[0]?.stdout ?? "").matchAll(ID)].map(([, id = ""]) => id)
    return steady(said, ids) as Array<{ stdout: string }>
  }
  const javascript = await after("JavaScript")
  expect(await after("Blood")).toEqual(javascript)
  expect(javascript[1]?.stdout).toContain("intent use")
})

test("every work tree has the records after they leave the branch, and the branch keeps what changed since", async () => {
  const after = async (side: Side) => {
    await make("branch")
    await git("worktree", "add", "-q", join(root, "other"))
    const said = []
    for (const { words, cwd } of [
      FIRST,
      call("state mode local --scope clone"),
      call("intent show", { cwd: "../other" }),
      call("intent update --status 'changed there'", { cwd: "../other" }),
      call("state mode branch --scope clone"),
      call("intent show"),
    ])
      said.push(await start(commandOf(side), words, cwd === undefined ? {} : { cwd }))
    const ids = [...(said[0]?.stdout ?? "").matchAll(ID)].map(([, id = ""]) => id)
    return steady(said, ids) as Array<{ stdout: string }>
  }
  const javascript = await after("JavaScript")
  expect(await after("Blood")).toEqual(javascript)
  expect(javascript[2]?.stdout).toContain("Be first")
  expect(javascript[5]?.stdout).toContain("changed there")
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

test("an aim of a session is ended and shown in the next one, also to another session", async () => {
  const other = { env: { CLAUDE_CODE_SESSION_ID: "s2" } }
  const aim = (id: string, more: Readonly<Record<string, unknown>>) => ({
    [`../home/.holyagent/aims/${id}.json`]: `${JSON.stringify({ id, text: id, minutes: 5, ...more }, null, 2)}\n`,
  })
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
  const { told, left } = await both([
    call("aim start '  the login page ' --minutes 30", { as: "one" }),
    call("aim start 'its tests' --minutes=5", { as: "two" }),
    call("aim end"),
    call("aim start 'the docs' --minutes 7", other),
    handed("aim end $two", other),
    call("aim end $one", other),
    handed("aim end", { env: { CLAUDE_CODE_SESSION_ID: "" } }),
    call("aim start more --minutes 1", {
      env: { CLAUDE_CODE_SESSION_ID: "s3" },
      files: {
        ...aim("aim-old-forgotten", { session: "s3", startedAt: ago(1500) }),
        ...aim("aim-old-open", { session: "s3", startedAt: ago(90.2) }),
        ...Object.assign(
          {},
          ...Array.from({ length: 21 }, (_, i) =>
            aim(`aim-old-${i}`, {
              startedAt: ago(200 + i),
              endedAt: ago(100 + 2 * i),
            }),
          ),
        ),
      },
    }),
    handed("aim start x"),
    handed("aim start ' ' --minutes 3"),
    handed("aim start x --minutes 0"),
    handed("aim start x --minutes 1000000"),
  ])
  expect(told[0]?.stdout).toMatch(/^id: \S+\n$/)
  expect(told[1]?.stdout).toContain("the login page,30,0")
  expect(told[3]?.stdout).toContain("its tests,5,0")
  expect(told[3]?.stdout).not.toContain("open")
  expect(told[5]?.stdout).toContain("saidMinutes: 30\ntookMinutes: 0")
  expect(told[7]?.stdout).toContain("aim-old-open,aim-old-open,5,90")
  expect(told[7]?.stdout).toContain("aim-old-0,5,100")
  // The one that goes on, and those of the last 20 that ended which are not of this test's calls.
  const old = Object.keys(left["notes"] as object).filter((name) => name.includes("old"))
  expect(old.toSorted()).toEqual(
    ["open", ...Array.from({ length: 18 }, (_, i) => i)]
      .map((name) => `aims/aim-old-${name}.json`)
      .toSorted(),
  )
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
