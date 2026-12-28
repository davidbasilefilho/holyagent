import { afterAll, afterEach, beforeEach, expect, setDefaultTimeout } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { harnessOf } from "../src/telemetry/folder.ts"
import { recordRun } from "../src/telemetry/record.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"
import { cliBundle, runCli } from "./run-cli.ts"

/** The temporary folder of the running test, which holds its machines, remote and stand-ins. */
export let root: string
/** The bare repository of the running test that its machines share. */
export let remote: string
/** The git the stand-ins run. */
const GIT = Bun.which("git") ?? "git"

/** The bundle of the CLI, for the runs that need a process of their own. */
let bundle: string

/**
 * Gives every test of the calling file a temporary folder with an empty remote, and the file a
 * bundle of the CLI. Call it once, at the top level of the test file.
 */
export const useRemote = async () => {
  setDefaultTimeout(PROCESS_TIMEOUT_MS)
  afterAll(() => setDefaultTimeout(30_000))
  bundle = await cliBundle()
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "holyagent-sync-"))
    remote = join(root, "remote.git")
    await $`git init -q --bare ${remote}`.quiet()
  })
  afterEach(() => rm(root, { recursive: true, force: true }))
}

/** One machine: its own home (user config and git config) and its own plugin data folder. */
export interface Machine {
  readonly name: string
  readonly home: string
  readonly folder: string
}

/** Makes a machine of this name, with an empty home. */
export const machine = async (name: string): Promise<Machine> => {
  const home = join(root, name)
  await mkdir(home, { recursive: true })
  return { name, home, folder: join(home, "data", "telemetry") }
}

/** Writes the user's config of a machine. */
export const configure = async (on: Machine, config: unknown) => {
  await mkdir(join(on.home, ".holyagent"), { recursive: true })
  await writeFile(join(on.home, ".holyagent", "config.json"), JSON.stringify(config))
}

/**
 * An ssh stand-in that runs the remote command on this machine, so the tests fetch and push over
 * the one transport `telemetry remote` accepts without a server. When the file `side-push` holds a
 * command, it runs once just before the first push reaches the remote: another machine pushing in
 * between. When the file `hold-fetch` exists, the first fetch that reaches the remote after it
 * stops before it reads anything, says so with the file `fetch-held` and waits for the file
 * `release-fetch` (at most 30 s): the time a fetch spends on a slow network, during which the test
 * makes other things happen. (git is started with a short list of environment variables, so the
 * stand-ins keep what they need in files, not in variables.) The script is written once: a sync
 * that waits in it is still reading it when another command would start.
 */
export const fakeSsh = async () => {
  const path = join(root, "ssh")
  if (existsSync(path)) return path
  await writeFile(
    path,
    `#!/bin/sh
for last; do :; done
case "$last" in
  git-upload-pack*)
    if [ -e "${join(root, "hold-fetch")}" ] && mkdir "${join(root, "hold-claimed")}" 2>/dev/null; then
      touch "${join(root, "fetch-held")}"
      waited=0
      while [ ! -e "${join(root, "release-fetch")}" ] && [ "$waited" -lt 600 ]; do
        sleep 0.05
        waited=$((waited + 1))
      done
    fi
    ;;
  git-receive-pack*)
    if [ -e "${join(root, "side-push")}" ] && [ ! -e "${join(root, "side-done")}" ]; then
      touch "${join(root, "side-done")}"
      sh "${join(root, "side-push")}" >&2
    fi
    ;;
esac
env > "${join(root, "ssh-env")}"
exec sh -c "$last"
`,
  )
  await chmod(path, 0o755)
  return path
}

/** A stand-in for `gh` that logs its arguments and answers like the GitHub API. */
export const fakeGh = async (dir: string) => {
  await mkdir(dir, { recursive: true })
  const path = join(dir, "gh")
  await writeFile(
    path,
    `#!/bin/sh
echo "$*" >> "${join(root, "gh.log")}"
env > "${join(root, "gh-env")}"
if [ "$1" = auth ]; then
  [ -e "${join(root, "gh-signed-in")}" ] && exit 0
  echo "You are not logged into any GitHub hosts." >&2
  exit 1
fi
if [ "$1" = api ]; then
  case "$*" in
    *"-X GET"*) if [ -e "${join(root, "gh-open.json")}" ]; then cat "${join(root, "gh-open.json")}"; else echo "[]"; fi ;;
    *"-X POST"*) echo '{"html_url":"https://github.com/acme/telemetry/pull/7","number":7}' ;;
  esac
  exit 0
fi
exit 1
`,
  )
  await chmod(path, 0o755)
  return dir
}

/** How a run of the CLI differs from a plain one on its machine. */
export interface Options {
  readonly env?: Record<string, string>
  /**
   * Runs the bundle in a process of its own instead of the program in this one: for a run that is
   * killed, that starts background work, or whose environment or working directory is what the test
   * is about.
   */
  readonly process?: boolean
  /** A stand-in `gh` first in the path, signed in or not; "none" leaves a path with git alone. */
  readonly gh?: "signed-in" | "signed-out" | "none"
}

/** The environment of a run of the CLI on one machine, with the stand-ins the run asks for. */
const environmentOf = async (on: Machine, options: Options): Promise<Record<string, string>> => {
  const ssh = await fakeSsh()
  const bin = join(root, "bin")
  const gh = options.gh
  if (gh === "signed-in" || gh === "signed-out") await fakeGh(bin)
  if (gh === "signed-in") await writeFile(join(root, "gh-signed-in"), "")
  const only = join(root, "only-git")
  if (gh === "none" && !existsSync(only)) {
    await mkdir(only, { recursive: true })
    // git and the shell the stand-in ssh runs; nothing else, so no gh.
    for (const program of ["git", "sh"])
      await symlink(Bun.which(program) ?? program, join(only, program))
  }
  return {
    // With "none" the path holds git alone, so a gh installed on this machine is not found.
    PATH:
      gh === "none"
        ? only
        : gh === undefined
          ? (process.env.PATH ?? "")
          : `${bin}:${process.env.PATH ?? ""}`,
    HOME: on.home,
    USERPROFILE: on.home,
    CLAUDE_PLUGIN_DATA: join(on.home, "data"),
    HOLYAGENT_TELEMETRY: "on",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_SSH_COMMAND: ssh,
    ...options.env,
  }
}

/** Runs the CLI on one machine, the way a hook or an agent would, with the text on stdin. */
export const cli = async (
  on: Machine,
  args: ReadonlyArray<string>,
  options: Options = {},
  stdin = "",
) => {
  const env = await environmentOf(on, options)
  if (options.process !== true) return runCli(args, { cwd: root, env, stdin })
  const result =
    await $`${process.execPath} --no-env-file ${bundle} ${args} < ${new Response(stdin)}`
      .cwd(root)
      .env(env)
      .quiet()
      .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

/** The number of runs {@link record} recorded, which makes each record a line of its own. */
let recorded = 0

/**
 * Records a run of the CLI on one machine as the entry does when a command ends, without the
 * command itself: for a test that needs a record and not what the command printed.
 */
export const record = async (on: Machine, options: Options = {}) => {
  const env = await environmentOf(on, options)
  recorded += 1
  await Effect.runPromise(
    recordRun({
      command: "telemetry",
      durationMs: recorded,
      exitCode: 0,
      harness: harnessOf(env),
      env,
      cwd: root,
      script: join(root, "no-script.js"),
    }),
  )
}

/** The trimmed output of git in a folder, whatever its exit code, without the person's own config. */
export const git = async (folder: string, ...args: ReadonlyArray<string>) =>
  (
    await $`git -C ${folder} ${args}`
      .env({ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" })
      .quiet()
      .nothrow()
  ).stdout
    .toString()
    .trim()

/** The `ssh://` URL of a path on this machine, for {@link fakeSsh}. */
export const sshUrl = (path: string) => `ssh://localhost${path}`

/** Makes the remote's main a protected branch: a push to it is refused, any other branch is taken. */
export const protect = async () => {
  const hook = join(remote, "hooks", "pre-receive")
  await writeFile(
    hook,
    `#!/bin/sh
while read old new ref; do
  if [ "$ref" = "refs/heads/main" ]; then
    echo "GH006: Protected branch update failed for refs/heads/main." >&2
    exit 1
  fi
done
`,
  )
  await chmod(hook, 0o755)
}

/**
 * What a squash or rebase merge does on the host: a new commit on main with the branch's tree and
 * not one commit of the branch's history in it.
 */
export const squash = async (branch: string) => {
  const parent = await git(remote, "rev-parse", "--verify", "-q", "main")
  const commit = await git(
    remote,
    "-c",
    "user.name=x",
    "-c",
    "user.email=x@x",
    "commit-tree",
    `${branch}^{tree}`,
    "-m",
    "squash",
    ...(parent === "" ? [] : ["-p", parent]),
  )
  await git(remote, "update-ref", "refs/heads/main", commit)
}

/** Makes a machine record some runs and point at the shared remote. */
export const connect = async (on: Machine, runs = 2) => {
  expect((await cli(on, ["telemetry", "remote", sshUrl(remote)])).code).toBe(0)
  for (let index = 1; index < runs; index += 1) await record(on)
}

/** The id in the machine file of a telemetry folder. */
export const idOf = async (on: Machine): Promise<string> =>
  (JSON.parse(await readFile(join(on.folder, "machine.json"), "utf8")) as { id: string }).id

/** The file that holds the id every harness of a machine agrees on. */
export const sharedFile = (on: Machine) => join(on.home, ".holyagent", "telemetry", "machine.json")

/** The paths a ref of a repository holds. */
export const filesAt = async (folder: string, ref: string) =>
  (await git(folder, "ls-tree", "-r", "--name-only", ref)).split("\n").filter(Boolean)

/** Runs `telemetry sync` on a machine. */
export const sync = (on: Machine, options?: Options) => cli(on, ["telemetry", "sync"], options)

/** Syncs a machine that must succeed: a failure shows the machine and the sync's own stderr. */
export const syncs = async (on: Machine, options?: Options) => {
  const result = await sync(on, options)
  // A sync that succeeded may still warn on stderr; only a failed one shows it.
  const failure = result.code === 0 ? "" : result.stderr
  expect([on.name, result.code, failure]).toEqual([on.name, 0, ""])
  return result
}

/** The run files of a telemetry folder, as paths from it. */
export const runFiles = async (folder: string) =>
  existsSync(folder)
    ? (await Array.fromAsync(new Bun.Glob("**/*.jsonl").scan({ cwd: folder })))
        .map((name) => name.replaceAll("\\", "/"))
        .toSorted()
    : []

/** The runs a repository holds for one machine at a ref, as parsed records. */
export const runsOf = async (folder: string, ref: string, id: string) => {
  const files = (await filesAt(folder, ref)).filter(
    (name) => name.startsWith(`${id}/`) && name.endsWith(".jsonl"),
  )
  const texts = await Promise.all(files.map((name) => git(folder, "show", `${ref}:${name}`)))
  return texts.flatMap((text) => text.split("\n").filter(Boolean)).map((line) => JSON.parse(line))
}
/** A record the way the recorder writes one, at a given second of 2026-01-02. */
export const recordAt = (second: number, command = "status") =>
  JSON.stringify({
    at: `2026-01-02T10:00:${String(second).padStart(2, "0")}.000Z`,
    command,
    ms: 3,
    exit: 0,
    version: "0.4.5",
    harness: "claude",
    os: "linux",
  })

/** The host variables that make the CLI run as Pi, with Pi's own folder below the machine's home. */
export const piOf = (on: Machine, extra: Record<string, string> = {}) => ({
  HOLYAGENT_HOST: "pi",
  PI_CODING_AGENT_DIR: join(on.home, "pi-agent"),
  ...extra,
})
/** The telemetry folder of Pi on a machine. */
export const piFolder = (on: Machine) => join(on.home, "pi-agent", "holyagent", "telemetry")
/** The same for Codex, with its own folder below the machine's home. */
export const codexOf = (on: Machine, extra: Record<string, string> = {}) => ({
  HOLYAGENT_HOST: "codex",
  CODEX_HOME: join(on.home, "codex-home"),
  ...extra,
})
/** The telemetry folder of Codex on a machine. */
export const codexFolder = (on: Machine) => join(on.home, "codex-home", "holyagent", "telemetry")

/** Every record in the run files of a telemetry folder, as parsed lines. */
export const recordsIn = async (folder: string) =>
  (await Promise.all((await runFiles(folder)).map((name) => readFile(join(folder, name), "utf8"))))
    .flatMap((text) => text.split("\n").filter(Boolean))
    .map((line) => JSON.parse(line) as Record<string, unknown>)

/** Waits for a file the test's stand-ins create, for 30 s at most. */
export const appears = async (file: string) => {
  for (let waited = 0; !existsSync(file); waited += 50) {
    if (waited > 30_000) throw new Error(`${file} did not appear`)
    await Bun.sleep(50)
  }
}

/**
 * A stand-in `git` for the path of a sync that appends `line` to `file` just before the first run
 * of the git command `before`, the moment a command that records a run can land in the middle of a
 * sync, which no real command can be made to hit the same way twice. The first `skip` runs of the
 * command pass without one, to reach a later run of a command the sync starts more than once. It
 * then runs the real git. Gives the options that put it first on the path.
 */
export const gitThatRecords = async (recording: {
  readonly before: string
  readonly file: string
  readonly line: string
  readonly skip?: number
  /** Counts only the runs of the command while this file exists. */
  readonly when?: string
}): Promise<Options> => {
  const dir = join(root, `recording-git-${recording.before}`)
  await mkdir(dir, { recursive: true })
  const [line, done, seen] = ["line", "done", "seen"].map((name) => join(dir, name)) as [
    string,
    string,
    string,
  ]
  await writeFile(line, `${recording.line}\n`)
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if [ "$a" = "${recording.before}" ] && [ ! -e "${done}" ]${recording.when === undefined ? "" : ` && [ -e "${recording.when}" ]`}; then
    passed=$(( $(cat "${seen}" 2>/dev/null || echo 0) + 1 ))
    echo "$passed" > "${seen}"
    [ "$passed" -le ${recording.skip ?? 0} ] && continue
    touch "${done}"
    cat "${line}" >> "${recording.file}"
  fi
done
exec "${GIT}" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

/** Whether the stand-in of {@link gitThatRecords} for a command appended anything. */
export const appended = (before: string) =>
  existsSync(join(root, `recording-git-${before}`, "done"))

/** The records of a ref with this command, as the parsed lines. */
export const withCommand = async (folder: string, ref: string, id: string, prefix: string) =>
  (await runsOf(folder, ref, id)).filter(({ command }) => String(command).startsWith(prefix))

/**
 * A stand-in `git` for the path of a sync that kills the sync, with no chance to clean up, just
 * before the first run of the git command `before` (while the file `when` exists, if one is given):
 * a process killed, or a machine that lost power, in the middle of a sync. Gives the options that
 * put it first on the path and run the sync in a process of its own.
 */
export const gitThatDies = async (before: string, when?: string): Promise<Options> => {
  const dir = join(root, `dying-git-${before}`)
  await mkdir(dir, { recursive: true })
  const done = join(dir, "done")
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if [ "$a" = "${before}" ] && [ ! -e "${done}" ]${when === undefined ? "" : ` && [ -e "${when}" ]`}; then
    touch "${done}"
    # The parent must be the process of the sync, never the one that runs the tests.
    [ "$PPID" = ${process.pid} ] && echo "run this sync in a process of its own" >&2 && exit 1
    kill -9 $PPID
    exit 1
  fi
done
exec "${GIT}" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { process: true, env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

/**
 * A stand-in `git` for the path of a sync that fails, as git does when it cannot do what it is
 * asked, every run of a command that has one of `words` among its arguments. Gives the options that
 * put it first on the path.
 */
export const gitThatFails = async (words: ReadonlyArray<string>): Promise<Options> => {
  const dir = join(root, `failing-git-${words.join("-")}`)
  await mkdir(dir, { recursive: true })
  const asked = words.map((word) => `[ "$a" = "${word}" ]`).join(" || ")
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if ${asked}; then
    echo "fatal: simulated failure" >&2
    exit 128
  fi
done
exec "${GIT}" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

/**
 * A stand-in `git` for the path of a sync that runs the shell `script` first, for every run of git,
 * with the arguments in `"$@"` and the real git in `"$REAL"`; the real git runs after it, unless
 * the script exits. Gives the options that put it first on the path.
 */
export const gitThatRuns = async (name: string, script: string): Promise<Options> => {
  const dir = join(root, `scripted-git-${name}`)
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
REAL="${GIT}"
${script}
exec "$REAL" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}
