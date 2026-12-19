import { mkdir, readdir } from "node:fs/promises"
import { dirname } from "node:path"

import { Effect } from "effect"

import { AblationFile } from "./errors.ts"

const io = <A>(path: string, run: () => Promise<A>) =>
  Effect.tryPromise({ try: run, catch: (cause) => new AblationFile({ path, cause }) })

/** Reads a file as text. */
export const readText = (path: string) => io(path, () => Bun.file(path).text())

/** Whether a file exists. */
export const exists = (path: string) => io(path, () => Bun.file(path).exists())

/** Writes a file, making its folders; a file that exists is never overwritten. */
export const writeNew = (path: string, text: string) =>
  io(path, async () => {
    if (await Bun.file(path).exists())
      throw new Error("exists: a registered record is never rewritten")
    await mkdir(dirname(path), { recursive: true })
    await Bun.write(path, text)
  })

/** Writes a file, making its folders, replacing what is there (for a generated report). */
export const writeText = (path: string, text: string) =>
  io(path, async () => {
    await mkdir(dirname(path), { recursive: true })
    await Bun.write(path, text)
  })

/** Whether a folder holds anything; a folder that is not there holds nothing. */
export const holdsFiles = (path: string) =>
  io(path, async () => (await readdir(path, { recursive: true }).catch(() => [])).length > 0)
