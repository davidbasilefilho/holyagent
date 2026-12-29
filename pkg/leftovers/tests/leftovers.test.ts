import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test"
import {
  chmod,
  cp,
  exists,
  mkdir,
  mkdtemp,
  readdir,
  readlink,
  realpath,
  rename,
  rm,
  symlink,
  utimes,
} from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { basename, join } from "node:path"

import { $ } from "bun"

// The daily run on repositories and scratch folders made here, each below one temporary folder, HOME
// included. `trial` runs the package with a clock that is some days ahead, as nobody can set when a
// folder last changed. Every thing that stays is one that would go but for what its test changes.
const root = join(import.meta.dir, "..")
const DAY = 86_400_000
const SESSION = "0190a0b0-1111-4222-8333-444455556666"
const TREE = "tree"
const CLONE = "clone"

let built: string
let trial: string
beforeAll(async () => {
  built = await realpath(await mkdtemp(join(tmpdir(), "holyagent-leftovers-trial-")))
  // A workspace of its own, as a library with a program would need the rights of the program.
  for (const name of new Bun.Glob("*.blood").scanSync(root))
    await cp(join(root, name), join(built, "work/leftovers", name))
  await cp(join(root, "tests/trial"), join(built, "work/trial"), { recursive: true })
  await Bun.write(
    join(built, "work/workspace.blood"),
    'Workspace { members: ["leftovers", "trial"] }\n',
  )
  const blood = (await $`bunx --no-install mise which blood`.cwd(root).text()).trim()
  // What the compiler keeps is large, so every run uses the same folder for it.
  const cache = process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache")
  const store = join(cache, "holyagent-blood", `${basename(join(root, "../.."))}-leftovers-trial`)
  trial = join(built, "trial")
  await $`${blood} build leftovers_trial.main -o ${trial}`
    .cwd(join(built, "work"))
    .env({ ...process.env, BLOOD_CPU: "generic", BLOOD_DB: store })
    .quiet()
}, 300_000)
afterAll(() => rm(built, { recursive: true, force: true }))

let base: string
let pad: string
let transcript: string
beforeEach(async () => {
  base = await realpath(await mkdtemp(join(tmpdir(), "holyagent-leftovers-")))
  pad = join(base, "scratch/-project", SESSION, "scratchpad")
  transcript = join(base, "claude/projects/-project", `${SESSION}.jsonl`)
  await mkdir(pad, { recursive: true })
  await mkdir(join(base, "home"))
  await Bun.write(transcript, "{}\n")
  // GitHub knows the merged pull requests in `merged.json`, and is out of reach without it.
  await script("gh", `exec cat "${base}/merged.json"`)
  await $`git init -q --bare ${at("remote.git")}`.env(env()).quiet()
  await $`git clone -q ${at("remote.git")} ${at("project")}`.env(env()).quiet()
  await Bun.write(at("project/.gitignore"), "node_modules/\ndist/\nout/\n.env\n")
  await Bun.write(at("project/code.ts"), "1\n")
  await commit("project", "first")
  await git("project", "push", "-q", "origin", "main")
})
afterEach(async () => {
  // The program of `enter` says who it is.
  const other = Number(
    await Bun.file(at("worker"))
      .text()
      .catch(() => "0"),
  )
  if (other > 1) process.kill(other, "SIGKILL")
  await rm(base, { recursive: true, force: true, maxRetries: 5 })
})

const at = (...names: ReadonlyArray<string>) => join(base, ...names)
const env = () => ({
  PATH: `${join(base, "bin")}:${process.env.PATH ?? ""}`,
  HOME: join(base, "home"),
  TMPDIR: base,
  HOLYAGENT_TELEMETRY: "off",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_CONFIG_COUNT: "4",
  GIT_CONFIG_KEY_0: "user.name",
  GIT_CONFIG_VALUE_0: "x",
  GIT_CONFIG_KEY_1: "user.email",
  GIT_CONFIG_VALUE_1: "x@example.com",
  GIT_CONFIG_KEY_2: "init.defaultBranch",
  GIT_CONFIG_VALUE_2: "main",
  GIT_CONFIG_KEY_3: "advice.detachedHead",
  GIT_CONFIG_VALUE_3: "false",
})
const script = async (name: string, text: string) => {
  await Bun.write(at("bin", name), `#!/bin/sh\n${text}\n`)
  await chmod(at("bin", name), 0o755)
}
const git = async (folder: string, ...args: ReadonlyArray<string>) =>
  (await $`git ${args}`.cwd(join(base, folder)).env(env()).quiet()).stdout.toString().trim()
const commit = async (folder: string, message: string) => {
  await git(folder, "add", "-A")
  await git(folder, "commit", "-q", "--allow-empty", "-m", message)
  return git(folder, "rev-parse", "HEAD")
}
const GIT = Bun.which("git") ?? "git"
/** Has the shell run `then` right before or after the run calls git with `words`. */
const whenGit = (words: string, when: "before" | "after", then: string) =>
  script(
    "git",
    `case " $* " in *" ${words} "*)
${when === "before" ? `${then}\nexec ${GIT} "$@"` : `${GIT} "$@"; code=$?\n${then}\nexit $code`};;
esac
exec ${GIT} "$@"`,
  )

const records = () => at("home/.holyagent/leftovers")
const clean = (days = 4) =>
  $`${trial} clean ${days} ${records()} ${at("scratch")} ${at("claude/projects")}`
    .env(env())
    .cwd("/")
    .quiet()
const removed = async () => {
  const text = await Bun.file(join(records(), "log.jsonl"))
    .text()
    .catch(() => "")
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { what: string; path: string; bytes: number; at: string })
}

/** Makes a work tree as an agent does, which the hook writes down. */
const tree = async (...args: ReadonlyArray<string>) => {
  await git(
    "project",
    "worktree",
    "add",
    "-q",
    ...(args.length > 0 ? args : ["-b", "work"]),
    at(TREE),
  )
  await $`${trial} note ${records()} ${at(TREE)} ${Date.now() - 60_000}`.env(env()).quiet()
}
const clone = async () => {
  await $`git clone -q ${at("remote.git")} ${join(pad, CLONE)}`.env(env()).quiet()
}
/** What is below a folder: files with their text, links with where they lead. */
const contents = async (folder: string) => {
  const found: Record<string, string> = {}
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    const path = join(entry.parentPath, entry.name)
    const name = path.slice(folder.length + 1)
    // The run may write git's own notes, of which the commits are asked for.
    if (name === ".git" || name.includes(".git/")) continue
    if (entry.isSymbolicLink()) found[name] = `-> ${await readlink(path)}`
    else if (entry.isFile()) found[name] = await Bun.file(path).text()
  }
  return found
}
const staysAfter = async (folder: string, days?: number) => {
  const before = await contents(folder)
  const head = await $`git rev-parse HEAD`.cwd(folder).env(env()).quiet().nothrow()
  await clean(days)
  expect(await contents(folder)).toEqual(before)
  const now = await $`git rev-parse HEAD`.cwd(folder).env(env()).quiet().nothrow()
  expect(now.stdout.toString()).toBe(head.stdout.toString())
  expect(await removed()).toEqual([])
}
/** Shell words that start a program in `folder`, which ends with the test. */
const enter = (folder: string, name = "worker") =>
  `( cd "${folder}" && exec "${process.execPath}" -e 'require("fs").writeFileSync("${at("worker")}", String(process.pid)); setInterval(() => {}, 1000)' "${name}" ) >/dev/null 2>&1 </dev/null &
while [ ! -s "${at("worker")}" ]; do sleep 0.02; done`
const worker = (folder: string, name?: string) => $`sh -c ${enter(folder, name)}`.quiet()

const later = (path: string, days: number) =>
  utimes(path, new Date(Date.now() + days * DAY), new Date(Date.now() + days * DAY))

type Change = (repository: string) => Promise<unknown>

/** What a clone and a work tree have in common: each is changed in one way, and stays. */
const OWN: Record<string, Change> = {
  "a changed file": (it) => Bun.write(join(base, it, "code.ts"), "2\n"),
  "a staged file": async (it) => {
    await Bun.write(join(base, it, "code.ts"), "2\n")
    await git(it, "add", "-A")
  },
  "an untracked file": (it) => Bun.write(join(base, it, "notes.md"), "mine\n"),
  "an ignored file written by hand": (it) => Bun.write(join(base, it, ".env"), "KEY=1\n"),
  "an ignored folder that can hold results": (it) =>
    Bun.write(join(base, it, "out/run.csv"), "1\n"),
  "a change git was told not to look at": async (it) => {
    await git(it, "update-index", "--assume-unchanged", "code.ts")
    await Bun.write(join(base, it, "code.ts"), "2\n")
  },
  "a repository inside a folder of a build": async (it) => {
    await $`git init -q ${join(base, it, "node_modules/mine")}`.env(env()).quiet()
  },
  "a stash": async (it) => {
    await Bun.write(join(base, it, "code.ts"), "2\n")
    await git(it, "stash")
  },
  "a stash with a name": async (it) => {
    await Bun.write(join(base, it, "code.ts"), "2\n")
    await git(it, "stash", "store", "-m", "mine", await git(it, "stash", "create"))
    await git(it, "checkout", "-q", "code.ts")
  },
  "a merge under way": async (it) =>
    Bun.write(join(await git(it, "rev-parse", "--absolute-git-dir"), "MERGE_HEAD"), "x"),
  "a commit on no remote": (it) => commit(it, "mine"),
  "a detached commit on no remote": async (it) => {
    await git(it, "checkout", "-q", "--detach")
    await commit(it, "mine")
  },
  "a commit left behind detached": async (it) => {
    const branch = await git(it, "symbolic-ref", "--short", "HEAD")
    await git(it, "checkout", "-q", "--detach")
    await commit(it, "mine")
    await git(it, "checkout", "-q", branch)
  },
  "a commit that a reset took off its branch": async (it) => {
    await commit(it, "mine")
    await git(it, "reset", "-q", "--hard", "HEAD~1")
  },
  "a commit that a rebase replaced": async (it) => {
    await Bun.write(join(base, it, "own.ts"), "1\n")
    await commit(it, "mine")
    await Bun.write(at("project/other.ts"), "1\n")
    if (it !== TREE) await commit("project", "other")
    else {
      await git("project", "add", "-A")
      await git("project", "commit", "-q", "-m", "other")
    }
    await git("project", "push", "-q", "origin", "main")
    await git(it, "fetch", "-q")
    await git(it, "rebase", "-q", "origin/main")
    // What the branch is now, the remote has.
    await git(it, "push", "-q", "origin", "HEAD:refs/heads/work")
  },
  "a commit that the remote had once": async (it) => {
    await commit(it, "mine")
    await git(it, "push", "-q", "origin", "HEAD:refs/heads/work")
    await git("project", "push", "-q", "--force", "origin", "main:refs/heads/work")
  },
  "a commit whose branch the remote deleted": async (it) => {
    await commit(it, "mine")
    await git(it, "push", "-q", "origin", "HEAD:refs/heads/work")
    await git("project", "push", "-q", "origin", ":refs/heads/work")
  },
  "a remote that does not answer": () => rename(at("remote.git"), at("away.git")),
  "a remote that can go like it": async (it) => {
    await rename(at("remote.git"), join(pad, "remote.git"))
    await git(it, "remote", "set-url", "origin", join(pad, "remote.git"))
  },
  "no log of what it had": async (it) =>
    rm(join(await git(it, "rev-parse", "--absolute-git-dir"), "logs/HEAD")),
}

describe("a work tree stays with", () => {
  for (const [name, change] of Object.entries(OWN))
    test(name, async () => {
      await tree()
      await change(TREE)
      await staysAfter(at(TREE))
    })

  test("no agent that made it", async () => {
    await git("project", "worktree", "add", "-q", "-b", "work", at(TREE))
    await staysAfter(at(TREE))
  })

  test("an age above that of the command that names it", async () => {
    await git("project", "worktree", "add", "-q", "-b", "work", at(TREE))
    await $`${trial} note ${records()} ${at(TREE)} ${Date.now() + 60_000}`.env(env()).quiet()
    await staysAfter(at(TREE))
  })

  test("a new one at the path of the agent's", async () => {
    await tree()
    await git("project", "worktree", "remove", at(TREE))
    await Bun.sleep(20)
    await git("project", "worktree", "add", "-q", at(TREE), "work")
    await staysAfter(at(TREE))
    await staysAfter(at(TREE))
  })

  test("a lock", async () => {
    await tree()
    await git("project", "worktree", "lock", at(TREE))
    await staysAfter(at(TREE))
  })

  test("a change of the last days", async () => {
    await tree()
    await staysAfter(at(TREE), 2.9)
  })

  test("a build of the last days", async () => {
    await tree()
    await Bun.write(at(TREE, "node_modules/a/index.js"), "1")
    await later(at(TREE, "node_modules/a/index.js"), 2)
    await staysAfter(at(TREE))
  })

  test("a pull request merged at another commit", async () => {
    await tree()
    await Bun.write(at("merged.json"), JSON.stringify([{ headRefOid: await commit(TREE, "mine") }]))
    await commit(TREE, "more")
    await staysAfter(at(TREE))
  })

  test("a detached commit beside a merged pull request", async () => {
    await tree()
    const head = await commit(TREE, "mine")
    await git(TREE, "checkout", "-q", "--detach")
    await commit(TREE, "aside")
    await git(TREE, "checkout", "-q", "work")
    await Bun.write(at("merged.json"), JSON.stringify([{ headRefOid: head }]))
    await staysAfter(at(TREE))
  })

  test("a program that works in it", async () => {
    await tree()
    await worker(at(TREE))
    await staysAfter(at(TREE))
  })

  test("a program that names it", async () => {
    await tree()
    await worker("/", at(TREE, "code.ts"))
    await staysAfter(at(TREE))
  })

  test("a program that enters between the check and the removal", async () => {
    await tree()
    await whenGit("worktree move", "before", enter(at(TREE)))
    await staysAfter(at(TREE))
    expect(await git(TREE, "status", "--porcelain")).toBe("")
  })

  test("a file that comes between the check and the removal", async () => {
    await tree()
    await whenGit("worktree move", "before", `echo mine > "${at(TREE)}/.env"`)
    await clean()
    expect(await Bun.file(at(TREE, ".env")).text()).toBe("mine\n")
    expect(await removed()).toEqual([])
  })

  test("a file that comes last of all", async () => {
    await tree()
    await whenGit(
      "worktree remove",
      "before",
      `echo mine > "${at(TREE)}.holyagent-leaving/notes.md"`,
    )
    await clean()
    expect(await Bun.file(at(TREE, "notes.md")).text()).toBe("mine\n")
    expect(await removed()).toEqual([])
  })

  test("a commit between the check and the removal", async () => {
    await tree()
    await whenGit(
      "worktree move",
      "before",
      `${GIT} -C "${at(TREE)}" commit -q --allow-empty -m mine`,
    )
    await clean()
    expect(await git(TREE, "log", "-1", "--format=%s")).toBe("mine")
    expect(await removed()).toEqual([])
  })
})

describe("a clone stays with", () => {
  const inPad = () => pad.slice(base.length + 1)
  for (const [name, change] of Object.entries(OWN))
    test(name, async () => {
      await clone()
      await change(join(inPad(), CLONE))
      await staysAfter(join(pad, CLONE))
    })

  test("a commit on another branch", async () => {
    await clone()
    const it = join(inPad(), CLONE)
    await git(it, "branch", "mine", await git(it, "commit-tree", "HEAD^{tree}", "-m", "mine"))
    await staysAfter(join(pad, CLONE))
  })

  test("a tag that has a message", async () => {
    await clone()
    await git(join(inPad(), CLONE), "tag", "-a", "v1", "-m", "mine")
    await staysAfter(join(pad, CLONE))
  })

  test("another work tree", async () => {
    await clone()
    await git(join(inPad(), CLONE), "worktree", "add", "-q", "-b", "work", at("other"))
    await staysAfter(join(pad, CLONE))
    expect(await git("other", "status", "--porcelain")).toBe("")
  })

  test("a file that comes between the check and the removal", async () => {
    await clone()
    await whenGit("rev-list", "after", `echo mine > "${join(pad, CLONE)}/notes.md"`)
    await clean()
    expect(await Bun.file(join(pad, CLONE, "notes.md")).text()).toBe("mine\n")
    expect(await removed()).toEqual([])
  })
})

describe("a scratch folder keeps", () => {
  const dependency = () => join(pad, "app/node_modules/a/index.js")
  beforeEach(async () => {
    await Bun.write(dependency(), "1")
  })

  test("everything without a transcript", async () => {
    await rm(transcript)
    await staysAfter(pad)
  })

  test("everything of a session with a new transcript", async () => {
    await later(transcript, 2)
    await staysAfter(pad)
  })

  test("everything of one that changed in the last days", async () => {
    await Bun.write(join(pad, "notes.md"), "mine")
    await later(join(pad, "notes.md"), 2)
    await staysAfter(pad)
  })

  test("everything of a session whose id a program has", async () => {
    await worker("/", SESSION)
    await staysAfter(pad)
  })

  test("everything a program works in", async () => {
    await worker(join(pad, "app"))
    await staysAfter(pad)
  })

  test("everything of a session left open for days", async () => {
    await Bun.write(at("claude/sessions/1.json"), JSON.stringify({ pid: 1, sessionId: SESSION }))
    await staysAfter(pad)
  })

  test("everything a program enters between the check and the removal", async () => {
    await clone()
    await whenGit("rev-list", "after", enter(join(pad, "app")))
    await staysAfter(pad)
  })

  test("everything of a session that goes on between the check and the removal", async () => {
    await clone()
    await whenGit(
      "rev-list",
      "after",
      `mkdir -p "${at("claude/sessions")}"; echo '{"sessionId":"${SESSION}"}' > "${at("claude/sessions/1.json")}"`,
    )
    await staysAfter(pad)
  })

  test("a large file, which can be a result", async () => {
    await Bun.write(join(pad, "result.bin"), new Uint8Array(3_000_000))
    await clean()
    expect(Bun.file(join(pad, "result.bin")).size).toBe(3_000_000)
    expect(await exists(dependency())).toBe(false)
  })

  test("scripts beside the environment made in their folder", async () => {
    for (const name of ["pyvenv.cfg", "CACHEDIR.TAG", "lib/a.py", "try.py"])
      await Bun.write(join(pad, "trial", name), "1")
    await clean()
    expect(await contents(join(pad, "trial"))).toEqual({
      "pyvenv.cfg": "1",
      "CACHEDIR.TAG": "1",
      "lib/a.py": "1",
      "try.py": "1",
    })
  })

  test("what a repository that is no clone to remove has", async () => {
    await clone()
    await Bun.write(join(pad, CLONE, "notes.md"), "mine")
    await Bun.write(join(pad, CLONE, "node_modules/a.js"), "1")
    await $`git init -q --bare ${join(pad, "bare.git")}`.env(env()).quiet()
    await Bun.write(join(pad, "bare.git/node_modules/a.js"), "1")
    await clean()
    expect(await exists(join(pad, CLONE, "node_modules/a.js"))).toBe(true)
    expect(await exists(join(pad, "bare.git/node_modules/a.js"))).toBe(true)
    expect((await removed()).map(({ path }) => path)).toEqual([join(pad, "app/node_modules")])
  })

  test("what links lead to", async () => {
    await Bun.write(at("outside/node_modules/a.js"), "1")
    await Bun.write(at("outside/__pycache__/a.pyc"), "1")
    await symlink(at("outside"), join(pad, "link"))
    await symlink(at("outside/node_modules"), join(pad, "node_modules"))
    await symlink(at("outside"), join(pad, "app/node_modules/link"))
    await clean()
    expect(await contents(at("outside"))).toEqual({
      "node_modules/a.js": "1",
      "__pycache__/a.pyc": "1",
    })
    expect((await removed()).map(({ path }) => path)).toEqual([join(pad, "app/node_modules")])
  })

  test("everything when it is a link itself", async () => {
    await rename(pad, at("outside"))
    await symlink(at("outside"), pad)
    await staysAfter(at("outside"))
  })
})

describe("what goes", () => {
  const goes = async (path: string, what: string) => {
    await clean()
    expect(await exists(path)).toBe(false)
    expect(await removed()).toEqual([
      { what, path, bytes: expect.any(Number), at: expect.any(String) },
    ])
  }

  test("a work tree that a remote has, and not its branch", async () => {
    await tree()
    await commit(TREE, "mine")
    await git(TREE, "push", "-q", "origin", "work")
    const head = await git(TREE, "rev-parse", "HEAD")
    await Bun.write(at(TREE, "node_modules/a/index.js"), "1")
    await Bun.write(at(TREE, "dist/a.js"), "1")
    await goes(at(TREE), "work tree")
    expect(await git("project", "rev-parse", "work")).toBe(head)
    expect(await git("project", "worktree", "list")).not.toContain(TREE)
    expect(await readdir(join(records(), "work-trees"))).toEqual([])
  })

  test("a work tree whose pull request GitHub merged", async () => {
    await tree()
    await Bun.write(at("merged.json"), JSON.stringify([{ headRefOid: await commit(TREE, "mine") }]))
    await goes(at(TREE), "work tree")
  })

  test("a merged work tree whose branch still knows an amended commit", async () => {
    await tree()
    const first = await commit(TREE, "mine")
    await git(TREE, "commit", "-q", "--amend", "--allow-empty", "-m", "better")
    const head = await git(TREE, "rev-parse", "HEAD")
    await Bun.write(at("merged.json"), JSON.stringify([{ headRefOid: head }]))
    await goes(at(TREE), "work tree")
    expect(await git("project", "log", "-g", "--format=%H", "work")).toContain(first)
  })

  test("a work tree beside a stash of another branch", async () => {
    await tree()
    await Bun.write(at("project/code.ts"), "2\n")
    await git("project", "stash")
    await goes(at(TREE), "work tree")
    expect(await git("project", "stash", "list")).toContain("main")
  })

  test("a detached work tree at a commit that a remote has", async () => {
    await tree("--detach")
    await goes(at(TREE), "work tree")
  })

  test("a work tree of a merged branch that the remote deleted", async () => {
    await tree()
    await commit(TREE, "mine")
    // Somebody merges it elsewhere, and this repository hears nothing of it.
    await git(TREE, "push", "-q", "origin", "work")
    await $`git clone -q ${at("remote.git")} ${at("elsewhere")}`.env(env()).quiet()
    await git("elsewhere", "merge", "-q", "--no-ff", "-m", "merge", "origin/work")
    await git("elsewhere", "push", "-q", "origin", "main", ":work")
    await goes(at(TREE), "work tree")
  })

  test("a clone with nothing of its own", async () => {
    await clone()
    // The remote has more by now than the clone knows.
    await commit("project", "more")
    await git("project", "push", "-q", "origin", "main")
    await goes(join(pad, CLONE), "clone")
  })

  const REBUILT: Record<string, string> = {
    node_modules: "a/index.js",
    __pycache__: "a.pyc",
    ".venv": "pyvenv.cfg",
    target: "CACHEDIR.TAG",
  }
  for (const [folder, file] of Object.entries(REBUILT))
    test(`${folder}, and not what is beside it`, async () => {
      await Bun.write(join(pad, "app", folder, file), "1")
      await Bun.write(join(pad, "app/try.py"), "mine")
      await goes(join(pad, "app", folder), "dependencies")
      expect(await contents(pad)).toEqual({ "app/try.py": "mine" })
    })
})

describe("a run that was stopped", () => {
  const LEAVING = ".holyagent-leaving"

  test("after it moved a work tree leaves it to the next, which gives it its name again", async () => {
    await tree()
    await whenGit("worktree move", "after", "kill -9 $PPID")
    expect((await clean().nothrow()).exitCode).not.toBe(0)
    expect(await exists(at(TREE))).toBe(false)
    expect(await exists(at(TREE + LEAVING))).toBe(true)
    await rm(at("bin/git"))
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("")
    expect(await git("project", "worktree", "list")).toContain(`${at(TREE)} `)
    expect(await removed()).toEqual([])
    // The one after that removes it.
    await clean()
    expect((await removed()).map(({ path }) => path)).toEqual([at(TREE)])
  })

  test("while git moved a work tree leaves it to the next too", async () => {
    await tree()
    await rename(at(TREE), at(TREE + LEAVING))
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("")
    expect(await git("project", "worktree", "list")).toContain(`${at(TREE)} `)
  })

  test("leaves what it moved in a scratch folder to the next, which looks at it again", async () => {
    await clone()
    await Bun.write(join(pad, CLONE, "notes.md"), "mine")
    await rename(join(pad, CLONE), join(pad, CLONE + LEAVING))
    await clean()
    expect(await Bun.file(join(pad, CLONE, "notes.md")).text()).toBe("mine")
  })

  test("never puts something back over what is new", async () => {
    await Bun.write(join(pad, `app${LEAVING}/a.md`), "old")
    await Bun.write(join(pad, "app/a.md"), "new")
    await clean()
    expect(await contents(pad)).toEqual({ [`app${LEAVING}/a.md`]: "old", "app/a.md": "new" })
  })

  test("while it removed something leaves the rest for the next to remove", async () => {
    await clone()
    await rm(join(pad, CLONE, "code.ts"))
    await rename(join(pad, CLONE), join(pad, `${CLONE}.holyagent-removing`))
    await Bun.write(join(pad, "notes.md"), "mine")
    await clean()
    expect(await contents(pad)).toEqual({ "notes.md": "mine" })
  })
})

test("two runs at once are one", async () => {
  await tree()
  await whenGit(
    "worktree move",
    "before",
    `: > "${at("inside")}"; while [ ! -e "${at("go")}" ]; do sleep 0.05; done`,
  )
  const first = clean().then((done) => done.exitCode)
  while (!(await exists(at("inside")))) await Bun.sleep(20)
  // It ends while the first one still waits, and touched nothing.
  await clean()
  expect(await exists(at(TREE))).toBe(true)
  await Bun.write(at("go"), "")
  expect(await first).toBe(0)
  expect(await exists(at(TREE))).toBe(false)
  expect(await removed()).toHaveLength(1)
})

test("a run comes once a day", async () => {
  await clean()
  await tree()
  await later(join(records(), "last-run"), 3.1)
  await clean()
  expect(await exists(at(TREE))).toBe(true)
  await later(join(records(), "last-run"), 2.9)
  await clean()
  expect(await exists(at(TREE))).toBe(false)
})
