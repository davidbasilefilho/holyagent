import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  utimes,
  writeFile,
} from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"

import {
  type Machine,
  appended,
  cli,
  connect,
  filesAt,
  git,
  gitThatDies,
  gitThatFails,
  gitThatRecords,
  gitThatRuns,
  idOf,
  machine,
  appears,
  piFolder,
  piOf,
  record,
  recordAt,
  recordsIn,
  remote,
  root,
  runFiles,
  runsOf,
  sshUrl,
  sync,
  syncs,
  withCommand,
  useRemote,
} from "./telemetry-sync-fixture.ts"

await useRemote()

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
    const held = sync(desk, { process: true })
    await appears(join(root, "fetch-held"))
    // ... Pi records and pushes into the same day file of the shared id ...
    await record(desk, { env: piOf(desk) })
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
    expect(await git(desk.folder, "status", "--porcelain")).not.toBe("")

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
    expect(await git(desk.folder, "status", "--porcelain")).not.toContain("UU")
    expect((await cli(desk, ["telemetry"])).stdout).toMatch(/lastSync: "?ok at/)
  })
})

test("git's own maintenance never stays behind in the background, where its repack breaks the next write", async () => {
  const desk = await machine("desk")
  await connect(desk)
  const trace = join(root, "trace.json")
  const traced = await gitThatRuns("trace", `export GIT_TRACE2_EVENT="${trace}"`)
  await syncs(desk, traced)
  const started = (await readFile(trace, "utf8"))
    .split("\n")
    .filter((line) => line.includes('"event":"start"'))
    .map((line): { sid: string; argv: string[] } => JSON.parse(line))
  // The remote runs on this machine too, and how it maintains itself is its own business.
  const served = started.filter(({ argv }) => argv.join(" ").includes("receive-pack"))
  const own = started.filter(({ sid }) => !served.some((server) => sid.startsWith(server.sid)))
  expect(own.length).toBeGreaterThan(0)
  // Git names the choice on the command line since 2.47; an older one reads it from the options.
  expect(own.filter(({ argv }) => argv.includes("--detach"))).toEqual([])
})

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
    await record(desk, { env: piOf(desk) })
    const [day = ""] = (await readdir(join(piFolder(desk), id))).filter((name) =>
      name.endsWith(".jsonl"),
    )
    return { id, file: join(piFolder(desk), id, day) }
  }

  /** The same, then Pi has pushed and Claude Code has pushed a line Pi's repository lacks. */
  const mainMovedOn = async (desk: Machine) => {
    const found = await claudePushedFirst(desk)
    await syncs(desk, { env: piOf(desk) })
    await record(desk)
    await syncs(desk)
    return found
  }

  const probe = (name: string) => recordAt(30, name)

  test("a run appended while a conflicted day file is settled is kept in it and reaches the remote", async () => {
    const desk = await machine("desk")
    const { id, file } = await claudePushedFirst(desk)
    const recording = await gitThatRecords({
      before: "cat-file",
      when: join(piFolder(desk), ".git", "MERGE_HEAD"),
      file,
      line: probe("settle"),
    })
    const synced = await sync(desk, { env: { ...piOf(desk), ...recording.env } })
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    // The append landed after git wrote its conflict markers and before the file was replaced.
    expect(appended("cat-file")).toBe(true)
    const onRemote = await runsOf(remote, "main", id)
    expect(onRemote.filter(({ command }) => command === "settle")).toHaveLength(1)
    expect(await readFile(file, "utf8")).toContain("settle")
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
    expect(await withCommand(remote, "main", id, "retry")).toHaveLength(1)
  })

  describe("and the sync is killed while the merge is stopped", () => {
    const MARKER_LINE = /^(<{7}|={7}|>{7})/m
    const mergeHead = (folder: string) => join(folder, ".git", "MERGE_HEAD")

    /** The text of every run file that main holds on the remote. */
    const runTextsOnMain = async () =>
      Promise.all(
        (await filesAt(remote, "main"))
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => git(remote, "show", `main:${name}`)),
      )

    test("the next sync settles the conflicted run file, and every run of both sides reaches the remote without a marker line", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("cat-file", mergeHead(piFolder(desk)))
      const killed = await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })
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
      for (const text of await runTextsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      const onRemote = (await runsOf(remote, "main", id)).map((record) => JSON.stringify(record))
      expect(new Set(onRemote)).toEqual(new Set(expected))
      expect(onRemote).toHaveLength(new Set(onRemote).size)
      expect(new Set((await runsOf(remote, "main", id)).map(({ harness }) => harness))).toEqual(
        new Set(["claude", "pi"]),
      )
      expect(onRemote.some((line) => line.includes("after-kill"))).toBe(true)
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
      // An older version committed whatever was in `events`; this one leaves such a file alone.
      const odd = join("events", id, "NUL.jsonl")
      await mkdir(join(desk.folder, "events", id), { recursive: true })
      await writeFile(join(desk.folder, odd), `${recordAt(1)}\n`)
      await git(desk.folder, "add", odd)
      await git(desk.folder, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-qm", "old")
      await syncs(desk)
      const clone = join(root, "clone")
      await $`git init -q -b main ${clone}`.quiet()
      await mkdir(join(clone, id), { recursive: true })
      await mkdir(join(clone, "events", id), { recursive: true })
      await writeFile(join(clone, name), `${recordAt(2, "theirs")}\n`)
      await writeFile(join(clone, odd), `${recordAt(3)}\n`)
      await writeFile(join(clone, id, "1999-01-01.jsonl"), `${recordAt(4, "clean")}\n`)
      await git(clone, "add", ".")
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "clash")
      await git(clone, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
      return {
        id,
        file: join(desk.folder, name),
        clean: join(desk.folder, id, "1999-01-01.jsonl"),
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

    /** The remote also holds a run file of another machine, in a folder this machine lacks. */
    const joined = async () => {
      const [clone, other] = [join(root, "clone"), "000000000001"]
      await mkdir(join(clone, other), { recursive: true })
      await writeFile(join(clone, other, "2025-01-01.jsonl"), `${recordAt(0, "other")}\n`)
      await git(clone, "add", ".")
      await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "other")
      await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
      return other
    }

    test("an abort keeps the run that landed in a conflicted file after the merge stopped", async () => {
      const desk = await machine("desk")
      const { file } = await clashing(desk)
      // The sync's first `git diff` looks for an open merge (there is none); the second lists the
      // unmerged paths of the merge that just stopped, before the abort rescues the file's runs.
      const recording = await gitThatRecords({
        before: "diff",
        skip: 1,
        file,
        line: recordAt(30, "abort"),
      })
      const refused = await sync(desk, recording)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      expect(appended("diff")).toBe(true)
      const text = await readFile(file, "utf8")
      expect(text).toContain("abort")
      expect(text).not.toMatch(MARKER_LINE)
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

    test("a merge a kill cut short before git recorded it is concluded too, and no marker line reaches the remote", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("cat-file", mergeHead(piFolder(desk)))
      expect((await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })).code).not.toBe(
        0,
      )
      // Git writes the unmerged files a moment before it records the merge: take the record away,
      // as a kill in between leaves it.
      for (const name of ["MERGE_HEAD", "MERGE_MSG", "MERGE_MODE"])
        await rm(join(piFolder(desk), ".git", name), { force: true })
      expect(await git(piFolder(desk), "diff", "--name-only", "--diff-filter=U")).not.toBe("")
      expect(await readFile(file, "utf8")).toMatch(MARKER_LINE)
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      const synced = await sync(desk, { env: piOf(desk) })
      expect([synced.code, synced.stderr]).toEqual([0, ""])
      for (const text of await runTextsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      expect(await readFile(file, "utf8")).not.toMatch(MARKER_LINE)
      const onRemote = await runsOf(remote, "main", id)
      expect(new Set(onRemote.map(({ harness }) => harness))).toEqual(new Set(["claude", "pi"]))
      expect(onRemote.filter(({ command }) => command === "after-kill")).toHaveLength(1)
    })

    test("a merge settled before the kill is committed by the next sync even when the remote cannot be reached, with the runs recorded since", async () => {
      const desk = await machine("desk")
      const { id, file } = await claudePushedFirst(desk)
      const dying = await gitThatDies("commit", mergeHead(piFolder(desk)))
      expect((await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })).code).not.toBe(
        0,
      )
      await appendFile(file, `${recordAt(40, "after-kill")}\n`)
      await rename(remote, `${remote}.away`)
      const offline = await sync(desk, { env: piOf(desk) })
      expect(offline.code).toBe(4)
      // The recovery committed the merge before the fetch failed: its history holds the remote's.
      expect(await git(piFolder(desk), "rev-list", "--merges", "--count", "HEAD")).toBe("1")
      const day = file.slice(file.lastIndexOf("/") + 1)
      expect(await git(piFolder(desk), "show", `HEAD:${id}/${day}`)).toContain("after-kill")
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

    test("the lock files a killed git leaves, of the index, the refs, HEAD, ORIG_HEAD, packed-refs and the config, are left while young and removed once old", async () => {
      const desk = await machine("desk")
      await connect(desk)
      await syncs(desk)
      const names = [
        "index.lock",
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

    test("git's markers left in a run file with no merge open, beside the old index and an old index.lock, are not committed, and every record of the file reaches the remote", async () => {
      const desk = await machine("desk")
      await connect(desk)
      await syncs(desk)
      const id = await idOf(desk)
      const [name = ""] = await runFiles(desk.folder)
      const file = join(desk.folder, name)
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
      for (const text of await runTextsOnMain()) expect(text).not.toMatch(MARKER_LINE)
      for (const command of ["ours-side", "theirs-side"])
        expect(await withCommand(remote, "main", id, command)).toHaveLength(1)
      expect((await runsOf(remote, "main", id)).length).toBeGreaterThanOrEqual(before + 2)
    })

    test("a run that landed in a file the merge brought in, in a folder this machine lacks, is restored after the reset removed the folder", async () => {
      const desk = await machine("desk")
      await clashing(desk)
      const other = await joined()
      const file = join(desk.folder, other, "2025-01-01.jsonl")
      const recording = await gitThatRecords({
        before: "--abort",
        file,
        line: recordAt(30, "kept"),
      })
      const refused = await sync(desk, recording)
      expect(refused.code).toBe(4)
      expect(refused.stderr).toContain("conflicted and was aborted")
      expect(appended("--abort")).toBe(true)
      expect(await readFile(file, "utf8")).toContain("kept")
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
