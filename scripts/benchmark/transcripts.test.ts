import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import {
  copyTranscripts,
  projectFolderName,
  projectsDirectory,
  readTranscripts,
} from "./transcripts.ts"

const made: Array<string> = []
const folder = async () => {
  const dir = await mkdtemp(join(tmpdir(), "transcripts-test-"))
  made.push(dir)
  return dir
}
afterEach(async () => {
  for (const path of made.splice(0)) await rm(path, { recursive: true, force: true })
})

/** Writes `agent-<id>.jsonl` and its meta into the session folder Claude Code keeps for `cwd`. */
const keep = async (projects: string, cwd: string, id: string, text: string, type?: string) => {
  const subagents = join(projects, projectFolderName(cwd), "session-1", "subagents")
  await mkdir(subagents, { recursive: true })
  await writeFile(join(subagents, `agent-${id}.jsonl`), text)
  await writeFile(
    join(subagents, `agent-${id}.meta.json`),
    JSON.stringify(type === undefined ? {} : { agentType: type, description: "extra" }),
  )
  return subagents
}

describe("where Claude Code keeps a session", () => {
  test("names a project folder for the path, every other character a dash", () => {
    expect(projectFolderName("/root/round.1/run_a/workspace")).toBe("-root-round-1-run-a-workspace")
  })

  test("reads projects from the configuration folder the session was given, else the home folder", () => {
    expect(projectsDirectory({ CLAUDE_CONFIG_DIR: "/cfg" })).toBe("/cfg/projects")
    expect(projectsDirectory({}).endsWith("/.claude/projects")).toBe(true)
  })
})

describe("copyTranscripts", () => {
  test("copies each subagent's transcript and meta, and the copy survives the original's removal", async () => {
    const root = await folder()
    const projects = join(root, "projects")
    const cwd = join(root, "run", "workspace")
    const subagents = await keep(
      projects,
      cwd,
      "a1",
      '{"type":"assistant"}\n',
      "holyagent:heavy-writer",
    )
    const to = join(root, "run", "subagents")
    expect(await Effect.runPromise(copyTranscripts(projects, cwd, to))).toBe(2)
    await rm(subagents, { recursive: true })
    expect((await readdir(to)).toSorted()).toEqual(["agent-a1.jsonl", "agent-a1.meta.json"])
  })

  test("takes a transcript again when it grew, and not when it did not", async () => {
    const root = await folder()
    const projects = join(root, "projects")
    const cwd = join(root, "workspace")
    const subagents = await keep(projects, cwd, "a1", "one\n")
    const to = join(root, "copies")
    expect(await Effect.runPromise(copyTranscripts(projects, cwd, to))).toBe(2)
    expect(await Effect.runPromise(copyTranscripts(projects, cwd, to))).toBe(0)
    await writeFile(join(subagents, "agent-a1.jsonl"), "one\ntwo\n")
    expect(await Effect.runPromise(copyTranscripts(projects, cwd, to))).toBe(1)
    const [transcript] = await Effect.runPromise(readTranscripts(to))
    expect(transcript?.text).toBe("one\ntwo\n")
  })

  test("finds the session under the real path when the working directory is a symlink", async () => {
    const root = await folder()
    const projects = join(root, "projects")
    const real = join(root, "real")
    await mkdir(real)
    const link = join(root, "link")
    await symlink(real, link)
    await keep(projects, real, "a1", "text\n")
    expect(await Effect.runPromise(copyTranscripts(projects, link, join(root, "copies")))).toBe(2)
  })

  test("copies nothing, and does not fail, when the session left no folder", async () => {
    const root = await folder()
    expect(
      await Effect.runPromise(
        copyTranscripts(join(root, "none"), join(root, "ws"), join(root, "to")),
      ),
    ).toBe(0)
  })
})

describe("readTranscripts", () => {
  test("gives each transcript with the type its meta names, and the type is unknown without one", async () => {
    const root = await folder()
    const projects = join(root, "projects")
    const cwd = join(root, "workspace")
    await keep(projects, cwd, "b2", "two\n", "holyagent:default-writer")
    await keep(projects, cwd, "a1", "one\n")
    const to = join(root, "copies")
    await Effect.runPromise(copyTranscripts(projects, cwd, to))
    expect(await Effect.runPromise(readTranscripts(to))).toEqual([
      { agentId: "a1", type: undefined, text: "one\n" },
      { agentId: "b2", type: "holyagent:default-writer", text: "two\n" },
    ])
  })

  test("reads an empty list from a folder that is not there", async () => {
    expect(await Effect.runPromise(readTranscripts(join(await folder(), "missing")))).toEqual([])
  })
})
