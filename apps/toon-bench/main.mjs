// The same work as main.blood, with @toon-format/toon, for Node.js and Bun. HOLYAGENT_BENCH_TOON is
// the library's file, since this folder has no dependencies of its own.
import { readFileSync } from "node:fs"

const { decode, encode } = await import(process.env.HOLYAGENT_BENCH_TOON)

const WARM_UP_NS = 500_000_000
const MEASURED_NS = 1_000_000_000
const SAMPLE_NS = 1_000_000

const now = () => Number(process.hrtime.bigint())
// Read at the end, so that no answer is left out as unused.
let kept = 0

function time(work) {
  let repeats = 1
  const samples = []
  const start = now()
  while (now() - start < WARM_UP_NS + MEASURED_NS) {
    const from = now()
    for (let i = 0; i < repeats; i += 1) kept ^= work()
    const ns = now() - from
    if (ns < SAMPLE_NS) repeats *= 2
    else if (from - start >= WARM_UP_NS) samples.push(Math.floor(ns / repeats))
  }
  samples.sort((a, b) => a - b)
  return samples[Math.floor(samples.length / 2)]
}

const [command, ...paths] = process.argv.slice(2)
for (const path of paths) {
  const json = readFileSync(path, "utf8")
  const value = JSON.parse(json)
  const text = encode(value)
  if (command === "convert") {
    process.stdout.write(text)
    break
  }
  const timings = {
    encode: time(() => encode(value).length),
    decode: time(() => Object.keys(decode(text)).length),
    convert: time(() => encode(JSON.parse(json)).length),
  }
  for (const [work, ns] of Object.entries(timings)) {
    console.log(JSON.stringify({ document: path, work, ns }))
  }
}
globalThis.kept = kept
