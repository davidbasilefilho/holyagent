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
    const [day = ""] = (await readdir(join(piFolder(desk), "events", id))).filter((name) =>
      name.endsWith(".jsonl"),
    )
    return { id, file: join(piFolder(desk), "events", id, day) }
  }

  /** The same, then Pi has pushed and Claude Code has pushed a line Pi's repository lacks. */
  const mainMovedOn = async (desk: Machine) => {
    const found = await claudePushedFirst(desk)
    await syncs(desk, { env: piOf(desk) })
    await record(desk)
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
      const killed = await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })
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
      expect((await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })).code).not.toBe(
        0,
      )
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
      expect((await sync(desk, { ...dying, env: { ...piOf(desk), ...dying.env } })).code).not.toBe(
        0,
      )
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
