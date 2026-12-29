import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises"
import { availableParallelism, tmpdir } from "node:os"
import { join, resolve } from "node:path"

// Prints how long the hooks of the Claude Code plugin and the commands agents call most take, as a
// host starts them, on the machine as it is and with every core busy, and the size of what runs.
import { $ } from "bun"

import { start } from "../apps/holyagent/tests/starts.ts"

const RUNS = Number(process.argv[2] ?? 30)
/** Claude Code goes on without a hook that takes longer. */
const HOOK_LIMIT_MS = 10_000

const root = resolve(import.meta.dir, "..")
const program = join(root, "dist/holyagent")
const plugin = join(root, "pkg/integrations/claude/dist/holyagent")
const scripts = join(plugin, "scripts")

interface Hook {
  readonly command: string
  readonly args?: ReadonlyArray<string>
}
const { hooks }: { hooks: Record<string, ReadonlyArray<{ hooks: ReadonlyArray<Hook> }>> } =
  await Bun.file(join(plugin, "hooks/hooks.json")).json()

const place = await mkdtemp(join(tmpdir(), "holyagent-speed-"))
const project = join(place, "project")
const data = join(place, "data")

/** Puts the program where the plugin looks for the ahead-of-time build of this system. */
const installProgram = async () => {
  const id = /\/aot\/([^$]+)\.\$ha_system/.exec(
    await Bun.file(join(scripts, "native.sh")).text(),
  )?.[1]
  if (id === undefined) throw new Error("native.sh names no ahead-of-time build")
  const path = join(data, "aot", `${id}.${process.platform}-${process.arch}-native.aot`)
  await mkdir(join(data, "aot"), { recursive: true })
  await copyFile(program, path)
  await Bun.write(`${path}.any.ok`, "")
}

const env = {
  ...process.env,
  CLAUDE_PLUGIN_ROOT: plugin,
  CLAUDE_PLUGIN_DATA: data,
  CLAUDE_PROJECT_DIR: project,
  HOLYAGENT_TELEMETRY: "off",
  HOLYAGENT_AOT: "",
  HOME: join(place, "home"),
  XDG_CONFIG_HOME: join(place, "home/.config"),
  XDG_DATA_HOME: join(place, "home/.local/share"),
  CLAUDE_CONFIG_DIR: join(place, "home/.claude"),
  PATH: `${join(place, "bin")}:${process.env["PATH"] ?? ""}`,
  // What the session this runs in says of itself would change the answers.
  CLAUDE_CODE_REMOTE: "",
  T3CODE_THREAD_ID: "",
}

const input = (event: string) =>
  JSON.stringify({
    session_id: "speed",
    transcript_path: join(place, "transcript.jsonl"),
    cwd: project,
    hook_event_name: event,
    source: "startup",
    prompt: "Fix the test",
    tool_name: "Bash",
    tool_input: { command: "git push origin work" },
    stop_hook_active: false,
  })

interface Work {
  readonly name: string
  readonly command: ReadonlyArray<string>
  readonly input: string
  readonly isHook: boolean
  /** What takes the change of the work back, which is not timed. */
  readonly undo?: ReadonlyArray<string>
}

const hookWorks = Object.entries(hooks).flatMap(([event, groups]) =>
  groups.flatMap((group) =>
    group.hooks.map(({ command, args = [] }): Work => {
      const parts = [command, ...args].map((part) =>
        part.replaceAll("${CLAUDE_PLUGIN_ROOT}", plugin),
      )
      return {
        name: `${event}: ${parts.at(-1)}`,
        command: parts,
        input: input(event),
        isHook: true,
      }
    }),
  ),
)
const cli = (args: string) => [join(scripts, "holyagent-cli"), ...args.split(" ")]
const commandWorks = [
  "status",
  "intent list",
  "hillclimb list",
  "lease status",
  "plan",
  "assignment dispatch --id assignment-b2",
].map((args): Work => ({
  name: `holyagent-cli ${args}`,
  command: cli(args),
  input: "",
  isHook: false,
  ...(args.includes("dispatch") && { undo: cli("assignment record assignment-b2 --failed") }),
}))
const works = [
  ...new Map([...hookWorks, ...commandWorks].map((work) => [work.name, work])).values(),
]

const time = async (work: Work) => {
  const start = Bun.nanoseconds()
  await $`${work.command} < ${new Response(work.input)}`
    .cwd(project)
    // The start of a session has the builds checked, which takes back one that was never published,
    // as this one. With options for Bun that a build cannot take, it leaves them alone.
    .env({ ...env, ...(work.name.startsWith("SessionStart") && { BUN_OPTIONS: "--no-install" }) })
    .quiet()
  const taken = (Bun.nanoseconds() - start) / 1e6
  if (work.undo !== undefined) await $`${work.undo}`.cwd(project).env(env).quiet()
  return taken
}

/** Every work takes its turn in each round, so a slow moment of the machine falls on all of them. */
const measure = async () => {
  const times = works.map((): number[] => [])
  for (let round = 0; round < RUNS; round++)
    for (const [index, work] of works.entries()) times[index]?.push(await time(work))
  return times.map((values) => {
    const sorted = values.toSorted((a, b) => a - b)
    return { median: sorted[Math.floor(sorted.length / 2)] ?? 0, slowest: sorted.at(-1) ?? 0 }
  })
}

const withEveryCoreBusy = async <A>(run: () => Promise<A>) => {
  const loop = URL.createObjectURL(new Blob(["for (;;) {}"]))
  const busy = Array.from({ length: availableParallelism() * 2 }, () => new Worker(loop))
  try {
    return await run()
  } finally {
    for (const worker of busy) worker.terminate()
  }
}

try {
  await start({
    assignments: {
      b1: {},
      b2: { state: "Ready", specialist: undefined, ownershipPaths: ["docs"] },
    },
  })(place)
  await installProgram()
  const quiet = await measure()
  const busy = await withEveryCoreBusy(measure)
  const ms = (value = Number.NaN) => value.toFixed(1)
  console.log(`${RUNS} runs each, in milliseconds.\n`)
  console.log("| Work | Median | Slowest | Median, busy | Slowest, busy |")
  console.log("|---|---:|---:|---:|---:|")
  for (const [i, { name }] of works.entries())
    console.log(
      `| ${name} | ${ms(quiet[i]?.median)} | ${ms(quiet[i]?.slowest)} | ${ms(busy[i]?.median)} | ${ms(busy[i]?.slowest)} |`,
    )
  const late = works.filter((work, i) => work.isHook && (busy[i]?.slowest ?? 0) > HOOK_LIMIT_MS)
  if (late.length > 0)
    console.log(`\nOver the time a host waits: ${late.map(({ name }) => name).join(", ")}`)
  const size = async (path: string) => (await $`du -sk ${path}`.text()).split("\t")[0]
  console.log(`\nProgram: ${await size(program)} KiB. Plugin: ${await size(plugin)} KiB.`)
} finally {
  await rm(place, { recursive: true, force: true })
}
