import { afterAll, beforeAll } from "bun:test"
import { copyFile, link, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"

import { spawnProcess } from "@holyagent/core/platform/index.ts"
import { $ } from "bun"

import { bloodProgram } from "../../../scripts/blood-program.ts"
import { nativeApproval, NATIVE, programFile } from "../src/native/aot.ts"

/** The name of the build that the program of a test is of. */
const BUILD = "1.0.0-0123456789ab"

/** The program in Blood, in the folder for temporary files, for the tests of a file. */
let program: string

/**
 * Builds the program in Blood for the tests of the calling file, and makes this process a run of
 * the build it is of. Call it once, at the top level of the test file.
 */
export const useProgram = () => {
  beforeAll(async () => {
    const folder = await mkdtemp(join(tmpdir(), "holyagent-program-"))
    program = join(folder, "holyagent")
    await copyFile(await bloodProgram(), program)
    Object.assign(globalThis, { AOT_ID: BUILD })
  }, 300_000)
  afterAll(async () => {
    Reflect.deleteProperty(globalThis, "AOT_ID")
    await rm(dirname(program), { recursive: true, force: true })
  })
}

/** Makes the program ready in a data folder of the plugin, as its download does. */
export const makeReady = async (data: string) => {
  const place = programFile(join(data, "aot"), BUILD, NATIVE)
  await mkdir(dirname(place), { recursive: true })
  await link(program, place)
  await writeFile(nativeApproval(place), "")
}

/** Runs the program itself. */
export const runProgram = (...args: ReadonlyArray<string>) => $`${program} ${args}`.quiet()

/** Starts the program, for a test that ends it. */
export const spawnProgram = (...args: ReadonlyArray<string>) =>
  spawnProcess({ cmd: [program, ...args], stdout: "ignore" })

/** A line of a transcript of Claude Code. */
export type Line = Readonly<Record<string, unknown>>

/** The lines of a prompt sent at `at`, and of its answer a second later. */
export const prompt = (name: string, at: number): ReadonlyArray<Line> => {
  const time = (seconds: number) => new Date(at + seconds * 1000).toISOString()
  return [
    {
      type: "user",
      uuid: `u-${name}`,
      timestamp: time(0),
      message: { role: "user", content: "Do it." },
      origin: { kind: "human" },
      promptSource: "typed",
    },
    {
      type: "assistant",
      uuid: `a-${name}`,
      timestamp: time(1),
      requestId: `r-${name}`,
      message: {
        id: `m-${name}`,
        role: "assistant",
        model: "claude-opus-5-5",
        content: [{ type: "text", text: "Done." }],
        stop_reason: "end_turn",
        usage: {
          input_tokens: 10,
          cache_read_input_tokens: 20,
          cache_creation_input_tokens: 0,
          output_tokens: 5,
        },
      },
    },
  ]
}

/** The text of a transcript. */
export const transcript = (session: string, lines: ReadonlyArray<Line>): string =>
  lines.map((line) => `${JSON.stringify({ sessionId: session, ...line })}\n`).join("")
