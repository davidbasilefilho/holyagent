import { describe, expect, test } from "bun:test"
import { existsSync } from "node:fs"
import { appendFile, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises"
import { dirname, join } from "node:path"

import { $ } from "bun"
import { Effect } from "effect"

import {
  MAX_MACHINE_FILES,
  MAX_RUN_FILES,
  MAX_TREE_BYTES,
  MAX_TREE_FILES,
} from "../src/telemetry/limits.ts"
import { treeProblem } from "../src/telemetry/tree.ts"
import { decodeSummary } from "../src/telemetry/v2/aggregate.ts"
import { buildSession } from "../src/telemetry/v2/build.ts"
import { sessionFilePath } from "../src/telemetry/v2/layout.ts"
import { encodeSession, type Session } from "../src/telemetry/v2/session.ts"
import {
  type Machine,
  cli,
  connect,
  filesAt,
  git,
  idOf,
  machine,
  protect,
  record,
  recordAt,
  remote,
  root,
  runFiles,
  runsOf,
  squash,
  sync,
  syncs,
  useRemote,
} from "./telemetry-sync-fixture.ts"

await useRemote()

/** A made-up session of a machine with `prompts` prompts, a minute apart. */
const session = (hostSessionId: string, on: string, prompts = 1): Session => {
  const at = (minute: number, second = 0) =>
    new Date(Date.UTC(2026, 11, 3, 8, minute, second)).toISOString()
  return Effect.runSync(
    buildSession({
      harness: "claude",
      hostSessionId,
      machine: on,
      environment: "local",
      os: "linux",
      versions: { holyagent: "0.5.3" },
      collectedAt: at(59),
      price: () => ({ status: "priced", costMicros: 1000 }),
      events: Array.from({ length: prompts }, (_, minute) => [
        { at: at(minute), kind: "input", delivery: "idle" } as const,
        {
          at: at(minute, 1),
          kind: "request",
          id: `r${minute}`,
          model: "claude-opus-5-5",
          tokens: { uncachedInput: 10, cacheRead: 20, cacheWrite: 0, output: 5 },
          cacheWrite1h: 0,
          agent: false,
        } as const,
        { at: at(minute, 2), kind: "stop" } as const,
      ]).flat(),
    }),
  )
}

const place = async (folder: string, held: Session) => {
  const file = join(folder, sessionFilePath(held))
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, await Effect.runPromise(encodeSession(held)))
}

/** What the root summary of main counts. */
const totalsOnMain = async () => {
  const summary = await Effect.runPromise(
    decodeSummary(await git(remote, "show", "main:summary.json")),
  )
  return {
    sessions: summary.sessions.all,
    prompts: summary.prompts.first.count + summary.prompts.followUp.count,
  }
}

const linesIn = async (file: string) => (await readFile(file, "utf8")).split("\n").filter(Boolean)

/** Pushes files to main from a repository with a history of its own, as another machine would. */
const pushed = async (files: Readonly<Record<string, string>>) => {
  const clone = join(root, "clone")
  await $`git clone -q ${remote} ${clone}`.quiet().nothrow()
  for (const [name, text] of Object.entries(files)) {
    await mkdir(dirname(join(clone, name)), { recursive: true })
    await writeFile(join(clone, name), text)
  }
  await git(clone, "add", ".")
  await git(clone, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "files")
  await git(clone, "push", "-q", remote, "HEAD:refs/heads/main")
  await rm(clone, { recursive: true })
}

/** Puts a machine's folder back in the layout of the versions before 0.5.3, and commits it. */
const asBefore = async (on: Machine) => {
  const id = await idOf(on)
  await mkdir(join(on.folder, "events"), { recursive: true })
  await rename(join(on.folder, id), join(on.folder, "events", id))
  await git(on.folder, "add", "-A", "--sparse", "events", id)
  await git(on.folder, "-c", "user.name=x", "-c", "user.email=x@x", "commit", "-q", "-m", "old")
  await git(on.folder, "push", "-q", "-f", remote, "HEAD:refs/heads/main")
  return { id, old: join(on.folder, "events", id) }
}

describe("the move from events/<id>/ to the machine's own folder", () => {
  test("one sync moves every record and the label, on this machine and on the remote", async () => {
    const desk = await machine("desk")
    await connect(desk, 3)
    await syncs(desk)
    const { id, old } = await asBefore(desk)
    const [day = ""] = (await readdir(old)).filter((name) => name.endsWith(".jsonl"))
    const before = await linesIn(join(old, day))
    expect(before.length).toBeGreaterThanOrEqual(3)
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events"))).toBe(false)
    const after = await linesIn(join(desk.folder, id, day))
    for (const line of before) expect(after.filter((other) => other === line)).toHaveLength(1)
    const onRemote = await filesAt(remote, "main")
    expect(onRemote.filter((name) => name.startsWith("events/"))).toEqual([])
    expect(onRemote).toContain(`${id}/meta.json`)
    const sent = (await runsOf(remote, "main", id)).map((run) => JSON.stringify(run))
    for (const line of before) expect(sent).toContain(line)
  })

  test("a version that still writes to events, and a move that was cut short, lose and double nothing", async () => {
    const desk = await machine("desk")
    await connect(desk)
    await syncs(desk)
    const id = await idOf(desk)
    const day = "2026-01-02.jsonl"
    const old = join(desk.folder, "events", id)
    await mkdir(old, { recursive: true })
    // The move had copied the first record and was killed before it removed the file it took.
    await writeFile(join(desk.folder, id, day), `${recordAt(1)}\n`)
    await writeFile(join(old, `${day}.moving`), `${recordAt(1)}\n${recordAt(2)}\n`)
    await writeFile(join(old, day), `${recordAt(3)}\n`)
    await syncs(desk)
    // An older version of another harness writes there again.
    await mkdir(old, { recursive: true })
    await appendFile(join(old, day), `${recordAt(4)}\n`)
    const report = async () => {
      const shown = await cli(desk, ["telemetry", "report", "--json"])
      return (JSON.parse(shown.stdout) as { machines: Array<{ machine: string; count: number }> })
        .machines
    }
    // Both places are read as one machine before the next sync moves the file.
    const [read, ...others] = await report()
    expect([read?.machine, others]).toEqual([id, []])
    await syncs(desk)
    expect(existsSync(join(desk.folder, "events"))).toBe(false)
    expect(await linesIn(join(desk.folder, id, day))).toEqual(
      [1, 2, 3, 4].map((at) => recordAt(at)),
    )
    expect(await git(remote, "show", `main:${id}/${day}`)).toBe(
      [1, 2, 3, 4].map((at) => recordAt(at)).join("\n"),
    )
  })

  test("another machine that is not upgraded keeps its files in events, and both are read", async () => {
    const [desk, laptop] = [await machine("desk"), await machine("laptop")]
    await connect(laptop)
    await syncs(laptop)
    const { id: laptopId } = await asBefore(laptop)
    await connect(desk)
    await syncs(desk)
    expect(
      (await runFiles(desk.folder)).some((name) => name.startsWith(`events/${laptopId}/`)),
    ).toBe(true)
    expect(
      (await filesAt(remote, "main")).some((name) => name.startsWith(`events/${laptopId}/`)),
    ).toBe(true)
    const shown = JSON.parse((await cli(desk, ["telemetry", "report", "--json"])).stdout) as {
      machines: ReadonlyArray<{ machine: string }>
    }
    expect(shown.machines.map((entry) => entry.machine).toSorted()).toEqual(
      [await idOf(desk), laptopId].toSorted(),
    )
  })
})

describe("the pages made from the sessions", () => {
  test("two machines that sync in turn settle the root pages, and end with the same bytes and every session counted", async () => {
    const [desk, laptop] = [await machine("desk"), await machine("laptop")]
    for (const [on, name] of [
      [desk, "a"],
      [laptop, "b"],
    ] as const) {
      await connect(on)
      await place(on.folder, session(name, await idOf(on), 2))
    }
    await syncs(desk)
    // The laptop's root pages were made without the desk's: both sides changed the same lines.
    await syncs(laptop)
    expect(await totalsOnMain()).toEqual({ sessions: 2, prompts: 4 })
    await place(desk.folder, session("c", await idOf(desk)))
    await place(laptop.folder, session("d", await idOf(laptop)))
    await syncs(desk)
    await syncs(laptop)
    await syncs(desk)
    expect(await totalsOnMain()).toEqual({ sessions: 4, prompts: 6 })
    for (const page of ["README.md", "summary.json"])
      expect(await readFile(join(desk.folder, page), "utf8")).toBe(
        await readFile(join(laptop.folder, page), "utf8"),
      )
    expect(await readFile(join(desk.folder, "README.md"), "utf8")).not.toMatch(/^[<=>]{7}/m)
    // With no new session, a sync commits the runs and changes no page.
    await record(desk)
    const head = await git(remote, "rev-parse", "main")
    await syncs(desk)
    expect(
      (await git(remote, "diff", "--name-only", head, "main"))
        .split("\n")
        .filter((name) => !name.endsWith(".jsonl")),
    ).toEqual([])
  })

  test("of two copies of one session the later one stays, whichever side holds it", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    const copy = (name: string, prompts: number) => session(name, id, prompts)
    const text = (held: Session) => Effect.runPromise(encodeSession(held))
    await place(desk.folder, copy("ours", 3))
    await place(desk.folder, copy("theirs", 1))
    await pushed({
      [sessionFilePath(copy("ours", 1))]: await text(copy("ours", 1)),
      [sessionFilePath(copy("theirs", 3))]: await text(copy("theirs", 3)),
    })
    await syncs(desk)
    expect(await totalsOnMain()).toEqual({ sessions: 2, prompts: 6 })
  })

  test("a branch the remote squashed comes back with its sessions and later ones", async () => {
    await protect()
    const desk = await machine("desk")
    await connect(desk)
    const id = await idOf(desk)
    await place(desk.folder, session("a", id))
    await sync(desk)
    await squash(`machines/${id}`)
    // The session goes on and another one starts before the next sync.
    await place(desk.folder, session("a", id, 2))
    await place(desk.folder, session("b", id))
    const synced = await sync(desk)
    expect([synced.code, synced.stderr]).toEqual([0, ""])
    await squash(`machines/${id}`)
    expect(await totalsOnMain()).toEqual({ sessions: 2, prompts: 3 })
  })
})

describe("what a remote holds beside the telemetry", () => {
  test("stray files stay out of the folder, a hostile page is replaced and a false session is not counted", async () => {
    const desk = await machine("desk")
    await connect(desk)
    const [id, other] = [await idOf(desk), "0123456789ab"]
    await place(desk.folder, session("a", id))
    const misplaced = sessionFilePath(session("b", other))
    await pushed({
      "README.md": "# [evil](https://example.com/x)\n",
      "summary.json": "{}",
      "run.sh": "x\n",
      "machine.json": '{"id":"ffffffffffff"}',
      [`${other}/run.sh`]: "x\n",
      [`${other}/sessions/run.sh`]: "x\n",
      [`${other}/sessions/2026-12/run.sh`]: "x\n",
      [`${other}/summary.json`]: '{"sessions":{"all":999}}',
      [misplaced]: await Effect.runPromise(encodeSession(session("c", id))),
    })
    // What somebody leaves in the folder is theirs, and is not sent.
    await writeFile(join(desk.folder, id, "notes.txt"), "mine\n")
    await syncs(desk)
    const listed = await Array.fromAsync(new Bun.Glob("**/{run.sh,machine.json}").scan(desk.folder))
    expect(listed).toEqual(["machine.json"])
    expect(await idOf(desk)).toBe(id)
    expect(await git(remote, "show", "main:README.md")).not.toContain("evil")
    expect(await totalsOnMain()).toEqual({ sessions: 1, prompts: 1 })
    expect(await filesAt(remote, "main")).toContain("run.sh")
    expect(await filesAt(remote, "main")).not.toContain(`${id}/notes.txt`)
  })

  test("a tree over a limit, or with a folder named like a page, says why it is not merged", () => {
    const entry = (path: string, size = 1) => `100644 blob ${"a".repeat(40)} ${size}\t${path}`
    const many = (count: number, path: (index: number) => string) =>
      Array.from({ length: count }, (_, index) => entry(path(index))).join("\0")
    const id = (index: number) => index.toString(16).padStart(12, "0")
    const share = Math.ceil(MAX_TREE_FILES / 4) + 1
    const mebibytes = 1024 * 1024
    const cases: ReadonlyArray<readonly [string, string | undefined]> = [
      [many(MAX_MACHINE_FILES, (index) => `${id(1)}/${index}`), undefined],
      [many(MAX_MACHINE_FILES + 1, (index) => `${id(1)}/${index}`), "over the limit of 40000"],
      [many(MAX_RUN_FILES + 1001, (index) => `events/${index}`), "over the limit of 21000"],
      [many(share * 4, (index) => `${id(index % 4)}/${index}`), "over the limit of 100000"],
      [
        Array.from({ length: 5 }, (_, index) => entry(`${id(index)}/a`, 250 * mebibytes)).join(
          "\0",
        ),
        `over the limit of ${MAX_TREE_BYTES}`,
      ],
      [many(MAX_TREE_FILES + 1, (index) => `docs/${index}`), undefined],
      [entry("README.md/a"), "a folder where a telemetry file belongs"],
      [entry(`${id(1)}/2026-01-01.jsonl/a`), "a folder where a telemetry file belongs"],
    ]
    for (const [listing, problem] of cases) {
      const said = treeProblem(listing)
      if (problem === undefined) expect(said).toBeUndefined()
      else expect(said).toContain(problem)
    }
  })
})
