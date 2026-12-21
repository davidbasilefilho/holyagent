import { expect, test } from "bun:test"
import { tmpdir } from "node:os"

import { Effect } from "effect"

import { spawn } from "../src/state/process.ts"

const printing = (script: string, maxOutputBytes?: number) =>
  Effect.runPromise(
    spawn(process.execPath, ["-e", script], {
      cwd: tmpdir(),
      env: { PATH: process.env.PATH ?? "" },
      ...(maxOutputBytes === undefined ? {} : { maxOutputBytes }),
    }),
  )

test("output beyond the cap is dropped while it is read, from standard output and standard error alike", async () => {
  const result = await printing(
    'process.stdout.write("o".repeat(1_000_000)); process.stderr.write("e".repeat(1_000_000))',
    1_000,
  )
  expect(result).toMatchObject({ code: 0, truncated: true })
  expect(result.stdout.length).toBe(1_000)
  expect(result.stderr.length).toBe(1_000)
})

test("output within the cap is whole and not marked", async () => {
  const result = await printing('process.stdout.write("o".repeat(1_000))', 1_000)
  expect(result.stdout.length).toBe(1_000)
  expect(result.truncated).toBeUndefined()
})

test("with no cap every byte is kept", async () => {
  const result = await printing('process.stdout.write("o".repeat(200_000))')
  expect(result.stdout.length).toBe(200_000)
  expect(result.truncated).toBeUndefined()
})
