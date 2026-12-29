import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, readFile, realpath, rename, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { withState } from "../../../apps/holyagent/tests/state.ts"
import { budgetBlock, pinnedBudget, writerBudget } from "../../core/src/domain/budget.ts"
import { RoleTask, routeFor, TIER_EFFORTS, TIER_MODELS } from "../../core/src/domain/route.ts"
import { slugOf } from "../../core/src/domain/slug.ts"
import { spawnProcess } from "../../core/src/platform/process.ts"
import { buildTrial } from "./build.ts"
import { change } from "./change.ts"

// The same changes by the package and by the JavaScript version, on equal projects and on one.
const root = join(import.meta.dir, "..")

type Side = "Blood" | "JavaScript"
const MODES = ["local", "branch"] as const
type Mode = (typeof MODES)[number] | "work"

// oxlint-disable-next-line typescript/no-explicit-any
type Input = any
/** A change, with `$x` for the id of the record that an earlier one called `x` made. */
type Step = readonly [name: string, input: Input, label?: string]

let trial: string
let remove: () => Promise<void>
beforeAll(async () => {
  ;({ trial, remove } = await buildTrial())
}, 300_000)

afterAll(() => remove())

let base: string
let project: string
let made: number
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-state-both-")))
  project = join(base, "project")
  made = 0
})

afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

const environment = (session = "s1") => ({
  PATH: process.env.PATH ?? "",
  HOME: join(base, "home"),
  TMPDIR: base,
  GIT_CONFIG_NOSYSTEM: "1",
  HOLYAGENT_TELEMETRY: "off",
  // As many writers as a case needs, whatever the machine has room for.
  HOLYAGENT_WRITER_BUDGET: "9",
  CLAUDE_CODE_SESSION_ID: session,
})

const git = (...args: ReadonlyArray<string>) =>
  $`git -c user.name=x -c user.email=x@example.com -c commit.gpgsign=false -c init.defaultBranch=main ${args}`
    .cwd(project)
    .env(environment())
    .quiet()

/** Makes the project anew at the same path, with its state made ready by the JavaScript version. */
const make = async (mode: Mode) => {
  if (made > 0) await rename(project, join(base, `earlier-${made}`))
  made += 1
  await mkdir(project, { recursive: true })
  await mkdir(join(base, "home"), { recursive: true })
  await git("init", "-q")
  await git("commit", "-q", "--allow-empty", "-m", "x")
  await git("config", "holyagent.stateMode", mode)
  const first = await change("intent.create", { objective: "Be first" }, project, environment())
  expect(first).toStartWith("done ")
  expect(await change("intent.close", { reason: "it was" }, project, environment())).toBe(first)
  return first.slice("done ".length)
}

const act = async (side: Side, name: string, input: Input, session?: string) => {
  if (side === "JavaScript") return change(name, input, project, environment(session))
  const said = await $`${trial} ${name} ${JSON.stringify(input)}`
    .cwd(project)
    .env({ ...environment(session), PWD: project })
    .text()
  return said.trimEnd()
}

const write = (path: string, value: unknown) =>
  Bun.write(path, `${JSON.stringify(value, undefined, 2)}\n`)

/** Where the project keeps its state, as the name of the state work tree is the one of its branch. */
const stateOf = (mode: Mode) =>
  join(project, mode !== "branch" ? "" : ".git/holyagent/holyagent-state-c9bdc9d6fc", ".holyagent")

const ID = /\b(intent|assignment|branch|pull)-([0-9a-z]{9}-[0-9a-z]{4})\b/g

/**
 * Every file of the state, and the history of its branch, with equal names for random ids and
 * times.
 */
const seen = async (mode: Mode, names: ReadonlyMap<string, string>) => {
  const folder = stateOf(mode)
  const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
  const texts = await Promise.all(
    files.map(async (name) => [name, await readFile(join(folder, name), "utf8")] as const),
  )
  const known = new Map(names)
  // A commit and a pull request are only named in their own files.
  for (const [name, text] of texts) {
    const row = name.startsWith("intents/") ? JSON.parse(text) : {}
    if (typeof row.id === "string" && !known.has(row.id))
      known.set(row.id, `<${row.commit ?? row.number ?? row.objective}>`)
  }
  const plain = (text: string) => {
    let out = text.replace(ID, (id) => known.get(id) ?? "<?>")
    for (const [id, name] of known) out = out.replaceAll(id.slice(id.indexOf("-") + 1), name)
    return out.replace(/\d{4}-\d\d-\d\dT[\d:]+\.\d{3}Z/g, "<time>")
  }
  const history =
    mode !== "branch"
      ? ""
      : (await git("log", "--format=%an <%ae> %cn %s", "--name-status", "holyagent/state")).text()
  return {
    files: Object.fromEntries(
      texts
        .map(([name, text]) => [plain(name), plain(text)] as const)
        .toSorted(([a], [b]) => (a < b ? -1 : 1)),
    ),
    // The order of the files of one commit is the one of their random names.
    history: plain(history)
      .split(/\n(?=\S+ <)/)
      .map((entry) => entry.split("\n").toSorted()),
    status:
      mode !== "branch"
        ? ""
        : plain((await git("-C", join(folder, ".."), "status", "--porcelain")).text()),
  }
}

/** An input that is not even read as one, for which each version has its own words. */
const SHAPE =
  /^refused (Expected |ship must be |a text is blank|ship is no |the input|the snooze is |Successful work needs )/

/** `@project` and `@home` in an input stand for the folders. */
const filled = (input: Input, ids: ReadonlyMap<string, string>) =>
  JSON.parse(
    JSON.stringify(input)
      .replaceAll(/\$([a-z]\w*)/g, (_, label) => ids.get(label) ?? label)
      .replaceAll("@project", project)
      .replaceAll("@home", join(base, "home")),
  )

/** Makes the changes on a new project and gives the answers and what they left. */
const play = async (
  sideOf: (index: number) => Side,
  mode: Mode,
  steps: ReadonlyArray<Step>,
  ready: () => Promise<void> = async () => {},
) => {
  const ids = new Map([["first", await make(mode)]])
  await ready()
  const said: Array<string> = []
  for (const [index, [name, input, label]] of steps.entries()) {
    if (name === "note") {
      // What the launch hook leaves when it cannot wait for the lock.
      const note = filled(input, ids)
      await write(join(stateOf(mode), `local/launches/${note.assignmentId}.json`), note)
      continue
    }
    if (name === "work tree") {
      await git("worktree", "add", "-q", "--detach", input)
      continue
    }
    const answer = await act(sideOf(index), name, filled(input, ids))
    const id = /^done (\S+)$/.exec(answer)?.[1]
    if (label !== undefined && id !== undefined) ids.set(label, id)
    let plain = SHAPE.test(answer) ? "refused the input" : answer
    for (const [called, id] of ids) plain = plain.replaceAll(id, `$${called}`)
    said.push(`${name}: ${plain}`)
  }
  const names = new Map([...ids].map(([label, id]) => [id, `<${label}>`]))
  return { said, ...(await seen(mode, names)) }
}

const criteria = [
  { text: "It works", blocking: true, dimension: "behavior" },
  { text: "It is short", blocking: false, dimension: "tests" },
]
const task = (more: Input = {}) => ({
  intentId: "$a",
  roleTask: "Worker.implementation",
  objective: "Write the part",
  criteria,
  ownershipPaths: ["src"],
  ...more,
})
const agent = (agentId: string) => ({
  agentId,
  model: "opus",
  effort: "low",
  tier: "default",
  kind: "writer",
})
const held = {
  rationale: "Read and run in ~/x",
  criteria: [{ criterion: "It works", support: "ran it" }],
}
const step = (role: string) => ({
  member: "codex",
  role,
  launch: {
    host: "codex",
    provider: "openai",
    model: "gpt",
    effort: "high",
    profile: "normal",
  },
  startedAt: "2026-01-02T03:04:05.000Z",
  outcome: "accepted",
  result: "Good.",
})

/** The life of a piece of work, with the changes that the rules refuse on the way. */
const LIFE: ReadonlyArray<Step> = [
  ["intent.update", { status: "nothing is open" }],
  ["intent.reopen", {}],
  ["intent.create", { objective: "  " }],
  [
    "intent.create",
    {
      objective: "  Ação: “faça” isso, já!\nSecond line of it",
      requirements: ["Keep it out", 'é \u0001\b\f\t \\ / \u2028 "q" \u007f 😀'],
      ship: "0.5.3",
      criteria: [
        { text: "Fast", target: "5 ms", stretch: "2 ms" },
        { text: "Pretty", kind: "rubric" },
      ],
      additions: [{ text: "Safe", why: "guardrail" }],
      assumptions: ["one", "two"],
    },
    "a",
  ],
  ["intent.create", { objective: "x", criteria: [{ text: "Same" }, { text: "Same" }] }],
  ["intent.create", { objective: "x", additions: [{ text: "Why not" }] }],
  ["intent.create", { objective: "x", ship: "some day" }],
  ["intent.create", { objective: "Another", ship: "whenever" }, "b"],
  ["intent.use", { id: "intent-000000000-0000" }],
  ["intent.use", { id: "$a" }],
  ["intent.close", { reason: " " }],
  ["intent.update", { status: "Line 1\nLine 2\nLine 3" }],
  [
    "intent.update",
    { editStatus: { replace: [{ at: 2, with: "New 2" }], remove: [1], add: ["4"] } },
  ],
  ["intent.update", { status: "x", editStatus: { add: ["y"] } }],
  ["intent.update", { editRequirements: { remove: ["Keep it out"], add: ["Third"] } }],
  ["intent.update", { editRequirements: { remove: [9] } }],
  ["intent.update", { editRequirements: { add: [] } }],
  ["intent.update", { id: "$b", ship: "future", objective: "Another one", assumptions: ["three"] }],
  ["intent.update", { criteria: [{ text: "More" }] }],
  ["intent.baseline", { id: "$b", summary: "s", evidence: "e" }],
  ["intent.baseline", { summary: "It takes 9 ms", evidence: "timed", sha: "abc1234" }],
  ["intent.baseline", { summary: "Again", evidence: "timed" }],
  ["assignment.create", task({ ownershipPaths: [] })],
  ["assignment.create", task({ ownershipPaths: ["../out", "/etc", "a//b", "a?b", "x."] })],
  ["assignment.create", task({ criteria: [criteria[0], criteria[0]] })],
  ["assignment.create", task({ evidence: ["log", "log"] })],
  ["assignment.create", task({ serves: ["c9"] })],
  ["assignment.create", task({ dependencies: ["assignment-000000000-0000"] })],
  ["assignment.create", task({ intentRevision: 7 })],
  [
    "assignment.create",
    task({
      role: "Part  builder for the state",
      scope: ["one", "two"],
      constraints: ["none"],
      evidence: ["log"],
      ownershipPaths: ["src/", "docs/**"],
    }),
    "t",
  ],
  ["assignment.create", task({ objective: "Same files", ownershipPaths: ["src/deep"] }), "u"],
  [
    "assignment.create",
    task({ objective: "After it", ownershipPaths: ["lib"], dependencies: ["$t"] }),
    "v",
  ],
  [
    "assignment.create",
    task({
      roleTask: "Reviewer.code",
      objective: "Judge it",
      ownershipPaths: [],
      dependencies: ["$t"],
      independentFrom: ["$t"],
      screen: true,
    }),
    "r",
  ],
  ["assignment.update", { id: "$u", scope: { add: ["more"] }, objective: "Same files again" }],
  ["assignment.update", { id: "$t", dependencies: { add: ["$v"] } }],
  [
    "assignment.update",
    {
      id: "$t",
      criteria: {
        replace: [{ at: 2, with: { text: "Shorter", blocking: false, dimension: "tests" } }],
      },
    },
  ],
  ["assignment.dispatch", { id: "$v" }],
  ["assignment.dispatch", { id: "$t" }],
  ["assignment.dispatch", { id: "$t" }],
  ["assignment.dispatch", { id: "$u" }],
  ["assignment.start", { id: "$r" }],
  ["assignment.update", { id: "$t", objective: "Not now" }],
  ["assignment.close", { id: "$t", outcome: "success", report: "No agent" }],
  ["assignment.record", { id: "$t" }],
  ["assignment.dispatch", { id: "$t" }],
  ["assignment.record", { id: "$t", launch: { agentId: "a1", model: "gpt", effort: "low" } }],
  ["assignment.record", { id: "$t", launch: agent("a1") }],
  ["assignment.record", { id: "$t", launch: { ...agent("a2"), tier: "heavy", effort: "high" } }],
  ["assignment.raise", { id: "$t", reason: "It is hard" }],
  ["assignment.raise", { id: "$u", reason: "It is hard" }],
  ["assignment.snooze", { id: "$t", stops: 3, userAnswer: "leave it" }],
  ["assignment.snooze", { id: "$t", stops: 0, userAnswer: "leave it" }],
  ["assignment.council", { id: "$t", step: step("review") }],
  ["intent.council", { step: step("review") }],
  ["intent.council", { step: step("opine") }],
  ["intent.snooze", { stops: 2, userAnswer: "later" }],
  ["intent.park", { reason: "waits", userAnswer: "yes" }],
  ["intent.park", { reason: "waits", userAnswer: "yes" }],
  ["intent.snooze", { stops: 2, userAnswer: "later" }],
  ["intent.resume", {}],
  ["intent.resume", {}],
  ["commit", { branch: "feat/x", commit: "0123456789abcdef0123456789abcdef01234567" }],
  [
    "pull",
    { number: 12, url: "https://example.com/12", branch: "feat/x", base: "dev", created: true },
  ],
  ["pull", { number: 13, url: "https://example.com/13", branch: "feat/x", created: false }],
  ["intent.close", { reason: "too early" }],
  ["assignment.close", { id: "$t", outcome: "success", report: "  " }],
  ["assignment.close", { id: "$t", outcome: "success", report: "Done", accept: held }],
  ["assignment.close", { id: "$t", outcome: "success", report: "result: done\nlog: ok" }],
  ["assignment.close", { id: "$t", outcome: "success", report: "Better words" }],
  ["assignment.dispatch", { id: "$v" }],
  ["assignment.accept", { id: "$t", draft: { rationale: "r" } }],
  [
    "assignment.accept",
    {
      id: "$t",
      draft: {
        ...held,
        evidence: [
          { label: "log", support: "read" },
          { label: "no", support: "x" },
        ],
      },
    },
  ],
  [
    "assignment.accept",
    { id: "$t", draft: { ...held, evidence: [{ label: "log", support: "read" }] } },
  ],
  [
    "assignment.accept",
    { id: "$t", draft: { ...held, evidence: [{ label: "log", support: "read" }] } },
  ],
  ["assignment.update", { id: "$t", objective: "Wrote the part" }],
  ["assignment.start", { id: "$v" }],
  ["assignment.record", { id: "$v", launch: agent("a3") }],
  ["assignment.close", { id: "$v", outcome: "success", report: "By hand", accept: held }],
  ["assignment.dispatch", { id: "$u" }],
  ["assignment.record", { id: "$u", launch: agent("a4") }],
  ["assignment.close", { id: "$u", outcome: "errored", report: "It broke" }],
  ["assignment.close", { id: "$u", outcome: "stopped" }],
  ["assignment.close", { id: "$r", outcome: "failure" }],
  ["assignment.close", { id: "$r", outcome: "interrupted" }],
  ["intent.update", { material: true, objective: "It is more", criteria: [{ text: "More" }] }],
  [
    "assignment.create",
    task({ objective: "Late", ownershipPaths: ["late"], dependencies: ["$t"] }),
    "l",
  ],
  ["assignment.dispatch", { id: "$l" }],
  [
    "assignment.accept",
    { id: "$t", draft: { ...held, evidence: [{ label: "log", support: "read" }] } },
  ],
  [
    "assignment.accept",
    {
      id: "$t",
      draft: { ...held, carryForward: true, evidence: [{ label: "log", support: "read" }] },
    },
  ],
  ["assignment.dispatch", { id: "$l" }],
  ["intent.close", { reason: "over", cancel: "not needed" }],
  ["assignment.dispatch", { id: "$u" }],
  ["intent.update", { id: "$a", status: "It is over" }],
  ["intent.close", { reason: "Also over" }],
  ["intent.reopen", { id: "$a" }],
  ["intent.reopen", { id: "$a" }],
]

/** Paths of the machine in texts, a second work tree, notes of launches and other hosts. */
const PLACES: ReadonlyArray<Step> = [
  [
    "intent.create",
    {
      objective: "Fix @project/src/a.ts, (@home/notes) and x@home",
      requirements: [
        "see @project/",
        "see @project",
        "@home/.cache",
        "a@home-b @home2 @project-old/x",
      ],
      criteria: [{ text: "@home/x is there" }],
    },
    "a",
  ],
  ["intent.update", { status: "In @project/lib/b.ts\nat @home" }],
  ["work tree", ".trees/other"],
  ["assignment.create", task(), "t"],
  ["assignment.create", task({ objective: "Elsewhere" }), "u"],
  ["assignment.create", task({ objective: "In the way", ownershipPaths: ["src/x"] }), "v"],
  [
    "assignment.create",
    task({ roleTask: "Explorer.map", objective: "Look", ownershipPaths: [] }),
    "m",
  ],
  [
    "assignment.create",
    task({ roleTask: "Reviewer.security", objective: "Judge", ownershipPaths: [] }),
    "s",
  ],
  ["assignment.start", { id: "$u", workTree: "@project/nowhere" }],
  ["assignment.start", { id: "$u", workTree: "@project/.trees/other" }],
  ["assignment.dispatch", { id: "$t" }],
  ["assignment.dispatch", { id: "$v", workTree: "@project/.trees/other" }],
  [
    "note",
    {
      assignmentId: "$t",
      agentId: "n1",
      model: "opus",
      effort: "low",
      tier: "default",
      kind: "writer",
    },
  ],
  ["note", { assignmentId: "$m", agentId: "n2", model: "opus", effort: "low" }],
  ["intent.update", { status: "The note is in" }],
  [
    "assignment.close",
    { id: "$u", outcome: "success", report: "In @project/.trees/other/src", accept: held },
  ],
  ["assignment.dispatch", { id: "$v" }],
  ["assignment.dispatch", { id: "$m" }],
  [
    "assignment.record",
    { id: "$m", launch: { agentId: "c1", host: "codex", model: "gpt", effort: "high" } },
  ],
  ["assignment.dispatch", { id: "$s" }],
  ["assignment.record", { id: "$s", launch: { ...agent("n1"), kind: "reader", tier: "heavy" } }],
  ["assignment.record", { id: "$s", launch: { ...agent("n3"), kind: "reader", tier: "heavy" } }],
  ["assignment.close", { id: "$m", outcome: "failure", report: "No" }],
  [
    "assignment.create",
    task({ objective: "Then", ownershipPaths: ["src"], followUpOf: "$t" }),
    "w",
  ],
  ["assignment.close", { id: "$t", outcome: "success", report: "Done in @home", accept: held }],
  ["assignment.close", { id: "$v", outcome: "stopped", report: "" }],
  ["assignment.dispatch", { id: "$w" }],
  ["assignment.record", { id: "$w", launch: agent("n1") }],
]

/** Starts a program of a side that makes a change `times` times, `#` being the number of each. */
const start = (side: Side, name: string, input: Input, times: number, session: string) =>
  spawnProcess({
    cmd: [
      ...(side === "Blood" ? [trial] : [process.execPath, join(root, "tests/change.ts")]),
      name,
      JSON.stringify(input),
      String(times),
    ],
    cwd: project,
    env: { ...environment(session), PWD: project },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })

const doneIn = (text: string) => [...text.matchAll(/^done (\S+)$/gm)].map((found) => found[1] ?? "")

/** The records of a kind, by their ids. */
const records = async (mode: Mode, kind: "intent" | "assignment") => {
  const folder = stateOf(mode)
  const found = new Map<string, Input>()
  const pattern = kind === "intent" ? "intents/*/intent.json" : "intents/*/assignments/*.json"
  for await (const name of new Bun.Glob(pattern).scan({ cwd: folder })) {
    const row = JSON.parse(await readFile(join(folder, name), "utf8"))
    found.set(row.id, row)
  }
  return found
}

/** What git shows as written and not in a commit. */
const uncommitted = async (mode: Mode) => {
  if (mode === "local") return []
  const said = await git("-C", join(stateOf(mode), ".."), "status", "--porcelain", "-uall")
  // A writer killed within a write leaves its temporary file, which no reader takes for a record.
  return said
    .text()
    .split("\n")
    .filter((line) => line !== "" && !/^\?\? .*(?:\.tmp|\.blood-tmp-\d+-\d+)$/.test(line))
}

describe.each(MODES)("in the mode %s", (mode) => {
  test.each([
    ["life", LIFE],
    ["places", PLACES],
  ])(
    "the same changes leave the same files and are refused with the same words: %s",
    async (_, steps) => {
      const js = await play(() => "JavaScript", mode, steps)
      const blood = await play(() => "Blood", mode, steps)
      expect(blood.said).toEqual(js.said)
      expect(blood).toEqual(js)
      const mixed = await play((at) => (at % 2 === 0 ? "Blood" : "JavaScript"), mode, steps)
      expect(mixed).toEqual(js)
    },
    120_000,
  )

  test("writers of both versions at once lose no change", async () => {
    await make(mode)
    const id = doneIn(await act("JavaScript", "intent.create", { objective: "Shared" }))[0] ?? ""
    const jobs = (["Blood", "JavaScript", "Blood", "JavaScript"] as const).flatMap((side, at) => [
      start(
        side,
        "assignment.create",
        { ...task({ objective: `${at} #` }), intentId: id },
        6,
        `s${at}`,
      ),
      start(side, "intent.update", { id, assumptions: [`${at} #`] }, 6, `t${at}`),
    ])
    const said = await Promise.all(jobs.map((job) => new Response(job.stdout).text()))
    expect(said.flatMap(doneIn)).toHaveLength(48)
    const made = await records(mode, "assignment")
    expect(made.size).toBe(24)
    const all = [0, 1, 2, 3].flatMap((at) => [0, 1, 2, 3, 4, 5].map((i) => `${at} ${i}`))
    expect([...made.values()].map((row) => String(row.objective)).toSorted()).toEqual(all)
    const intent = (await records(mode, "intent")).get(id)
    expect(intent.goal.assumptions.map((row: Input) => row.text ?? row).toSorted()).toEqual(all)
    expect(await uncommitted(mode)).toEqual([])
  }, 120_000)

  test.each([
    ["Blood", mode === "local" ? 40 : 16, 3, mode === "local" ? 1 : 3],
    ["JavaScript", 6, 250, 12],
  ] as const)(
    "a %s writer killed at any point leaves records that both versions read and go on with",
    async (side, rounds, first, apart) => {
      await make(mode)
      const id = doneIn(await act("JavaScript", "intent.create", { objective: "Shared" }))[0] ?? ""
      const told = new Set<string>()
      for (let round = 0; round < rounds; round++) {
        const job = start(side, "assignment.create", { ...task(), intentId: id }, 1000, "s1")
        const [now, whole] = job.stdout.tee()
        // Half of the writers have made a record, however slow the machine is.
        const reader = now.getReader()
        if (round % 2 === 1) await reader.read()
        await Bun.sleep(first + ((round * 7) % 29) * apart)
        job.kill("SIGKILL")
        reader.releaseLock()
        for (const made of doneIn(await new Response(whole).text())) told.add(made)
        await job.exited
        // A git that the dead writer started may still finish its commit.
        const next = { id, status: `round ${round}` }
        let answer = ""
        for (let tries = 0; tries < 40 && !answer.startsWith("done"); tries++) {
          if (tries > 0) await Bun.sleep(50)
          answer = await act(round % 2 === 0 ? "JavaScript" : "Blood", "intent.update", next)
        }
        expect(answer).toBe(`done ${id}`)
        const kept = await records(mode, "assignment")
        expect([...told].filter((made) => !kept.has(made))).toEqual([])
        expect(await uncommitted(mode)).toEqual([])
      }
      const one = [...(await records(mode, "assignment")).keys()][0]
      expect(await act("JavaScript", "assignment.dispatch", { id: one })).toBe(`done ${one}`)
    },
    180_000,
  )
})

/** Changes that name a person in every kind of text. */
const PERSONAL: ReadonlyArray<Step> = [
  ["intent.create", { objective: "Ask Ada Lovelace" }, "p"],
  ["intent.create", { objective: "Mine", requirements: ["see /home/grace/x"] }, "q"],
  ["intent.create", { objective: "Mine", criteria: [{ text: "Fast" }] }, "a"],
  ["intent.create", { objective: "Next to @project/src" }, "b"],
  ["intent.update", { id: "$a", status: "waits for ada@lovelace.dev" }],
  ["intent.update", { id: "$a", editStatus: { add: ["in /Users/grace/x"] } }],
  ["intent.baseline", { id: "$a", summary: "s", evidence: "/home/grace/log" }],
  ["intent.snooze", { id: "$a", stops: 1, userAnswer: "ask Ada Lovelace" }],
  ["intent.park", { id: "$a", reason: "grace@navy.mil", userAnswer: "yes" }],
  ["intent.use", { id: "$a" }],
  ["intent.council", { step: { ...step("opine"), result: "Ask Ada Lovelace." } }],
  ["assignment.create", task({ constraints: ["not in /home/grace/x"] }), "r"],
  ["assignment.create", task(), "t"],
  ["assignment.update", { id: "$t", scope: { add: ["mail grace@navy.mil"] } }],
  ["assignment.dispatch", { id: "$t" }],
  ["assignment.raise", { id: "$t", reason: "Ada Lovelace said so" }],
  ["assignment.record", { id: "$t", launch: agent("n1") }],
  ["assignment.council", { id: "$t", step: { ...step("review"), result: "In /home/grace/x." } }],
  [
    "assignment.close",
    {
      id: "$t",
      outcome: "success",
      report: "By Ada Lovelace <ada@lovelace.dev> in /home/grace/x",
      accept: { ...held, rationale: "Ada Lovelace saw it" },
    },
  ],
  [
    "assignment.close",
    {
      id: "$t",
      outcome: "success",
      report: "By Ada Lovelace <ada@lovelace.dev> in /home/grace/x",
      accept: {
        rationale: "Read",
        criteria: [{ criterion: "It works", support: "ran in /home/grace/x" }],
      },
    },
  ],
  ["commit", { branch: "for-ada@lovelace.dev", commit: "abc1234" }],
  ["pull", { number: 3, url: "https://github.com/adalove/x/pull/3", branch: "b", created: true }],
  ["intent.close", { reason: "Ada Lovelace took over", cancel: "no need" }],
  ["assignment.create", task(), "u"],
  ["intent.close", { reason: "over", cancel: "ada@lovelace.dev took over" }],
  ["intent.close", { reason: "over", cancel: "no need" }],
]

/** The changes above that are refused where the records are published. */
const REFUSED = [
  "intent.create",
  "intent.create",
  "intent.update",
  "intent.update",
  "intent.baseline",
  "intent.snooze",
  "intent.park",
  "assignment.create",
  "assignment.update",
  "assignment.raise",
  "assignment.close",
  "commit",
  "intent.close",
  "intent.close",
]

const known = async () => {
  await git("config", "user.name", "Ada Lovelace")
  await git("config", "user.email", "ada@lovelace.dev")
}

test.each(["branch", "work", "local"] as const)(
  "facts about a person stay out of records that are published: %s",
  async (mode) => {
    const by = async (side: Side) => {
      const { said, files, history } = await play(() => side, mode, PERSONAL, known)
      return { said, files, history }
    }
    const js = await by("JavaScript")
    expect(await by("Blood")).toEqual(js)
    // Every commit names its author, so only what it says counts.
    const subjects = js.history.flat().map((line) => line.replace(/^.*(?= chore\(state\))/, ""))
    const kept = JSON.stringify([js.files, subjects])
    const refused = js.said.filter((answer) => answer.includes("is published with the project"))
    expect(refused.map((answer) => answer.split(":")[0])).toEqual(mode === "local" ? [] : REFUSED)
    if (mode === "local") return expect(kept).toContain("Ada Lovelace")
    expect(kept).not.toMatch(/ada lovelace|lovelace\.dev|navy|grace/i)
    expect(kept).toContain("By [name] <[email]> in ~/x")
    expect(kept).toContain("ran in ~/x")
    // What was refused names the field and not the text.
    expect(refused.join("\n")).not.toMatch(/ada lovelace|lovelace\.dev|navy|grace/i)
    expect(refused[0]).toBe(
      'intent.create: refused objective names the name git has for the person here, and the record is published with the project: leave it out, or write "the maintainer"',
    )
  },
  120_000,
)

test.each(["Blood", "JavaScript"] as const)(
  "%s changes an old record that names a person, and leaves the old text",
  async (side) => {
    // A project that kept its records to itself, and publishes them from now on.
    await make("local")
    const said = async (name: string, input: Input) => act(side, name, input)
    const create = async (name: string, input: Input) => doneIn(await said(name, input))[0] ?? ""
    const id = await create("intent.create", {
      objective: "Old",
      requirements: ["see /home/grace/x", "be fast"],
    })
    const row = await create(
      "assignment.create",
      task({
        intentId: id,
        objective: "Do what grace@navy.mil says",
        criteria: [{ ...criteria[0], text: "grace@navy.mil likes it" }],
      }),
    )
    await said("intent.update", { id, status: "ask grace@navy.mil" })
    await git("config", "holyagent.stateMode", "work")

    const edit = (more: Input) => said("intent.update", { id, ...more })
    expect(await edit({ editStatus: { add: ["then go on"] } })).toBe(`done ${id}`)
    expect(await edit({ editRequirements: { remove: ["be fast"] } })).toBe(`done ${id}`)
    expect(await edit({ editRequirements: { add: ["see /home/alan/x"] } })).toStartWith(
      "refused requirements names a home folder",
    )
    expect(await edit({ objective: "Ask grace@navy.mil" })).toStartWith("refused objective names")
    const intent = (await records("work", "intent")).get(id)
    expect(intent.status).toBe("ask grace@navy.mil\nthen go on")
    expect(intent.requirements).toEqual(["see /home/grace/x"])

    expect(await said("assignment.start", { id: row })).toBe(`done ${row}`)
    const accept = {
      rationale: "Read",
      criteria: [{ criterion: "grace@navy.mil likes it", support: "said so" }],
    }
    const close = { id: row, outcome: "success", report: "It is liked", accept }
    expect(await said("assignment.close", close)).toBe(`done ${row}`)
    expect((await records("work", "assignment")).get(row).acceptance.criteria).toEqual(
      accept.criteria,
    )
    expect(await said("intent.close", { reason: "over" })).toBe(`done ${id}`)
  },
)

/** The files of the project but for the ones of git. */
const files = async () => {
  const entries = await readdir(project, { recursive: true, withFileTypes: true })
  const names = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .filter((name) => !name.startsWith(join(project, ".git/")))
  return Object.fromEntries(
    await Promise.all(names.map(async (name) => [name, await readFile(name, "utf8")])),
  )
}

test("records with old names and a state that is not ready are left to JavaScript", async () => {
  await withState({ old: true })(base)
  const before = await files()
  expect(await act("Blood", "intent.update", { status: "x" })).toStartWith("hand-over ")
  expect(await files()).toEqual(before)
  expect(await act("JavaScript", "intent.update", { status: "x" })).toBe("done intent-a1")
  expect(await act("Blood", "intent.update", { status: "y" })).toBe("done intent-a1")
  expect((await records("local", "intent")).get("intent-a1").status).toBe("y")
})

test("a field as an older version wrote it is left to JavaScript", async () => {
  await make("local")
  const id = doneIn(
    await act("Blood", "intent.create", {
      objective: "Old",
      criteria: [{ text: "Fast", target: "5" }],
    }),
  )[0]
  const path = join(stateOf("local"), `intents/old-${id?.slice("intent-".length)}/intent.json`)
  await Bun.write(path, (await readFile(path, "utf8")).replace('"target"', '"threshold"'))
  const before = await files()
  expect(await act("Blood", "intent.update", { status: "x" })).toStartWith("hand-over ")
  expect(await files()).toEqual(before)
  expect(await act("JavaScript", "intent.update", { status: "x" })).toBe(`done ${id}`)
  expect(await act("Blood", "intent.update", { status: "y" })).toBe(`done ${id}`)
})

test("a project without a state is left to JavaScript, and a damaged record as it is", async () => {
  await withState({ mode: "local" })(base)
  await rename(join(project, ".holyagent"), join(base, "elsewhere"))
  expect(await act("Blood", "intent.create", { objective: "x" })).toStartWith("hand-over ")
  expect(await files()).toEqual({})
  await make("local")
  const id = doneIn(await act("Blood", "intent.create", { objective: "Old" }))[0]
  const path = join(stateOf("local"), `intents/old-${id?.slice("intent-".length)}/intent.json`)
  await Bun.write(path, "{")
  const before = await files()
  expect(await act("Blood", "intent.create", { objective: "x" })).toStartWith("damaged ")
  expect(await files()).toEqual(before)
})

test("roles are the same in both versions", async () => {
  const said = await $`${trial} roles ${JSON.stringify(RoleTask.literals)}`.text()
  const roles = RoleTask.literals.map((role) => {
    const { tier, agentKind: kind } = routeFor(role)
    return { role, kind, tier, model: TIER_MODELS[tier], effort: TIER_EFFORTS[tier] }
  })
  expect(JSON.parse(said)).toEqual(roles)
})

test("a folder has the same name in both versions", async () => {
  await make("local")
  const ranges = [
    [0x20, 0x24f],
    [0x300, 0x36f],
    [0x1e00, 0x1eff],
    [0x2070, 0x209c],
    [0x2116, 0x2116],
    [0x2122, 0x2122],
    [0xfb00, 0xfb06],
  ] as const
  const letters = ranges.flatMap(([from, to]) =>
    Array.from({ length: to - from + 1 }, (_, at) => `q${String.fromCodePoint(from + at)}`),
  )
  const texts = ["", "a".repeat(60), "word ".repeat(20), "日本語 のみ", "日本語"].map(
    (text) => `${text}.`,
  )
  while (letters.length > 0) texts.push(letters.splice(0, 8).join(" "))
  for (const objective of texts) await act("Blood", "intent.create", { objective })
  const wrong = [...(await records("local", "intent")).values()].filter(
    ({ slug, objective }) => slug !== slugOf(objective),
  )
  expect(wrong).toEqual([])
}, 60_000)

test("the same criteria count as equal in both versions", async () => {
  await make("local")
  const pairs = [
    ["It works", "it works."],
    ["- [x] It works", "It  works"],
    ["1. It works", "**It works**"],
    ["2) `It` works", "It works"],
    ["It works!", "It works"],
    ["It works: well", "It works well"],
    ["“It” works", '"It" works'],
    ["Ünit", "ünit"],
    ["It\u00a0works", "It works"],
    ["_It works_ ;", "It works"],
    ["• It works", "+ It works"],
    ["10 ms", "10. ms"],
    ["[blocking] It works (behavior).", "it-works"],
    ["[Non-Blocking]  It_works", "It works (tests)"],
    ["It works (soon)", "It works"],
  ]
  for (const [one = "", other = ""] of pairs) {
    const input = { objective: "x", criteria: [{ text: one }, { text: other }] }
    const said = [
      await act("JavaScript", "intent.create", input),
      await act("Blood", "intent.create", input),
    ]
    const [js, blood] = said.map((answer) => (answer.startsWith("done") ? "done" : answer))
    expect(`${one}: ${blood}`).toBe(`${one}: ${js}`)
  }
})

test("a machine has room for as many writers, and says the same when it has none", async () => {
  const machine = { cores: 8, free: 32 * 1024 ** 3, load: 3.25, heavyChecks: 1, busy: 2.04 }
  const writer = (ago: number) => ({
    id: "assignment-b1",
    intentId: "intent-a1",
    intentRevision: 1,
    roleTask: "Worker.implementation" as const,
    slug: "",
    objective: "x",
    state: "Running" as const,
    scope: [],
    constraints: [],
    criteria: [{ text: "works", blocking: true, dimension: "behavior" as const }] as const,
    evidence: [],
    ownershipPaths: [],
    dependencies: [],
    independentFrom: [],
    createdAt: "2026-01-01T00:00:00.000Z",
    specialist: { startedAt: new Date(Date.now() - ago).toISOString(), workTree: "key" },
  })
  const long = Array.from({ length: 16 }, () => writer(3_600_000))
  const cases = [
    { ...machine, writers: [] },
    { ...machine, writers: long.slice(1) },
    { ...machine, writers: long },
    { ...machine, heavyChecks: 0, writers: long },
    { ...machine, free: 4.4 * 1024 ** 3, writers: long.slice(14) },
    { ...machine, free: 1024, writers: long.slice(15) },
    { ...machine, busy: 7.1, writers: long.slice(15) },
    { ...machine, busy: 6.1, writers: [writer(1000)] },
    { ...machine, busy: 6.6, heavyChecks: 2, writers: [writer(1000)] },
    { ...machine, busy: 6.1, writers: [writer(1000), writer(1000)] },
    { ...machine, pinned: 2, writers: long.slice(15) },
    { ...machine, pinned: 2, writers: long.slice(14) },
  ].map((each) => ({ ...each, free: Math.floor(each.free) }))
  const blood = (await $`${trial} budget ${JSON.stringify(cases)}`.text()).split("\n").slice(0, -1)
  const javascript = cases.map(({ free, load, busy, writers, ...rest }) => {
    const pinned = "pinned" in rest ? pinnedBudget(String(rest.pinned)) : undefined
    const reading = {
      freeMemoryBytes: free,
      loadAverage: load,
      busyCores: busy,
      takenAt: Date.now(),
    }
    const project = { intents: [], assignments: writers }
    const asked = { ...writer(0), id: "assignment-a1" }
    return (
      budgetBlock(project, asked, pinned ?? writerBudget({ ...rest, ...reading }))?.message ?? ""
    )
  })
  expect(blood).toEqual(javascript)
  expect(blood.filter((text) => text === "").length).toBe(4)
})
