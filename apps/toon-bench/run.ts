import { appendFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { arch, cpus, platform, tmpdir } from "node:os"
import { join } from "node:path"

// Compares pkg/toon with @toon-format/toon on Node.js and Bun and prints a Markdown report. Every
// runtime takes its turn in each round, so a slow moment of the machine falls on all of them.
import { $ } from "bun"

const ROUNDS = 5
const STARTS = 30

const WORKS = {
  encode: "Value to TOON",
  decode: "TOON to value",
  convert: "JSON text to TOON",
} as const
type Work = keyof typeof WORKS

const here = import.meta.dir
const library = Bun.resolveSync("@toon-format/toon", join(here, "../../packages/runtime"))
const folder = await mkdtemp(join(tmpdir(), "toon-bench-"))

const DOCUMENTS = {
  "short answer": {
    version: "1.4.0",
    ready: true,
    checks: Array.from({ length: 10 }, (_, i) => ({
      id: `check-${i}`,
      title: `Part ${i} is ready`,
      why: i % 3 === 0 ? "without it, nothing starts" : "large work needs it",
      optional: i % 2 === 0,
      status: i % 4 === 0 ? "missing" : "ready",
    })),
  },
  "mixed records": {
    records: Array.from({ length: 300 }, (_, i) => ({
      id: `record-${i}`,
      status: i % 5 === 0 ? null : `Step ${i}: waiting, then "review"\nand merge`,
      labels: Array.from({ length: i % 6 }, (_, n) => `label ${n}`),
      owner: {
        name: `Zoë ${i}`,
        paths: [`src/part-${i}/*.ts`, "docs"],
        limits: { cpu: i / 8, memory: i * 1024 },
      },
      steps: Array.from({ length: i % 4 }, (_, n) =>
        n % 2 === 0 ? { do: "build", n } : ["test", n, { deep: true }],
      ),
    })),
  },
  "table of 10,000 rows": {
    rows: Array.from({ length: 10_000 }, (_, i) => ({
      id: i,
      name: `user ${i}`,
      email: `user${i}@example.com`,
      score: ((i * 7919) % 100_000) / 100,
      active: i % 3 !== 0,
    })),
  },
}

const file = (name: string) => join(folder, `${name.replaceAll(/\W+/g, "-")}.json`)
const paths = Object.keys(DOCUMENTS).map(file)

const RUNTIMES = {
  "Node.js": ["node", join(here, "main.mjs")],
  Bun: [process.execPath, join(here, "main.mjs")],
  Blood: [join(here, "../../dist/toon-bench")],
}
type Runtime = keyof typeof RUNTIMES
const runtimes = Object.keys(RUNTIMES) as Runtime[]

const run = (runtime: Runtime, ...args: string[]) =>
  $`${RUNTIMES[runtime]} ${args}`.env({ ...process.env, HOLYAGENT_BENCH_TOON: library }).text()

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? Number.NaN
const samples = new Map<string, number[]>()
const add = (runtime: Runtime, work: string, document: string, ns: number) => {
  const key = `${runtime}|${work}|${document}`
  samples.set(key, [...(samples.get(key) ?? []), ns])
}
const result = (runtime: Runtime, work: string, document: string) =>
  median(samples.get(`${runtime}|${work}|${document}`) ?? [])

function shown(ns: number): string {
  if (ns < 1e6) return `${(ns / 1e3).toFixed(1)} µs`
  return `${(ns / 1e6).toFixed(ns < 1e7 ? 2 : 1)} ms`
}

function table(title: string, work: string): string {
  const rows = Object.keys(DOCUMENTS).map((name) => {
    const times = runtimes.map((runtime) => result(runtime, work, file(name)))
    const [node = 0, bun = 0, blood = 0] = times
    const ratio = (other: number) => `${(other / blood).toFixed(1)}×`
    return `| ${name} | ${times.map(shown).join(" | ")} | ${ratio(node)} | ${ratio(bun)} |`
  })
  return [
    `### ${title}`,
    "",
    `| Document | ${runtimes.join(" | ")} | Node.js / Blood | Bun / Blood |`,
    "| --- | --: | --: | --: | --: | --: |",
    ...rows,
    "",
  ].join("\n")
}

try {
  for (const [name, value] of Object.entries(DOCUMENTS))
    await Bun.write(file(name), JSON.stringify(value))

  // The times only compare when the work does: the same document has to give the same text.
  for (const path of paths) {
    const [first, ...others] = await Promise.all(
      runtimes.map((runtime) => run(runtime, "convert", path)),
    )
    if (others.some((text) => text !== first)) throw new Error(`the answers for ${path} differ`)
  }

  for (let round = 0; round < ROUNDS; round += 1) {
    for (const runtime of runtimes) {
      for (const line of (await run(runtime, "time", ...paths)).trim().split("\n")) {
        const timing = JSON.parse(line) as { document: string; work: Work; ns: number }
        add(runtime, timing.work, timing.document, timing.ns)
      }
    }
  }
  for (let start = 0; start < STARTS; start += 1) {
    for (const path of paths) {
      for (const runtime of runtimes) {
        const from = Bun.nanoseconds()
        await run(runtime, "convert", path)
        add(runtime, "process", path, Bun.nanoseconds() - from)
      }
    }
  }

  const sizes = await Promise.all(
    Object.keys(DOCUMENTS).map(async (name) => {
      const json = Bun.file(file(name)).size
      const toon = Buffer.byteLength(await run("Bun", "convert", file(name)))
      return `${name} ${(json / 1024).toFixed(1)} KiB of JSON, ${(toon / 1024).toFixed(1)} KiB of TOON`
    }),
  )
  const node = (await $`node --version`.text()).trim()
  const blood = (await $`blood --version`.text()).trim()
  const report = [
    `## TOON on ${platform()} ${arch()}`,
    "",
    `Node.js ${node}, Bun ${Bun.version}, ${blood}; ${cpus()[0]?.model}. ` +
      `Median of ${ROUNDS} rounds, or of ${STARTS} starts for the whole command. The three gave the same text.`,
    "",
    ...Object.entries(WORKS).map(([work, title]) => table(title, work)),
    table("The whole command: start, read the JSON file, print the TOON", "process"),
    `Documents: ${sizes.join("; ")}.`,
    "",
  ].join("\n")
  console.log(report)
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report)
} finally {
  await rm(folder, { recursive: true, force: true })
}
