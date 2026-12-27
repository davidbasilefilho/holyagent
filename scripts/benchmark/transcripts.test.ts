import { afterEach, describe, expect, test } from "bun:test"
import { mkdir, mkdtemp, readdir, rm, symlink, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { Effect } from "effect"

import { copyTranscripts, projectFolderName } from "./transcripts.ts"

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
