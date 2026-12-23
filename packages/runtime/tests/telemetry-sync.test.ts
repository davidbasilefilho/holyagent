import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { chmod, lstat, mkdir, readdir, readFile, symlink, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"

import { branchOf, neutralFolder, nullDevice } from "../src/telemetry/repository.ts"
import {
  type Machine,
  cli,
  configure,
  connect,
  filesAt,
  git,
  idOf,
  machine,
  protect,
  record,
  remote,
  root,
  runFiles,
  runsOf,
  sharedFile,
  sshUrl,
  sync,
  syncs,
  useRemote,
} from "./telemetry-sync-fixture.ts"

await useRemote()

describe("machine identity", () => {
  test("a machine gets one stable random id, and its records carry it and no host or user name", async () => {
    const laptop = await machine("laptop")
    await record(laptop)
    const id = await idOf(laptop)
    expect(id).toMatch(/^[0-9a-f]{12}$/)
    await record(laptop)
    await record(laptop)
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
    await record(laptop)
    await record(desk)
    expect(await idOf(laptop)).not.toBe(await idOf(desk))
  })

  test("`telemetry` shows this machine's id and name, and the name follows telemetry.machineName", async () => {
    const laptop = await machine("laptop")
    await record(laptop)
    const id = await idOf(laptop)
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(new RegExp(`machine: "?${id}"?\n`))
    await configure(laptop, { telemetry: { machineName: "work laptop" } })
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(
      new RegExp(`machine: "?work laptop \\(${id}\\)"?\\n`),
    )
  })

  test("a name that is not a plain label is ignored, and the machine keeps its id", async () => {
    const laptop = await machine("laptop")
    await record(laptop)
    const id = await idOf(laptop)
    await configure(laptop, { telemetry: { machineName: "bad\u001b[2Jname" } })
    expect((await cli(laptop, ["telemetry"])).stdout).toMatch(new RegExp(`machine: "?${id}"?\n`))
  })

  // The id is kept twice: in the telemetry folder and in the shared file every harness of the
  // machine agrees on. One damaged copy is put right from the other, so the machine keeps its id;
  // only when no copy can be read is a new id made.
  test("a machine file that cannot be read anywhere is replaced by a new id, and runs go on being recorded", async () => {
    const laptop = await machine("laptop")
    await record(laptop)
    await writeFile(join(laptop.folder, "machine.json"), "{not json")
    await writeFile(sharedFile(laptop), "{not json")
    await record(laptop)
    expect(await idOf(laptop)).toMatch(/^[0-9a-f]{12}$/)
    expect((await runFiles(laptop.folder)).length).toBe(2)
  })

  test("a damaged copy of the id is put right from the other, and the machine keeps its id", async () => {
    const laptop = await machine("laptop")
    await record(laptop)
    const id = await idOf(laptop)
    await writeFile(join(laptop.folder, "machine.json"), "{not json")
    await record(laptop)
    expect(await idOf(laptop)).toBe(id)
    await writeFile(sharedFile(laptop), "{not json")
    await record(laptop)
    expect(await idOf(laptop)).toBe(id)
    expect(await runFiles(laptop.folder)).toEqual([expect.stringMatching(new RegExp(`^${id}/`))])
  })
})

describe("syncing machines through one remote", () => {
  // Two machines record on the same UTC day and sync through one remote. Their files are in
  // different folders, so no merge has anything to conflict on.
  test("two machines that record on the same day sync without a conflict, and each has the other's records after it", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await connect(laptop, 3)
    await connect(desk, 2)
    for (const on of [laptop, desk, laptop, desk])
      expect((await syncs(on)).stdout).toContain("pushed: true")
    const ids = [await idOf(laptop), await idOf(desk)]
    const expected = ids.map((id) => `events/${id}/meta.json`).toSorted()
    for (const folder of [remote, laptop.folder, desk.folder]) {
      const tree = await filesAt(folder, folder === remote ? "main" : "HEAD")
      for (const id of ids) {
        expect(
          tree.filter((name) => name.startsWith(`events/${id}/`) && name.endsWith(".jsonl")).length,
        ).toBeGreaterThanOrEqual(1)
      }
      expect(tree.filter((name) => name.endsWith("meta.json")).toSorted()).toEqual(expected)
      expect(await git(folder, "status", "--porcelain", "--", "events")).not.toContain("UU")
    }
    for (const on of [laptop, desk]) {
      const folders = (await runFiles(on.folder)).map((name) => name.split("/")[0])
      expect(new Set(folders)).toEqual(new Set(ids))
    }
    // Each machine's records arrived whole and as its own.
    expect((await runsOf(remote, "main", ids[0] ?? "")).length).toBeGreaterThanOrEqual(3)
    expect((await runsOf(remote, "main", ids[1] ?? "")).length).toBeGreaterThanOrEqual(2)
    for (const { machine: id } of await runsOf(remote, "main", ids[1] ?? ""))
      expect(id).toBe(ids[1])
    expect(await git(remote, "branch", "--list", "machines/*")).toBe("")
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
    await record(laptop)
    await record(desk)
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
    await record(laptop)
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
    await record(desk)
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
    const synced = await sync(desk, {
      process: true,
      env: { PATH: `.:${process.env.PATH ?? ""}` },
    })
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
    await record(desk)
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
    await record(desk)
    await git(desk.folder, "init", "-q")
    for (const url of [
      `ssh://git@[2001:db8::1]${odd}`,
      `ssh://münchen.example${odd}`,
      `ssh://localhost${odd}`,
    ]) {
      await git(desk.folder, "remote", "remove", "origin")
      await git(desk.folder, "remote", "add", "origin", url)
      await record(desk)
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
    await record(desk)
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
    await record(desk)
    await github(desk)
    await sync(desk, { gh: "signed-in" })
    await writeFile(
      join(root, "gh-open.json"),
      JSON.stringify([{ html_url: "https://github.com/acme/telemetry/pull/7", number: 7 }]),
    )
    await record(desk, { gh: "signed-in" })
    const again = await sync(desk, { gh: "signed-in" })
    expect(again.code).toBe(0)
    expect(again.stdout).toContain("https://github.com/acme/telemetry/pull/7")
    expect((await ghLog()).filter((call) => call.includes("-X POST"))).toHaveLength(1)
  })

  test("a GitHub token goes to gh alone: git and the programs it starts never see it", async () => {
    await protect()
    const desk = await machine("desk")
    await record(desk)
    await github(desk)
    const synced = await sync(desk, {
      process: true,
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
    await record(desk)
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
    await record(desk)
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
  // machine the scheduled job does it (see schedule.test.ts). What the sync it starts does, and
  // what else starts none, is in telemetry.test.ts: here only the settings decide. A run claims the
  // file `synced` before it starts a sync, and has made it, or not, by the time it ends.
  const stop = (on: Machine) =>
    cli(
      on,
      ["hook", "stop-reminder"],
      { env: { HOLYAGENT_HOST: "claude", CLAUDE_CODE_REMOTE: "true" } },
      JSON.stringify({ hook_event_name: "Stop", stop_hook_active: false }),
    )
  const started = (on: Machine) => existsSync(join(on.folder, "synced"))

  test("off by default: the end of a turn starts no sync, and a manual sync still works", async () => {
    const desk = await machine("desk")
    await connect(desk)
    expect((await cli(desk, ["telemetry"])).stdout).toContain("autosync: false")
    expect((await stop(desk)).code).toBe(0)
    expect(started(desk)).toBe(false)
    expect((await syncs(desk)).stdout).toContain("pushed: true")
    expect(await git(remote, "log", "--format=%s", "main")).toStartWith("telemetry: runs up to")
  })

  test("an integration's own value wins: claude.telemetry.autosync false stops it, true starts it", async () => {
    const off = await machine("off")
    await connect(off)
    await configure(off, {
      telemetry: { autosync: true },
      claude: { telemetry: { autosync: false } },
    })
    expect((await stop(off)).code).toBe(0)
    expect(started(off)).toBe(false)
    const on = await machine("on")
    await connect(on)
    await configure(on, {
      telemetry: { autosync: false },
      claude: { telemetry: { autosync: true } },
    })
    expect((await stop(on)).code).toBe(0)
    expect(started(on)).toBe(true)
  })

  test("`telemetry remote` says how to turn the background sync on while it is off, and not once it is on", async () => {
    const desk = await machine("desk")
    const first = await cli(desk, ["telemetry", "remote", sshUrl(remote)])
    expect(first.stdout).toContain("holyagent settings set telemetry.autosync true")
    await configure(desk, { telemetry: { autosync: true } })
    const second = await cli(desk, ["telemetry", "remote", sshUrl(remote)])
    expect(second.stdout).not.toContain("telemetry.autosync true")
    expect((await cli(desk, ["telemetry"])).stdout).toContain("autosync: true")
  })
})

describe("the report across machines", () => {
  type Json = {
    runs: number
    machines: ReadonlyArray<{ machine: string; name: string; count: number }>
    commands: ReadonlyArray<{ command: string; count: number }>
  }
  const json = async (on: Machine, ...extra: ReadonlyArray<string>) =>
    JSON.parse((await cli(on, ["telemetry", "report", "--json", ...extra])).stdout) as Json

  test("covers every machine with its name, --machine limits it to one by id or by name, and a machine nobody has is a usage error", async () => {
    const [laptop, desk] = [await machine("laptop"), await machine("desk")]
    await configure(laptop, { telemetry: { machineName: "laptop" } })
    await configure(desk, { telemetry: { machineName: "Desk PC" } })
    await connect(laptop, 3)
    await connect(desk, 2)
    for (const on of [laptop, desk, laptop]) await syncs(on)
    const [laptopId, deskId] = [await idOf(laptop), await idOf(desk)]

    const all = await json(laptop)
    expect(all.machines.map(({ machine: id }) => id).toSorted()).toEqual(
      [laptopId, deskId].toSorted(),
    )
    expect(all.machines.find(({ machine: id }) => id === laptopId)?.name).toBe("laptop")
    // The desk's name came with its records through the remote.
    expect(all.machines.find(({ machine: id }) => id === deskId)?.name).toBe("Desk PC")
    expect(all.machines.reduce((total, { count }) => total + count, 0)).toBe(all.runs)
    const text = (await cli(laptop, ["telemetry", "report"])).stdout
    expect(text).toContain("Machines (busiest first):")
    expect(text).toContain(`Desk PC (${deskId})`)

    const byName = await json(laptop, "--machine", "desk pc")
    expect(byName.machines.map(({ machine: id }) => id)).toEqual([deskId])
    expect(await json(laptop, "--machine", deskId)).toEqual(byName)
    expect(byName.runs).toBe(all.machines.find(({ machine: id }) => id === deskId)?.count ?? -1)
    const own = await json(laptop, "--machine", laptopId)
    expect(own.machines.map(({ machine: id }) => id)).toEqual([laptopId])
    // The laptop records each report it runs, so its count only grows; the desk's does not.
    expect(own.runs).toBeGreaterThanOrEqual(
      all.machines.find(({ machine: id }) => id === laptopId)?.count ?? Number.POSITIVE_INFINITY,
    )
    const limited = (await cli(laptop, ["telemetry", "report", "--machine", "Desk PC"])).stdout
    expect(limited).toContain(`Desk PC (${deskId})`)
    expect(limited).not.toContain(laptopId)

    const nobody = await cli(laptop, ["telemetry", "report", "--machine", "nobody"])
    expect(nobody.code).toBe(2)
    expect(nobody.stderr).toContain("No machine has the id or name nobody")
    expect(nobody.stderr).toContain("Desk PC")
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
