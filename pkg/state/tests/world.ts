import { afterAll, afterEach, beforeAll, beforeEach, expect } from "bun:test"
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

import { buildTrial } from "./build.ts"
import { placeChange } from "./place.ts"

// The projects of the `place-*.test.ts` files, on which the package and the JavaScript version do the
// same: on equal projects, and in turns on one. Remotes are bare repositories here.

/** The version that makes a change. */
export type Side = "Blood" | "JavaScript"
/** What a change is given. */
// oxlint-disable-next-line typescript/no-explicit-any
export type Input = any
/** A change of the project in a folder, or `git`, `write`, `remove` or `link` there. */
export type Step = readonly [folder: string, name: string, ...input: ReadonlyArray<Input>]

let base: string
let made: number
let more: Readonly<Record<string, string>> = {}

/** The program in Blood that makes a change of the project. */
export let trial: string
/** The folder of the projects of one test. */
export let world: string

/** Adds to the environment of every program, until the test ends. */
export const addEnvironment = (added: Readonly<Record<string, string>>) => {
  more = { ...more, ...added }
}

/** Builds the program for the tests of a file and gives each test a folder of its own. */
export const useWorld = () => {
  let remove: () => Promise<void>
  beforeAll(async () => {
    ;({ trial, remove } = await buildTrial())
  }, 300_000)
  afterAll(() => remove())

  beforeEach(async () => {
    base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-state-place-")))
    world = join(base, "world")
    made = 0
    more = {}
  })
  afterEach(() => rm(base, { recursive: true, force: true, maxRetries: 5 }))
}

/** The environment of every program of a test. */
export const environment = () => ({
  PATH: process.env.PATH ?? "",
  HOME: join(world, "home"),
  TMPDIR: base,
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_DATE: "2026-01-02T03:04:05Z",
  GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z",
  HOLYAGENT_TELEMETRY: "off",
  ...more,
})

/** Runs git in a folder of the world. */
export const git = (folder: string, ...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(join(world, folder)).env(environment()).quiet()

/** Writes a file of the world and the folders above it. */
export const write = async (path: string, text: string) => {
  await mkdir(dirname(join(world, path)), { recursive: true })
  await Bun.write(join(world, path), text)
  if (path.includes("/hooks/")) await chmod(join(world, path), 0o755)
}

/** The work tree of the default branch of records, below a clone. */
export const TREE = ".git/holyagent/holyagent-state-c9bdc9d6fc"
/** The file of a record, below the state folder. */
export const RECORD = "intents/x-1/intent.json"

/**
 * Makes the world anew at the same path: `origin.git` with a first commit, the clones `a` and `b`
 * of it, `lone` without a remote, and `plain`, which is no repository.
 */
export const makeWorld = async () => {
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

/** Makes a change with one of the versions and gives its answer. */
export const act = (side: Side, folder: string, name: string, input: Input = {}) =>
  side === "Blood"
    ? blood(folder, name, input)
    : placeChange(name, input, join(world, folder), environment())

/** Times, and what depends on them: hashes of files that have one, and ids of commits. */
export const plain = (text: string) =>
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

/** Everything in the world that both versions have to leave the same. */
export const seen = async () => {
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
export const compare = async (steps: ReadonlyArray<Step>, handed: ReadonlyArray<string> = []) => {
  const js = await play(() => "JavaScript", steps)
  const own = await play(() => "Blood", steps)
  expect(own.said).toEqual(js.said)
  expect(own).toEqual({ ...js, handed: [...handed] })
  for (const odd of [0, 1]) {
    const mixed = await play((at) => (at % 2 === odd ? "Blood" : "JavaScript"), steps)
    expect({ ...mixed, handed: js.handed }).toEqual(js)
  }
}

/** The change that sets the state mode. */
export const set = (mode: string, scope = "clone"): readonly [string, Input] => [
  "mode.set",
  { mode, scope },
]

/** The step that writes a record in the work tree of a clone. */
export const record = (clone: string, name: string, text = "{}\n"): Step => [
  clone,
  "write",
  `${TREE}/.holyagent/intents/${name}/intent.json`,
  text,
]
