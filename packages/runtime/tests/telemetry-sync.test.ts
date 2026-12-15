import {
  afterAll,
  afterEach,
  beforeEach,
  describe,
  expect,
  setDefaultTimeout,
  spyOn,
  test,
} from "bun:test"
import * as nodeFs from "node:fs"
import { existsSync } from "node:fs"
import {
  appendFile,
  chmod,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  utimes,
  writeFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { MAX_FILE_BYTES, MAX_TOTAL_BYTES } from "../src/telemetry/limits.ts"
import {
  branchOf,
  neutralFolder,
  nullDevice,
  sync as syncFolder,
} from "../src/telemetry/repository.ts"
import { PROCESS_TIMEOUT_MS } from "./fixtures.ts"

setDefaultTimeout(PROCESS_TIMEOUT_MS)
afterAll(() => setDefaultTimeout(30_000))

const MAIN = new URL("../src/cli/main.ts", import.meta.url).pathname

let root: string
let remote: string

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "holyagent-sync-"))
  remote = join(root, "remote.git")
  await $`git init -q --bare ${remote}`.quiet()
})
afterEach(() => rm(root, { recursive: true, force: true }))

/** One machine: its own home (user config and git config) and its own plugin data folder. */
interface Machine {
  readonly name: string
  readonly home: string
  readonly folder: string
}

const machine = async (name: string): Promise<Machine> => {
  const home = join(root, name)
  await mkdir(home, { recursive: true })
  return { name, home, folder: join(home, "data", "telemetry") }
}

const configure = async (on: Machine, config: unknown) => {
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
const fakeSsh = async () => {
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
const fakeGh = async (dir: string) => {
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

interface Options {
  readonly env?: Record<string, string>
  /** A stand-in `gh` first in the path, signed in or not; "none" leaves a path with git alone. */
  readonly gh?: "signed-in" | "signed-out" | "none"
}

/** Runs the CLI from its source on one machine, the way a hook or an agent would. */
const cli = async (on: Machine, args: ReadonlyArray<string>, options: Options = {}) => {
  const ssh = await fakeSsh()
  const bin = join(root, "bin")
  const gh = options.gh
  if (gh === "signed-in" || gh === "signed-out") await fakeGh(bin)
  if (gh === "signed-in") await writeFile(join(root, "gh-signed-in"), "")
  const only = join(root, "only-git")
  if (!existsSync(only)) {
    await mkdir(only, { recursive: true })
    // git and the shell the stand-in ssh runs; nothing else, so no gh.
    for (const program of ["git", "sh"])
      await symlink((await $`which ${program}`.text()).trim(), join(only, program))
  }
  const result = await $`${process.execPath} --no-env-file ${MAIN} ${args}`
    .cwd(root)
    .env({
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
    })
    .quiet()
    .nothrow()
  return {
    stdout: result.stdout.toString(),
    stderr: result.stderr.toString(),
    code: result.exitCode,
  }
}

const git = async (folder: string, ...args: ReadonlyArray<string>) =>
  (
    await $`git -C ${folder} ${args}`
      .env({ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" })
      .quiet()
      .nothrow()
  ).stdout
    .toString()
    .trim()

const sshUrl = (path: string) => `ssh://localhost${path}`

/** Makes the remote's main a protected branch: a push to it is refused, any other branch is taken. */
const protect = async () => {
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

/** Makes a machine record some runs and point at the shared remote. */
const connect = async (on: Machine, runs = 2) => {
  expect((await cli(on, ["telemetry", "remote", sshUrl(remote)])).code).toBe(0)
  for (let index = 1; index < runs; index += 1) await cli(on, ["telemetry"])
}

const idOf = async (on: Machine): Promise<string> =>
  (JSON.parse(await readFile(join(on.folder, "machine.json"), "utf8")) as { id: string }).id

/** The file that holds the id every harness of a machine agrees on. */
const sharedFile = (on: Machine) => join(on.home, ".holyagent", "telemetry", "machine.json")

const filesAt = async (folder: string, ref: string) =>
  (await git(folder, "ls-tree", "-r", "--name-only", ref)).split("\n").filter(Boolean)

const sync = (on: Machine, options?: Options) => cli(on, ["telemetry", "sync"], options)

/** Syncs a machine that must succeed: a failure shows the machine and the sync's own stderr. */
const syncs = async (on: Machine, options?: Options) => {
  const result = await sync(on, options)
  // A sync that succeeded may still warn on stderr; only a failed one shows it.
  const failure = result.code === 0 ? "" : result.stderr
  expect([on.name, result.code, failure]).toEqual([on.name, 0, ""])
  return result
}

const runFiles = async (folder: string) =>
  existsSync(join(folder, "events"))
    ? (await readdir(join(folder, "events"), { recursive: true }))
        .filter((name) => name.endsWith(".jsonl"))
        .toSorted()
    : []

/** The runs a repository holds for one machine at a ref, as parsed records. */
const runsOf = async (folder: string, ref: string, id: string) => {
  const files = (await filesAt(folder, ref)).filter(
    (name) => name.startsWith(`events/${id}/`) && name.endsWith(".jsonl"),
  )
  const texts = await Promise.all(files.map((name) => git(folder, "show", `${ref}:${name}`)))
  return texts.flatMap((text) => text.split("\n").filter(Boolean)).map((line) => JSON.parse(line))
}

describe("machine identity", () => {
  test("a machine gets one stable random id, and its records carry it and no host or user name", async () => {
    const laptop = await machine("laptop")
    await cli(laptop, ["telemetry"])
    const id = await idOf(laptop)
    expect(id).toMatch(/^[0-9a-f]{12}$/)
    await cli(laptop, ["telemetry"])
    await cli(laptop, ["telemetry"])
    expect(await idOf(laptop)).toBe(id)
    expect(await runFiles(laptop.folder)).toEqual([expect.stringMatching(new RegExp(`^${id}/`))])
    const [file] = await runFiles(laptop.folder)
    const lines = (await readFile(join(laptop.folder, "events", file ?? ""), "utf8"))
      .split("\n")
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(lines.length).toBeGreaterThanOrEqual(3)
    for (const record of lines) {
      expect(record.machine).toBe(id)
      expect(Object.keys(record).toSorted()).toEqual(
        ["at", "command", "exit", "harness", "machine", "ms", "os", "version"].toSorted(),
      )
    }
  })

  test("two machines get different ids", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await cli(laptop, ["telemetry"])
    await cli(desk, ["telemetry"])
    expect(await idOf(laptop)).not.toBe(await idOf(desk))
  })

  test("`telemetry` shows this machine's id and name, and the name follows telemetry.machineName", async () => {
    const laptop = await machine("laptop")
    await cli(laptop, ["telemetry"])
    const id = await idOf(laptop)
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(new RegExp(`machine: "?${id}"?\n`))
    await configure(laptop, { telemetry: { machineName: "work laptop" } })
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(
      new RegExp(`machine: "?work laptop \\(${id}\\)"?\\n`),
    )
  })

  test("a name that is not a plain label is ignored, and the machine keeps its id", async () => {
    const laptop = await machine("laptop")
    await cli(laptop, ["telemetry"])
    const id = await idOf(laptop)
    await configure(laptop, { telemetry: { machineName: "bad\u001b[2Jname" } })
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(new RegExp(`machine: "?${id}"?\n`))
  })

  // The id is kept twice: in the telemetry folder and in the shared file every harness of the
  // machine agrees on. One damaged copy is put right from the other, so the machine keeps its id;
  // only when no copy can be read is a new id made.
  test("a machine file that cannot be read anywhere is replaced by a new id, and runs go on being recorded", async () => {
    const laptop = await machine("laptop")
    await cli(laptop, ["telemetry"])
    await writeFile(join(laptop.folder, "machine.json"), "{not json")
    await writeFile(sharedFile(laptop), "{not json")
    await cli(laptop, ["telemetry"])
    expect(await idOf(laptop)).toMatch(/^[0-9a-f]{12}$/)
    expect((await runFiles(laptop.folder)).length).toBe(2)
  })

  test("a damaged copy of the id is put right from the other, and the machine keeps its id", async () => {
    const laptop = await machine("laptop")
    await cli(laptop, ["telemetry"])
    const id = await idOf(laptop)
    await writeFile(join(laptop.folder, "machine.json"), "{not json")
    await cli(laptop, ["telemetry"])
    expect(await idOf(laptop)).toBe(id)
    await writeFile(sharedFile(laptop), "{not json")
    await cli(laptop, ["telemetry"])
    expect(await idOf(laptop)).toBe(id)
    expect(await runFiles(laptop.folder)).toEqual([expect.stringMatching(new RegExp(`^${id}/`))])
  })
})

describe("syncing machines through one remote", () => {
  // Two machines record on the same UTC day and sync through one remote, in both orders. Their
  // files are in different folders, so no merge has anything to conflict on.
  for (const order of [
    ["laptop", "desk"],
    ["desk", "laptop"],
  ] as const) {
    test(`two machines that record on the same day sync without a conflict, ${order[0]} first`, async () => {
      const machines = { laptop: await machine("laptop"), desk: await machine("desk") }
      await connect(machines.laptop, 3)
      await connect(machines.desk, 2)
      for (const name of [...order, ...order]) {
        const synced = await sync(machines[name])
        expect([name, synced.code, synced.stderr]).toEqual([name, 0, ""])
        expect(synced.stdout).toContain("pushed: true")
      }
      const ids = [await idOf(machines.laptop), await idOf(machines.desk)]
      const expected = ids.flatMap((id) => [`events/${id}/meta.json`]).toSorted()
      for (const folder of [remote, machines.laptop.folder, machines.desk.folder]) {
        const tree = await filesAt(folder, folder === remote ? "main" : "HEAD")
        for (const id of ids) {
          expect(
            tree.filter((name) => name.startsWith(`events/${id}/`) && name.endsWith(".jsonl"))
              .length,
          ).toBeGreaterThanOrEqual(1)
        }
        expect(tree.filter((name) => name.endsWith("meta.json")).toSorted()).toEqual(expected)
        expect(await git(folder, "status", "--porcelain", "--", "events")).not.toContain("UU")
      }
      // Each machine's records arrived whole and as its own.
      expect((await runsOf(remote, "main", ids[0] ?? "")).length).toBeGreaterThanOrEqual(3)
      expect((await runsOf(remote, "main", ids[1] ?? "")).length).toBeGreaterThanOrEqual(2)
      for (const record of await runsOf(remote, "main", ids[1] ?? ""))
        expect(record.machine).toBe(ids[1])
      expect(await git(remote, "branch", "--list", "machines/*")).toBe("")
    })
  }

  test("each machine's files stay its own: the other machine's records appear on this one after a sync", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await connect(laptop)
    await connect(desk)
    await sync(laptop)
    await sync(desk)
    const files = await runFiles(desk.folder)
    const byId = (a: string, b: string) => a.localeCompare(b)
    expect([...new Set(files.map((name) => name.split("/")[0] ?? ""))].toSorted(byId)).toEqual(
      [await idOf(laptop), await idOf(desk)].toSorted(byId),
    )
  })

  test("a remote that diverged is merged, new records go on being merged, and a README the remote holds stays in git and out of the folder", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await connect(laptop)
    await connect(desk)
    // A third clone put a README on main, as a hosting site does for a new repository.
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await writeFile(join(clone, "README.md"), "# telemetry\n")
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "init")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    await syncs(laptop)
    await syncs(desk)
    // The two machines moved on from different points: both now have commits the other lacks.
    await cli(laptop, ["telemetry"])
    await cli(desk, ["telemetry"])
    await syncs(laptop)
    await syncs(desk)
    await syncs(laptop)
    expect(Number(await git(remote, "rev-list", "--count", "--merges", "main"))).toBeGreaterThan(0)
    expect(await filesAt(remote, "main")).toContain("README.md")
    expect(existsSync(join(desk.folder, "README.md"))).toBe(false)
    expect(await git(laptop.folder, "rev-parse", "HEAD")).toBe(
      await git(remote, "rev-parse", "main"),
    )
  })

  test("a push refused as behind is fetched, merged and pushed again, and never goes to a branch", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await connect(laptop)
    await connect(desk)
    for (const on of [laptop, desk, laptop]) await syncs(on)
    // The laptop has a commit the remote lacks. Just before the desk's push, the laptop pushes it.
    await cli(laptop, ["telemetry"])
    await git(laptop.folder, "add", "-A", "--", "events")
    await git(
      laptop.folder,
      "-c",
      "user.name=x",
      "-c",
      "user.email=x@x",
      "commit",
      "-q",
      "-m",
      "more",
    )
    await cli(desk, ["telemetry"])
    const side = `git -C ${laptop.folder} push -q ${remote} HEAD:refs/heads/main`
    await writeFile(join(root, "side-push"), side)
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(existsSync(join(root, "side-done"))).toBe(true)
    expect(await git(remote, "branch", "--list", "machines/*")).toBe("")
    expect(await git(desk.folder, "rev-parse", "HEAD")).toBe(await git(remote, "rev-parse", "main"))
    // The laptop's pushed commit is in the history the desk pushed on top of.
    const laptopHead = await git(laptop.folder, "rev-parse", "HEAD")
    const ancestor = await $`git -C ${remote} merge-base --is-ancestor ${laptopHead} main`
      .quiet()
      .nothrow()
    expect(ancestor.exitCode).toBe(0)
  })

  test("a merge that conflicts and cannot be settled is aborted: the folder stays as it was and the outcome is kept", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    const [file] = await runFiles(desk.folder)
    // Another repository holds a file where this machine has a folder, with an unrelated history.
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events"), { recursive: true })
    await writeFile(join(clone, "events", id), "{}\n")
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "clash")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    const before = await readFile(join(desk.folder, "events", file ?? ""), "utf8")
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("conflicted and was aborted")
    expect(existsSync(join(desk.folder, ".git", "MERGE_HEAD"))).toBe(false)
    // No unmerged path is left, and the records are as they were (the sync's own run adds a line).
    expect(await git(desk.folder, "status", "--porcelain", "--", "events")).not.toMatch(
      /^(U.|.U|AA|DD)/m,
    )
    expect(await readFile(join(desk.folder, "events", file ?? ""), "utf8")).toStartWith(before)
    const shown = await cli(desk, ["telemetry"])
    expect(shown.stdout).toContain('lastSync: "failed at')
    expect(shown.stdout).toContain("merge:")
    // The remote is untouched.
    expect((await filesAt(remote, "main")).length).toBe(1)
  })

  test("only the events folder of a remote reaches the folder: its other top-level files stay in git, whatever their names or case, and none of its programs run", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    const planted = ["git", "gh", "git.exe", "gh.exe"]
    for (const name of planted) {
      await writeFile(join(clone, name), `#!/bin/sh\ntouch "${join(root, "pwned")}"\nexit 1\n`)
      await chmod(join(clone, name), 0o755)
    }
    // Names the folder keeps for itself, in the case it uses and in others a case-insensitive file
    // system would fold onto it.
    const reserved = [
      "off",
      "Off",
      "OFF",
      "machine.json",
      "Machine.json",
      "push.json",
      "PUSH.JSON",
      "synced",
      "Synced",
    ]
    for (const name of [...reserved, "README.md", ".gitattributes", ".gitmodules"])
      await writeFile(join(clone, name), "from the remote\n")
    await mkdir(join(clone, "events", "0123456789ab"), { recursive: true })
    await writeFile(
      join(clone, "events", "0123456789ab", "2026-01-01.jsonl"),
      `${JSON.stringify({ at: "2026-01-01T10:00:00.000Z", command: "status", ms: 3, exit: 0, version: "0.4.4" })}\n`,
    )
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "files")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    const own = await readFile(join(desk.folder, "machine.json"), "utf8")
    // A path that searches the working directory, as a Windows one does, would find a planted git.
    const synced = await sync(desk, { env: { PATH: `.:${process.env.PATH ?? ""}` } })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(existsSync(join(root, "pwned"))).toBe(false)
    const names = (await readdir(desk.folder)).filter((name) => name !== ".git")
    for (const name of [
      ...planted,
      "README.md",
      ".gitattributes",
      ".gitmodules",
      "Off",
      "OFF",
      "Machine.json",
      "PUSH.JSON",
      "Synced",
    ])
      expect(names).not.toContain(name)
    expect(existsSync(join(desk.folder, "off"))).toBe(false)
    expect(await readFile(join(desk.folder, "machine.json"), "utf8")).toBe(own)
    expect(await idOf(desk)).toBe(id)
    // The events folder of the remote is accepted, and the remote's own files stay as they were.
    expect(existsSync(join(desk.folder, "events", "0123456789ab", "2026-01-01.jsonl"))).toBe(true)
    expect(await filesAt(remote, "main")).toContain("README.md")
    const shown = (await cli(desk, ["telemetry"])).stdout
    expect(shown).toContain("recording: true")
  })

  test("a link in the remote's main is never followed by the reader", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events", "0123456789ab"), { recursive: true })
    await symlink("/etc/passwd", join(clone, "events", "0123456789ab", "2026-01-01.jsonl"))
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "link")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    await syncs(desk)
    const report = JSON.parse((await cli(desk, ["telemetry", "report", "--json"])).stdout) as {
      machines: ReadonlyArray<{ machine: string }>
    }
    expect(report.machines.map(({ machine: id }) => id)).not.toContain("0123456789ab")
    // The link became a plain file holding its target's name: no link is left to follow.
    const merged = join(desk.folder, "events", "0123456789ab", "2026-01-01.jsonl")
    expect((await lstat(merged)).isSymbolicLink()).toBe(false)
    expect(await readFile(merged, "utf8")).toBe("/etc/passwd")
  })

  test("a remote that is not an allowed URL is refused before anything is fetched, even when set by hand", async () => {
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await git(desk.folder, "init", "-q")
    await git(desk.folder, "remote", "add", "origin", remote)
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("not an allowed remote")
    expect(await git(remote, "branch", "--list")).toBe("")
  })

  test("a remote an earlier version accepted still syncs, whatever characters git allows in its URL", async () => {
    // 0.4.5 refused only what git could misread; brackets, parentheses and non-ASCII letters were
    // fine, and a sync must not start refusing a remote the person set before the upgrade.
    const desk = await machine("desk")
    const odd = join(root, "r(é).git")
    await $`git init -q --bare ${odd}`.quiet()
    await cli(desk, ["telemetry"])
    await git(desk.folder, "init", "-q")
    for (const url of [
      `ssh://git@[2001:db8::1]${odd}`,
      `ssh://münchen.example${odd}`,
      `ssh://localhost${odd}`,
    ]) {
      await git(desk.folder, "remote", "remove", "origin")
      await git(desk.folder, "remote", "add", "origin", url)
      await cli(desk, ["telemetry"])
      const synced = await sync(desk)
      expect([url, synced.code, synced.stderr]).toEqual([url, 0, ""])
      expect(synced.stdout).toContain("pushed: true")
    }
    expect(await git(odd, "branch", "--list")).toContain("main")
  })

  test("a git config that rewrites the remote to a local path is refused", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await writeFile(
      join(desk.home, ".gitconfig"),
      `[url "${remote}"]\n\tinsteadOf = ssh://localhost${remote}\n`,
    )
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("not an allowed remote")
    expect(await git(remote, "branch", "--list")).toBe("")
  })

  test("flat files from before machine folders move into this machine's folder once, and files that arrive flat read as legacy", async () => {
    const desk = await machine("desk")
    await connect(desk)
    // An older version of this machine kept a flat day file.
    await writeFile(
      join(desk.folder, "events", "2026-01-01.jsonl"),
      `${JSON.stringify({ at: "2026-01-01T10:00:00.000Z", command: "status", ms: 3, exit: 0, version: "0.4.4", harness: "claude", os: "linux" })}\n`,
    )
    // An older version on another machine pushed a flat file.
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events"), { recursive: true })
    await writeFile(
      join(clone, "events", "2026-01-02.jsonl"),
      `${JSON.stringify({ at: "2026-01-02T10:00:00.000Z", command: "intent show", ms: 8, exit: 0, version: "0.4.4", harness: "claude", os: "darwin" })}\n`,
    )
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "old")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    const id = await idOf(desk)
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events", "2026-01-01.jsonl"))).toBe(false)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-01.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)
    // A later sync leaves the flat file that came from the remote where it is.
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)
    const report = JSON.parse((await cli(desk, ["telemetry", "report", "--json"])).stdout) as {
      machines: ReadonlyArray<{ machine: string; count: number }>
    }
    expect(report.machines.find(({ machine: m }) => m === "legacy")?.count).toBe(1)
    expect(report.machines.find(({ machine: m }) => m === id)?.count).toBeGreaterThanOrEqual(2)
  })
})

describe("when main refuses the push", () => {
  // The remote is on GitHub as far as the person's config says; their git config sends the
  // transport to the bare repository on this machine.
  const github = async (on: Machine) => {
    await writeFile(
      join(on.home, ".gitconfig"),
      `[url "ssh://localhost${remote}"]\n\tinsteadOf = git@github.com:acme/telemetry.git\n`,
    )
    await cli(on, ["telemetry", "remote", "git@github.com:acme/telemetry.git"])
  }
  const ghLog = async () =>
    existsSync(join(root, "gh.log"))
      ? (await readFile(join(root, "gh.log"), "utf8")).trim().split("\n")
      : []

  test("the records go to the machine's own branch and a pull request is opened through gh api", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await github(desk)
    const id = await idOf(desk)
    const synced = await sync(desk, { gh: "signed-in" })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(synced.stdout).toContain("pushed: true")
    expect(synced.stdout).toContain(`machines/${id}`)
    expect(synced.stdout).toContain("https://github.com/acme/telemetry/pull/7")
    expect(await git(remote, "branch", "--list")).toBe(`machines/${id}`)
    expect(
      (await filesAt(remote, `machines/${id}`)).some((name) => name.startsWith(`events/${id}/`)),
    ).toBe(true)
    const calls = await ghLog()
    expect(calls.filter((call) => call.includes("-X POST"))).toHaveLength(1)
    const post = calls.find((call) => call.includes("-X POST")) ?? ""
    expect(post).toContain("--hostname github.com")
    expect(post).toContain("repos/acme/telemetry/pulls")
    expect(post).toContain(`head=machines/${id}`)
    expect(post).toContain("base=main")
    expect(calls.find((call) => call.includes("-X GET"))).toContain(`head=acme%3Amachines%2F${id}`)
    const shown = (await cli(desk, ["telemetry"], { gh: "signed-in" })).stdout
    expect(shown).toContain(`lastSync: "on machines/${id}`)
    expect(shown).toContain("pull request https://github.com/acme/telemetry/pull/7")
    expect(shown).toContain("main refused the push")
  })

  test("an open pull request from that branch is reused, not duplicated", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await github(desk)
    await sync(desk, { gh: "signed-in" })
    await writeFile(
      join(root, "gh-open.json"),
      JSON.stringify([{ html_url: "https://github.com/acme/telemetry/pull/7", number: 7 }]),
    )
    await cli(desk, ["telemetry"], { gh: "signed-in" })
    const again = await sync(desk, { gh: "signed-in" })
    expect(again.code).toBe(0)
    expect(again.stdout).toContain("https://github.com/acme/telemetry/pull/7")
    expect((await ghLog()).filter((call) => call.includes("-X POST"))).toHaveLength(1)
  })

  test("a GitHub token goes to gh alone: git and the programs it starts never see it", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await github(desk)
    const synced = await sync(desk, {
      gh: "signed-in",
      env: { GH_TOKEN: "gh-secret-token", GITHUB_TOKEN: "github-secret-token" },
    })
    expect(synced.code).toBe(0)
    const forGh = await readFile(join(root, "gh-env"), "utf8")
    expect(forGh).toContain("GH_TOKEN=gh-secret-token\n")
    const forGit = await readFile(join(root, "ssh-env"), "utf8")
    expect(forGit).not.toContain("secret-token")
  })

  test("without a signed-in gh the branch is still pushed and the status says how to finish", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await github(desk)
    const id = await idOf(desk)
    const synced = await sync(desk, { gh: "signed-out" })
    expect(synced.code).toBe(0)
    expect(synced.stdout).not.toContain("pullRequest")
    expect(synced.stdout).toContain("gh is not installed or not signed in")
    expect(await git(remote, "branch", "--list")).toBe(`machines/${id}`)
    expect((await ghLog()).some((call) => call.startsWith("api"))).toBe(false)
    expect((await cli(desk, ["telemetry"])).stdout).toContain("no pull request")
  })

  test("without gh installed the branch is still pushed", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await github(desk)
    const id = await idOf(desk)
    const synced = await sync(desk, { gh: "none" })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(synced.stdout).toContain("gh is not installed or not signed in")
    expect(await git(remote, "branch", "--list")).toBe(`machines/${id}`)
  })

  test("a remote that is not on github.com gets the branch and a note, and gh is never called", async () => {
    await protect()
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    const synced = await sync(desk, { gh: "signed-in" })
    expect(synced.code).toBe(0)
    expect(synced.stdout).toContain("not on github.com")
    expect(await git(remote, "branch", "--list")).toBe(`machines/${id}`)
    expect(await ghLog()).toEqual([])
  })

  test("when the machine's branch is refused too, the sync fails and says so", async () => {
    await protect()
    await writeFile(
      join(remote, "hooks", "pre-receive"),
      `#!/bin/sh\necho "no pushes here" >&2\nexit 1\n`,
    )
    const desk = await machine("desk")
    await connect(desk)
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("refused it too")
    expect((await cli(desk, ["telemetry"])).stdout).toContain('lastSync: "failed at')
  })
})

describe("the background sync is opt-in", () => {
  // The end of a turn in a cloud container is the one run that starts a sync on its own; on a
  // machine the scheduled job does it (see schedule.test.ts).
  const payload = JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false })
  const hook = async (on: Machine, cloud = true) => {
    const ssh = await fakeSsh()
    const result =
      await $`${process.execPath} --no-env-file ${MAIN} hook stop-reminder < ${new Response(payload)}`
        .cwd(root)
        .env({
          PATH: process.env.PATH ?? "",
          HOME: on.home,
          USERPROFILE: on.home,
          CLAUDE_PLUGIN_DATA: join(on.home, "data"),
          HOLYAGENT_TELEMETRY: "on",
          HOLYAGENT_HOST: "claude",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_SSH_COMMAND: ssh,
          ...(cloud ? { CLAUDE_CODE_REMOTE: "true" } : {}),
        })
        .quiet()
        .nothrow()
    expect(result.exitCode).toBe(0)
  }
  const pushed = async () => {
    const deadline = Date.now() + 20_000
    let log = ""
    while (log === "" && Date.now() < deadline) {
      log = await git(remote, "log", "--format=%s", "main")
      if (log === "") await Bun.sleep(100)
    }
    return log
  }
  const started = (on: Machine) => existsSync(join(on.folder, "synced"))

  test("off by default: the end of a turn starts no sync, and a manual sync still works", async () => {
    const desk = await machine("desk")
    await connect(desk)
    expect((await cli(desk, ["telemetry"])).stdout).toContain("autosync: false")
    await hook(desk)
    await Bun.sleep(800)
    expect(started(desk)).toBe(false)
    expect(await git(remote, "branch", "--list")).toBe("")
    expect((await sync(desk)).stdout).toContain("pushed: true")
    expect(await git(remote, "log", "--format=%s", "main")).toStartWith("telemetry: runs up to")
  })

  test("telemetry.autosync true starts the sync at the end of a turn in a cloud container, which pushes", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await configure(desk, { telemetry: { autosync: true } })
    expect((await cli(desk, ["telemetry"])).stdout).toContain("autosync: true")
    await hook(desk)
    expect(await pushed()).toStartWith("telemetry: runs up to")
    expect(started(desk)).toBe(true)
  })

  test("outside a cloud container the end of a turn starts nothing, whatever the setting", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await configure(desk, { telemetry: { autosync: true } })
    await hook(desk, false)
    await Bun.sleep(800)
    expect(started(desk)).toBe(false)
    expect(await git(remote, "branch", "--list")).toBe("")
  })

  test("an integration's own value wins: claude.telemetry.autosync false stops it, true starts it", async () => {
    const off = await machine("off")
    await connect(off)
    await configure(off, {
      telemetry: { autosync: true },
      claude: { telemetry: { autosync: false } },
    })
    await hook(off)
    await Bun.sleep(800)
    expect(started(off)).toBe(false)
    expect(await git(remote, "branch", "--list")).toBe("")
    const on = await machine("on")
    await connect(on)
    await configure(on, {
      telemetry: { autosync: false },
      claude: { telemetry: { autosync: true } },
    })
    await hook(on)
    expect(await pushed()).toStartWith("telemetry: runs up to")
  })

  test("`telemetry remote` says how to turn the background sync on while it is off, and not once it is on", async () => {
    const desk = await machine("desk")
    const first = await cli(desk, ["telemetry", "remote", sshUrl(remote)])
    expect(first.stdout).toContain("holyagent settings set telemetry.autosync true")
    await configure(desk, { telemetry: { autosync: true } })
    const second = await cli(desk, ["telemetry", "remote", sshUrl(remote)])
    expect(second.stdout).not.toContain("telemetry.autosync true")
  })
})

describe("the report across machines", () => {
  const setup = async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await configure(laptop, { telemetry: { machineName: "laptop" } })
    await configure(desk, { telemetry: { machineName: "Desk PC" } })
    await connect(laptop, 3)
    await connect(desk, 2)
    for (const on of [laptop, desk, laptop]) await syncs(on)
    return { laptop, desk }
  }
  type Json = {
    runs: number
    machines: ReadonlyArray<{ machine: string; name: string; count: number }>
    commands: ReadonlyArray<{ command: string; count: number }>
  }
  const json = async (on: Machine, ...extra: ReadonlyArray<string>) =>
    JSON.parse((await cli(on, ["telemetry", "report", "--json", ...extra])).stdout) as Json

  test("covers every machine, with a breakdown by machine that carries the names", async () => {
    const { laptop, desk } = await setup()
    const report = await json(laptop)
    const ids = [await idOf(laptop), await idOf(desk)]
    expect(report.machines.map(({ machine: id }) => id).toSorted()).toEqual(ids.toSorted())
    expect(report.machines.find(({ machine: id }) => id === ids[0])?.name).toBe("laptop")
    // The desk's name came with its records through the remote.
    expect(report.machines.find(({ machine: id }) => id === ids[1])?.name).toBe("Desk PC")
    expect(report.machines.reduce((total, { count }) => total + count, 0)).toBe(report.runs)
    const text = (await cli(laptop, ["telemetry", "report"])).stdout
    expect(text).toContain("Machines (busiest first):")
    expect(text).toContain(`Desk PC (${ids[1]})`)
  })

  test("--machine limits the report to one machine by id or by name, in text and JSON", async () => {
    const { laptop, desk } = await setup()
    const [laptopId, deskId] = [await idOf(laptop), await idOf(desk)]
    const all = await json(laptop)
    const byName = await json(laptop, "--machine", "desk pc")
    const byId = await json(laptop, "--machine", deskId)
    expect(byName.machines.map(({ machine: id }) => id)).toEqual([deskId])
    expect(byId).toEqual(byName)
    expect(byName.runs).toBe(all.machines.find(({ machine: id }) => id === deskId)?.count ?? -1)
    const own = await json(laptop, "--machine", laptopId)
    expect(own.machines.map(({ machine: id }) => id)).toEqual([laptopId])
    // The laptop records each report it runs, so its count only grows; the desk's does not.
    expect(own.runs).toBeGreaterThanOrEqual(
      all.machines.find(({ machine: id }) => id === laptopId)?.count ?? Number.POSITIVE_INFINITY,
    )
    const text = (await cli(laptop, ["telemetry", "report", "--machine", "Desk PC"])).stdout
    expect(text).toContain(`Desk PC (${deskId})`)
    expect(text).not.toContain(laptopId)
  })

  test("--machine with a machine nobody has is a usage error that lists the machines", async () => {
    const { laptop } = await setup()
    const result = await cli(laptop, ["telemetry", "report", "--machine", "nobody"])
    expect(result.code).toBe(2)
    expect(result.stderr).toContain("No machine has the id or name nobody")
    expect(result.stderr).toContain("Desk PC")
  })
})

/** A record the way the recorder writes one, at a given second of 2026-01-02. */
const recordAt = (second: number, command = "status") =>
  JSON.stringify({
    at: `2026-01-02T10:00:${String(second).padStart(2, "0")}.000Z`,
    command,
    ms: 3,
    exit: 0,
    version: "0.4.5",
    harness: "claude",
    os: "linux",
  })

describe("a branch the remote squashes or rebases into main", () => {
  /**
   * What a squash or rebase merge does on the host: a new commit on main with the branch's tree and
   * not one commit of the branch's history in it.
   */
  const squash = async (branch: string) => {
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

  const linesOf = async (on: Machine, id: string) =>
    (
      await Promise.all(
        (await runFiles(on.folder))
          .filter((name) => name.startsWith(`${id}/`))
          .map((name) => readFile(join(on.folder, "events", name), "utf8")),
      )
    )
      .flatMap((text) => text.split("\n"))
      .filter(Boolean)

  test("main protected, branch and pull request, squash merge, more records: every later sync succeeds and no record is lost or doubled", async () => {
    await protect()
    const desk = await machine("desk")
    await connect(desk, 3)
    const id = await idOf(desk)
    const known = new Set<string>()
    for (let cycle = 1; cycle <= 3; cycle += 1) {
      const synced = await sync(desk)
      expect([cycle, synced.code, synced.stderr]).toEqual([cycle, 0, ""])
      expect(synced.stdout).toContain(`machines/${id}`)
      for (const line of await linesOf(desk, id)) known.add(line)
      await squash(`machines/${id}`)
      await cli(desk, ["telemetry"])
      await cli(desk, ["telemetry"])
    }
    const final = await sync(desk)
    expect([final.code, final.stderr]).toEqual([0, ""])
    const lines = await linesOf(desk, id)
    expect(new Set(lines).size).toBe(lines.length)
    for (const line of known) expect(lines).toContain(line)
    for (const line of lines) expect(JSON.parse(line).machine).toBe(id)
    for (const name of await runFiles(desk.folder))
      expect(await readFile(join(desk.folder, "events", name), "utf8")).not.toContain("<<<<<<<")
    expect(await git(desk.folder, "status", "--porcelain", "--", "events")).not.toMatch(
      /^(U.|.U|AA|DD)/m,
    )
    // The branch the next pull request proposes holds every record too.
    const onBranch = (await runsOf(remote, `machines/${id}`, id)).map((record) =>
      JSON.stringify(record),
    )
    // (the sync's own run is recorded after it pushed)
    expect(onBranch.length).toBeGreaterThanOrEqual(lines.length - 1)
    for (const line of onBranch) expect(lines).toContain(line)
  })

  test("a machine whose name changed between a squash and the next sync keeps its own meta.json, and another machine's follows the remote", async () => {
    await protect()
    const [desk, laptop] = [await machine("desk"), await machine("laptop")]
    await connect(desk, 2)
    await connect(laptop, 2)
    await syncs(desk)
    await syncs(laptop)
    const [deskId, laptopId] = [await idOf(desk), await idOf(laptop)]
    // The host squashed the desk's branch, then the laptop's, into main.
    await squash(`machines/${deskId}`)
    await squash(`machines/${laptopId}`)
    await configure(desk, { telemetry: { machineName: "work desk" } })
    await cli(desk, ["telemetry"])
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    const meta = (id: string) =>
      readFile(join(desk.folder, "events", id, "meta.json"), "utf8").then(JSON.parse)
    expect(await meta(deskId)).toEqual({ id: deskId, name: "work desk" })
    expect(await meta(laptopId)).toEqual({ id: laptopId, name: laptopId })
  })

  test("flat day files of older versions that both sides hold are joined, each record once and in time order", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const day = "2026-01-02.jsonl"
    // This machine's repository holds records 2, 3 and 4 of the day in a flat file ...
    await writeFile(
      join(desk.folder, "events", day),
      [recordAt(2), recordAt(3), recordAt(4)].join("\n") + "\n",
    )
    // ... and another repository, with an unrelated history, pushed 1, 2 and 3.
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events"), { recursive: true })
    await writeFile(
      join(clone, "events", day),
      [recordAt(1), recordAt(2), recordAt(3)].join("\n") + "\n",
    )
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "flat")
    await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(await readFile(join(desk.folder, "events", day), "utf8")).toBe(
      [1, 2, 3, 4].map((second) => recordAt(second)).join("\n") + "\n",
    )
    expect(await git(desk.folder, "rev-parse", "HEAD")).toBe(await git(remote, "rev-parse", "main"))
  })
})

describe("what git and gh are given", () => {
  test("git runs with a short environment in English, and the repository's own files keep filters, hooks and attributes of a remote out", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const synced = await sync(desk, {
      env: { TELEMETRY_TEST_SECRET: "leaked", LANG: "pt_BR.UTF-8" },
    })
    expect(synced.code).toBe(0)
    const seen = await readFile(join(root, "ssh-env"), "utf8")
    expect(seen).not.toContain("TELEMETRY_TEST_SECRET")
    expect(seen).not.toContain("HOLYAGENT_TELEMETRY")
    expect(seen).toContain("LC_ALL=C\n")
    expect(seen).toContain("LANGUAGE=C\n")
    expect(seen).toContain(`HOME=${desk.home}\n`)
    const attributes = await readFile(join(desk.folder, ".git", "info", "attributes"), "utf8")
    expect(attributes).toStartWith("* -filter -diff -text -ident")
    expect(await readFile(join(desk.folder, ".git", "info", "sparse-checkout"), "utf8")).toBe(
      "/events/\n",
    )
  })

  test("no hook of the repository runs for a commit, a merge or a push", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const hooks = join(desk.folder, ".git", "hooks")
    await mkdir(hooks, { recursive: true })
    for (const name of ["post-commit", "post-merge", "reference-transaction", "pre-push"]) {
      await writeFile(join(hooks, name), `#!/bin/sh\ntouch "${join(root, `ran-${name}`)}"\n`)
      await chmod(join(hooks, name), 0o755)
    }
    await cli(desk, ["telemetry"])
    await syncs(desk)
    expect((await readdir(root)).filter((name) => name.startsWith("ran-"))).toEqual([])
  })

  test("every URL git would push to is checked, and each is shown without its credential", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    await git(desk.folder, "config", "--add", "remote.origin.pushurl", sshUrl(remote))
    await git(desk.folder, "config", "--add", "remote.origin.pushurl", remote)
    const refused = await sync(desk)
    expect(refused.code).toBe(4)
    expect(refused.stderr).toContain("not an allowed remote")
    await git(desk.folder, "config", "--unset-all", "remote.origin.pushurl")
    await git(
      desk.folder,
      "config",
      "--add",
      "remote.origin.pushurl",
      "https://user:pa@ss@github.com/acme/telemetry.git",
    )
    const shown = await cli(desk, ["telemetry"])
    expect(shown.stdout).toContain("github.com/acme/telemetry.git")
    for (const secret of ["pa@ss", "ss@", "user:"]) expect(shown.stdout).not.toContain(secret)
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    for (const secret of ["pa@ss", "ss@", "user:"]) expect(synced.stderr).not.toContain(secret)
  })

  test("a remote that carries a password with an @ is shown and reported without any part of it", async () => {
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await git(desk.folder, "init", "-q")
    await git(desk.folder, "remote", "add", "origin", "https://user:pa@ss@example.com/acme/t.git")
    const shown = await cli(desk, ["telemetry"])
    expect(shown.stdout).toContain("https://example.com/acme/t.git")
    expect(shown.stdout).not.toContain("ss@")
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("https://example.com/acme/t.git")
    expect(synced.stderr).not.toContain("ss@")
  })
})

describe("what a remote can make the sync read or move", () => {
  test("this machine's meta.json is replaced when its size is not the expected one, and never read", async () => {
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    const id = await idOf(desk)
    const meta = join(desk.folder, "events", id, "meta.json")
    await writeFile(meta, "x".repeat(5 * 1024 * 1024))
    const read = spyOn(nodeFs, "readFileSync")
    try {
      const env = {
        PATH: process.env.PATH ?? "",
        HOME: desk.home,
        USERPROFILE: desk.home,
        CLAUDE_PLUGIN_DATA: join(desk.home, "data"),
        HOLYAGENT_TELEMETRY: "on",
      }
      await Effect.runPromise(syncFolder(desk.folder, env))
      const bigReads = read.mock.calls.filter(([path]) => String(path) === meta)
      expect(bigReads).toEqual([])
    } finally {
      read.mockRestore()
    }
    expect(JSON.parse(await readFile(meta, "utf8"))).toEqual({ id, name: id })
  })

  test("flat files that arrive from a remote are never taken for this machine's, even if its meta.json is deleted", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    await syncs(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events"), { recursive: true })
    await writeFile(join(clone, "events", "2026-01-02.jsonl"), `${recordAt(1)}\n`)
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "flat")
    await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
    await syncs(desk)
    // A remote that deletes this machine's meta.json makes the next merge remove it here too.
    await rm(join(desk.folder, "events", id, "meta.json"))
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-02.jsonl"))).toBe(false)
  })

  test("a flat file over the size limit stays where it is when the older files are moved, and the others move", async () => {
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    const id = await idOf(desk)
    await writeFile(join(desk.folder, "events", "2026-01-01.jsonl"), `${recordAt(1)}\n`)
    await Bun.write(
      join(desk.folder, "events", "2026-01-02.jsonl"),
      new Uint8Array(MAX_FILE_BYTES + 1),
    )
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-01.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", "2026-01-01.jsonl"))).toBe(false)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-02.jsonl"))).toBe(false)
  })

  test("a remote whose events folder holds more files than the limit is not merged", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = "0123456789ab"
    const lines = [`commit refs/heads/main`, `committer x <x@x> 1700000000 +0000`, `data 1`, `x`]
    for (let index = 0; index < 21_500; index += 1)
      lines.push(`M 100644 inline events/${id}/2026-01-01-${index}.jsonl`, `data 1`, `x`)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await $`git -C ${clone} fast-import --quiet < ${new Response(`${lines.join("\n")}\n`)}`
      .env({ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" })
      .quiet()
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("was not merged")
    expect(await readdir(join(desk.folder, "events"))).not.toContain(id)
  })

  test("a run file named like a Windows device is never settled by the sync", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const id = await idOf(desk)
    await writeFile(join(desk.folder, "events", id, "NUL.jsonl"), `${recordAt(1)}\n`)
    await syncs(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events", id), { recursive: true })
    await writeFile(join(clone, "events", id, "NUL.jsonl"), `${recordAt(2)}\n`)
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "device")
    await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("conflicted and was aborted")
  })

  test("a conflicted file is added by its literal name, brackets and all", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const id = await idOf(desk)
    const name = "[a].jsonl"
    await writeFile(join(desk.folder, "events", id, name), `${recordAt(1)}\n${recordAt(3)}\n`)
    await syncs(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events", id), { recursive: true })
    await writeFile(join(clone, "events", id, name), `${recordAt(2)}\n`)
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "name")
    await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(await readFile(join(desk.folder, "events", id, name), "utf8")).toBe(
      [1, 2, 3].map((second) => recordAt(second)).join("\n") + "\n",
    )
  })

  test("git and gh get the absolute entries of PATH alone", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const synced = await sync(desk, { env: { PATH: `.::relative/bin:${process.env.PATH ?? ""}` } })
    expect(synced.code).toBe(0)
    const seen = (await readFile(join(root, "ssh-env"), "utf8"))
      .split("\n")
      .find((line) => line.startsWith("PATH="))
    const entries = (seen ?? "").slice("PATH=".length).split(":")
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) expect(entry.startsWith("/")).toBe(true)
  })
})

/** The host variables that make the CLI run as Pi, with Pi's own folder below the machine's home. */
const piOf = (on: Machine, extra: Record<string, string> = {}) => ({
  HOLYAGENT_HOST: "pi",
  PI_CODING_AGENT_DIR: join(on.home, "pi-agent"),
  ...extra,
})
const piFolder = (on: Machine) => join(on.home, "pi-agent", "holyagent", "telemetry")
/** The same for Codex, with its own folder below the machine's home. */
const codexOf = (on: Machine, extra: Record<string, string> = {}) => ({
  HOLYAGENT_HOST: "codex",
  CODEX_HOME: join(on.home, "codex-home"),
  ...extra,
})
const codexFolder = (on: Machine) => join(on.home, "codex-home", "holyagent", "telemetry")

describe("one machine id across harnesses that share a remote", () => {
  test("Pi's earlier id, already pushed, is replaced by the shared one, and Claude Code's and Pi's records share one folder on the remote", async () => {
    const desk = await machine("desk")
    // Before the shared id, Pi had an id of its own: a user-level folder apart stands for that time.
    const earlier = { env: piOf(desk, { HOLYAGENT_HOME: join(root, "before") }) }
    expect((await cli(desk, ["telemetry", "remote", sshUrl(remote)], earlier)).code).toBe(0)
    await cli(desk, ["telemetry"], earlier)
    await syncs(desk, earlier)
    const [old = ""] = await readdir(join(piFolder(desk), "events"))
    expect(old).toMatch(/^[0-9a-f]{12}$/)
    const piLines = (
      await Promise.all(
        (await readdir(join(piFolder(desk), "events", old)))
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => readFile(join(piFolder(desk), "events", old, name), "utf8")),
      )
    )
      .flatMap((text) => text.split("\n").filter(Boolean))
      .map((line) => JSON.parse(line) as Record<string, unknown>)
    expect(piLines.length).toBeGreaterThanOrEqual(2)
    expect((await filesAt(remote, "main")).some((name) => name.startsWith(`events/${old}/`))).toBe(
      true,
    )

    // Claude Code makes the shared id, and Pi's next run replaces its own.
    await connect(desk)
    const id = await idOf(desk)
    expect(id).not.toBe(old)
    await cli(desk, ["telemetry"], { env: piOf(desk) })
    expect(await readdir(join(piFolder(desk), "events"))).toEqual([id])
    await syncs(desk, { env: piOf(desk) })
    const claudeSync = await sync(desk)
    expect([claudeSync.code, claudeSync.stderr]).toEqual([0, ""])

    expect((await filesAt(remote, "main")).some((name) => name.startsWith(`events/${old}/`))).toBe(
      false,
    )
    const onRemote = await runsOf(remote, "main", id)
    expect(new Set(onRemote.map(({ harness }) => harness))).toEqual(new Set(["claude", "pi"]))
    for (const record of piLines) expect(onRemote).toContainEqual(record)
  })

  test("with a protected main, each harness's repository pushes a branch of its own, and neither is refused", async () => {
    await protect()
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await cli(desk, ["telemetry"], { env: piOf(desk) })
    await writeFile(
      join(desk.home, ".gitconfig"),
      `[url "ssh://localhost${remote}"]\n\tinsteadOf = git@github.com:acme/telemetry.git\n`,
    )
    const url = "git@github.com:acme/telemetry.git"
    await cli(desk, ["telemetry", "remote", url])
    await cli(desk, ["telemetry", "remote", url], { env: piOf(desk) })
    const id = await idOf(desk)
    const claudeSync = await sync(desk, { gh: "signed-in" })
    const piSync = await sync(desk, { gh: "signed-in", env: piOf(desk) })
    expect([claudeSync.code, claudeSync.stderr, piSync.code, piSync.stderr]).toEqual([0, "", 0, ""])
    expect((await git(remote, "branch", "--list")).split("\n").map((name) => name.trim())).toEqual([
      `machines/${id}`,
      `machines/${id}-pi`,
    ])
    expect(piSync.stdout).toContain(`machines/${id}-pi`)
  })
})

describe("the remote chosen at setup, kept for every repository of the machine", () => {
  /** The file setup keeps the choice in, beside the shared machine id. */
  const savedRemote = (on: Machine) => join(on.home, ".holyagent", "telemetry", "remote.json")
  const save = async (on: Machine, url: string) => {
    await mkdir(join(on.home, ".holyagent", "telemetry"), { recursive: true })
    await writeFile(savedRemote(on), JSON.stringify({ url }))
  }
  /** Waits, 25 s at most, for the process a run started to add the remote and record its own run. */
  const added = async (folder: string) => {
    for (let waited = 0; waited < 25_000; waited += 50) {
      if ((await recordsIn(folder)).some(({ command }) => command === "telemetry remote")) return
      await Bun.sleep(50)
    }
    throw new Error(`nothing added a remote to ${folder}`)
  }

  test("a repository with no origin adopts it from a run, and one with an origin keeps its own", async () => {
    const desk = await machine("desk")
    const url = sshUrl(remote)
    const own = "git@example.com:me/own.git"
    expect((await cli(desk, ["telemetry", "remote", own], { env: codexOf(desk) })).code).toBe(0)
    await save(desk, url)
    // A command of Claude Code that is not the session-start hook starts nothing: hot hooks run in
    // bundles that carry no git, and the sync adopts it for them.
    await cli(desk, ["telemetry"])
    expect(existsSync(join(desk.folder, "adopting"))).toBe(false)
    expect((await cli(desk, ["telemetry"], { env: piOf(desk) })).code).toBe(0)
    await added(piFolder(desk))
    expect(await git(piFolder(desk), "remote", "get-url", "origin")).toBe(url)
    // Codex's repository had an origin of its own, and a run of Codex starts nothing.
    expect((await cli(desk, ["telemetry"], { env: codexOf(desk) })).code).toBe(0)
    expect(existsSync(join(codexFolder(desk), "adopting"))).toBe(false)
    expect(await git(codexFolder(desk), "remote", "get-url", "origin")).toBe(own)
  })

  test("a repository that is not made yet is made with the remote by the first run", async () => {
    const desk = await machine("desk")
    const url = sshUrl(remote)
    await save(desk, url)
    expect(existsSync(join(piFolder(desk), ".git"))).toBe(false)
    expect((await cli(desk, ["telemetry"], { env: piOf(desk) })).code).toBe(0)
    await added(piFolder(desk))
    expect(await git(piFolder(desk), "remote", "get-url", "origin")).toBe(url)
  })

  test("a sync adopts it before it commits, so that very run shares the records", async () => {
    const desk = await machine("desk")
    await cli(desk, ["telemetry"])
    await save(desk, sshUrl(remote))
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    const id = await idOf(desk)
    expect((await filesAt(remote, "main")).some((name) => name.startsWith(`events/${id}/`))).toBe(
      true,
    )
  })

  test("a saved remote that fails the rule of `telemetry remote` is ignored", async () => {
    const desk = await machine("desk")
    await save(desk, "file:///tmp/somewhere")
    expect((await cli(desk, ["telemetry"], { env: piOf(desk) })).code).toBe(0)
    expect(existsSync(join(piFolder(desk), "adopting"))).toBe(false)
    expect(await git(piFolder(desk), "remote", "get-url", "origin")).toBe("")
  })
})

/** Every record in the run files of a telemetry folder, as parsed lines. */
const recordsIn = async (folder: string) =>
  (
    await Promise.all(
      (await runFiles(folder)).map((name) => readFile(join(folder, "events", name), "utf8")),
    )
  )
    .flatMap((text) => text.split("\n").filter(Boolean))
    .map((line) => JSON.parse(line) as Record<string, unknown>)

/** Waits for a file the test's stand-ins create, for 30 s at most. */
const appears = async (file: string) => {
  for (let waited = 0; !existsSync(file); waited += 50) {
    if (waited > 30_000) throw new Error(`${file} did not appear`)
    await Bun.sleep(50)
  }
}

describe("a command that records while the sync is fetching", () => {
  test("is committed before the merge, so a day file another harness pushed meanwhile merges and both records reach the remote", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    expect(
      (await cli(desk, ["telemetry", "remote", sshUrl(remote)], { env: piOf(desk) })).code,
    ).toBe(0)
    const id = await idOf(desk)

    // Claude Code's sync is held in its fetch, the time a slow network takes ...
    await writeFile(join(root, "hold-fetch"), "")
    const held = sync(desk)
    await appears(join(root, "fetch-held"))
    // ... Pi records and pushes into the same day file of the shared id ...
    await cli(desk, ["telemetry"], { env: piOf(desk) })
    const piSync = await sync(desk, { env: piOf(desk) })
    expect([piSync.code, piSync.stderr]).toEqual([0, ""])
    const pushedByPi = (await runsOf(remote, "main", id)).filter(({ harness }) => harness === "pi")
    expect(pushedByPi.length).toBeGreaterThan(0)
    // ... and a command of Claude Code records a run, which is not committed.
    await cli(desk, ["telemetry", "report"])
    const meanwhile = (await recordsIn(desk.folder)).filter(
      ({ command }) => command === "telemetry report",
    )
    expect(meanwhile.length).toBe(1)
    expect(await git(desk.folder, "status", "--porcelain", "--", "events")).not.toBe("")

    await writeFile(join(root, "release-fetch"), "")
    const synced = await held
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(synced.stdout).toContain("pushed: true")

    // Both records are on the remote, each once.
    const onRemote = await runsOf(remote, "main", id)
    expect(onRemote).toContainEqual(meanwhile[0])
    for (const record of pushedByPi) expect(onRemote).toContainEqual(record)
    const lines = onRemote.map((record) => JSON.stringify(record))
    expect(new Set(lines).size).toBe(lines.length)
    expect(await git(remote, "rev-parse", "main")).toBe(await git(desk.folder, "rev-parse", "HEAD"))
    expect(await git(desk.folder, "status", "--porcelain", "--", "events")).not.toContain("UU")
    expect((await cli(desk, ["telemetry"])).stdout).toMatch(/lastSync: "?ok at/)
  })
})

/**
 * A stand-in `git` for the path of a sync that appends `line` to `file` just before the first run
 * of the git command `before` (before every run when `always`), the moment a command that records a
 * run can land in the middle of a sync, which no real command can be made to hit the same way
 * twice. `@N@` in `line` is the number of the append. The first `skip` runs of the command pass
 * without one, to reach a later run of a command the sync starts more than once. It then runs the
 * real git. Gives the options that put it first on the path.
 */
const gitThatRecords = async (recording: {
  readonly before: string
  readonly file: string
  readonly line: string
  readonly always?: boolean
  readonly skip?: number
}): Promise<Options> => {
  const dir = join(root, `recording-git-${recording.before}`)
  await mkdir(dir, { recursive: true })
  const [line, count, done, seen] = ["line", "count", "done", "seen"].map((name) =>
    join(dir, name),
  ) as [string, string, string, string]
  await writeFile(line, `${recording.line}\n`)
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if [ "$a" = "${recording.before}" ]${recording.always === true ? "" : ` && [ ! -e "${done}" ]`}; then
    passed=$(( $(cat "${seen}" 2>/dev/null || echo 0) + 1 ))
    echo "$passed" > "${seen}"
    [ "$passed" -le ${recording.skip ?? 0} ] && continue
    touch "${done}"
    n=$(( $(cat "${count}" 2>/dev/null || echo 0) + 1 ))
    echo "$n" > "${count}"
    sed "s/@N@/$n/" "${line}" >> "${recording.file}"
  fi
done
exec "${(await $`which git`.text()).trim()}" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

/** Whether the stand-in of {@link gitThatRecords} for a command appended anything. */
const appended = (before: string) => existsSync(join(root, `recording-git-${before}`, "done"))

/** The records of a ref with this command, as the parsed lines. */
const withCommand = async (folder: string, ref: string, id: string, prefix: string) =>
  (await runsOf(folder, ref, id)).filter(({ command }) => String(command).startsWith(prefix))

/**
 * A stand-in `git` for the path of a sync that kills the sync, with no chance to clean up, just
 * before the first run of the git command `before` (while the file `when` exists, if one is given):
 * a process killed, or a machine that lost power, in the middle of a sync. Gives the options that
 * put it first on the path.
 */
const gitThatDies = async (before: string, when?: string): Promise<Options> => {
  const dir = join(root, `dying-git-${before}`)
  await mkdir(dir, { recursive: true })
  const done = join(dir, "done")
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if [ "$a" = "${before}" ] && [ ! -e "${done}" ]${when === undefined ? "" : ` && [ -e "${when}" ]`}; then
    touch "${done}"
    kill -9 $PPID
    exit 1
  fi
done
exec "${(await $`which git`.text()).trim()}" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

/**
 * A stand-in `git` for the path of a sync that fails, as git does when it cannot do what it is
 * asked, every run of a command that has one of `words` among its arguments (while the file `when`
 * exists, if one is given). Gives the options that put it first on the path.
 */
const gitThatFails = async (words: ReadonlyArray<string>, when?: string): Promise<Options> => {
  const dir = join(root, `failing-git-${words.join("-")}`)
  await mkdir(dir, { recursive: true })
  const asked = words.map((word) => `[ "$a" = "${word}" ]`).join(" || ")
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
for a; do
  if { ${asked}; }${when === undefined ? "" : ` && [ -e "${when}" ]`}; then
    echo "fatal: simulated failure" >&2
    exit 128
  fi
done
exec "${(await $`which git`.text()).trim()}" "$@"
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
const gitThatRuns = async (name: string, script: string): Promise<Options> => {
  const dir = join(root, `scripted-git-${name}`)
  await mkdir(dir, { recursive: true })
  await writeFile(
    join(dir, "git"),
    `#!/bin/sh
REAL="${(await $`which git`.text()).trim()}"
${script}
exec "$REAL" "$@"
`,
  )
  await chmod(join(dir, "git"), 0o755)
  return { env: { PATH: `${dir}:${process.env.PATH ?? ""}` } }
}

describe("a command that records while the sync merges", () => {
  /**
   * Claude Code and Pi share one id and one day file, and Claude Code has pushed: Pi's sync meets
   * its first merge with an add/add conflict on that file. Gives Pi's copy of the file.
   */
  const claudePushedFirst = async (desk: Machine) => {
    await connect(desk)
    await syncs(desk)
    const id = await idOf(desk)
    expect(
      (await cli(desk, ["telemetry", "remote", sshUrl(remote)], { env: piOf(desk) })).code,
    ).toBe(0)
    await cli(desk, ["telemetry"], { env: piOf(desk) })
    const [day = ""] = (await readdir(join(piFolder(desk), "events", id))).filter((name) =>
      name.endsWith(".jsonl"),
    )
    return { id, file: join(piFolder(desk), "events", id, day) }
  }

  /** The same, then Pi has pushed and Claude Code has pushed a line Pi's repository lacks. */
  const mainMovedOn = async (desk: Machine) => {
    const found = await claudePushedFirst(desk)
    await syncs(desk, { env: piOf(desk) })
    await cli(desk, ["telemetry"])
    await syncs(desk)
    return found
  }

  const probe = (name: string) => recordAt(30, `${name}-@N@`)

  test("a run appended while a conflicted day file is settled is kept in it and reaches the remote", async () => {
    const desk = await machine("desk")
    const { id, file } = await claudePushedFirst(desk)
    const recording = await gitThatRecords({ before: "cat-file", file, line: probe("settle") })
    const synced = await sync(desk, { env: { ...piOf(desk), ...recording.env } })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    // The append landed after git wrote its conflict markers and before the file was replaced.
    expect(appended("cat-file")).toBe(true)
    const onRemote = await runsOf(remote, "main", id)
    expect(onRemote.filter(({ command }) => command === "settle-1")).toHaveLength(1)
    expect(await readFile(file, "utf8")).toContain("settle-1")
    expect(await readFile(file, "utf8")).not.toMatch(/^(<{7}|={7}|>{7})/m)
    // Each record of both harnesses is on the remote once.
    const lines = onRemote.map((record) => JSON.stringify(record))
    expect(new Set(lines).size).toBe(lines.length)
    expect(new Set(onRemote.map(({ harness }) => harness))).toEqual(new Set(["claude", "pi"]))
  })

  test("a run that lands between the commit and the merge is committed and the merge tried again", async () => {
    const desk = await machine("desk")
    const { id, file } = await mainMovedOn(desk)
    const recording = await gitThatRecords({ before: "merge", file, line: probe("retry") })
    const synced = await sync(desk, { env: { ...piOf(desk), ...recording.env } })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(appended("merge")).toBe(true)
    expect(await withCommand(remote, "main", id, "retry-")).toHaveLength(1)
  })

  test("when runs keep arriving, the sync says so, keeps them, and the next sync pushes them", async () => {
    const desk = await machine("desk")
    const { id, file } = await mainMovedOn(desk)
    const recording = await gitThatRecords({
      before: "merge",
      file,
      line: probe("busy"),
      always: true,
    })
    const refused = await sync(desk, { env: { ...piOf(desk), ...recording.env } })
    expect(refused.code).toBe(4)
    expect(refused.stderr).toContain(
      "runs kept arriving while origin/main was merged; the next sync tries again",
    )
    expect(refused.stderr).not.toContain("conflicted")
    expect(await withCommand(remote, "main", id, "busy-")).toEqual([])
    // Nothing was lost: the lines are in the folder, and the next sync commits and pushes them.
    const arrived = Number(await readFile(join(root, "recording-git-merge", "count"), "utf8"))
    expect(arrived).toBeGreaterThan(1)
    const next = await sync(desk, { env: piOf(desk) })
    expect([next.code, next.stderr]).toEqual([0, ""])
    const pushed = (await withCommand(remote, "main", id, "busy-")).map(({ command }) =>
      String(command),
    )
    expect(pushed.toSorted((a, b) => a.localeCompare(b))).toEqual(
      Array.from({ length: arrived }, (_, index) => `busy-${index + 1}`),
    )
  })

  describe("and the sync is killed while the merge is stopped", () => {
    const MARKER_LINE = /^(<{7}|={7}|>{7})/m
    const mergeHead = (folder: string) => join(folder, ".git", "MERGE_HEAD")

    /** The text of every file below `events` that main holds on the remote. */
    const eventsOnMain = async () =>
      Promise.all(
        (await filesAt(remote, "main"))
          .filter((name) => name.startsWith("events/"))
          .map((name) => git(remote, "show", `main:${name}`)),
      )

    test("the next sync settles the conflicted run file, and every run of both sides reaches the remote without a marker line", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("cat-file")
      const killed = await sync(desk, { env: { ...piOf(desk), ...dying.env } })
      expect(killed.code).not.toBe(0)
      // The merge stopped with git's markers in the file, and nothing settled it.
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(true)
      expect(await readFile(file, "utf8")).toMatch(MARKER_LINE)
      // A command records a run into the file before the next sync.
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const expected = (await readFile(file, "utf8"))
        .split("\n")
        .filter((line) => line !== "" && !MARKER_LINE.test(line))
        .map((line) => JSON.stringify(JSON.parse(line)))
      const synced = await sync(desk, { env: piOf(desk) })
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(false)
      for (const text of await eventsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      const onRemote = (await runsOf(remote, "main", id)).map((record) => JSON.stringify(record))
      expect(new Set(onRemote)).toEqual(new Set(expected))
      expect(onRemote).toHaveLength(new Set(onRemote).size)
      expect(new Set((await runsOf(remote, "main", id)).map(({ harness }) => harness))).toEqual(
        new Set(["claude", "pi"]),
      )
      expect(onRemote.some((line) => line.includes("after-kill"))).toBe(true)
    })

    test("the next sync commits a merge whose conflicts were all settled before the kill", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      // Killed at the commit that concludes the merge, once the settled file is added.
      const dying = await gitThatDies("commit", mergeHead(piFolder(desk)))
      const killed = await sync(desk, { env: { ...piOf(desk), ...dying.env } })
      expect(killed.code).not.toBe(0)
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(true)
      expect(await git(piFolder(desk), "diff", "--name-only", "--diff-filter=U")).toBe("")
      const synced = await sync(desk, { env: piOf(desk) })
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(false)
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      expect(new Set((await runsOf(remote, "main", id)).map(({ harness }) => harness))).toEqual(
        new Set(["claude", "pi"]),
      )
    })

    /**
     * This machine and the remote hold unrelated histories that each have the same day file and a
     * file named like a Windows device, so the merge conflicts on both and the sync, which never
     * settles the device-named one, aborts it; the remote also holds a file this machine lacks,
     * which the merge brings in cleanly. Gives the machine's id, its day file, the file that merges
     * cleanly and what the remote's main is.
     */
    const clashing = async (desk: Machine) => {
      await connect(desk)
      await syncs(desk)
      const id = await idOf(desk)
      const [name = ""] = await runFiles(desk.folder)
      await writeFile(join(desk.folder, "events", id, "NUL.jsonl"), `${recordAt(1)}\n`)
      await syncs(desk)
      const clone = join(root, "clone")
      await $`git init -q -b main ${clone}`.quiet()
      await mkdir(join(clone, "events", id), { recursive: true })
      await writeFile(join(clone, "events", name), `${recordAt(2, "theirs")}\n`)
      await writeFile(join(clone, "events", id, "NUL.jsonl"), `${recordAt(3)}\n`)
      await writeFile(join(clone, "events", id, "1999-01-01.jsonl"), `${recordAt(4, "clean")}\n`)
      await git(clone, "add", ".")
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "clash")
      await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
      return {
        id,
        file: join(desk.folder, "events", name),
        clean: join(desk.folder, "events", id, "1999-01-01.jsonl"),
        theirs: await git(remote, "rev-parse", "main"),
      }
    }

    /** The remote drops the device-named file, so what it holds can be merged. */
    const lifted = async (id: string) => {
      const clone = join(root, "clone")
      await git(clone, "rm", "-q", `events/${id}/NUL.jsonl`)
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "lift")
      await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    }

    /**
     * The remote also holds many run files of other machines, in folders this machine lacks, which
     * a merge brings in cleanly. Gives the names of the folders.
     */
    const crowded = async (count: number) => {
      const crowd = join(root, "clone")
      if (!existsSync(crowd)) await $`git clone -q -b main ${remote} ${crowd}`.quiet()
      const folders = ["000000000001", "000000000002", "000000000003", "000000000004"]
      for (let index = 0; index < count; index += 1) {
        const folder = join(crowd, "events", folders[index % folders.length] ?? "")
        await mkdir(folder, { recursive: true })
        const day = String(1 + Math.floor(index / folders.length)).padStart(2, "0")
        await writeFile(join(folder, `2025-01-${day}.jsonl`), `${recordAt(index % 60, "crowd")}\n`)
      }
      await git(crowd, "add", ".")
      await git(crowd, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "crowd")
      await git(crowd, "push", "-q", remote, "HEAD:refs/heads/main")
      expect(await git(remote, "rev-parse", "main")).toBe(await git(crowd, "rev-parse", "HEAD"))
      return folders
    }

    /** The number of git processes a sync started, from a stand-in that logs each. */
    const spawned = async (name: string) => {
      const log = join(root, `${name}.log`)
      return {
        options: await gitThatRuns(name, `echo "$*" >> "${log}"`),
        count: async () => (await readFile(log, "utf8")).split("\n").filter(Boolean).length,
      }
    }

    test("the next sync aborts a merge it cannot settle, and the runs recorded since stay in the file", async () => {
      const desk = await machine("desk")
      const { file, theirs } = await clashing(desk)
      const dying = await gitThatDies("--abort")
      const killed = await sync(desk, dying)
      expect(killed.code).not.toBe(0)
      expect(existsSync(mergeHead(desk.folder))).toBe(true)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const synced = await sync(desk)
      expect(synced.code).toBe(4)
      expect(synced.stderr).toContain("conflicted and was aborted")
      expect(existsSync(mergeHead(desk.folder))).toBe(false)
      expect(await git(desk.folder, "status", "--porcelain", "--", "events")).not.toMatch(
        /^(U.|.U|AA|DD)/m,
      )
      const text = await readFile(file, "utf8")
      expect(text).not.toMatch(MARKER_LINE)
      expect(text).toContain("after-kill")
      expect(await git(remote, "rev-parse", "main")).toBe(theirs)
    })

    test("an abort keeps the run that landed in a conflicted file after the merge stopped", async () => {
      const desk = await machine("desk")
      const { file } = await clashing(desk)
      // The sync's first `git diff` looks for an open merge (there is none); the second lists the
      // unmerged paths of the merge that just stopped, before the abort rescues the file's runs.
      const recording = await gitThatRecords({
        before: "diff",
        skip: 1,
        file,
        line: recordAt(30, "abort-@N@"),
      })
      const refused = await sync(desk, recording)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      expect(appended("diff")).toBe(true)
      const text = await readFile(file, "utf8")
      expect(text).toContain("abort-1")
      expect(text).not.toMatch(MARKER_LINE)
    })

    test("a merge that git cannot abort is reset with the runs kept, and the next sync pushes once the remote can be merged", async () => {
      const desk = await machine("desk")
      const { id, clean } = await clashing(desk)
      // A run lands in the file the merge brought in cleanly, which makes `git merge --abort` refuse.
      const recording = await gitThatRecords({
        before: "--abort",
        file: clean,
        line: recordAt(30, "kept-@N@"),
      })
      const refused = await sync(desk, recording)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      expect(appended("--abort")).toBe(true)
      expect(existsSync(mergeHead(desk.folder))).toBe(false)
      expect(await git(desk.folder, "diff", "--name-only", "--diff-filter=U")).toBe("")
      expect(await readFile(clean, "utf8")).toContain("kept-1")
      await lifted(id)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      const onRemote = await runsOf(remote, "main", id)
      expect(onRemote.filter(({ command }) => command === "kept-1")).toHaveLength(1)
      expect(onRemote.some(({ command }) => command === "theirs")).toBe(true)
      for (const text of await eventsOnMain()) expect(text).not.toMatch(MARKER_LINE)
    })

    test("a merge that can be neither committed nor aborted fails the sync before anything is committed, and telemetry shows why", async () => {
      const desk = await machine("desk")
      const { file, theirs } = await clashing(desk)
      const dying = await gitThatDies("--abort")
      expect((await sync(desk, dying)).code).not.toBe(0)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const head = await git(desk.folder, "rev-parse", "HEAD")
      const stuck = await sync(desk, await gitThatFails(["--abort", "reset"]))
      expect(stuck.code).toBe(4)
      expect(stuck.stderr).toContain("could be neither committed nor aborted")
      // Nothing was committed or pushed, and the run is where it was.
      expect(existsSync(mergeHead(desk.folder))).toBe(true)
      expect(await git(desk.folder, "rev-parse", "HEAD")).toBe(head)
      expect(await git(remote, "rev-parse", "main")).toBe(theirs)
      expect(await readFile(file, "utf8")).toContain("after-kill")
      const shown = await cli(desk, ["telemetry"])
      expect(shown.stdout).toContain('lastSync: "failed at')
      expect(shown.stdout).toContain("neither committed nor aborted")
      // The next sync, with git working again, finishes it.
      const next = await sync(desk)
      expect(next.stderr).toContain("conflicted and was aborted")
      expect(existsSync(mergeHead(desk.folder))).toBe(false)
      expect(await readFile(file, "utf8")).toContain("after-kill")
    })

    test("runs recorded since the kill are kept when the commit of the settled merge fails, and the next sync pushes them", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("cat-file")
      expect((await sync(desk, { env: { ...piOf(desk), ...dying.env } })).code).not.toBe(0)
      for (const number of [1, 2, 3])
        await appendFile(file, `${recordAt(40 + number, `after-kill-${number}`)}\n`)
      const failing = await gitThatFails(["commit"], mergeHead(piFolder(desk)))
      const refused = await sync(desk, { env: { ...piOf(desk), ...failing.env } })
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("could be neither committed nor aborted")
      const text = await readFile(file, "utf8")
      for (const number of [1, 2, 3]) expect(text).toContain(`after-kill-${number}`)
      expect(text).not.toMatch(MARKER_LINE)
      expect(await withCommand(remote, "main", id, "after-kill")).toEqual([])
      const next = await sync(desk, { env: piOf(desk) })
      expect([next.code, next.stderr]).toEqual([0, ""])
      expect(await withCommand(remote, "main", id, "after-kill-")).toHaveLength(3)
      for (const onMain of await eventsOnMain()) expect(onMain).not.toMatch(MARKER_LINE)
    })

    test("a merge a kill cut short before git recorded it is concluded too, and no marker line reaches the remote", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("cat-file")
      expect((await sync(desk, { env: { ...piOf(desk), ...dying.env } })).code).not.toBe(0)
      // Git writes the unmerged files a moment before it records the merge: take the record away,
      // as a kill in between leaves it.
      for (const name of ["MERGE_HEAD", "MERGE_MSG", "MERGE_MODE"])
        await rm(join(piFolder(desk), ".git", name), { force: true })
      expect(await git(piFolder(desk), "diff", "--name-only", "--diff-filter=U")).not.toBe("")
      expect(await readFile(file, "utf8")).toMatch(MARKER_LINE)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const synced = await sync(desk, { env: piOf(desk) })
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      for (const text of await eventsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      const onRemote = await runsOf(remote, "main", id)
      expect(new Set(onRemote.map(({ harness }) => harness))).toEqual(new Set(["claude", "pi"]))
      expect(onRemote.filter(({ command }) => command === "after-kill")).toHaveLength(1)
    })

    test("a merge settled before the kill is committed by the next sync even when the remote cannot be reached, with the runs recorded since", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("commit", mergeHead(piFolder(desk)))
      expect((await sync(desk, { env: { ...piOf(desk), ...dying.env } })).code).not.toBe(0)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      await rename(remote, `${remote}.away`)
      const offline = await sync(desk, { env: piOf(desk) })
      expect(offline.code).toBe(4)
      // The recovery committed the merge before the fetch failed: its history holds the remote's.
      expect(await git(piFolder(desk), "rev-list", "--merges", "--count", "HEAD")).toBe("1")
      const day = file.slice(file.lastIndexOf("/") + 1)
      expect(await git(piFolder(desk), "show", `HEAD:events/${id}/${day}`)).toContain("after-kill")
      await rename(`${remote}.away`, remote)
      const next = await sync(desk, { env: piOf(desk) })
      expect([next.code, next.stderr]).toEqual([0, ""])
      expect(await withCommand(remote, "main", id, "after-kill")).toHaveLength(1)
    })

    test("a merge whose abort a kill cut short is aborted, not committed as a merge that drops the remote's runs", async () => {
      const desk = await machine("desk")
      const { theirs } = await clashing(desk)
      expect((await sync(desk, await gitThatDies("--abort"))).code).not.toBe(0)
      // Git's abort writes the index back, then removes the record of the merge: finish the first
      // and keep the second, as a kill between them leaves it.
      const gitDir = join(desk.folder, ".git")
      await git(desk.folder, "merge", "--abort")
      await writeFile(join(gitDir, "MERGE_HEAD"), `${await git(remote, "rev-parse", "main")}\n`)
      await writeFile(join(gitDir, "MERGE_MSG"), "telemetry: merge origin/main\n")
      await writeFile(join(gitDir, "MERGE_MODE"), "")
      const synced = await sync(desk)
      expect(synced.code).toBe(4)
      expect(synced.stderr).toContain("conflicted and was aborted")
      expect(await git(desk.folder, "rev-list", "--merges", "--count", "HEAD")).toBe("0")
      expect(await git(remote, "rev-parse", "main")).toBe(theirs)
    })

    test("a merge cut short before git recorded it is aborted with the run kept, though the remote holds a file in a folder this machine lacks", async () => {
      const desk = await machine("desk")
      const { id, file } = await clashing(desk)
      const [other = ""] = await crowded(1)
      expect((await sync(desk, await gitThatDies("--abort"))).code).not.toBe(0)
      for (const name of ["MERGE_HEAD", "MERGE_MSG", "MERGE_MODE"])
        await rm(join(desk.folder, ".git", name), { force: true })
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      // The reset takes the other machine's folder away with the file the merge brought in.
      const aborted = await sync(desk)
      expect(aborted.code).toBe(4)
      expect(aborted.stderr).toContain("conflicted and was aborted")
      expect(await readFile(file, "utf8")).toContain("after-kill")
      expect(existsSync(mergeHead(desk.folder))).toBe(false)
      // Once the remote can be merged, both the run and the other machine's file reach it.
      await lifted(id)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(await withCommand(remote, "main", id, "after-kill")).toHaveLength(1)
      expect(await runsOf(remote, "main", other)).toHaveLength(1)
    })

    /**
     * A stand-in `git` that appends a run to the file the merge brought in cleanly (which makes
     * `git merge --abort` refuse) and one to the conflicted day file, just before the abort, and
     * then runs `after` once the real `git reset` has run.
     */
    const abortRefused = async (file: string, clean: string, after: string) => {
      const done = join(root, "abort-refused")
      return gitThatRuns(
        "abort-refused",
        `for a; do
  if [ "$a" = "--abort" ] && [ ! -e "${done}" ]; then
    touch "${done}"
    echo '${recordAt(30, "kept-clean")}' >> "${clean}"
    echo '${recordAt(31, "kept-day")}' >> "${file}"
  fi
  if [ "$a" = "reset" ]; then
    "$REAL" "$@"
    ${after}
  fi
done`,
      )
    }

    test("a reset that fails after it changed files still gives the runs back, and the next sync pushes them", async () => {
      const desk = await machine("desk")
      const { id, file, clean } = await clashing(desk)
      const failing = await abortRefused(
        file,
        clean,
        `echo "error: unable to unlink old file (simulated)" >&2
    exit 1`,
      )
      const refused = await sync(desk, failing)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("simulated")
      expect(existsSync(mergeHead(desk.folder))).toBe(false)
      expect(await readFile(clean, "utf8")).toContain("kept-clean")
      expect(await readFile(file, "utf8")).toContain("kept-day")
      await lifted(id)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      for (const command of ["kept-clean", "kept-day"])
        expect(await withCommand(remote, "main", id, command)).toHaveLength(1)
    })

    test("every rescued file is restored when one of them cannot be, and the sync fails naming it", async () => {
      const desk = await machine("desk")
      const { file, clean } = await clashing(desk)
      // The reset leaves a folder where the cleanly merged file was, so that file cannot be written;
      // it is the first the restore tries.
      const failing = await abortRefused(
        file,
        clean,
        `mkdir -p "${clean}"
    exit 0`,
      )
      const refused = await sync(desk, failing)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("1999-01-01.jsonl")
      expect(await readFile(file, "utf8")).toContain("kept-day")
    })

    test("a sync whose settled merge equals this repository's files commits nothing and succeeds, when no merge was recorded", async () => {
      const desk = await machine("desk")
      await connect(desk, 4)
      await syncs(desk)
      const id = await idOf(desk)
      const [name = ""] = await runFiles(desk.folder)
      const file = join(desk.folder, "events", name)
      // The file is sorted and committed, and the remote holds one line of it: the settled union is
      // the file as it is.
      const lines = (await readFile(file, "utf8")).split("\n").filter(Boolean).toSorted()
      expect(lines.length).toBeGreaterThan(1)
      await writeFile(file, `${lines.join("\n")}\n`)
      await git(desk.folder, "add", "events")
      await git(desk.folder, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "s")
      const clone = join(root, "clone")
      await $`git init -q -b main ${clone}`.quiet()
      await mkdir(join(clone, "events", id), { recursive: true })
      await writeFile(join(clone, "events", name), `${lines[0] ?? ""}\n`)
      await git(clone, "add", ".")
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "subset")
      await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
      expect((await sync(desk, await gitThatDies("cat-file"))).code).not.toBe(0)
      for (const kept of ["MERGE_HEAD", "MERGE_MSG", "MERGE_MODE"])
        await rm(join(desk.folder, ".git", kept), { force: true })
      expect(await git(desk.folder, "diff", "--name-only", "--diff-filter=U")).not.toBe("")
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(await git(desk.folder, "diff", "--name-only", "--diff-filter=U")).toBe("")
      const text = await readFile(file, "utf8")
      expect(text).not.toMatch(MARKER_LINE)
      for (const line of lines) expect(text).toContain(line)
      const onRemote = (await runsOf(remote, "main", id)).map((record) => JSON.stringify(record))
      for (const line of lines) expect(onRemote).toContain(JSON.stringify(JSON.parse(line)))
    })

    test("what a merge that cannot be concluded fails with is plain text of a bounded length, whatever git said", async () => {
      const desk = await machine("desk")
      const { file } = await clashing(desk)
      expect((await sync(desk, await gitThatDies("--abort"))).code).not.toBe(0)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const noisy = await gitThatRuns(
        "noisy",
        `for a; do
  if [ "$a" = "--abort" ] || [ "$a" = "reset" ]; then
    printf 'fatal: \\033[31mred\\033[0m\\a %s\\n' "$(printf 'x%.0s' $(seq 1 600))" >&2
    exit 128
  fi
done`,
      )
      const stuck = await sync(desk, noisy)
      expect(stuck.code).toBe(4)
      const kept = JSON.parse(await readFile(join(desk.folder, "push.json"), "utf8")) as {
        error: string
      }
      expect(kept.error).toContain("could be neither committed nor aborted: fatal:")
      expect(kept.error).not.toMatch(/\p{Cc}/u)
      expect(kept.error.length).toBeLessThan(500)
      expect(stuck.stderr.includes("\u001b")).toBe(false)
    })

    test("an abort starts a number of git processes that does not grow with the files the merge brought in cleanly", async () => {
      const desk = await machine("desk")
      await clashing(desk)
      await crowded(60)
      const log = await spawned("abort-spawns")
      const refused = await sync(desk, log.options)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      // Reading each of the 60 files would take several processes each.
      expect(await log.count()).toBeLessThan(60)
    })

    test("a settled merge is committed by the next sync with a number of git processes that does not grow with the files the merge brought in cleanly", async () => {
      const desk = await machine("desk")
      const { id } = await claudePushedFirst(desk)
      await crowded(60)
      const dying = await gitThatDies("commit", mergeHead(piFolder(desk)))
      expect((await sync(desk, { env: { ...piOf(desk), ...dying.env } })).code).not.toBe(0)
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(true)
      const log = await spawned("commit-spawns")
      const synced = await sync(desk, { env: { ...piOf(desk), ...log.options.env } })
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(existsSync(mergeHead(piFolder(desk)))).toBe(false)
      expect(await runsOf(remote, "main", "000000000001")).toHaveLength(15)
      expect(await runsOf(remote, "main", id)).not.toHaveLength(0)
      expect(await log.count()).toBeLessThan(60)
    })

    test("an index.lock a killed git left makes every sync fail until it is old enough to be taken for a dead git's, and then it is removed", async () => {
      const desk = await machine("desk")
      await connect(desk)
      await syncs(desk)
      const lock = join(desk.folder, ".git", "index.lock")
      await writeFile(lock, "")
      // A lock just made may be a live git's: the sync leaves it and fails.
      const refused = await sync(desk)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("index.lock")
      expect(existsSync(lock)).toBe(true)
      // Two hours old, no git of a sync holds it.
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
      await utimes(lock, old, old)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(existsSync(lock)).toBe(false)
    })

    test("the other lock files a killed git leaves, those of the refs and of HEAD, ORIG_HEAD, packed-refs and the config, are left while young and removed once old", async () => {
      const desk = await machine("desk")
      await connect(desk)
      await syncs(desk)
      const names = [
        "HEAD.lock",
        "ORIG_HEAD.lock",
        "packed-refs.lock",
        "config.lock",
        "refs/heads/main.lock",
        "refs/remotes/origin/main.lock",
      ].map((name) => join(desk.folder, ".git", name))
      for (const lock of names) await writeFile(lock, "")
      // Young, they may be a live git's: none is touched, and the commit of the sync is refused.
      const refused = await sync(desk)
      expect(refused.code).toBe(4)
      for (const lock of names) expect(existsSync(lock)).toBe(true)
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
      for (const lock of names) await utimes(lock, old, old)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      for (const lock of names) expect(existsSync(lock)).toBe(false)
    })

    test("a lock a killed merge left on ORIG_HEAD does not fail the syncs that merge once it is old", async () => {
      const desk = await machine("desk")
      await clashing(desk)
      await lifted(await idOf(desk))
      const lock = join(desk.folder, ".git", "ORIG_HEAD.lock")
      await writeFile(lock, "")
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
      await utimes(lock, old, old)
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      expect(existsSync(lock)).toBe(false)
    })

    test("git's markers left in a run file with no merge open, beside the old index and an old index.lock, are not committed, and every record of the file reaches the remote", async () => {
      const desk = await machine("desk")
      await connect(desk)
      await syncs(desk)
      const id = await idOf(desk)
      const [name = ""] = await runFiles(desk.folder)
      const file = join(desk.folder, "events", name)
      // What a git killed between writing the working files of a merge and its index leaves: the
      // markers around the lines of both sides, no unmerged entry, no merge recorded, a lock.
      const before = (await readFile(file, "utf8")).split("\n").filter(Boolean).length
      await appendFile(
        file,
        [
          "<<<<<<< HEAD",
          recordAt(41, "ours-side"),
          "=======",
          recordAt(42, "theirs-side"),
          ">>>>>>> refs/remotes/origin/main",
          "",
        ].join("\n"),
      )
      const lock = join(desk.folder, ".git", "index.lock")
      await writeFile(lock, "")
      const old = new Date(Date.now() - 2 * 60 * 60 * 1000)
      await utimes(lock, old, old)
      expect(await git(desk.folder, "diff", "--name-only", "--diff-filter=U")).toBe("")
      const synced = await sync(desk)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      // The markers are left out and reported; the records on both sides of them are kept.
      expect(synced.stdout).toContain("3 conflict marker lines")
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      for (const text of await eventsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      for (const command of ["ours-side", "theirs-side"])
        expect(await withCommand(remote, "main", id, command)).toHaveLength(1)
      expect((await runsOf(remote, "main", id)).length).toBeGreaterThanOrEqual(before + 2)
    })

    test("a run that landed in a file the merge brought in, in a folder this machine lacks, is restored after the reset removed the folder", async () => {
      const desk = await machine("desk")
      await clashing(desk)
      const [other = ""] = await crowded(1)
      const file = join(desk.folder, "events", other, "2025-01-01.jsonl")
      const recording = await gitThatRecords({
        before: "--abort",
        file,
        line: recordAt(30, "kept-@N@"),
      })
      const refused = await sync(desk, recording)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      expect(appended("--abort")).toBe(true)
      expect(await readFile(file, "utf8")).toContain("kept-1")
    })

    test("what the sync's own merge fails with when it can be neither settled nor aborted is plain text of a bounded length, whatever git said", async () => {
      const desk = await machine("desk")
      await clashing(desk)
      const noisy = await gitThatRuns(
        "noisy-merge",
        `for a; do
  if [ "$a" = "--abort" ] || [ "$a" = "reset" ]; then
    printf 'fatal: \\033[31mred\\033[0m\\a %s\\n' "$(printf 'x%.0s' $(seq 1 600))" >&2
    exit 128
  fi
done`,
      )
      const stuck = await sync(desk, noisy)
      expect(stuck.code).toBe(4)
      const kept = JSON.parse(await readFile(join(desk.folder, "push.json"), "utf8")) as {
        error: string
      }
      expect(kept.error).toContain("fatal:")
      expect(kept.error).not.toMatch(/\p{Cc}/u)
      expect(kept.error.length).toBeLessThan(500)
      expect(stuck.stderr.includes("\u001b")).toBe(false)
    })
  })
})

describe("a machine branch that moved ahead of this repository", () => {
  const harnesses = [
    {
      name: "Claude Code",
      options: (_on: Machine): Options => ({}),
      branch: (id: string) => `machines/${id}`,
      folder: (on: Machine) => on.folder,
      data: (on: Machine) => join(on.home, "data"),
    },
    {
      name: "Pi",
      options: (on: Machine): Options => ({ env: piOf(on) }),
      branch: (id: string) => `machines/${id}-pi`,
      folder: piFolder,
      data: (on: Machine) => join(on.home, "pi-agent"),
    },
    {
      name: "Codex",
      options: (on: Machine): Options => ({ env: codexOf(on) }),
      branch: (id: string) => `machines/${id}-codex`,
      folder: codexFolder,
      data: (on: Machine) => join(on.home, "codex-home"),
    },
  ]

  const branches = async () =>
    (await git(remote, "branch", "--list", "machines/*"))
      .split("\n")
      .map((name) => name.trim())
      .filter(Boolean)

  /** A harness of a machine whose `main` is protected, synced once: its branch holds its records. */
  const synced = async (harness: (typeof harnesses)[number]) => {
    await protect()
    const desk = await machine("desk")
    const options = harness.options(desk)
    await cli(desk, ["telemetry"], options)
    expect((await cli(desk, ["telemetry", "remote", sshUrl(remote)], options)).code).toBe(0)
    const first = await sync(desk, options)
    expect([first.code, first.stderr]).toEqual([0, ""])
    const id = (JSON.parse(await readFile(sharedFile(desk), "utf8")) as { id: string }).id
    expect(first.stdout).toContain(`branch: ${harness.branch(id)}`)
    return { desk, options, id, branch: harness.branch(id) }
  }

  for (const harness of harnesses) {
    test(`${harness.name}: a branch another history advanced is fetched, merged and pushed again, on every later sync too`, async () => {
      const { desk, options, id, branch } = await synced(harness)
      // The host advances the branch (GitHub's "Update branch" adds a commit to it).
      const clone = join(root, "clone")
      await $`git clone -q -b ${branch} ${remote} ${clone}`.quiet()
      await mkdir(join(clone, "events", id), { recursive: true })
      await writeFile(join(clone, "events", id, "2026-01-01.jsonl"), `${recordAt(1, "host")}\n`)
      await git(clone, "add", ".")
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "update")
      await git(clone, "push", "-q", "origin", `HEAD:refs/heads/${branch}`)

      for (const round of [1, 2]) {
        await cli(desk, ["telemetry"], options)
        const again = await sync(desk, options)
        expect([round, again.code, again.stderr]).toEqual([round, 0, ""])
        expect(again.stdout).toContain(`branch: ${branch}`)
      }
      const onBranch = await runsOf(remote, branch, id)
      expect(onBranch.some(({ command }) => command === "host")).toBe(true)
      // What the repository committed is on the branch (the last run, of the sync itself, is not).
      for (const record of await runsOf(harness.folder(desk), "HEAD", id))
        expect(onBranch).toContainEqual(record)
      const lines = onBranch.map((record) => JSON.stringify(record))
      expect(new Set(lines).size).toBe(lines.length)
      expect(await branches()).toEqual([branch])
    })

    test(`${harness.name}: a data folder made again under the same id merges the branch it finds, every time`, async () => {
      const { desk, options, id, branch } = await synced(harness)
      let kept = await runsOf(harness.folder(desk), "HEAD", id)
      expect(kept.length).toBeGreaterThan(0)
      for (const install of [2, 3]) {
        // A reinstall: the harness's data folder goes and its history with it, the user's id file stays.
        await rm(harness.data(desk), { recursive: true, force: true })
        await cli(desk, ["telemetry"], options)
        const set = await cli(desk, ["telemetry", "remote", sshUrl(remote)], options)
        expect([install, set.code, set.stderr]).toEqual([install, 0, ""])
        const again = await sync(desk, options)
        expect([install, again.code, again.stderr]).toEqual([install, 0, ""])
        expect(again.stdout).toContain(`branch: ${branch}`)
        kept = [...kept, ...(await runsOf(harness.folder(desk), "HEAD", id))]
      }
      // Every install's records are on the branch, each once, and no other name was needed.
      const onBranch = await runsOf(remote, branch, id)
      for (const record of kept) expect(onBranch).toContainEqual(record)
      const lines = onBranch.map((record) => JSON.stringify(record))
      expect(new Set(lines).size).toBe(lines.length)
      expect(await branches()).toEqual([branch])
    })
  }
})

describe("a machine that had an id before Claude Code and Pi shared one", () => {
  /**
   * What an earlier version left on a machine with a protected `main`: Claude Code with an id of
   * its own on `machines/<id>`, and Pi with another, pushed under the name `machines/<id>` that
   * Claude Code's branch has now. Each harness had its own user-level folder then (a throwaway home
   * stands for that time), so no shared id existed.
   */
  const earlierVersions = async (desk: Machine) => {
    await protect()
    const claude = { env: { HOLYAGENT_HOME: join(root, "before-claude") } }
    // Pi did not look for Claude Code's id then, and now it cannot find it.
    const pi = {
      env: piOf(desk, {
        HOLYAGENT_HOME: join(root, "before-pi"),
        CLAUDE_PLUGIN_DATA: join(root, "nowhere"),
      }),
    }
    for (const options of [claude, pi]) {
      expect((await cli(desk, ["telemetry", "remote", sshUrl(remote)], options)).code).toBe(0)
      await cli(desk, ["telemetry"], options)
      const synced = await sync(desk, options)
      expect([synced.code, synced.stderr]).toEqual([0, ""])
    }
    const [claudeId, piId] = [await idOf(desk), await idIn(piFolder(desk))]
    expect(claudeId).not.toBe(piId)
    const old = await $`git -C ${piFolder(desk)} push -q origin HEAD:refs/heads/machines/${piId}`
      .env({
        ...process.env,
        GIT_SSH_COMMAND: await fakeSsh(),
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      })
      .quiet()
      .nothrow()
    expect(old.exitCode).toBe(0)
    return { claudeId, piId }
  }

  const idIn = async (folder: string) =>
    (JSON.parse(await readFile(join(folder, "machine.json"), "utf8")) as { id: string }).id

  const branches = async () =>
    (await git(remote, "branch", "--list", "machines/*"))
      .split("\n")
      .map((name) => name.trim())
      .filter(Boolean)

  test("keeps its id as the shared one when Pi runs first, and its branch and history are as they were", async () => {
    const desk = await machine("desk")
    const { claudeId, piId } = await earlierVersions(desk)
    const before = await git(remote, "rev-parse", `machines/${claudeId}`)

    // The upgrade: Pi runs first and makes the shared id.
    await cli(desk, ["telemetry"], { env: piOf(desk) })
    expect(JSON.parse(await readFile(sharedFile(desk), "utf8")).id).toBe(claudeId)
    const claudeSync = await sync(desk)
    expect([claudeSync.code, claudeSync.stderr]).toEqual([0, ""])
    expect(claudeSync.stdout).toContain(`branch: machines/${claudeId}`)
    expect(await idOf(desk)).toBe(claudeId)
    expect(await readdir(join(desk.folder, "events"))).toEqual([claudeId])

    // Claude Code's branch only grew, and nothing went to a branch named for another id.
    const ancestor =
      await $`git -C ${remote} merge-base --is-ancestor ${before} machines/${claudeId}`
        .quiet()
        .nothrow()
    expect(ancestor.exitCode).toBe(0)
    expect(await branches()).not.toContain(`machines/${claudeId}-claude`)

    // Pi moves under the shared id and has a branch of its own.
    const piSync = await sync(desk, { env: piOf(desk) })
    expect([piSync.code, piSync.stderr]).toEqual([0, ""])
    expect(await idIn(piFolder(desk))).toBe(claudeId)
    expect(await branches()).toEqual(
      [
        `machines/${claudeId}`,
        `machines/${claudeId}-pi`,
        `machines/${piId}`,
        `machines/${piId}-pi`,
      ].toSorted(),
    )
  })

  test("merges Pi's history of machines/<id> into Claude Code's when Pi's id became the shared one, and keeps pushing that branch", async () => {
    const desk = await machine("desk")
    const { piId } = await earlierVersions(desk)

    // Pi runs first and cannot find Claude Code's folder, so its own id is the shared one.
    const lost = { CLAUDE_PLUGIN_DATA: join(root, "nowhere") }
    await cli(desk, ["telemetry"], { env: piOf(desk, lost) })
    expect(JSON.parse(await readFile(sharedFile(desk), "utf8")).id).toBe(piId)

    // Claude Code takes it, and `machines/<id>` is Pi's: it is refused as behind, so the branch is
    // fetched and merged, and the push that follows goes through.
    const first = await sync(desk)
    expect([first.code, first.stderr]).toEqual([0, ""])
    expect(first.stdout).toContain(`branch: machines/${piId}\n`)
    const onBranch = await runsOf(remote, `machines/${piId}`, piId)
    expect(new Set(onBranch.map(({ harness }) => harness))).toEqual(new Set(["claude", "pi"]))
    expect(await branches()).not.toContain(`machines/${piId}-claude`)
    // Every later sync keeps working, on the same branch.
    await cli(desk, ["telemetry"])
    const second = await sync(desk)
    expect([second.code, second.stderr]).toEqual([0, ""])
    expect(second.stdout).toContain(`branch: machines/${piId}\n`)
    expect((await cli(desk, ["telemetry"])).stdout).toContain(`on machines/${piId}`)
  })
})

describe("the flat files of older versions that other machines pushed", () => {
  test("a machine that lost its id files on a version that had fetched them does not take them for its own", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events"), { recursive: true })
    await writeFile(join(clone, "events", "2026-01-02.jsonl"), `${recordAt(1)}\n`)
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "flat")
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)

    // That version kept no record of the pass, and the machine lost both copies of its id.
    await rm(join(desk.folder, ".git", "holyagent-adopted"))
    await rm(join(desk.folder, "machine.json"))
    await rm(sharedFile(desk))
    await cli(desk, ["telemetry"])
    const id = await idOf(desk)
    await syncs(desk)

    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-02.jsonl"))).toBe(false)
  })

  test("a repository that only ever pushed adopts its own flat files, though the push made its remote-tracking branch", async () => {
    const desk = await machine("desk")
    // A version that pushed and never fetched: flat files, a commit and a push, and no machine id.
    await mkdir(join(desk.folder, "events"), { recursive: true })
    await writeFile(join(desk.folder, "events", "2026-01-02.jsonl"), `${recordAt(1)}\n`)
    await git(desk.folder, "init", "-q", "-b", "main")
    await git(desk.folder, "add", ".")
    await git(
      desk.folder,
      "-c",
      "user.name=x",
      "-c",
      "user.email=x@x",
      "commit",
      "-q",
      "-m",
      "flat",
    )
    await git(desk.folder, "remote", "add", "origin", sshUrl(remote))
    const pushed = await $`git -C ${desk.folder} push -q origin HEAD:refs/heads/main`
      .env({
        ...process.env,
        GIT_SSH_COMMAND: await fakeSsh(),
        GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_CONFIG_NOSYSTEM: "1",
      })
      .quiet()
      .nothrow()
    expect(pushed.exitCode).toBe(0)
    expect(await git(desk.folder, "rev-parse", "--verify", "refs/remotes/origin/main")).not.toBe("")
    expect(existsSync(join(desk.folder, ".git", "FETCH_HEAD"))).toBe(false)

    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    const id = await idOf(desk)
    expect(existsSync(join(desk.folder, "events", id, "2026-01-02.jsonl"))).toBe(true)
    expect(existsSync(join(desk.folder, "events", "2026-01-02.jsonl"))).toBe(false)
    expect(await runsOf(remote, "main", id)).toContainEqual(JSON.parse(recordAt(1)))
  })
})

describe("what the sync adds to the index", () => {
  test("a conflicted run file named like a pattern is added by its own name alone, and the files beside it keep their records", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const id = await idOf(desk)
    // `*.jsonl` is a pattern for every run file of the folder, unless it is taken literally.
    const names = { pattern: "*.jsonl", day: "2026-01-05.jsonl" }
    const mine = join(desk.folder, "events", id)
    await writeFile(join(mine, names.pattern), `${recordAt(1)}\n${recordAt(3)}\n`)
    await writeFile(join(mine, names.day), `${recordAt(11)}\n${recordAt(13)}\n`)
    await syncs(desk)
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await mkdir(join(clone, "events", id), { recursive: true })
    await writeFile(join(clone, "events", id, names.pattern), `${recordAt(2)}\n`)
    await writeFile(join(clone, "events", id, names.day), `${recordAt(12)}\n`)
    await git(clone, "add", ".")
    await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "both")
    await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    expect(await readFile(join(mine, names.pattern), "utf8")).toBe(
      [1, 2, 3].map((second) => recordAt(second)).join("\n") + "\n",
    )
    expect(await readFile(join(mine, names.day), "utf8")).toBe(
      [11, 12, 13].map((second) => recordAt(second)).join("\n") + "\n",
    )
  })
})

describe("the total of bytes a remote may hold", () => {
  test("a remote whose events folder passes it is not merged, though no file is over the per-file limit", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = "0123456789ab"
    const count = Math.floor(MAX_TOTAL_BYTES / MAX_FILE_BYTES) + 1
    // One blob of the largest size a file may have, listed under more files than the total allows.
    // Git stores it once, so the remote is small while its tree holds more bytes than the limit.
    const lines = ["blob", "mark :1", `data ${MAX_FILE_BYTES}`].join("\n")
    const commit = [
      "",
      "commit refs/heads/main",
      "committer x <x@x> 1700000000 +0000",
      "data 1",
      "x",
      ...Array.from(
        { length: count },
        (_, index) =>
          `M 100644 :1 events/${id}/2026-01-${String(index + 1).padStart(2, "0")}.jsonl`,
      ),
      "",
    ].join("\n")
    const stream = Buffer.concat([
      Buffer.from(`${lines}\n`),
      Buffer.alloc(MAX_FILE_BYTES),
      Buffer.from(commit),
    ])
    const clone = join(root, "clone")
    await $`git init -q -b main ${clone}`.quiet()
    await $`git -C ${clone} fast-import --quiet < ${new Response(stream)}`
      .env({ ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" })
      .quiet()
    await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
    const synced = await sync(desk)
    expect(synced.code).toBe(4)
    expect(synced.stderr).toContain("was not merged")
    expect(synced.stderr).toContain(`over the limit of ${MAX_TOTAL_BYTES}`)
    expect(await readdir(join(desk.folder, "events"))).not.toContain(id)
  })
})

describe("what the sync decides by platform, checked on any platform", () => {
  test("git is told to read its hooks from the null device of the platform", () => {
    expect(nullDevice("win32")).toBe("NUL")
    expect(nullDevice("linux")).toBe("/dev/null")
    expect(nullDevice("darwin")).toBe("/dev/null")
  })

  test("git and gh start in the system folder on Windows, never in a folder of the project, and in the root elsewhere", () => {
    expect(neutralFolder("win32", { SystemRoot: "D:\\Windows" })).toBe("D:\\Windows")
    expect(neutralFolder("win32", {})).toBe("C:\\Windows")
    expect(neutralFolder("linux", { SystemRoot: "D:\\Windows" })).toBe("/")
    expect(neutralFolder("darwin", {})).toBe("/")
  })

  test("a harness's branch is its machine's alone: Claude Code keeps the machine's own name, the others add theirs", () => {
    expect(branchOf("0123456789ab", "claude")).toBe("machines/0123456789ab")
    expect(branchOf("0123456789ab", "pi")).toBe("machines/0123456789ab-pi")
    expect(branchOf("0123456789ab", "codex")).toBe("machines/0123456789ab-codex")
  })
})
