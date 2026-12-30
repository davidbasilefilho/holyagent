import { expect, test } from "bun:test"
import { readFile } from "node:fs/promises"
import { join } from "node:path"

import {
  act,
  compare,
  type Input,
  makeWorld,
  plain,
  set,
  type Step,
  useWorld,
  world,
} from "./world.ts"

// Saved hillclimbs with their skills, and local notes, by both versions.

useWorld()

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
