import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import {
  chmod,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"

import { spawnProcess } from "../../core/src/platform/process.ts"
import { buildTrial } from "./build.ts"
import { placeChange } from "./place.ts"

// Where the records are, how they travel, and the hillclimbs and notes, by the package and by the
// JavaScript version: on equal projects, and in turns on one. Remotes are bare repositories here.

type Side = "Blood" | "JavaScript"
// oxlint-disable-next-line typescript/no-explicit-any
type Input = any
/** A change of the project in a folder, or `git`, `write`, `remove` or `link` there. */
type Step = readonly [folder: string, name: string, ...input: ReadonlyArray<Input>]

let trial: string
let remove: () => Promise<void>
beforeAll(async () => {
  ;({ trial, remove } = await buildTrial())
}, 300_000)

afterAll(() => remove())

let base: string
let world: string
let made: number
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-state-place-")))
  world = join(base, "world")
  made = 0
})

afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))

let more: Readonly<Record<string, string>> = {}
const environment = () => ({
  PATH: process.env.PATH ?? "",
  HOME: join(world, "home"),
  TMPDIR: base,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z",
  GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z",
  HOLYAGENT_TELEMETRY: "off",
  ...more,
})

const git = (folder: string, ...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(join(world, folder)).env(environment()).quiet()

const write = async (path: string, text: string) => {
  await mkdir(dirname(join(world, path)), { recursive: true })
  await Bun.write(join(world, path), text)
  if (path.includes("/hooks/")) await chmod(join(world, path), 0o755)
}

/** The work tree of the default branch of records, below a clone. */
const TREE = ".git/holyagent/holyagent-state-c9bdc9d6fc"
const RECORD = "intents/x-1/intent.json"

/**
 * Makes the world anew at the same path: `origin.git` with a first commit, the clones `a` and `b`
 * of it, `lone` without a remote, and `plain`, which is no repository.
 */
const makeWorld = async () => {
  if (made > 0) await rename(world, join(base, `earlier-${made}`))
  made += 1
  await write(
    "home/.gitconfig",
    "[user]\n\tname = x\n\temail = x@example.com\n[init]\n\tdefaultBranch = main\n",
  )
  await mkdir(join(world, "plain"))
  await mkdir(join(world, "lone"))
  await git("lone", "init", "-q")
  await write("lone/a.txt", "a\n")
  await git("lone", "add", "a.txt")
  await git("lone", "commit", "-q", "-m", "first")
  await git(".", "clone", "-q", "--bare", join(world, "lone"), "origin.git")
  for (const name of ["a", "b"])
    await git(".", "clone", "-q", join(world, "origin.git"), join(world, name))
}

const blood = async (folder: string, name: string, input: Input) => {
  const cwd = join(world, folder)
  const said = await $`${trial} place ${name} ${JSON.stringify(input)}`
    .cwd(cwd)
    .env({ ...environment(), PWD: cwd })
    .text()
  return said.trimEnd()
}

const act = (side: Side, folder: string, name: string, input: Input = {}) =>
  side === "Blood"
    ? blood(folder, name, input)
    : placeChange(name, input, join(world, folder), environment())

/** Times, and what depends on them: hashes of files that have one, and ids of commits. */
const plain = (text: string) =>
  text
    .replace(/\d{4}-\d\d-\d\dT[\d:]+\.\d{3}Z/g, "<time>")
    .replace(/\b[0-9a-f]{64}\b/g, "<hash>")
    .replace(/"head":"[0-9a-f]+"/g, '"head":"<commit>"')
    .replace(/note-[0-9a-z]{6}/g, "note-<id>")

/** Every file and link below a folder of the world but for what git keeps for itself. */
const below = async (folder: string) => {
  const found: Record<string, string> = {}
  const walk = async (path: string): Promise<void> => {
    for (const entry of await readdir(join(world, path), { withFileTypes: true })) {
      const at = `${path}/${entry.name}`
      if (entry.name === ".git" || entry.name.endsWith(".lock")) continue
      if (entry.isDirectory()) await walk(at)
      else if (entry.isSymbolicLink()) found[plain(at)] = `-> ${await readlink(join(world, at))}`
      else found[plain(at)] = plain(await readFile(join(world, at), "utf8"))
    }
  }
  await walk(folder)
  return found
}

/** The branches of a repository with every commit and what it changed. */
const history = async (folder: string) => {
  const names = (await git(folder, "for-each-ref", "--format=%(refname) %(upstream)")).text()
  const logs = await Promise.all(
    names
      .trim()
      .split("\n")
      .map(async (row) => {
        const [name = ""] = row.split(" ")
        const log = await git(
          folder,
          "log",
          "--first-parent",
          "-m",
          "--format=%an %ae %cn %s",
          "--name-status",
          name,
        )
        return [row, log.text()] as const
      }),
  )
  return Object.fromEntries(logs)
}

const cloneSeen = async (name: string) => {
  // Alone, since a status may write the index again.
  const status = (await git(name, "status", "--porcelain")).text()
  const kept = existsSync(join(world, name, ".git/holyagent"))
  const [files, own, excluded, config, log] = await Promise.all([
    below(name),
    kept ? below(`${name}/.git/holyagent`) : {},
    readFile(join(world, name, ".git/info/exclude"), "utf8"),
    readFile(join(world, name, ".git/config"), "utf8"),
    history(name),
  ])
  return { files, kept: own, excluded, config, history: log, status }
}

const seen = async () => {
  const [a, b, lone, origin, home, elsewhere] = await Promise.all([
    cloneSeen("a"),
    cloneSeen("b"),
    cloneSeen("lone"),
    history("origin.git"),
    below("home"),
    below("plain"),
  ])
  return { a, b, lone, origin, home, plain: elsewhere }
}

/** Does the steps in a new world and gives the answers and what they left. */
const play = async (sideOf: (index: number) => Side, steps: ReadonlyArray<Step>) => {
  await makeWorld()
  const said: Array<string> = []
  const handed: Array<string> = []
  for (const [index, step] of steps.entries()) {
    const [folder, name, ...rest]: Step = JSON.parse(
      JSON.stringify(step).replaceAll("@world", world),
    )
    if (name === "git") await git(folder, ...rest)
    else if (name === "write") await write(`${folder}/${rest[0]}`, rest[1])
    else if (name === "remove")
      await rm(join(world, folder, rest[0]), { recursive: true, force: true })
    else if (name === "link") {
      await mkdir(dirname(join(world, folder, rest[0])), { recursive: true })
      await symlink(rest[1], join(world, folder, rest[0]))
    } else {
      const input = rest[0] ?? {}
      const side = sideOf(index)
      // Only Blood hands over, and looking at the whole world costs more than most steps.
      const before = side === "Blood" ? await seen() : undefined
      let answer = await act(side, folder, name, input)
      // JavaScript goes on with what the other shape that it takes would need.
      answer = answer.replace(/; Expected no excess property at .*$/s, "")
      if (answer.startsWith("hand-over ")) {
        // What is left to JavaScript is as it was, so that JavaScript does all of it.
        expect<unknown>(await seen()).toEqual(before)
        handed.push(`${index} ${name}`)
        answer = await act("JavaScript", folder, name, input)
      }
      // How each version says that a setting or an input cannot be read is its own.
      const own =
        /^(no-place |refused ([^\n]+ at \["\w+"\](\[\d+\])?$|State I\/O failed for (?!.*(exited|not a git|a link|leads out))|Expected |the input))/s
      said.push(`${index} ${folder} ${name}: ${own.test(answer) ? "refused" : plain(answer)}`)
    }
  }
  return { said, handed, ...(await seen()) }
}

/** The steps by each version, and by both in turns, give the same answers and leave the same. */
const compare = async (steps: ReadonlyArray<Step>, handed: ReadonlyArray<string> = []) => {
  const js = await play(() => "JavaScript", steps)
  const own = await play(() => "Blood", steps)
  expect(own.said).toEqual(js.said)
  expect(own).toEqual({ ...js, handed: [...handed] })
  for (const odd of [0, 1]) {
    const mixed = await play((at) => (at % 2 === odd ? "Blood" : "JavaScript"), steps)
    expect({ ...mixed, handed: js.handed }).toEqual(js)
  }
}

const set = (mode: string, scope = "clone"): readonly [string, Input] => [
  "mode.set",
  { mode, scope },
]

const MODES: ReadonlyArray<Step> = [
  ["plain", "mode.read"],
  ["plain", ...set("work")],
  ["plain", "make"],
  ["lone", "mode.read"],
  ["lone", ...set("local", "user")],
  ["lone", "make"],
  ["lone", "write", ".git/info/exclude", "# mine\n/.holyagent/  \n"],
  ["lone", ...set("local")],
  ["lone", ...set("work")],
  ["lone", "write", ".git/info/exclude", "one\n# added by holyagent (state mode local)\r\ntwo"],
  ["lone", ...set("local")],
  ["lone", ...set("branch")],
  ["lone", "make.kept"],
  ["lone", "make"],
  ["lone", "write", `${TREE}/.holyagent/${RECORD}`, "{}\n"],
  ["lone", "write", `${TREE}/.holyagent/local/specialists.json`, "{}\n"],
  ["lone", "write", `${TREE}/.holyagent/local/other.json`, "{}\n"],
  ["lone", "write", `.holyagent/${RECORD}`, "{1}\n"],
  ["lone", ...set("local")],
  ["lone", "remove", `.holyagent/${RECORD}`],
  ["lone", ...set("local")],
  ["lone", "mode.read"],
  ["lone", ...set("work")],
  ["lone", "git", "add", ".holyagent"],
  ["lone", ...set("local")],
  ["lone", "mode.read"],
]

const LAYERS: ReadonlyArray<Step> = [
  ["a", ...set("work", "user")],
  ["b", "mode.read"],
  ["b", ...set("local")],
  ["b", ...set("work", "user")],
  ["b", ...set("branch", "user")],
  ["a", "mode.read"],
  ["a", "make"],
  ["b", "mode.read"],
  ["b", "git", "config", "--unset", "holyagent.stateMode"],
  ["b", "git", "config", "--global", "holyagent.stateMode", "work"],
  ["b", "mode.read"],
  ["b", "git", "config", "holyagent.stateMode", "nothing"],
  ["b", "mode.read"],
  ["b", ...set("local")],
  ["b", "git", "config", "holyagent.stateMode", "branch"],
  ["b", "branch.read"],
  ["b", "branch.set", { name: "a..b", scope: "clone" }],
  ["b", "branch.set", { name: "-x", scope: "clone" }],
  ["b", "branch.set", { name: "main", scope: "clone" }],
  ["b", "branch.set", { name: " records/own ", scope: "clone" }],
  ["b", "branch.set", { name: "records/user", scope: "user" }],
  ["b", "make"],
  ["b", "branch.read"],
  ["b", "write", ".git/holyagent/records-own-0/.x", ""],
  ["a", "branch.set", { name: "records/third", scope: "user" }],
  ["a", "branch.read"],
]

const PROJECT_FILE: ReadonlyArray<Step> = [
  ["a", "write", ".holyagent/config.json", '{"vcs":{"stateMode":"work","stateBranch":"kept"}}\n'],
  ["a", "git", "add", ".holyagent"],
  ["a", "git", "commit", "-q", "-m", "settings"],
  ["a", "mode.read"],
  ["a", "git", "push", "-q", "origin", "main"],
  ["b", "mode.read"],
  ["b", "git", "fetch", "-q"],
  ["b", "mode.read"],
  ["b", "branch.read"],
  ["b", ...set("local")],
  ["b", ...set("branch")],
  ["b", "make"],
  ["a", "write", ".holyagent/config.json", "{"],
  ["a", "git", "commit", "-q", "-a", "-m", "damage"],
  ["a", "git", "push", "-q", "origin", "main"],
  ["a", "mode.read"],
  ["a", ...set("work", "user")],
  ["a", ...set("local")],
  ["a", "mode.read"],
]

/** Records in work trees go into the branch by JavaScript alone, and Blood goes on from there. */
const MOVES: ReadonlyArray<Step> = [
  ["a", ...set("local")],
  ["a", "write", `.holyagent/${RECORD}`, "{}\n"],
  ["a", "git", "worktree", "add", "-q", "../tree", "-b", "work"],
  ["tree", "write", ".holyagent/intents/y-2/intent.json", "{}\n"],
  ["a", ...set("branch")],
  ["a", "make"],
  ["tree", "make"],
  ["a", "git", "worktree", "add", "-q", "../late", "-b", "late"],
  ["late", "write", ".holyagent/intents/z-3/intent.json", "{}\n"],
  ["late", "make"],
  ["late", "sync"],
  ["late", ...set("work")],
  ["a", "mode.read"],
]

test.each([
  ["modes", MODES, []],
  ["layers", LAYERS, []],
  ["the file of the project", PROJECT_FILE, []],
  ["records in work trees", MOVES, ["4 mode.set", "9 make"]],
] as const)(
  "a choice of the mode leaves the same and is refused with the same words: %s",
  (_, steps, handed) => compare(steps, handed),
  120_000,
)

const record = (clone: string, name: string, text = "{}\n"): Step => [
  clone,
  "write",
  `${TREE}/.holyagent/intents/${name}/intent.json`,
  text,
]

const SYNC: ReadonlyArray<Step> = [
  ["plain", "sync"],
  ["lone", "sync"],
  ["lone", ...set("work")],
  ["lone", "sync"],
  ["lone", ...set("branch")],
  ["lone", "sync"],
  ["lone", "make"],
  ["lone", "sync"],
  ["a", ...set("branch", "user")],
  ["a", "sync"],
  ["a", "make"],
  record("a", "x-1"),
  ["a", "sync"],
  ["a", "sync"],
  ["b", "sync"],
  record("b", "y-2"),
  ["b", "sync"],
  ["a", "sync"],
  record("a", "z-3"),
  record("b", "w-4"),
  ["b", "sync"],
  ["a", "sync"],
  ["b", "sync"],
  record("a", "x-1", '{"a":1}\n'),
  record("b", "x-1", '{"b":1}\n'),
  ["b", "sync"],
  ["a", "sync"],
  ["a", "git", "-C", TREE, "reset", "-q", "--hard", "HEAD~1"],
  ["a", "sync"],
  ["a", "write", `${TREE}/a.txt`, "changed\n"],
  ["a", "sync"],
  ["a", "git", "-C", TREE, "checkout", "-q", "a.txt"],
  ["a", "remove", `${TREE}/.holyagent/intents/y-2`],
  ["a", "sync"],
  ["b", "sync"],
  ["origin.git", "git", "branch", "-D", "holyagent/state"],
  ["b", "sync"],
  ["a", "sync"],
  ["origin.git", "git", "branch", "-D", "holyagent/state"],
  ["a", "git", "push", "-q", "origin", "main:refs/heads/holyagent/state", "--force"],
  ["a", "git", "commit", "-q", "--allow-empty", "-m", "own"],
  ["a", "git", "push", "-q", "origin", "main:refs/heads/holyagent/state"],
  ["a", "sync"],
  ["b", "git", "checkout", "-q", "--orphan", "other"],
  ["b", "git", "commit", "-q", "-m", "other"],
  ["b", "git", "push", "-q", "origin", "+other:refs/heads/holyagent/state"],
  ["a", "sync"],
]

const REMOTES: ReadonlyArray<Step> = [
  ["a", ...set("branch")],
  ["a", "make"],
  record("a", "x-1"),
  ["origin.git", "write", "hooks/pre-receive", "#!/bin/sh\necho not today >&2\nexit 1\n"],
  ["origin.git", "git", "config", "core.hooksPath", "hooks"],
  ["a", "sync"],
  ["origin.git", "write", "hooks/pre-receive", "#!/bin/sh\nexit 0\n"],
  ["a", "sync"],
  ["b", "git", "remote", "set-url", "origin", "@world/gone.git"],
  ["b", ...set("branch")],
  ["b", "sync"],
  ["b", "make"],
  ["b", "sync"],
  ["a", "git", "-C", TREE, "checkout", "-q", "--detach"],
  ["a", "sync"],
  ["a", "make"],
]

/** A record as a hand or an older version writes it, which no command would. */
const personal = (folder: string, name: string, text: string): Step => [
  folder,
  "write",
  `${TREE}/.holyagent/intents/${name}/intent.json`,
  `${JSON.stringify({ id: `intent-${name}`, objective: text }, null, 2)}\n`,
]

const FACTS: ReadonlyArray<Step> = [
  ["a", ...set("branch")],
  ["a", "make"],
  personal("a", "first", "See:\n@world/home/dev/other and /home/carolina/x"),
  ["a", "sync"],
  ["a", "sync"],
  record("a", "x-1"),
  personal("a", "second", "Ask carolina@mail.com, on C:\\new"),
  ["a", "git", "-C", TREE, "add", "."],
  ["a", "git", "-C", TREE, "commit", "-q", "-m", "one"],
  personal("a", "second", "Ask the maintainer"),
  ["a", "git", "-C", TREE, "commit", "-q", "-a", "-m", "two"],
  ["b", ...set("branch")],
  ["b", "sync"],
  record("b", "y-1"),
  ["b", "sync"],
  ["a", "sync"],
  ["b", "sync"],
]

test("a sync publishes no personal fact, in no commit", async () => {
  await compare(FACTS)
  const published = await git("origin.git", "log", "-p", "--format=%s", "holyagent/state").text()
  expect(published).toContain("~/dev/other and ~/x")
  expect(published).not.toMatch(/carolina|\/home\//)
}, 120_000)

test.each([
  ["both ways", SYNC],
  ["remotes that refuse", REMOTES],
] as const)(
  "a sync moves the same and is refused with the same words: %s",
  (_, steps) => compare(steps),
  120_000,
)

const DRAFT = {
  name: "page-speed",
  title: "Page  speed",
  trigger: "Use when the page is slow . ",
  objective: "Make the page fast “now” é 😀",
  criteria: [
    { text: "Loads fast", source: "user", kind: "metric", checks: ["k1", "k2"] },
    { text: "Looks\tright.", source: "addition", why: "guardrail", kind: "rubric", checks: ["k2"] },
  ],
  checks: [
    {
      id: "k1",
      judges: "The time to load",
      how: "command",
      command: "bun run time",
      repeat: 5,
      cost: "a minute",
    },
    { id: "k2", judges: "The look", how: "observation" },
  ],
  levers: ["The code", "The  images"],
  frozen: ["The content"],
  stop: { noGain: 3, ceiling: "an hour" },
  record: "docs/speed.md",
}
const save = (more: Input = {}, force = false): readonly [string, Input] => [
  "hillclimb.save",
  { draft: { ...DRAFT, ...more }, force },
]
const SKILL = "skills/hillclimb-page-speed/SKILL.md"

/** Drafts that break one rule each. */
const WRONG: ReadonlyArray<Input> = [
  { name: "Page" },
  { name: "with-claude" },
  { name: "a".repeat(55) },
  { title: " " },
  { title: "😀".repeat(41) },
  { trigger: "a\nb" },
  { criteria: [] },
  { criteria: [{ text: "x", source: "user", kind: "check", checks: ["k9"] }] },
  { criteria: [{ text: "x", source: "user", kind: "check", checks: [] }] },
  { criteria: [{ text: "x", source: "user", why: "checkable", kind: "check", checks: ["k1"] }] },
  { criteria: [{ text: "x", source: "user", kind: "check", checks: ["k1"], threshold: "5" }] },
  { criteria: [DRAFT.criteria[1], DRAFT.criteria[0]] },
  { criteria: [DRAFT.criteria[0], { ...DRAFT.criteria[0], text: "loads-fast." }] },
  { checks: [DRAFT.checks[1], DRAFT.checks[1]] },
  { checks: [{ id: "k1", judges: "x", how: "command" }, DRAFT.checks[1]] },
  { checks: [{ ...DRAFT.checks[0], repeat: 51 }, DRAFT.checks[1]] },
  { levers: [] },
  { levers: ["see /home/me/x"] },
  { frozen: ["(/Users/me)"] },
  { objective: "in C:\\Users\\me\\x" },
  { stop: { noGain: 0 } },
  { stop: { target: "5" } },
  { record: "/tmp/x" },
  { record: "../x" },
  { more: 1 },
]

const HILLCLIMBS: ReadonlyArray<Step> = [
  ["a", ...set("branch", "user")],
  ["a", "hillclimb.list"],
  ...WRONG.map((wrong): Step => ["a", ...save(wrong)]),
  ["a", ...save()],
  ["a", ...save()],
  ["a", ...save({ title: "Speed", frozen: [], stop: {} })],
  ["a", "hillclimb.goal", { name: "page-speed", intent: "intent-1", path: "x/SKILL.md" }],
  ["a", ...save({ name: "page", stop: { noGain: 1 } })],
  ["a", "hillclimb.goal", { name: "page", intent: "intent-1", path: "x/SKILL.md" }],
  ["a", "hillclimb.list"],
  ["a", "sync"],
  ["b", "sync"],
  ["b", "hillclimb.list"],
  ["b", "hillclimb.start", { name: "page-speed" }],
  ["b", "hillclimb.approve", { name: "nothing", answer: "yes" }],
  ["b", "hillclimb.approve", { name: "page-speed", answer: " " }],
  ["b", "write", `.claude/${SKILL}`, "mine\n"],
  ["b", "hillclimb.approve", { name: "page-speed", answer: "yes, go", force: true }],
  ["b", "remove", `.claude/${SKILL}`],
  ["b", "hillclimb.approve", { name: "page-speed", answer: "yes, go" }],
  ["b", "hillclimb.approve", { name: "page-speed", answer: "again" }],
  ["b", ...save({ name: "page", stop: { noGain: 1 } })],
  ["b", "remove", ".agents"],
  ["b", "link", ".agents/skills", "../.claude/skills"],
  ["b", "hillclimb.list"],
  ["b", ...save()],
  ["b", "remove", ".agents/skills"],
  ["b", "link", ".agents/skills", "../elsewhere"],
  ["b", ...save({ title: "Other" })],
  ["b", "remove", ".agents/skills"],
  ["b", "write", ".claude/skills/hillclimb-page/more.md", "mine\n"],
  ["b", "hillclimb.remove", { name: "page" }],
  ["b", "hillclimb.remove", { name: "page" }],
  ["b", "sync"],
  ["a", "sync"],
  ["a", "hillclimb.list"],
]

const DEFINITION = `# Speed of the page

Any text.

## Name
page-speed
## Use when
the page
is slow
## Objective
Make it fast
## Criteria
- Loads fast
  and well
  - kind: metric
  - checks: k1, k2
## Additions
- Looks right
  - why: guardrail
  - checks: k2
## Checks
- k1: the time
  - how: command
  - command: \`bun run time\`
  - repeat: 5
  - cost: a minute
    or two
- k2: the look
  - how: observation
## Levers
- The code
## Frozen
## Stop
- no gain: 3
- Ceiling: an hour
## Record ##
docs/speed.md
`
const text = (from: string | RegExp = "", to = ""): Step => [
  "lone",
  "hillclimb.save",
  { text: DEFINITION.replace(from, to) },
]

const DEFINITIONS: ReadonlyArray<Step> = [
  text("# Speed of the page\n", ""),
  text("## Name", "# Name"),
  text("## Name", "### Name"),
  text("## Name", "## Names"),
  text("## Objective", "## Name"),
  text("Make it fast\n", ""),
  text("- Loads fast", "Loads fast"),
  text("kind: metric", "kind: metrics"),
  text("kind: metric", "sort: metric"),
  text("kind: metric", "threshold: 5"),
  text("- how: observation", "- how: observation\n  - how: rubric"),
  text("- k1: the time", "- the time"),
  text("repeat: 5", "repeat: five"),
  text("repeat: 5", "repeat: 99999999999999999999999"),
  text("- The code", "- The code\n  - kind: check"),
  text("no gain: 3", "target: 3"),
  text("no gain: 3", "no gain: few"),
  text("no gain: 3", "ceiling: 3"),
  text("no gain: 3", "gain"),
  text(/\n/g, "\r\n"),
  text(),
  ["lone", "write", ".claude/" + SKILL, "mine\n"],
  text("Make it fast", "Make it faster"),
  ["lone", "hillclimb.remove", { name: "page-speed" }],
]

test.each([
  ["on two clones", HILLCLIMBS],
  ["from a definition", DEFINITIONS],
] as const)(
  "hillclimbs and their skills are the same and are refused with the same words: %s",
  (_, steps) => compare(steps),
  180_000,
)

test("a skill changed by hand is found by both versions, and a run starts the same", async () => {
  const outcomes = []
  for (const side of ["JavaScript", "Blood"] as const) {
    await makeWorld()
    await act(side, "lone", ...set("local"))
    await act(side, "lone", ...save())
    const skill = join(world, "lone/.claude", SKILL)
    const said = []
    for (const edit of [
      (now: string) => `${now}more\n`,
      (now: string) => now.replaceAll("\n", "\r\n"),
      (now: string) => now.replace(/hash: "[0-9a-f]{64}"/, 'hash: ""'),
      (now: string) => now.replace("generator", "maker"),
    ]) {
      const now = await readFile(skill, "utf8")
      await Bun.write(skill, edit(now))
      said.push(await act(side, "lone", "hillclimb.list"))
      said.push(await act(side, "lone", ...save()))
      said.push(await act(side, "lone", "hillclimb.start", { name: "page-speed" }))
      await Bun.write(skill, now)
    }
    said.push(await act(side, "lone", "hillclimb.start", { name: "page-speed" }))
    said.push(await act(side, "lone", ...save({ title: "New" })))
    outcomes.push(said.map(plain))
  }
  expect(outcomes[1]).toEqual(outcomes[0])
}, 60_000)

test("the definition in this repository gives the same skill", async () => {
  const definition = await readFile(
    join(import.meta.dir, "../../../benchmark/hillclimb.md"),
    "utf8",
  )
  await compare([
    ["lone", "hillclimb.save", { text: definition }],
    ["lone", "hillclimb.list"],
  ])
}, 60_000)

const NOTES: ReadonlyArray<Step> = [
  ["plain", "note.list", { home: "@world/home" }],
  [
    "plain",
    "note.add",
    { home: "@world/home", text: "é “x”", project: "/p", path: "/q", intent: "intent-1" },
  ],
  ["plain", "note.list", { home: "@world/home" }],
  ["plain", "note.remove", { home: "@world/home", id: "note-zzzzzzz" }],
  ["plain", "note.remove", { home: "@world/home", id: "../config" }],
  ["plain", "write", "../home/.holyagent/notes/other.json", "{"],
  ["plain", "note.list", { home: "@world/home" }],
]

test("notes are the same files and are read by both versions", async () => {
  await compare(NOTES)
  const home = join(world, "home")
  for (const side of ["Blood", "JavaScript"] as const) {
    await Bun.sleep(2)
    await act(side, "plain", "note.add", { home, text: side, project: "/p" })
  }
  const listed = await act("Blood", "plain", "note.list", { home })
  expect(listed).toBe(await act("JavaScript", "plain", "note.list", { home }))
  const notes = JSON.parse(listed.slice("done ".length))
  expect(notes.map((note: Input) => note.text)).toEqual(["é “x”", "Blood", "JavaScript"])
  for (const [at, side] of (["JavaScript", "Blood", "Blood"] as const).entries())
    expect(await act(side, "plain", "note.remove", { home, id: notes[at].id })).toBe("done true")
  expect(await act("Blood", "plain", "note.list", { home })).toBe("done []")
}, 60_000)

const ORIGINS = [
  "@world/origin.git",
  "https://github.com/some/thing.git",
  "https://me:secret@GitHub.com/some/thing/",
  "git@github.com:some/thing.git",
  "ssh://git@github.com:22/some/thing",
  "http://local_proxy@127.0.0.1:123/git/some/thing",
  "https://example.com/some/thing",
  "git@example.com:some/thing",
  "https://github.com/some/..",
  "file:///nowhere/thing",
  "C:\\x",
]

test("the choice of a mode and the question are the same", async () => {
  // No remote is asked over a network: every address but that of a folder is served by a program
  // that fails at once.
  more = {
    GIT_SSH_COMMAND: "false",
    GIT_PROXY_COMMAND: "false",
    https_proxy: "http://127.0.0.1:1",
    http_proxy: "http://127.0.0.1:1",
  }
  try {
    await makeWorld()
    const look = async (folder: string, input: Input = {}) => {
      const said = []
      for (const side of ["Blood", "JavaScript"] as const) {
        const answer = await act(side, folder, "choose", input)
        // Blood writes null for what is absent, and what a variant holds under its place, 0.
        const says = answer.startsWith("done ")
          ? JSON.parse(answer.slice(5), (_, value) => value ?? undefined)
          : answer
        said.push(says.ask?.["0"] ? { ask: says.ask["0"] } : says)
      }
      expect({ folder, input, said: said[0] }).toEqual({ folder, input, said: said[1] })
      return Object.keys(said[1])[0]
    }
    expect(await look("plain")).toBe("0")
    expect(await look("lone")).toBe("ask")
    expect(await look("lone", { scope: "user" })).toBe("ask")
    for (const origin of ORIGINS) {
      await git("a", "remote", "set-url", "origin", origin.replace("@world", world))
      await look("a")
      await look("a", { scope: "clone", failed: "HTTP 404" })
      for (const admin of [true, false, undefined]) await look("a", { fork: false, admin })
      await look("a", { fork: true, admin: true })
    }
    await git("a", "remote", "set-url", "origin", "git@github.com:some/thing.git")
    expect(await act("Blood", "a", "ask")).toBe("done some/thing")
    for (const name of [
      "AGENTS.md",
      "CONTRIBUTING.rst",
      "contributing.md",
      ".github/CONTRIBUTING.md",
      "claude.md",
      "README.md",
    ])
      await write(`a/${name}`, "x\n")
    expect(await look("a", { fork: false, admin: true })).toBe("ask")
    more = { ...more, CLAUDE_CODE_REMOTE: "true" }
    await look("a", { fork: false, admin: true })
    await write(`a/.holyagent/${RECORD}`, "{}\n")
    await git("a", "add", ".holyagent")
    expect(await look("a", { fork: false, admin: true })).toBe("record")
    await look("a", { fork: true })
    await look("a", { failed: "no" })
    await git("a", "update-ref", "refs/remotes/origin/holyagent/state", "HEAD")
    expect(await look("a", { fork: false, admin: true })).toBe("record")
    await look("a", { failed: "no" })
    // The clone has records in its work tree, so JavaScript makes the change.
    expect(await act("Blood", "a", ...set("branch"))).toStartWith("hand-over ")
    expect(await act("JavaScript", "a", ...set("branch"))).toStartWith("done ")
    expect(await look("a")).toBe("configured")
    expect(await act("Blood", "a", "ask")).toBe("done")
  } finally {
    more = {}
  }
}, 120_000)

/** Starts a change as a program of its own, which can be ended on the way. */
const start = (side: Side, folder: string, name: string, input: Input = {}) =>
  spawnProcess({
    cmd: [
      ...(side === "Blood"
        ? [trial, "place"]
        : [process.execPath, join(import.meta.dir, "place.ts")]),
      name,
      JSON.stringify(input),
    ],
    cwd: join(world, folder),
    env: { ...environment(), PWD: join(world, folder) },
    stdin: "ignore",
    stdout: "pipe",
    stderr: "pipe",
  })

const heads = async (folder: string) =>
  (await git(folder, "rev-parse", "refs/heads/holyagent/state")).text().trim()

/** Syncs until it is done: a git that a dead sync started may still be at work. */
const settle = async (side: Side, folder: string) => {
  let answer = ""
  for (let tries = 0; tries < 60 && !answer.startsWith("done"); tries++) {
    if (tries > 0) await Bun.sleep(50)
    answer = await act(side, folder, "sync")
  }
  expect(answer).toStartWith("done ")
}

const names = async (folder: string) =>
  (
    await git(
      folder,
      "ls-tree",
      "-r",
      "--name-only",
      "refs/heads/holyagent/state",
      ".holyagent/intents",
    )
  ).text()

test("two machines that sync in any order lose no record and rewrite nothing on the remote", async () => {
  let seed = 7
  const next = (count: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648
    return Math.floor(seed / 65_536) % count
  }
  await makeWorld()
  await act("JavaScript", "a", ...set("branch", "user"))
  await act("Blood", "a", "make")
  await write(`a/${TREE}/.holyagent/${RECORD}`, "{}\n")
  await settle("Blood", "a")
  await settle("JavaScript", "b")
  const written = [RECORD]
  let before = await heads("origin.git")
  for (let round = 0; round < 40; round++) {
    const machine = next(2) === 0 ? "a" : "b"
    const side = machine === "a" ? "Blood" : "JavaScript"
    const path = `intents/r-${round}/intent.json`
    await write(`${machine}/${TREE}/.holyagent/${path}`, `{"at":${round}}\n`)
    written.push(path)
    if (next(3) > 0) {
      // Now and then both at once: the later push is refused then, and moves nothing.
      const both = next(3) === 0
      const other = both
        ? act(side === "Blood" ? "JavaScript" : "Blood", machine === "a" ? "b" : "a", "sync")
        : undefined
      expect(await act(side, machine, "sync")).toMatch(
        /^(done |refused The state branch was not synced: origin rejected)/,
      )
      await other
    }
    const now = await heads("origin.git")
    await git("origin.git", "merge-base", "--is-ancestor", before, now)
    before = now
  }
  for (const [side, folder] of [
    ["Blood", "a"],
    ["JavaScript", "b"],
    ["Blood", "a"],
  ] as const)
    await settle(side, folder)
  const wanted = written
    .map((path) => `.holyagent/${path}\n`)
    .toSorted()
    .join("")
  for (const folder of ["a", "b", "origin.git"])
    expect(
      (await names(folder))
        .split(/(?<=\n)/)
        .toSorted()
        .join(""),
    ).toBe(wanted)
}, 180_000)

test.each([
  ["Blood", 45, 1, 5],
  ["JavaScript", 14, 150, 45],
] as const)(
  "a %s sync ended at any point leaves a state both versions go on from",
  async (side, rounds, first, apart) => {
    await makeWorld()
    await act("JavaScript", "a", ...set("branch", "user"))
    await act("JavaScript", "a", "make")
    await write(`a/${TREE}/.holyagent/${RECORD}`, "{}\n")
    await settle("JavaScript", "a")
    let before = await heads("origin.git")
    const written = [`.holyagent/${RECORD}`]
    for (let round = 0; round < rounds; round++) {
      // Every third time the clone is new, so the sync makes the work tree as well.
      if (round % 3 === 0) {
        await rm(join(world, "b"), { recursive: true, force: true })
        await git(".", "clone", "-q", join(world, "origin.git"), "b")
      }
      const clone = existsSync(join(world, "b", TREE, ".holyagent"))
      for (const folder of clone ? ["a", "b"] : ["a"]) {
        const path = `.holyagent/intents/${folder}-${round}/intent.json`
        await write(`${folder}/${TREE}/${path}`, "{}\n")
        written.push(path)
      }
      await settle("Blood", "a")
      const job = start(side, "b", "sync")
      await Bun.sleep(first + (round % 15) * apart)
      job.kill("SIGKILL")
      await job.exited
      await settle(round % 2 === 0 ? "JavaScript" : "Blood", "b")
      await settle(round % 2 === 0 ? "Blood" : "JavaScript", "a")
      const now = await heads("origin.git")
      await git("origin.git", "merge-base", "--is-ancestor", before, now)
      before = now
      for (const folder of ["a", "b", "origin.git"])
        expect((await names(folder)).trim().split("\n")).toEqual(written.toSorted())
    }
  },
  240_000,
)

test("a move that JavaScript did not finish is left to it", async () => {
  for (const mark of [`${TREE}.migration-sweep`, ".git/holyagent/migration/journal.json"]) {
    await makeWorld()
    await act("JavaScript", "a", ...set("local"))
    await write(`a/.holyagent/${RECORD}`, "{}\n")
    await git("a", "config", "holyagent.stateMode", "branch")
    await write(`a/${mark}`, "")
    const before = await seen()
    for (const name of ["sync", "make", "make.kept"])
      expect(await act("Blood", "a", name)).toStartWith("hand-over ")
    expect(await act("Blood", "a", ...set("work"))).toStartWith("hand-over ")
    expect(await seen()).toEqual(before)
  }
}, 60_000)

test("a remote that does not answer is given up on", async () => {
  await makeWorld()
  await write("home/hang", "#!/bin/sh\nsleep 60\n")
  await chmod(join(world, "home/hang"), 0o755)
  await act("Blood", "a", ...set("branch"))
  await git("a", "remote", "set-url", "origin", "ssh://nowhere.invalid/x")
  more = { GIT_SSH_COMMAND: join(world, "home/hang") }
  try {
    const from = performance.now()
    expect(await act("Blood", "a", "make")).toStartWith("done ")
    expect(performance.now() - from).toBeLessThan(20_000)
  } finally {
    more = {}
  }
}, 60_000)
