import { describe, expect, spyOn, test } from "bun:test"
import * as nodeFs from "node:fs"
import { existsSync } from "node:fs"
import { chmod, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import { MAX_FILE_BYTES, MAX_TOTAL_BYTES } from "../src/telemetry/limits.ts"
import { sync as syncFolder } from "../src/telemetry/repository.ts"
import {
  type Machine,
  type Options,
  cli,
  codexFolder,
  codexOf,
  configure,
  connect,
  fakeSsh,
  filesAt,
  git,
  idOf,
  machine,
  piFolder,
  piOf,
  protect,
  record,
  recordAt,
  recordsIn,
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
      await record(desk)
      await record(desk)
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
    await record(desk)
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
      process: true,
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
    await record(desk)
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
    await record(desk)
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
    await record(desk)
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
    await record(desk)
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
    const synced = await sync(desk, {
      process: true,
      env: { PATH: `.::relative/bin:${process.env.PATH ?? ""}` },
    })
    expect(synced.code).toBe(0)
    const seen = (await readFile(join(root, "ssh-env"), "utf8"))
      .split("\n")
      .find((line) => line.startsWith("PATH="))
    const entries = (seen ?? "").slice("PATH=".length).split(":")
    expect(entries.length).toBeGreaterThan(0)
    for (const entry of entries) expect(entry.startsWith("/")).toBe(true)
  })
})

describe("one machine id across harnesses that share a remote", () => {
  test("Pi's earlier id, already pushed, is replaced by the shared one, and Claude Code's and Pi's records share one folder on the remote", async () => {
    const desk = await machine("desk")
    // Before the shared id, Pi had an id of its own: a user-level folder apart stands for that time.
    const earlier = { env: piOf(desk, { HOLYAGENT_HOME: join(root, "before") }) }
    expect((await cli(desk, ["telemetry", "remote", sshUrl(remote)], earlier)).code).toBe(0)
    await record(desk, earlier)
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
    await record(desk, { env: piOf(desk) })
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
    await record(desk)
    await record(desk, { env: piOf(desk) })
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
    await record(desk)
    expect(existsSync(join(desk.folder, "adopting"))).toBe(false)
    expect((await cli(desk, ["telemetry"], { process: true, env: piOf(desk) })).code).toBe(0)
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
    expect((await cli(desk, ["telemetry"], { process: true, env: piOf(desk) })).code).toBe(0)
    await added(piFolder(desk))
    expect(await git(piFolder(desk), "remote", "get-url", "origin")).toBe(url)
  })

  test("a sync adopts it before it commits, so that very run shares the records", async () => {
    const desk = await machine("desk")
    await record(desk)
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
    expect((await cli(desk, ["telemetry"], { process: true, env: piOf(desk) })).code).toBe(0)
    expect(existsSync(join(piFolder(desk), "adopting"))).toBe(false)
    expect(await git(piFolder(desk), "remote", "get-url", "origin")).toBe("")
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
    await record(desk, options)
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
        await record(desk, options)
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
        await record(desk, options)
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
      await record(desk, options)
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
    await record(desk, { env: piOf(desk) })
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
    await record(desk, { env: piOf(desk, lost) })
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
    await record(desk)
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
    await record(desk)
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
