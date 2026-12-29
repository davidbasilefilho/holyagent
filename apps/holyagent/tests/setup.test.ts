import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  expect,
  setDefaultTimeout,
  test,
} from "bun:test"
import { chmod, lstat, mkdir, mkdtemp, readdir, realpath, rm, symlink } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { $ } from "bun"

import { CLOUD_FILE } from "../../../pkg/runtime/src/telemetry/cloud.ts"
import {
  NOTICE_FILE,
  SCHEDULE_FILE,
  SCHEDULE_TITLE,
} from "../../../pkg/runtime/src/telemetry/job.ts"
import { LAUNCHER_FILE } from "../../../pkg/runtime/src/telemetry/schedule.ts"
import { cliBundle } from "../../../pkg/runtime/tests/run-cli.ts"
import { bloodProgram } from "../../../scripts/blood-program.ts"
import { filesIn } from "./steady.ts"

// The setup of Claude Code in Blood against the one in JavaScript: the same calls on equal home
// folders at the same path print the same, end the same and leave the same files.
const script = await cliBundle("public")
let program: string
let root: string

setDefaultTimeout(120_000)
afterAll(() => setDefaultTimeout(30_000))
beforeAll(async () => {
  program = await bloodProgram()
}, 300_000)
beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "holyagent-setup-")))
})
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 5 }))

const USER = "home/.claude/settings.json"
const RECORD = "home/.claude/holyagent/setup-records.json"
const SHARED = "project/.claude/settings.json"
const LOCAL = "project/.claude/settings.local.json"
const CONFIG = "home/.holyagent/config.json"

const json = (value: unknown) => JSON.stringify(value)
const pretty = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`
/** A record of `keys` that setup put into `file`. */
const record = (file: string, keys: ReadonlyArray<unknown>, more = {}) => ({
  [RECORD]: () => pretty({ files: { [join(root, file)]: { keys, ...more } } }),
})

interface Case {
  /** The arguments after `setup claude` of each call, in order. */
  readonly calls: ReadonlyArray<string>
  /** Files below the folder of the test, before the first call. */
  readonly files?: Readonly<Record<string, string | (() => string)>>
  readonly env?: Readonly<Record<string, string>>
  /** What else there is before the first call. */
  readonly prepare?: () => Promise<unknown>
  /** The folder of the calls below that of the test. */
  readonly cwd?: string
  /** Whether the JavaScript is the one to answer. */
  readonly handed?: boolean
  /** The calls need Context7, which is skipped otherwise. */
  readonly context7?: boolean
}

const PAGE = json({ codeSnippets: [], infoSnippets: [{ content: "call useState(0)" }] })
/** A Context7 that answers `docs` with a page, and writes down how it was asked. */
const context7 = (docs = `echo '${PAGE}'`, version = "echo 1.2.3") => `#!/bin/sh
echo "$@" >> ${root}/asked-context7
env | grep -v '^_=\\|^PWD=\\|^SHLVL=\\|^OLDPWD=' | sed "s#$HOME#<scratch>#g" | sort >> ${root}/asked-context7
case $1 in
  --version) ${version};;
  library) echo '[{"id":"/reactjs/react.dev","title":"React"}]';;
  docs) ${docs};;
esac
`

const executable = async (name: string, text: string) => {
  await Bun.write(join(root, name), text)
  await chmod(join(root, name), 0o755)
}

const git = (...args: ReadonlyArray<string>) =>
  $`git ${args}`.cwd(join(root, "project")).env({ PATH: process.env["PATH"], HOME: root }).quiet()

/** The kind and the permissions of every file, which `filesIn` does not tell. */
const modesIn = async (folder: string) => {
  const names = (await readdir(folder, { recursive: true })).filter(
    (name) => !name.includes(".git/"),
  )
  return Object.fromEntries(
    await Promise.all(
      names.toSorted().map(async (name) => [name, (await lstat(join(folder, name))).mode] as const),
    ),
  )
}

const play = async (side: "Blood" | "JavaScript", it: Case) => {
  for (const name of await readdir(root)) await rm(join(root, name), { recursive: true })
  for (const folder of ["home", "project", "bin"]) await mkdir(join(root, folder))
  await git("init", "-q")
  // Nothing of this machine but git is on the path, not even its table of jobs.
  await symlink(Bun.which("git") ?? "", join(root, "bin/git"))
  await executable("bin/node", "#!/bin/sh\n")
  await executable("bin/crontab", "#!/bin/sh\nexit 1\n")
  await executable(
    "script",
    `#!/bin/sh\n: > ${root}/asked\nexec ${process.execPath} ${script} "$@"\n`,
  )
  for (const [name, text] of Object.entries(it.files ?? {}))
    await Bun.write(join(root, name), typeof text === "string" ? text : text())
  await it.prepare?.()
  const told: Array<unknown> = []
  const by: Array<string> = []
  for (const line of it.calls) {
    const words = ["setup", "claude", ...line.split(" ").filter((word) => word !== "")]
    if (it.context7 !== true && !words.includes("--undo")) words.push("--skip-ctx7")
    await rm(join(root, "asked"), { force: true })
    const command =
      side === "Blood" ? [program, "public", join(root, "script"), "--"] : [join(root, "script")]
    const ran = await $`${command} ${words} < /dev/null`
      .cwd(join(root, it.cwd ?? "project"))
      .env({ HOME: join(root, "home"), TMPDIR: root, PATH: join(root, "bin"), ...it.env })
      .quiet()
      .nothrow()
    by.push((await Bun.file(join(root, "asked")).exists()) ? "JavaScript" : "Blood")
    told.push({ line, code: ran.exitCode, out: ran.stdout.toString(), err: ran.stderr.toString() })
  }
  await rm(join(root, "asked"), { force: true })
  const files = await filesIn(root)
  return {
    by,
    left: {
      told,
      files: Object.fromEntries(
        Object.entries(files).filter(([name]) => !name.startsWith("project/.git/")),
      ),
      modes: await modesIn(root),
    },
  }
}

/** Holds both sides against each other and gives what the program in Blood left. */
const same = async (it: Case) => {
  const javascript = await play("JavaScript", it)
  const blood = await play("Blood", it)
  expect(blood.left).toEqual(javascript.left)
  expect([...new Set(blood.by)]).toEqual([it.handed === true ? "JavaScript" : "Blood"])
  return blood.left
}

test("a first setup, a second one and an undo", async () => {
  const { files } = await same({
    calls: ["--dry-run", "", "", "--undo --dry-run", "--scope user --undo", "--undo"],
  })
  expect(files[USER]).toBe("{}\n")
  expect(files[RECORD]).toBe('{\n  "files": {}\n}\n')
})

const MINE = {
  zebra: [1, 2.5, 1e21, { deep: null }],
  env: { MINE: "é ☃", CLAUDE_AUTOCOMPACT_PCT_OVERRIDE: "80" },
  attribution: { commit: "me" },
  modelSettings: { "claude-opus-5-6": { effortLevel: "low", x: 1 }, "claude-opus-5-5": {} },
  extraKnownMarketplaces: "none",
  agent: "mine",
  hooks: {},
}

test("the values of the person and their order stay", async () => {
  const { files } = await same({
    files: { [USER]: json(MINE) },
    calls: ["--keep-effort", "", "--undo"],
  })
  const left = JSON.parse(files[USER] ?? "") as typeof MINE
  // The effort is the one thing that a setup sets again and cannot bring back.
  expect({ ...left, modelSettings: 0 }).toEqual({ ...MINE, modelSettings: 0 })
  expect(Object.keys(left)).toEqual(Object.keys(MINE))
})

test("the answers, and what a project shares", async () => {
  const answers = "--git-instructions apply --history-days 365 --compaction apply"
  for (const scope of ["user", "project", "local"]) {
    await same({
      calls: [
        `--scope ${scope}`,
        `--scope ${scope} --git-instructions keep --compaction keep --dry-run`,
        `--scope ${scope} --git-instructions keep --compaction keep`,
        `--scope ${scope}`,
        `--scope=${scope} ${answers} --dry-run`,
        `--scope ${scope} ${answers} --subagent-cache-ttl 5m`,
        `--scope ${scope} --subagent-cache-ttl 1h --no-tui`,
        `--scope ${scope} --undo --non-interactive`,
      ],
    })
  }
})

test("a lifetime and an effort that setup wrote follow their defaults", async () => {
  const path = ["subagentPromptCacheTtl"]
  await same({
    files: {
      [USER]: json({ subagentPromptCacheTtl: "5m" }),
      ...record(USER, [{ path, value: "5m" }]),
    },
    calls: ["--dry-run", "", "--undo"],
  })
})

test("a record of an older version is taken back", async () => {
  const window = ["modelSettings", "claude-opus-5-5", "autoCompactWindow"]
  const deny = { path: ["permissions", "deny"], value: ["WebSearch", "WebFetch"] }
  const files = {
    [USER]: json({
      permissions: { deny: ["Bash", "WebFetch", "WebSearch"], allow: [] },
      modelSettings: { "claude-opus-5-5": { autoCompactWindow: 450_000 } },
      extraKnownMarketplaces: { holyagent: { source: { repo: "a", source: "github" } } },
    }),
    ...record(USER, [
      deny,
      { path: window, value: 450_000 },
      // The order of the keys of a value does not count.
      {
        path: ["extraKnownMarketplaces", "holyagent"],
        value: { source: { source: "github", repo: "a" } },
      },
      { path: ["gone"], value: 1 },
    ]),
  }
  const { files: left } = await same({ files, calls: ["--undo --dry-run", "--undo"] })
  expect(left[USER]).toBe(pretty({ permissions: { deny: ["Bash"], allow: [] } }))
  await same({ files, calls: ["--dry-run", "", "--undo"] })
  await same({
    files: {
      ...files,
      [USER]: json({ modelSettings: { "claude-opus-5-5": { autoCompactWindow: 5 } } }),
    },
    calls: ["", "", "--undo"],
  })
  await same({
    files: { ...files, [USER]: json({ permissions: { deny: ["WebFetch"] } }) },
    calls: ["--undo"],
  })
})

test("what the record has of other files and of Pi stays", () =>
  same({
    files: {
      [RECORD]: () =>
        pretty({
          files: {
            [join(root, USER)]: {
              keys: [{ path: ["a"], value: 1 }],
              gitInstructions: "keep",
              packages: ["npm:@a/b@^1.2", "/opt/holyagent"],
            },
            "/elsewhere/settings.json": { keys: [], compaction: "apply" },
          },
        }),
    },
    calls: ["", "--undo", "", "--undo"],
  }))

test("the scope that the files of a project lead to", async () => {
  const on = json({ enabledPlugins: { "holyagent@holyagent": true } })
  const off = json({ enabledPlugins: { "holyagent@holyagent": false } })
  await same({ files: { [LOCAL]: on }, calls: ["--dry-run", "", "--undo"], cwd: "project" })
  await same({
    files: { [LOCAL]: on, "project/below/a": "" },
    calls: [""],
    cwd: "project/below",
  })
  await same({ files: { [LOCAL]: off, [SHARED]: on }, calls: [""] })
  await same({ files: { [SHARED]: on }, calls: [""] })
  await same({ files: { [SHARED]: "no" }, calls: [""], handed: true })
  await same({ files: { [LOCAL]: "no" }, calls: [""], handed: true })
  for (const tracked of [".claude/settings.local.json", ".claude/Settings.Local.json"])
    await same({
      files: { [LOCAL]: on, [`project/${tracked}`]: on },
      prepare: () => git("add", "-f", tracked),
      calls: [""],
    })
  await same({
    files: { [LOCAL]: on },
    prepare: () => $`git init -q`.cwd(join(root, "project/.claude")).quiet(),
    calls: [""],
  })
  // A folder that git does not keep, and one whose git names another folder.
  await same({ files: { "loose/.claude/settings.local.json": on }, calls: [""], cwd: "loose" })
  await same({ files: { "loose/a": "" }, calls: ["--scope local"], cwd: "loose" })
  await same({
    files: { [LOCAL]: on },
    prepare: async () => {
      await mkdir(join(root, "other"))
      await git("config", "core.worktree", join(root, "other"))
    },
    calls: ["", "--scope project"],
  })
  await same({
    files: { "other/settings.local.json": on },
    prepare: () => symlink(join(root, "other"), join(root, "project/.claude")),
    calls: [""],
  })
  await same({
    files: { "other/settings.local.json": on },
    prepare: () => symlink(join(root, "other"), join(root, "project/.claude")),
    calls: ["--scope local"],
    handed: true,
  })
})

test("links and permissions of the settings stay", async () => {
  await same({
    files: { "dots/claude.json": json({ a: 1 }) },
    prepare: async () => {
      await chmod(join(root, "dots/claude.json"), 0o640)
      await mkdir(join(root, "home/.claude"))
      await symlink(join(root, "dots/claude.json"), join(root, USER))
    },
    calls: ["", "--undo"],
  })
  await same({
    env: { CLAUDE_CONFIG_DIR: join(root, "elsewhere/claude/") },
    calls: ["--dry-run", "", "--undo"],
  })
})

test("a window that counts over the one of setup is named", async () => {
  await same({
    files: {
      [USER]: json({
        modelSettings: {
          a: { autoCompactWindow: 500_000 },
          b: { autoCompactWindow: " 600000 " },
          c: { autoCompactWindow: 1.5 },
          d: 7,
        },
        autoCompactEnabled: false,
        env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: "900000" },
      }),
    },
    calls: ["", "--scope project", "--dry-run --compaction keep"],
  })
})

test("T3 Code is offered where nothing of it was chosen", async () => {
  const files = { "home/.t3/a": "" }
  await same({ files, calls: ["--dry-run", "", "--undo"] })
  const t3 = "home/.t3/userdata/settings.json"
  await same({ files: { ...files, ...record(t3, [{ path: ["a"], value: 1 }]) }, calls: [""] })
  const pi = [{ path: ["providerInstances", "pi"], value: 1 }]
  await same({ files: { ...files, ...record(t3, pi) }, calls: [""] })
})

test("Context7 has to answer without an account", async () => {
  const has = (text: () => string, more: Partial<Case> = {}) =>
    same({ context7: true, calls: [""], ...more, prepare: () => executable("bin/ctx7", text()) })
  const { files } = await has(context7, {
    calls: ["--dry-run", ""],
    env: { NO_PROXY: "a.example", SECRET: "x" },
  })
  expect(files["asked-context7"]).not.toContain("SECRET")
  await has(() => context7(undefined, "echo v1"))
  await has(() => context7("echo no"))
  await has(() => context7(`echo '{"codeSnippets":[],"infoSnippets":[]}'`))
  await has(() =>
    context7(`echo '{"codeSnippets":[{"codeList":[{"code":"useState()"}]}],"infoSnippets":[]}'`),
  )
  for (const reason of ["Monthly Quota exceeded", "HTTP 429", "Rate limit", "401", "14010 quotas"])
    await has(() => context7(`echo '${reason}' >&2; exit 1`))
  await has(() => context7("sleep 9"))
  // Another place, none, and those that only the JavaScript goes on with.
  const managed = "home/.holyagent/tools/ctx7/bin/ctx7"
  await same({ context7: true, calls: [""], prepare: () => executable(managed, context7()) })
  await same({
    context7: true,
    calls: [""],
    prepare: () => executable("home/.bun/bin/ctx7", context7()),
  })
  await same({ context7: true, calls: ["--dry-run"] })
  await has(context7, { env: { HTTPS_PROXY: "http://a:b@localhost:1" }, handed: true })
  await same({
    context7: true,
    calls: [""],
    handed: true,
    prepare: () => executable("project/ctx7", context7()),
    env: { PATH: `${join(root, "project")}:${join(root, "bin")}` },
  })
})

test("what only the JavaScript does goes there before anything changed", async () => {
  const handed = (more: Partial<Case>) => same({ calls: [""], handed: true, ...more })
  await handed({
    calls: [
      "--help",
      "more",
      "--scope all",
      "--scope",
      "--subagent-cache-ttl 2h",
      "--history-days 0",
      "--compaction yes",
      "--nothing",
      "--undo --channel dev",
      "--channel dev --dry-run",
      "--telemetry false --dry-run",
      "--cloud --dry-run",
    ],
  })
  for (const text of ["{ // mine\n}", "[]", "", '{"1": 2}'])
    await handed({ files: { [USER]: text } })
  for (const text of ["no", '{"files":{"/a":{"keys":[{"path":[],"value":1}]}}}', '{"more":1}'])
    await handed({ files: { [RECORD]: text } })
  // A package that would be an option of `pi remove`.
  await handed({ files: record(USER, [], { packages: ["--approve"] }) })
  await handed({ files: { [CONFIG]: json({ claude: { enable: false } }) } })
  await handed({
    files: { [CONFIG]: json({ telemetry: { autosync: true } }) },
    calls: ["--dry-run"],
  })
  for (const name of [SCHEDULE_FILE, LAUNCHER_FILE, NOTICE_FILE, CLOUD_FILE])
    await handed({ files: { [`home/.holyagent/telemetry/${name}`]: "{}" }, calls: ["--dry-run"] })
  await handed({
    calls: ["--undo"],
    prepare: () => executable("bin/crontab", `#!/bin/sh\necho '# ${SCHEDULE_TITLE}'\n`),
  })
  await handed({ env: { CLAUDE_CODE_REMOTE: "true" }, calls: ["--dry-run"] })
})

test("a record that cannot be written is told of after the settings changed", async () => {
  const folder = dirname(join(root, RECORD))
  const { by, left } = await play("Blood", {
    calls: [""],
    prepare: async () => {
      await mkdir(folder, { recursive: true })
      await chmod(folder, 0o500)
    },
  })
  await chmod(folder, 0o700)
  expect(by).toEqual(["Blood"])
  expect(left.told).toMatchObject([{ code: 1 }])
  expect(json(left.told)).toContain("! user settings: ")
  expect(JSON.parse(left.files[USER] ?? "")).toMatchObject({ autoCompactWindow: 400_000 })
})
