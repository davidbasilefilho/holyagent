import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test"
import { chmod, copyFile, exists, mkdir, mkdtemp, readdir, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { bloodProgram } from "../../../scripts/blood-program.ts"
import { start } from "./starts.ts"

// The daily cleanup from the commit on, with the built program: the work tree an agent makes a
// commit in is written down, and the start of a later session removes it. What stays and
// what goes is in pkg/leftovers/tests. Everything is below one temporary folder, HOME included.
const plugin = join(import.meta.dir, "../../../pkg/integrations/claude/dist/holyagent")
const OLD = "0190a0b0-1111-4222-8333-444455556666"
const NEW = "0190a0b0-7777-4222-8333-444455556666"
/** When a folder last changed cannot be set, so the program is told that it is four days later. */
const CLOCK = `
#define _GNU_SOURCE
#include <sys/syscall.h>
#include <time.h>
#include <unistd.h>
int clock_gettime(clockid_t id, struct timespec *now) {
  int failed = syscall(SYS_clock_gettime, id, now);
  if (!failed && id == CLOCK_REALTIME) now->tv_sec += 4 * 86400;
  return failed;
}
`
const canShiftClock = process.platform === "linux"

let places: string
let program: string
let clock: string
beforeAll(async () => {
  program = await bloodProgram()
  places = await realpath(await mkdtemp(join(tmpdir(), "holyagent-leftovers-hooks-")))
  clock = join(places, "clock.so")
  if (!canShiftClock) return
  await Bun.write(join(places, "clock.c"), CLOCK)
  await $`clang -shared -fPIC -o ${clock} ${join(places, "clock.c")}`.quiet()
}, 300_000)
afterAll(() => rm(places, { recursive: true, force: true, maxRetries: 5 }))

let root: string
const at = (...names: ReadonlyArray<string>) => join(root, ...names)
const scratch = (session: string) => at("scratch/-project", session, "scratchpad")
const transcript = (session: string) => at("home/.claude/projects/-project", `${session}.jsonl`)
const tree = () => at("tree")

beforeEach(async () => {
  root = await mkdtemp(join(places, "place-"))
  await start()(root)
  // Where the plugin looks for the program.
  const native = await Bun.file(join(plugin, "scripts/native.sh")).text()
  const id = /\/aot\/([^$]+)\.\$ha_system/.exec(native)?.[1]
  const name = `${id}.${process.platform}-${process.arch}-native.aot`
  await mkdir(at("data/aot"), { recursive: true })
  await copyFile(program, at("data/aot", name))
  await Bun.write(at("data/aot", `${name}.any.ok`), "")
  await mkdir(at("tmp"), { recursive: true })
  await Bun.write(at("home/.gitconfig"), "[user]\n\tname = Octo\n\temail = octo@example.com\n")
  await $`git init -q --bare ${at("remote.git")} && git -C ${at("project")} remote add origin ${at("remote.git")} && git -C ${at("project")} push -q origin HEAD:refs/heads/main`.quiet()
  await Bun.write(transcript(OLD), "{}\n")
  await Bun.write(transcript(NEW), "{}\n")
  await mkdir(at("home/.claude/sessions"))
  await Bun.write(join(scratch(OLD), "app/node_modules/a.js"), "1")
  await Bun.write(join(scratch(OLD), "notes.md"), "mine")
})

const environment = () => ({
  PATH: `${at("bin")}:${process.env["PATH"] ?? ""}`,
  HOME: at("home"),
  TMPDIR: at("tmp"),
  CLAUDE_CONFIG_DIR: at("home/.claude"),
  HOLYAGENT_TELEMETRY: "off",
})
const hook = async (name: string, payload: object, isLater = false) => {
  const input = JSON.stringify({ session_id: NEW, cwd: at("project"), ...payload })
  const done =
    await $`sh ${join(plugin, "scripts/start-hook.sh")} hook.js ${name} < ${new Response(input)}`
      .cwd(at("project"))
      .env({
        ...environment(),
        CLAUDE_PLUGIN_ROOT: plugin,
        CLAUDE_PLUGIN_DATA: at("data"),
        // With options for Bun that a build cannot take, no builds are downloaded.
        BUN_OPTIONS: "--no-install",
        ...(isLater && canShiftClock && { LD_PRELOAD: clock }),
      })
      .quiet()
  expect(done.stderr.toString()).toBe("")
}
const startSession = () =>
  hook(
    "session-start",
    {
      hook_event_name: "SessionStart",
      source: "startup",
      transcript_path: transcript(NEW),
      scratchpad_dir: scratch(NEW),
    },
    true,
  )
const addTree = async () => {
  await $`git -C ${at("project")} worktree add -q -b work ${tree()}`.quiet()
  await Bun.write(join(tree(), "mine.txt"), "mine")
  const commit = ["vcs", "commit", "-m", "Add mine", "--", "mine.txt"]
  await $`${program} cli ${at("data")} ${at("no-script")} -- ${commit}`
    .cwd(tree())
    .env({ ...environment(), CLAUDE_CODE_SESSION_ID: NEW })
    .quiet()
  // GitHub merged what it has.
  const head = (await $`git -C ${tree()} rev-parse HEAD`.text()).trim()
  await Bun.write(
    at("bin/gh"),
    `#!/bin/sh\ncase "$*" in *--base*) echo "[]";; *) echo '[{"headRefOid":"${head}"}]';; esac\n`,
  )
  await chmod(at("bin/gh"), 0o755)
}
const records = () => at("home/.holyagent/leftovers")
/** Waits for it; what is there then is for the test to say. */
const until = async (done: () => Promise<boolean>) => {
  for (let i = 0; i < 400 && !(await done()); i++) await Bun.sleep(25)
}
const removed = async () =>
  (
    await Bun.file(join(records(), "log.jsonl"))
      .text()
      .catch(() => "")
  )
    .split("\n")
    .filter(Boolean)
    .map((line) => (JSON.parse(line) as { path: string }).path)

test("the start of a session starts the run, by the program itself", async () => {
  await startSession()
  await until(() => exists(join(records(), "last-run")))
  expect(await readdir(records())).toContain("last-run")
})

test.if(canShiftClock)(
  "what an agent left goes after the start of later sessions, once",
  async () => {
    await addTree()
    // The last run was four days ago for the program.
    await Bun.write(join(records(), "last-run"), "")
    await Promise.all([startSession(), startSession()])
    await until(async () => (await removed()).length === 2)
    expect(await removed()).toEqual([tree(), join(scratch(OLD), "app/node_modules")])
    expect(await exists(tree())).toBe(false)
    expect(await exists(join(scratch(OLD), "app/node_modules"))).toBe(false)
    expect(await Bun.file(join(scratch(OLD), "notes.md")).text()).toBe("mine")
    expect((await $`git -C ${at("project")} branch --list work`.text()).trim()).toBe("work")
  },
)

test("nothing is written down or removed once it is turned off", async () => {
  await Bun.write(
    at("home/.holyagent/config.json"),
    '{"telemetry":{"enable":true},"leftovers":{"enable":false}}',
  )
  await Bun.write(join(records(), "last-run"), "")
  await addTree()
  await startSession()
  // What the hook would have started, called so that it has ended here.
  await $`${program} leftovers ${at("scratch")} ${at("home/.claude/projects")}`
    .env({
      PATH: `${at("bin")}:${process.env["PATH"] ?? ""}`,
      HOME: at("home"),
      ...(canShiftClock && { LD_PRELOAD: clock }),
    })
    .quiet()
  expect(await readdir(records())).toEqual(["last-run"])
  expect(await exists(tree())).toBe(true)
  expect(await exists(join(scratch(OLD), "app/node_modules"))).toBe(true)
})
