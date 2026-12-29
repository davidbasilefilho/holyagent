import { describe, expect, setDefaultTimeout, test } from "bun:test"
import { chmod, cp, mkdir, readdir, readFile, rename, rm, utimes } from "node:fs/promises"
import { join } from "node:path"

import { classifyPath } from "../src/telemetry/layout.ts"
import { MAX_MACHINE_FILES, MAX_SESSION_RECORD_BYTES } from "../src/telemetry/limits.ts"
import { makeReady, prompt, spawnProgram, transcript, useProgram } from "./telemetry-program.ts"
import {
  cli,
  configure,
  connect,
  filesAt,
  git,
  idOf,
  type Machine,
  machine as bareMachine,
  remote,
  root,
  syncs,
  useRemote,
} from "./telemetry-sync-fixture.ts"

await useRemote()
useProgram()
setDefaultTimeout(120_000)

// Transcripts with `ZEBRA-MARK` in every field that a person, a project or a tool could have filled.
const FIXTURES = join(import.meta.dir, "../../telemetry/fixtures")
const MARKED = join(FIXTURES, "claude")
const MARK = /zebra/i

/** A machine with a repository, the program and an empty folder of transcripts. */
const machine = async (name = "desk") => {
  const on = await bareMachine(name)
  await makeReady(join(on.home, "data"))
  await mkdir(join(on.home, ".claude/projects"), { recursive: true })
  await connect(on)
  return on
}
const projects = (on: Machine) => join(on.home, ".claude/projects")

const collect = async (on: Machine, ...more: ReadonlyArray<string>) => {
  const { stdout, stderr, code } = await cli(on, ["telemetry", "collect", ...more])
  expect([code, stderr]).toEqual([0, ""])
  return stdout.trim()
}

/** The files below a folder with what they say, but for those of `except`. */
const contents = async (folder: string, except: RegExp = /^$/) => {
  const names = (await readdir(folder, { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(folder.length + 1))
    .filter((name) => !except.test(name))
    .toSorted()
  return Object.fromEntries(
    await Promise.all(
      names.map(async (name) => [name, await readFile(join(folder, name), "latin1")]),
    ),
  ) as Readonly<Record<string, string>>
}

/** The records of made-up sessions, but for the time of the reading. */
const records = async (folder: string) =>
  JSON.stringify(await contents(folder, /^\.collect\//), null, 1).replaceAll(
    /(collectedAt\\": ?\\"|Collected \(UTC\) \| )[^"\\ ]*/g,
    "$1",
  )

/** Expects the sums to be those of `telemetry usage`, and gives the number of calls. */
const matchesUsage = async (desk: Machine) => {
  const shown = JSON.parse((await cli(desk, ["telemetry", "usage", "--json"])).stdout) as {
    turns: number
    tokens: Readonly<Record<string, number>>
  }
  const { usage } = JSON.parse(await readFile(join(desk.folder, "summary.json"), "utf8")) as {
    usage: Readonly<Record<string, number>>
  }
  expect(usage).toMatchObject({ ...shown.tokens, calls: shown.turns })
  return shown.turns
}

/** Writes `count` sessions of three prompts, every other one with a copy of the one before. */
const makeSessions = async (folder: string, count: number) => {
  for (let index = 0; index < count; index += 1) {
    const lines = [0, 1, 2].flatMap((at) =>
      prompt(`${index}-${at}`, Date.UTC(2026, 10, 1 + (index % 28), 8, at)),
    )
    const copied = prompt(`${index - 1}-0`, Date.UTC(2026, 10, 1 + ((index - 1) % 28), 8, 0))
    await Bun.write(
      join(folder, `p${index % 7}/s${index}.jsonl`),
      transcript(`s${index}`, index % 2 === 1 ? [...copied, ...lines] : lines),
    )
  }
}

describe("the sessions of this machine", () => {
  test("are counted as `telemetry usage` counts them, once each", async () => {
    const desk = await machine()
    await cp(MARKED, projects(desk), { recursive: true })
    await makeSessions(projects(desk), 9)
    expect(await collect(desk)).toBe("sessions: 11 sessions new or changed")
    expect(await collect(desk)).toBe("sessions: 0 sessions new or changed")
    expect(await matchesUsage(desk)).toBe(38)
  })

  test("of every host go to one repository, but for a host whose telemetry is off", async () => {
    const desk = await machine()
    const account = `.t3/userdata/providers/antigravity/${"0a".repeat(32)}/antigravity-acp/brain`
    for (const [host, folder] of [
      ["claude", ".claude/projects"],
      ["codex", ".codex/sessions"],
      ["pi", ".pi/agent/sessions"],
      ["agy", account],
    ] as const)
      await cp(join(FIXTURES, host), join(desk.home, folder), { recursive: true })
    const recorded = async () =>
      Object.keys(await contents(desk.folder)).flatMap(
        (name) => /sessions\/[\d-]+\/([a-z]+)-\w+\.json$/.exec(name)?.[1] ?? [],
      )
    const off = { telemetry: { enable: false } }
    await configure(desk, { codex: off, pi: off, agy: off })
    await collect(desk)
    expect(await recorded()).toEqual(["claude", "claude"])
    await configure(desk, { agy: off, pi: off })
    expect(await collect(desk)).toBe("sessions: 3 sessions new or changed")
    await rm(join(desk.home, ".pi"), { recursive: true })
    await matchesUsage(desk)
    await cp(join(FIXTURES, "pi"), join(desk.home, ".pi/agent/sessions"), { recursive: true })
    await configure(desk, {})
    expect(await collect(desk)).toBe("sessions: 3 sessions new or changed")
    expect((await recorded()).join(" ")).toBe("agy claude claude codex codex codex pi pi")
    expect(await collect(desk)).toBe("sessions: 0 sessions new or changed")
    expect(JSON.stringify(await contents(desk.folder))).not.toMatch(MARK)
  })

  test("go to the repository of another host where Claude Code has none", async () => {
    const desk = await machine()
    await cp(join(FIXTURES, "codex"), join(desk.home, ".codex/sessions"), { recursive: true })
    const folder = join(desk.home, ".codex/holyagent/telemetry")
    await mkdir(join(desk.home, ".codex/holyagent"), { recursive: true })
    await rename(desk.folder, folder)
    expect(await collect(desk)).toBe("sessions: 3 sessions new or changed")
    expect(Object.keys(await contents(folder)).join()).toMatch(/sessions\/[\d-]+\/codex-/)
  })

  test("leave no word in a file, and only files the sync knows", async () => {
    const desk = await machine()
    await cp(MARKED, projects(desk), { recursive: true })
    const before = Object.keys(await contents(desk.folder))
    await collect(desk)
    const written = await contents(desk.folder)
    const added = Object.keys(written).filter((name) => !before.includes(name))
    expect(added.filter((name) => name.startsWith(".git/")).length).toBeGreaterThan(1)
    for (const name of added) {
      expect(`${name} ${written[name]}`).not.toMatch(MARK)
      if (!name.startsWith(".git/")) expect(classifyPath(name)).toBeDefined()
    }
    await syncs(desk)
    const sent = await filesAt(remote, "main")
    expect(sent).toEqual(expect.arrayContaining(added.filter((name) => !name.startsWith(".git/"))))
    expect(await git(remote, "log", "-p", "--all")).not.toMatch(MARK)
  })

  test("are read by the background job before it sends, and by no one while telemetry is off", async () => {
    const desk = await machine()
    await makeSessions(projects(desk), 2)
    await configure(desk, { telemetry: { autosync: true, enable: false } })
    expect(await collect(desk)).toContain("telemetry is off")
    await cli(desk, ["telemetry", "scheduled"])
    expect(await readdir(join(desk.folder, await idOf(desk)))).not.toContain("sessions")
    await configure(desk, { telemetry: { autosync: true } })
    const { stdout } = await cli(desk, ["telemetry", "scheduled"])
    expect(stdout).toContain("2 sessions new or changed")
    expect(
      (await filesAt(remote, "main")).filter((name) => /claude-.*json$/.test(name)),
    ).toHaveLength(2)
  })

  test("are not read without the program, with one that others can write, or without a repository", async () => {
    const desk = await machine()
    await makeSessions(projects(desk), 2)
    await chmod(join(desk.home, "data/aot"), 0o777)
    const refused = await cli(desk, ["telemetry", "collect"])
    expect([refused.code === 0, refused.stdout + refused.stderr]).toEqual([
      false,
      expect.stringContaining("writable by others"),
    ])
    await rm(join(desk.home, "data/aot"), { recursive: true })
    expect(await collect(desk)).toMatch(/^sessions: .*no session was read.*$/)
    await syncs(desk)
    expect(await readdir(join(desk.folder, await idOf(desk)))).not.toContain("sessions")
    const laptop = await bareMachine("laptop")
    expect(await collect(laptop)).toContain("not set up yet")
  })
})

describe("the sessions of a folder", () => {
  test("go to another one with nothing of this machine", async () => {
    const desk = await machine()
    const [from, to] = [join(root, "from"), join(root, "to")]
    await cp(MARKED, from, { recursive: true })
    expect(await collect(desk, "--from", from, "--to", to)).toContain("2 sessions new or changed")
    const written = await contents(to)
    expect(JSON.stringify(written)).not.toMatch(MARK)
    expect(JSON.stringify(written)).not.toContain(await idOf(desk))
    expect(Object.keys(written)).toContain("000000000000/README.md")
    expect((await cli(desk, ["telemetry", "collect", "--from", from])).code).not.toBe(0)
  })

  test("come out the same after kills at any point, and from runs at once", async () => {
    const from = join(root, "from")
    await makeSessions(from, 60)
    const run = (to: string) =>
      spawnProgram(
        "collect",
        "claude",
        from,
        to,
        join(to, ".collect"),
        "0123456789ab",
        "local",
        "0.5.3",
        "60",
      )
    const whole = join(root, "whole")
    const start = performance.now()
    expect(await run(whole).exited).toBe(0)
    const took = performance.now() - start
    const expected = await records(whole)

    const cut = join(root, "cut")
    for (let part = 1; part <= 12; part += 1) {
      const child = run(cut)
      await Bun.sleep((took * part) / 12)
      child.kill("SIGKILL")
      await child.exited
    }
    // What a kill left of a file that was being written goes once nobody can be writing it.
    const parts = Object.keys(await contents(cut)).filter((name) => name.includes(".blood-tmp-"))
    for (const name of parts) await utimes(join(cut, name), 1, 1)
    expect(await run(cut).exited).toBe(0)
    expect(Object.keys(await contents(cut)).join()).not.toContain(".blood-tmp-")
    expect(await records(cut)).toBe(expected)

    const shared = join(root, "shared")
    const codes = await Promise.all([run(shared), run(shared), run(shared)].map((it) => it.exited))
    expect(codes).toEqual([0, 0, 0])
    expect(await records(shared)).toBe(expected)
  })
})

test("both programs have the same limits", async () => {
  const text = async (name: string) =>
    readFile(join(import.meta.dir, "../../telemetry", name), "utf8")
  const number = (source: string, pattern: RegExp) =>
    Number(pattern.exec(source)?.[1]?.replaceAll("_", ""))
  expect(number(await text("repository.blood"), /MAX_FILES: u64 = ([\d_]+)/)).toBe(
    MAX_MACHINE_FILES,
  )
  expect(number(await text("record.blood"), /MAX_RECORD: u64 = ([\d_]+)/)).toBe(
    MAX_SESSION_RECORD_BYTES,
  )
})
