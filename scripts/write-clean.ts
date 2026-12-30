// Runs the writer of instruction text where it cannot see HolyAgent: an empty folder, with the
// person's agent settings and the projects hidden, and refuses a text whose writer saw any of ours.
import { mkdtemp, readdir, rm, stat } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { dirname, join, resolve } from "node:path"

import { $ } from "bun"

import { place, writtenFile } from "./written.ts"

const [brief, output] = Bun.argv.slice(2)
if (!brief || !output) throw new Error("usage: write:clean <brief> <output>")
if (!Bun.which("bwrap")) throw new Error("bwrap is needed: it hides HolyAgent from the writer")

const home = homedir()
const repo = resolve(import.meta.dir, "..")
const conversations = join(home, ".gemini/antigravity-cli/brain")
const known = new Set(await readdir(conversations).catch(() => []))

// The folder around this one holds the other work trees; the home folder itself holds agy's sign-in.
const around = dirname(repo)
const hidden = [
  home.startsWith(around) ? repo : around,
  ...[".gemini/config", ".claude", ".codex", ".pi", ".agents", ".holyagent"].map((name) =>
    join(home, name),
  ),
]
const exists = await Promise.all(
  hidden.map((path) =>
    stat(path).then(
      () => true,
      () => false,
    ),
  ),
)
const room = await mkdtemp(join(tmpdir(), "write-clean-"))
const prompt = await Bun.file(brief).text()

const covers = hidden.filter((_, index) => exists[index]).flatMap((path) => ["--tmpfs", path])
const writer =
  await $`bwrap --dev-bind / / ${covers} --chdir ${room} agy --no-server --new-project --disable-slash-commands --model gemini-4-neon --effort high --print ${prompt}`
    .quiet()
    .nothrow()
await rm(room, { recursive: true, force: true })
const text = writer.stdout.toString()
if (writer.exitCode !== 0 || !text.trim())
  throw new Error(`the writer returned no text: ${writer.stderr.toString().trim()}`)

// What the writer received is in its own transcript. Two writers may run at once and briefs begin
// alike, so the end of the prompt names ours. What it wrote is left out: a new text may repeat a line.
const mark = JSON.stringify(prompt.trim().slice(-200)).slice(1, -1)
const received = (
  await Promise.all(
    (await readdir(conversations))
      .filter((id) => !known.has(id))
      .map((id) =>
        Bun.file(join(conversations, id, ".system_generated/logs/transcript_full.jsonl"))
          .text()
          .catch(() => ""),
      ),
  )
)
  .filter((log) => log.includes(mark))
  .map((log) =>
    log
      .split("\n")
      .filter((line) => !/^\{[^{]*"type": ?"PLANNER_RESPONSE"/.test(line))
      .join("\n"),
  )
if (received.length === 0)
  throw new Error("the writer's transcript was not found, so nothing proves what it saw")

const lines = new Set<string>()
const instructions = join(repo, "pkg/runtime/src/instructions")
for await (const file of new Bun.Glob("**/*.md").scan(instructions)) {
  for (const line of (await Bun.file(join(instructions, file)).text()).split("\n")) {
    const plain = line.trim()
    if (plain.length >= 80 && !prompt.includes(plain)) lines.add(JSON.stringify(plain).slice(1, -1))
  }
}
const seen = [...lines].find((line) => received.some((log) => log.includes(line)))
if (seen)
  throw new Error(
    `the writer saw HolyAgent's text, so this is no clean room: ${seen.slice(0, 120)}`,
  )

const file = writtenFile(output)
if (file === undefined) await Bun.write(output, text)
else {
  // A skill's description is kept in skill-catalog.ts, so the writer's line for it is only shown.
  const description = /^description: .*\n/.exec(text)?.[0]
  if (description !== undefined) process.stdout.write(description)
  await place(file, text.slice(description?.length ?? 0))
}
