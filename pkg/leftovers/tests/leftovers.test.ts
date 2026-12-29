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
const MAKER = "0190a0b0-5555-4222-8333-444455556666"
const TREE = "tree"
const ASIDE = ".holyagent-removing"
const TAG = "Signature: 8a477f597d28d172789f06886806bc55\n"
const works = async (command: string) =>
  (await $`sh -c ${command}`.quiet().nothrow()).exitCode === 0
const canUnshare = process.platform === "linux" && (await works("unshare -rm true"))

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
  await mkdir(at("claude/sessions"))
  await Bun.write(join(records(), "last-run"), "")
  // GitHub knows the merged pull requests in `merged.json`, and is out of reach without it.
  await beforeRemoval(":")
  await $`git init -q --bare ${at("remote.git")}`.env(env()).quiet()
  await $`git clone -q ${at("remote.git")} ${at("project")}`.env(env()).quiet()
  await Bun.write(
    at("project/.gitignore"),
    "node_modules/\ndist/\nbuild/\ntarget/\ncoverage/\nout/\n.venv/\n*.pyc\n.env\n",
  )
  await Bun.write(at("project/code.ts"), "1\n")
  await commit("project", "first")
  await git("project", "push", "-q", "origin", "main")
})
afterEach(async () => {
  // A program that a test started says who it is.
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
/** The shell runs `then` whenever the run calls git. */
const onGit = (then: string) => script("git", `${then}\nexec ${GIT} "$@"`)
/** The shell runs `then` as the run asks GitHub, which is after its checks and before the removal. */
const beforeRemoval = (then: string) =>
  script(
    "gh",
    `case "$*" in *--base*) if [ -e "${base}/into.json" ]; then exec cat "${base}/into.json"; else echo "[]"; exit; fi;; esac
${then}
exec cat "${base}/merged.json"`,
  )

const records = () => at("home/.holyagent/leftovers")
const clean = (days = 4, through: ReadonlyArray<string> = []) =>
  $`${through} ${trial} clean ${days} ${records()} ${at("scratch")} ${at("claude/projects")}`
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

const note = (since: number) =>
  $`${trial} note ${records()} ${at(TREE)} ${MAKER} ${at("claude/projects")} ${since}`
    .env(env())
    .quiet()
const merge = async () =>
  Bun.write(
    at("merged.json"),
    JSON.stringify([{ headRefOid: await git(TREE, "rev-parse", "HEAD") }]),
  )
/** Makes a work tree as an agent does, which the hook writes down, with a commit that GitHub merged. */
const tree = async () => {
  await git("project", "worktree", "add", "-q", "-b", "work", at(TREE))
  await note(Date.now() - 60_000)
  await commit(TREE, "mine")
  await merge()
}
/** The folder with the records of this machine. */
const place = async () => {
  const names = await readdir(records(), { withFileTypes: true })
  return join(records(), names.find((it) => it.isDirectory())?.name ?? "none")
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

type Change = () => Promise<unknown>
const write = (name: string, text: string) => Bun.write(at(TREE, name), text)

/** Each changes a work tree that would go in one way, and it stays. */
const STAYS: Record<string, Change> = {
  "a changed file": () => write("code.ts", "2\n"),
  "a staged file": async () => {
    await write("code.ts", "2\n")
    await git(TREE, "add", "-A")
  },
  "an untracked file": () => write("notes.md", "mine\n"),
  "an ignored file written by hand": () => write(".env", "KEY=1\n"),
  "a change git was told not to look at": async () => {
    await git(TREE, "update-index", "--assume-unchanged", "code.ts")
    await write("code.ts", "2\n")
  },
  "a change that a filter hides": async () => {
    await git(TREE, "config", "filter.strip.clean", "echo 1")
    await Bun.write(at("project/.git/info/attributes"), "*.ts filter=strip\n")
    await write("code.ts", "results of hours\n")
    await write("node_modules/a.js", "1")
  },
  "a repository inside a folder a tool makes again": () =>
    $`git init -q ${at(TREE, "node_modules/mine")}`.env(env()).quiet(),
  "a stash": async () => {
    await write("code.ts", "2\n")
    await git(TREE, "stash")
  },
  "a stash with a name": async () => {
    await write("code.ts", "2\n")
    await git(TREE, "stash", "store", "-m", "mine", await git(TREE, "stash", "create"))
    await git(TREE, "checkout", "-q", "code.ts")
  },
  "a merge under way": async () =>
    Bun.write(join(await git(TREE, "rev-parse", "--absolute-git-dir"), "MERGE_HEAD"), "x"),
  "a commit after the merged one": () => commit(TREE, "more"),
  "a detached commit": async () => {
    await git(TREE, "checkout", "-q", "--detach")
    await commit(TREE, "aside")
  },
  "a commit left behind detached": async () => {
    await git(TREE, "checkout", "-q", "--detach")
    await commit(TREE, "aside")
    await git(TREE, "checkout", "-q", "work")
  },
  "a commit under a name that only it has": async () => {
    const own = await git(TREE, "commit-tree", "HEAD^{tree}", "-m", "aside")
    await git(TREE, "update-ref", "refs/worktree/mine", own)
  },
  "no log of what it had": async () =>
    rm(join(await git(TREE, "rev-parse", "--absolute-git-dir"), "logs/HEAD")),
  "a pushed branch that nobody merged": async () => {
    await git(TREE, "push", "-q", "origin", "work")
    await Bun.write(at("merged.json"), "[]")
  },
  "no answer from GitHub": () => rm(at("merged.json")),
  "a branch that others are merged into": () => Bun.write(at("into.json"), '[{"headRefOid":"x"}]'),
  "a branch that was merged before": async () => {
    const merged = await Bun.file(at("merged.json")).json()
    await Bun.write(at("merged.json"), JSON.stringify([...merged, { headRefOid: "x" }]))
  },
  "no answer about what is merged into its branch": () => Bun.write(at("into.json"), "busy"),
  "a session that made it and is open": () => Bun.write(at("claude/sessions/1.json"), MAKER),
  "no word on which sessions are open": () => rm(at("claude/sessions"), { recursive: true }),
  "scripts in an environment of another name": async () => {
    // As `uv venv` leaves one.
    await write("tools/pyvenv.cfg", "1")
    await write("tools/CACHEDIR.TAG", TAG)
    await write("tools/.gitignore", "*")
    await write("tools/run.py", "mine")
  },
  "a lock": () => git("project", "worktree", "lock", at(TREE)),
  "a build of the last days": async () => {
    await write("node_modules/a.js", "1")
    await later(at(TREE, "node_modules/a.js"), 2)
  },
  "a program that works in it": () => worker(at(TREE)),
  "a program that names it": () => worker("/", at(TREE, "code.ts")),
  "a program that enters between the check and the removal": () => beforeRemoval(enter(at(TREE))),
  // Its processes are in no list here.
  "a note that another machine or container made": async () =>
    rename(await place(), join(records(), "0123456789abcdef")),
}

describe("a work tree stays with", () => {
  for (const [name, change] of Object.entries(STAYS))
    test(name, async () => {
      await tree()
      await change()
      await staysAfter(at(TREE))
    })

  test("no agent that made it, or an age above that of the command that names it", async () => {
    await git("project", "worktree", "add", "-q", "-b", "work", at(TREE))
    await merge()
    await staysAfter(at(TREE))
    await note(Date.now() + 60_000)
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

  test("a change of the last days", async () => {
    await tree()
    await staysAfter(at(TREE), 2.9)
  })

  test("a file that comes between the check and the removal", async () => {
    await tree()
    await beforeRemoval(`echo mine > "${at(TREE)}/.env"`)
    await clean()
    expect(await Bun.file(at(TREE, ".env")).text()).toBe("mine\n")
    expect(await git(TREE, "status", "--porcelain")).toBe("")
    expect(await removed()).toEqual([])
  })

  test("a commit between the check and the removal", async () => {
    await tree()
    await beforeRemoval(`${GIT} -C "${at(TREE)}" commit -q --allow-empty -m more`)
    await clean()
    expect(await git(TREE, "log", "-1", "--format=%s")).toBe("more")
    expect(await removed()).toEqual([])
  })

  test.if(canUnshare)("a program that this list of processes does not have", async () => {
    await tree()
    await worker(at(TREE))
    await clean(4, ["unshare", "-rpf", "--mount-proc"])
    expect(await removed()).toEqual([])
    expect(await exists(at(TREE, "code.ts"))).toBe(true)
  })

  test.if(canUnshare)("a folder that is mounted in it", async () => {
    await tree()
    await mkdir(at(TREE, "node_modules/data"), { recursive: true })
    await Bun.write(at("outside/a.md"), "mine")
    // In a script, as its words would count as a program that names the work tree.
    const to = at(TREE, "node_modules/data")
    await script("mounted", `mount --bind "${at("outside")}" "${to}" && exec "$@"`)
    await clean(4, ["unshare", "-rm", at("bin/mounted")])
    expect(await removed()).toEqual([])
    expect(await Bun.file(at("outside/a.md")).text()).toBe("mine")
    expect(await exists(at(TREE, "code.ts"))).toBe(true)
  })

  test("another file system in it", async () => {
    await tree()
    await mkdir(at(TREE, "node_modules"))
    // Only Btrfs lets everybody make one.
    if (!(await works(`btrfs subvolume create "${at(TREE)}/node_modules/data"`))) return
    await write("node_modules/data/a.md", "mine")
    await staysAfter(at(TREE))
  })

  for (const folder of ["dist", "build", "target", "coverage", "out"])
    test(`an ignored ${folder}, but not the node_modules beside it`, async () => {
      await tree()
      await write(`${folder}/notes.md`, "mine")
      await write("node_modules/a.js", "1")
      await clean()
      expect(await contents(at(TREE))).toEqual({
        ".gitignore": expect.any(String),
        "code.ts": "1\n",
        [`${folder}/notes.md`]: "mine",
      })
      expect(await removed()).toMatchObject([
        { what: "dependencies", path: at(TREE, "node_modules") },
      ])
    })

  test("a node_modules that is in a commit", async () => {
    await tree()
    await write("node_modules/a.js", "1")
    await git(TREE, "add", "-f", "node_modules")
    await commit(TREE, "vendored")
    await merge()
    await write("notes.md", "mine")
    await staysAfter(at(TREE))
  })
})

describe("a scratch folder keeps", () => {
  const dependency = () => join(pad, "app/node_modules/a/index.js")
  beforeEach(() => Bun.write(dependency(), "1"))
  /** What is there besides stays, and the dependencies go. */
  const keeps = async () => {
    const before = await contents(pad)
    delete before["app/node_modules/a/index.js"]
    await clean()
    expect(await contents(pad)).toEqual(before)
    expect((await removed()).map(({ path }) => path)).toEqual([join(pad, "app/node_modules")])
  }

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

  test("everything when nothing says which sessions are open", async () => {
    await rm(at("claude/sessions"), { recursive: true })
    await staysAfter(pad)
  })

  test("everything of a session that goes on between the check and the removal", async () => {
    // Who reads this file waits for what is written next. The words of a program would count as
    // somebody in the session, so they are in a script.
    const file = at("claude/sessions/1.json")
    await $`mkfifo ${file}`.quiet()
    await script(
      "goes-on",
      `echo $$ > "${at("worker")}"
echo none > "${file}"
while [ ! -e "${join(pad, `app/node_modules${ASIDE}`)}" ]; do sleep 0.01; done
echo ${SESSION} > "${file}"
rm "${at("worker")}"`,
    )
    const goesOn = $`${at("bin/goes-on")}`.quiet().then((done) => done.exitCode)
    await staysAfter(pad)
    expect(await goesOn).toBe(0)
  })

  test("a large file, which can be a result", async () => {
    await Bun.write(join(pad, "result.bin"), "1".repeat(3_000_000))
    await keeps()
  })

  test("scripts in whose folder an environment was made", async () => {
    for (const name of ["pyvenv.cfg", "lib/analysis.py", "bin/run.sh"])
      await Bun.write(join(pad, "trial", name), "1")
    await Bun.write(join(pad, "trial/CACHEDIR.TAG"), TAG)
    await Bun.write(join(pad, "trial/lib/node_modules/a.js"), "1")
    await keeps()
  })

  test("a target that Cargo made, which can have results", async () => {
    await Bun.write(join(pad, "trial/target/CACHEDIR.TAG"), TAG)
    await Bun.write(join(pad, "trial/target/criterion/base.json"), "1")
    await keeps()
  })

  test("a folder that has a repository, or is a work tree", async () => {
    await Bun.write(join(pad, "trial/node_modules/.git"), "gitdir: /elsewhere")
    await Bun.write(join(pad, "cache/node_modules/clone/.git/HEAD"), "x")
    await keeps()
  })

  test("a folder that somebody named as if it was being removed", async () => {
    await Bun.write(join(pad, `trial${ASIDE}/notes.md`), "mine")
    await Bun.write(join(pad, `trial${ASIDE}/node_modules/a.js`), "1")
    await keeps()
  })

  test("repositories, in which git never runs", async () => {
    await $`git clone -q ${at("remote.git")} ${join(pad, "clone")}`.env(env()).quiet()
    await Bun.write(join(pad, "clone/node_modules/a.js"), "1")
    await $`git init -q --bare ${join(pad, "bare.git")}`.env(env()).quiet()
    await Bun.write(join(pad, "bare.git/node_modules/a.js"), "1")
    await onGit(`echo ran >> "${at("git-ran")}"`)
    await keeps()
    expect(await exists(at("git-ran"))).toBe(false)
  })

  test("a work tree, which is not even written down", async () => {
    const path = join(pad, "tree")
    await git("project", "worktree", "add", "-q", "-b", "work", path)
    await $`${trial} note ${records()} ${path} ${MAKER} ${at("claude/projects")} 0`
      .env(env())
      .quiet()
    // The same for one elsewhere, of a repository that is in a scratch folder.
    await $`git clone -q ${at("remote.git")} ${join(pad, "clone")}`.env(env()).quiet()
    await $`git worktree add -q -b work ${at(TREE)}`.cwd(join(pad, "clone")).env(env()).quiet()
    await note(0)
    expect(await readdir(records())).toEqual(["last-run"])
  })

  test("a work tree in the folder of T3 Code, which removes its own", async () => {
    await git("project", "worktree", "add", "-q", "-b", "work", at(".t3/worktrees/project/work"))
    await $`${trial} note ${records()} ${at(".t3/worktrees/project/work")} ${MAKER} ${at("claude/projects")} 0`
      .env(env())
      .quiet()
    expect(await readdir(records()).catch(() => [])).not.toContain("made")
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

  test("a merged work tree with what tools make again, and not its branch", async () => {
    await tree()
    const head = await git(TREE, "rev-parse", "HEAD")
    await write("node_modules/a/index.js", "1")
    await write(".venv/pyvenv.cfg", "1")
    await write("lib/__pycache__/a.pyc", "1")
    await goes(at(TREE), "work tree")
    expect(await git("project", "rev-parse", "work")).toBe(head)
    expect(await git("project", "worktree", "list")).not.toContain(TREE)
    expect(await readdir(at("project/.git/worktrees"))).toEqual([])
  })

  test("one with the filter of Git LFS", async () => {
    await tree()
    await git(TREE, "config", "filter.lfs.clean", "git-lfs clean -- %f")
    await goes(at(TREE), "work tree")
  })

  test("one whose branch still knows an amended commit", async () => {
    await tree()
    const first = await git(TREE, "rev-parse", "HEAD")
    await git(TREE, "commit", "-q", "--amend", "--allow-empty", "-m", "better")
    await merge()
    await goes(at(TREE), "work tree")
    expect(await git("project", "log", "-g", "--format=%H", "work")).toContain(first)
  })

  test("one beside a stash of another branch", async () => {
    await tree()
    await Bun.write(at("project/code.ts"), "2\n")
    await git("project", "stash")
    await goes(at(TREE), "work tree")
    expect(await git("project", "stash", "list")).toContain("main")
  })

  const REBUILT: Record<string, [file: string, text: string]> = {
    node_modules: ["a/index.js", "1"],
    __pycache__: ["a.pyc", "1"],
    ".venv": ["pyvenv.cfg", "1"],
    venv: ["pyvenv.cfg", "1"],
  }
  for (const [folder, [file, text]] of Object.entries(REBUILT))
    test(`${folder} in a scratch folder, and not what is beside it`, async () => {
      await Bun.write(join(pad, "app", folder, file), text)
      await Bun.write(join(pad, "app/try.py"), "mine")
      await goes(join(pad, "app", folder), "dependencies")
      expect(await contents(pad)).toEqual({ "app/try.py": "mine" })
    })
})

describe("a run that was stopped", () => {
  test("before the last check leaves a work tree to the next, which gives it its name", async () => {
    await tree()
    await onGit(`if [ -e "${at(TREE + ASIDE)}" ]; then kill -9 $PPID; fi`)
    expect((await clean().nothrow()).exitCode).not.toBe(0)
    expect(await exists(at(TREE))).toBe(false)
    await rm(at("bin/git"))
    await Bun.write(at(TREE + ASIDE, "notes.md"), "mine")
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("?? notes.md")
    expect(await git("project", "worktree", "list")).toContain(`${at(TREE)} `)
    expect(await removed()).toEqual([])
  })

  test("is ended by the next session, also in another container and before a day is over", async () => {
    await tree()
    await onGit(`if [ -e "${at(TREE + ASIDE)}" ]; then kill -9 $PPID; fi`)
    await clean().nothrow()
    await rm(at("bin/git"))
    await rename(await place(), join(records(), "0123456789abcdef"))
    await later(join(records(), "last-run"), 3.9)
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("")
    expect(await git("project", "worktree", "list")).toContain(`${at(TREE)} `)
    expect(await removed()).toEqual([])
    expect(await exists(join(records(), "started"))).toBe(false)
  })

  test("in a container that has something else at the path is left to it", async () => {
    await tree()
    await onGit(`if [ -e "${at(TREE + ASIDE)}" ]; then kill -9 $PPID; fi`)
    await clean().nothrow()
    await rm(at("bin/git"))
    const own = await place()
    const other = join(records(), "0123456789abcdef")
    await rename(own, other)
    await rename(at(TREE + ASIDE), at("unseen"))
    await write("theirs.md", "1")
    await clean()
    expect(await readdir(join(other, "removing"))).toHaveLength(1)
    await rm(at(TREE), { recursive: true })
    await rename(at("unseen"), at(TREE + ASIDE))
    await rm(own, { recursive: true, force: true })
    await rename(other, own)
    await rm(at("merged.json"))
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("")
  })

  test("never puts something back over what is new, and does not forget it", async () => {
    await tree()
    await onGit(`if [ -e "${at(TREE + ASIDE)}" ]; then kill -9 $PPID; fi`)
    await clean().nothrow()
    await rm(at("bin/git"))
    await write("new.md", "new")
    await clean()
    expect(await contents(at(TREE))).toEqual({ "new.md": "new" })
    await rm(at(TREE), { recursive: true })
    await rm(at("merged.json"))
    await clean()
    expect(await git(TREE, "status", "--porcelain")).toBe("")
  })

  test("half way of a removal leaves the rest to the next, and nothing under the old name", async () => {
    await tree()
    await write("node_modules/fixed/a.js", "1")
    await chmod(at(TREE, "node_modules/fixed"), 0o555)
    await clean()
    expect(await exists(at(TREE))).toBe(false)
    expect(await exists(at(TREE + ASIDE, "node_modules/fixed/a.js"))).toBe(true)
    expect(await removed()).toEqual([])
    await clean()
    expect(await exists(at(TREE))).toBe(false)
    await chmod(at(TREE + ASIDE, "node_modules/fixed"), 0o755)
    await clean()
    expect(await exists(at(TREE + ASIDE))).toBe(false)
    expect(await git("project", "worktree", "list")).not.toContain(TREE)
    expect((await removed()).map(({ path }) => path)).toEqual([at(TREE)])
    expect(await readdir(join(await place(), "removing"))).toEqual([])
  })
})

test("two runs at once are one", async () => {
  await tree()
  await beforeRemoval(`: > "${at("inside")}"; while [ ! -e "${at("go")}" ]; do sleep 0.05; done`)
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
  await tree()
  await later(join(records(), "last-run"), 3.1)
  await clean()
  expect(await exists(at(TREE))).toBe(true)
  await later(join(records(), "last-run"), 2.9)
  await clean()
  expect(await exists(at(TREE))).toBe(false)
})

const JUMPS: Record<string, () => Promise<unknown>> = {
  "went back": () => later(join(records(), "last-run"), 10),
  "went far ahead": () => later(join(records(), "last-run"), -30),
  "was never seen": () => rm(join(records(), "last-run")),
}
for (const [name, jump] of Object.entries(JUMPS))
  test(`with a clock that ${name} a run removes nothing, and the next one does`, async () => {
    await tree()
    await jump()
    await clean()
    expect(await exists(at(TREE))).toBe(true)
    await clean()
    expect(await exists(at(TREE))).toBe(false)
  })
