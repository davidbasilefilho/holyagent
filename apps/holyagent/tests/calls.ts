import { afterAll, afterEach, beforeAll, beforeEach, expect, setDefaultTimeout } from "bun:test"
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { bloodProgram } from "../../../scripts/blood-program.ts"
import { type Mode, stateFolder } from "./state.ts"
import { filesIn, ID, steady } from "./steady.ts"

// The command line in Blood against the one in JavaScript: the same calls on equal projects at the
// same path have to print the same, end the same and leave the same files and commits, but for
// random ids and times.
/** When all commits are made. */
export const DATE = "2026-01-02T03:04:05Z"

let program: string
let script: string
/** The folder of the test that runs, with a home, a plugin, a project and its remote. */
export let root: string

/**
 * Gives each test of the file a folder of its own, and the time that two sides take. `bundle` is
 * the command line in JavaScript, which lasts as long as the file that made it.
 */
export const inProjects = (bundle: string) => {
  script = bundle
  setDefaultTimeout(120_000)
  afterAll(() => setDefaultTimeout(30_000))
  beforeAll(async () => {
    program = await bloodProgram()
  }, 300_000)
  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-records-")))
  })
  afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))
}

type Env = Readonly<Record<string, string>>
/** Which version answers. */
export type Side = "Blood" | "JavaScript"

/** A call of the command line. */
export interface Call {
  /** `$name` stands for the id that an earlier call with this `as` printed first. */
  readonly words: ReadonlyArray<string>
  readonly as?: string
  readonly stdin?: string
  readonly env?: Env
  /** The folder of the call inside the project. */
  readonly cwd?: string
  /** Files of the project that are written before the call, with `$name` in them as in `words`. */
  readonly files?: Readonly<Record<string, string>>
  /** Whether the JavaScript is the one to answer; `either` where that is up to the mode. */
  readonly handed?: boolean | "either"
}

/** The call that a line of a shell says, with only single quotes. */
export const call = (line: string, more: Omit<Call, "words"> = {}): Call => ({
  words: [...line.matchAll(/'([^']*)'|(\S+)/g)].map(([, quoted, word]) => quoted ?? word ?? ""),
  ...more,
})
/** Makes the place of the records ready, which some modes leave to the JavaScript. */
export const FIRST = call("intent create --objective 'Be first' --criterion 'it is fast'", {
  as: "first",
  handed: "either",
})
/** A call that the JavaScript has to answer. */
export const handed = (line: string, more: Omit<Call, "words"> = {}) =>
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

/** Runs git in the project. */
export const git = (...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(join(root, "project")).env(environment()).quiet()

/** An empty repository with a remote, a person to commit as, and a `gh` that answers for GitHub. */
export const make = async (mode?: Mode) => {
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
    `#!/bin/sh\nprintf '%s ' "$@" >> ${root}/gh-calls\ncat >> ${root}/gh-calls\necho '${JSON.stringify({ ...pull, state: "OPEN", labels: [{ name: "hold" }], autoMergeRequest: null, comments: [] })}'\n`,
  )
  await chmod(join(root, "bin/gh"), 0o755)
  await Bun.write(
    join(root, "plugin/scripts/script"),
    `#!/bin/sh\n: > ${root}/asked\nexec ${process.execPath} ${script} "$@"\n`,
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

/** Starts a command in the project, whatever its end. */
export const start = async (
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
export const commandOf = (side: Side) => {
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
    const named = (text: string) =>
      text.replaceAll(/\$([a-z]\w*)/g, (whole, name: string) => names.get(name) ?? whole)
    for (const [name, text] of Object.entries(each.files ?? {}))
      await Bun.write(join(root, "project", named(name)), named(text))
    const words = each.words.map(named)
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
    briefs: await filesIn(join(root, "project/.git/holyagent/briefs")),
    reports: await filesIn(join(root, "project/.git/holyagent/reports")),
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
export const both = async (calls: ReadonlyArray<Call>, mode?: Mode) => {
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
