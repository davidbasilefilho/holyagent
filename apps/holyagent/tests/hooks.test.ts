import { afterAll, beforeAll, describe, expect, test } from "bun:test"
import { chmod, cp, mkdir, mkdtemp, readdir, realpath, rm, symlink, utimes } from "node:fs/promises"
import { homedir, tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"

import { bloodProgram } from "../../../scripts/blood-program.ts"
import { start, STARTS, treeName } from "./starts.ts"
import { SNOOZE, withState } from "./state.ts"

// Each hook in Blood against the one in JavaScript: the same input in two equal places has to give
// the same answer and leave the same files.
const repository = join(import.meta.dir, "../../..")
const plugin = join(repository, "pkg/integrations/claude/dist/holyagent")

type Env = Record<string, string>

/** What a case changes in its place before the hook runs. */
interface Case {
  /** `root-rules` when absent. */
  readonly hook?: "root-rules" | "push-check" | "stop-reminder" | "session-start"
  readonly payload: unknown
  readonly env?: (root: string) => Env
  readonly prepare?: (root: string) => Promise<unknown>
  /** Runs the same input this many times, in turn; 1 when absent. */
  readonly times?: number
  /** Whether the hook in JavaScript answers for the program in Blood; not looked at when absent. */
  readonly handsOver?: boolean
}

let places: string
let program: string
beforeAll(async () => {
  program = await bloodProgram()
  places = await realpath(await mkdtemp(join(tmpdir(), "holyagent-blood-")))
  // The first build on a machine compiles Blood's libraries too, which takes longer than a test may.
}, 300_000)
afterAll(() => rm(places, { recursive: true, force: true }))

const copyOf = (root: string, name = "0123456789ab") =>
  join(root, "claude/plugins/cache/holyagent/holyagent", name)

/** A place that looks like a machine with the plugin installed and its telemetry set up. */
const place = async (name: string) => {
  const root = join(places, name)
  const copy = copyOf(root)
  await mkdir(join(copy, "agents"), { recursive: true })
  await cp(join(plugin, "scripts"), join(copy, "scripts"), { recursive: true })
  await Bun.write(join(copy, "agents/holyagent.md"), "root")
  const machine = JSON.stringify({ id: "0123456789ab", createdAt: "2026-01-01T00:00:00.000Z" })
  await Bun.write(join(root, "home/.holyagent/telemetry/machine.json"), machine)
  await Bun.write(join(root, "data/telemetry/machine.json"), machine)
  await mkdir(join(root, "tmp"), { recursive: true })
  await mkdir(join(root, "project/.git"), { recursive: true })
  return root
}

const run = async (root: string, native: boolean, { hook = "root-rules", payload, env }: Case) => {
  const scripts = join(copyOf(root), "scripts")
  const script = [
    process.execPath,
    "--no-env-file",
    `--config=${join(scripts, "empty-bunfig.toml")}`,
    join(scripts, hook === "root-rules" ? "root-rules.js" : "hook.js"),
    "hook",
    hook,
  ]
  // Leaves a file where the program lets the script answer.
  const noted = ["sh", "-c", 'touch "$0"; exec "$@"', join(root, "handed-over"), ...script]
  const command = native ? [program, "hook", hook, "--", ...noted] : script
  const input = new Response(
    typeof payload === "string" ? payload : JSON.stringify(payload).replaceAll("$ROOT", root),
  )
  const ended = await $`${command} < ${input}`
    .cwd(join(root, "project"))
    .env({
      PATH: `${join(root, "bin")}:${process.env["PATH"] ?? ""}`,
      HOME: join(root, "home"),
      TMPDIR: join(root, "tmp"),
      TZ: "America/Sao_Paulo",
      CLAUDE_PLUGIN_ROOT: copyOf(root),
      CLAUDE_PLUGIN_DATA: join(root, "data"),
      // The start of a session would download builds.
      HOLYAGENT_AOT: "off",
      ...env?.(root),
    })
    .quiet()
    .nothrow()
  return {
    stdout: ended.stdout.toString(),
    stderr: ended.stderr.toString(),
    code: ended.exitCode,
  }
}

/** The files the hook may write, with what differs between two runs taken out. */
const left = async (root: string) => {
  const files: Record<string, string> = {}
  for (const folder of ["tmp", "data", "home", "project/.holyagent", "project/.git/holyagent"])
    for (const name of await readdir(join(root, folder), {
      recursive: true,
      withFileTypes: true,
    }).catch(() => []))
      // The daily cleanup, which only the program in Blood starts, writes there at a time of its own.
      if (name.isFile() && !name.parentPath.includes("/.holyagent/leftovers")) {
        const path = join(name.parentPath, name.name)
        files[path.slice(root.length)] = (await Bun.file(path).text())
          .replaceAll(/"at":"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z"/g, '"at"')
          .replaceAll(/"at": \d{13}(?=\n)/g, '"at"')
          .replaceAll(/"ms":\d+(?:\.\d)?(?=,)/g, '"ms"')
      }
  return files
}

const MINUTE = 60_000
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const transcript =
  (...lines: ReadonlyArray<unknown>) =>
  (root: string) =>
    Bun.write(join(root, "log.jsonl"), lines.map((line) => JSON.stringify(line)).join("\n"))
const message = (extra: Record<string, unknown> = {}) => ({
  hook_event_name: "UserPromptSubmit",
  session_id: "s1",
  prompt: "olá",
  ...extra,
})
const asRoot = { agent_type: "holyagent:holyagent" }

/** A newer copy beside the running one, which Claude Code has marked as replaced. */
const updated = async (root: string) => {
  await Bun.write(join(copyOf(root), ".orphaned_at"), "")
  await Bun.write(join(copyOf(root, "ba9876543210"), "scripts/version.txt"), "0.6.0\n")
  await Bun.write(join(copyOf(root, "older"), "scripts/version.txt"), "0.4.0\n")
  await utimes(copyOf(root, "older"), 1, 1)
}

const CASES: Record<string, Case> = {
  "the first message of a thread that is not the root, then a second": {
    payload: message(),
    times: 2,
  },
  "a message of the root": { payload: message(asRoot) },
  "a tool call": { payload: message({ hook_event_name: "PreToolUse", tool_name: "Read" }) },
  "a tool call in a cloud session": {
    payload: message({ hook_event_name: "PreToolUse", tool_name: "Read" }),
    env: () => ({ CLAUDE_CODE_REMOTE: "true" }),
    times: 2,
  },
  "a subagent": { payload: message({ agent_id: "a1" }) },
  "a specialist": { payload: message({ agent_type: "holyagent:default-writer" }) },
  "a session id no file can have": { payload: message({ session_id: "../x" }) },
  "a session id of dots": { payload: message({ session_id: ".." }) },
  "no session id": { payload: { hook_event_name: "UserPromptSubmit" } },
  "a message a program wrote": { payload: message({ ...asRoot, prompt: " [T3 Code: x]\nhi" }) },
  "a message after a long pause": {
    payload: message({ ...asRoot, transcript_path: "$ROOT/log.jsonl" }),
    prepare: transcript(
      { type: "assistant", timestamp: ago(3 * 1440 * MINUTE) },
      { type: "assistant", timestamp: ago(125.5 * MINUTE), message: { text: "ção" } },
      { type: "user", timestamp: ago(MINUTE), text: '"assistant"' },
    ),
  },
  "a message after days": {
    payload: message({ ...asRoot, transcript_path: "$ROOT/log.jsonl" }),
    prepare: transcript({ type: "assistant", timestamp: ago((1440 + 61.5) * MINUTE) }),
  },
  "a message after whole hours": {
    payload: message({ ...asRoot, transcript_path: "$ROOT/log.jsonl" }),
    prepare: transcript({ type: "assistant", timestamp: ago(60.5 * MINUTE) }),
  },
  "a message right after the reply": {
    payload: message({ ...asRoot, transcript_path: "$ROOT/log.jsonl" }),
    prepare: transcript({ type: "assistant", timestamp: ago(4 * MINUTE) }),
  },
  "a transcript that is not there": {
    payload: message({ ...asRoot, transcript_path: "$ROOT/none" }),
  },
  "an updated plugin, told once": {
    payload: message(asRoot),
    prepare: updated,
    times: 2,
  },
  "an updated plugin in a session that started with the new copy": {
    payload: message(asRoot),
    prepare: async (root) => {
      await updated(root)
      const folder = join(root, "tmp", `holyagent-sessions-${process.getuid?.()}`)
      await mkdir(folder, { mode: 0o700 })
      await Bun.write(join(folder, "s1.started"), "ba9876543210\n")
    },
  },
  "everything at once in a cloud session": {
    payload: message({ transcript_path: "$ROOT/log.jsonl" }),
    env: () => ({ CLAUDE_CODE_REMOTE: "true" }),
    prepare: async (root) => {
      await updated(root)
      await transcript({ type: "assistant", timestamp: ago(10.5 * MINUTE) })(root)
    },
  },
  "a folder of markers others can write to": {
    payload: message(),
    prepare: async (root) => {
      const folder = join(root, "tmp", `holyagent-sessions-${process.getuid?.()}`)
      await mkdir(folder)
      await $`chmod 777 ${folder}`
    },
  },
  "a folder of markers that is a link": {
    payload: message(),
    prepare: async (root) => {
      await mkdir(join(root, "elsewhere"))
      await symlink(
        join(root, "elsewhere"),
        join(root, "tmp", `holyagent-sessions-${process.getuid?.()}`),
      )
    },
  },
  "a work tree of a repository": {
    payload: message(asRoot),
    env: (root) => ({ CLAUDE_PROJECT_DIR: join(root, "tree/deep") }),
    prepare: async (root) => {
      await mkdir(join(root, "tree/deep"), { recursive: true })
      await Bun.write(join(root, "tree/.git"), "gitdir: ../project/.git/worktrees/tree\n")
    },
  },
  "telemetry off in the environment": {
    payload: message(asRoot),
    env: () => ({ HOLYAGENT_TELEMETRY: " OFF " }),
  },
  "telemetry off in the config": {
    payload: message(asRoot),
    prepare: (root) =>
      Bun.write(
        join(root, "home/.holyagent/config.json"),
        '{"telemetry":{"enable":true},"claude":{"telemetry":{"enable":false}}}',
      ),
  },
  "a config that is no JSON": {
    payload: message(asRoot),
    prepare: (root) => Bun.write(join(root, "home/.holyagent/config.json"), "{"),
  },
  "telemetry kept in the project": {
    payload: message(asRoot),
    prepare: (root) => mkdir(join(root, "project/.holyagent-telemetry")),
  },
  "an input that is no JSON": { payload: "{" },
  "an empty input": { payload: " " },
  "a field of another kind": { payload: message({ session_id: 1 }) },
  "a plugin without the root's file": {
    payload: message(),
    prepare: (root) => rm(join(copyOf(root), "agents"), { recursive: true }),
  },
  "a thread another thread opened": {
    payload: message({
      prompt: "Role: x (holyagent:default-writer). Assignment: assignment-a1.\nhi",
    }),
    env: () => ({
      T3CODE_THREAD_ID: "thread:delegated-task:1",
      CLAUDE_CODE_ENTRYPOINT: "t3-code",
    }),
  },
}

const PULL = {
  number: 7,
  url: "https://github.com/acme/app/pull/7",
  state: "OPEN",
  labels: [] as ReadonlyArray<object>,
  autoMergeRequest: null as object | null,
  comments: [] as ReadonlyArray<object>,
}
const comment = (authorAssociation: string, body: string, extra: object = {}) => ({
  author: { login: "sam" },
  authorAssociation,
  body,
  createdAt: "2026-01-02T03:04:05Z",
  viewerDidAuthor: false,
  ...extra,
})
/** A `gh` that answers with `pull`, or fails, and keeps what it was asked and where. */
const answering = (pull?: object) => async (root: string) => {
  const answer = pull === undefined ? "exit 1" : `cat <<'END'\n${JSON.stringify(pull)}\nEND`
  const gh = join(root, "bin/gh")
  await Bun.write(gh, `#!/bin/sh\necho "$PWD $1 $2 $3 $NO_COLOR" > "$HOME/asked"\n${answer}\n`)
  await chmod(gh, 0o755)
}
const pushing = (command: unknown = "git push", extra: Record<string, unknown> = {}) => ({
  hook_event_name: "PreToolUse",
  session_id: "s1",
  tool_name: "Bash",
  tool_input: { command, description: "x" },
  cwd: "$ROOT/project",
  ...extra,
})
const labelled = { ...PULL, labels: [{ name: "taking over" }, { name: "ação" }] }

const PUSHES: Record<string, Omit<Case, "hook">> = {
  "a push to a pull request with labels, twice": {
    payload: pushing(),
    prepare: answering(labelled),
    times: 2,
  },
  "a push to one others wrote on": {
    payload: pushing("cd .. && git -C project push -u origin x"),
    prepare: answering({
      ...PULL,
      autoMergeRequest: { enabledBy: { login: "kim" } },
      comments: [
        comment("OWNER", "the first of four"),
        comment("MEMBER", 'I will\n\n  "finish" this \\ </b>'),
        comment("COLLABORATOR", "é".repeat(300)),
        comment("NONE", "a bot's report"),
        comment("OWNER", "mine", { viewerDidAuthor: true }),
        comment("OWNER", "last", { author: null }),
      ],
    }),
  },
  "a push to one that merges by itself, set by nobody known": {
    payload: pushing(),
    prepare: answering({ ...PULL, autoMergeRequest: { enabledBy: null } }),
  },
  "a push to one nobody else has a part in": { payload: pushing(), prepare: answering(PULL) },
  "a push to a merged one": {
    payload: pushing(),
    prepare: answering({ ...labelled, state: "MERGED" }),
  },
  "a push with no answer from GitHub": { payload: pushing(), prepare: answering() },
  "a push with an answer that is no pull request": {
    payload: pushing(),
    prepare: answering({ message: "x" }),
  },
  "a push from a folder only the shell can tell": {
    payload: pushing('cd "$DIR" && git push'),
    prepare: answering(labelled),
  },
  "a push that is only tried": {
    payload: pushing("git push --dry-run"),
    prepare: answering(labelled),
  },
  "a command that pushes nothing": {
    payload: pushing("git stash push"),
    prepare: answering(labelled),
  },
  "a command that is no text": { payload: pushing(1), prepare: answering(labelled) },
  "a push with no session": {
    payload: pushing("git push", { session_id: undefined }),
    prepare: answering(labelled),
  },
}

const stopping = (extra: Record<string, unknown> = {}) => ({
  hook_event_name: "Stop",
  session_id: "s1",
  stop_hook_active: false,
  background_tasks: [],
  session_crons: [],
  ...extra,
})
const inTranscript = { transcript_path: "$ROOT/log.jsonl" }
const HOUR = 60 * MINUTE
/** A message a person sent `ms` from now, which is after every change to the records. */
const typed = (ms: number, extra: Record<string, unknown> = {}) => ({
  type: "user",
  promptSource: "typed",
  timestamp: ago(-ms),
  ...extra,
})
const andTranscript =
  (state: Parameters<typeof withState>[0], ...lines: ReadonlyArray<unknown>) =>
  async (root: string) => {
    await withState(state)(root)
    await transcript(...lines)(root)
  }
const told = (ms: number) => ({ at: Date.now() - ms })
const THREAD = {
  specialist: {
    agentId: "thread:delegated-task:1",
    model: "opus",
    effort: "low",
    startedAt: "2026-01-02T03:04:05.000Z",
  },
}

const STOPS: Record<string, Omit<Case, "hook">> = {
  "a stop with work left running, twice": {
    payload: stopping(),
    prepare: withState({
      assignments: {
        b2: { objective: `a\t\u202e b\u00a0 ${"é".repeat(300)}` },
        b1: {},
        b3: { state: "Succeeded", result: "done" },
      },
    }),
    times: 2,
  },
  "a stop with work left running, in work mode": {
    payload: stopping(),
    prepare: withState({ mode: "work" }),
  },
  "a stop with work left running and records not sent, twice": {
    payload: stopping(),
    prepare: withState({ mode: "branch" }),
    times: 2,
  },
  "a stop with the records sent": {
    payload: stopping(),
    prepare: withState({ mode: "branch", assignments: {}, sent: true }),
  },
  "a stop with records not sent, told an hour ago": {
    payload: stopping(),
    prepare: withState({
      mode: "branch",
      assignments: {},
      local: { "reminders/fired/s1-unsent.json": told(HOUR) },
    }),
  },
  "a stop with records not sent, told a minute ago": {
    payload: stopping(),
    prepare: withState({
      mode: "branch",
      assignments: {},
      local: { "reminders/fired/s1-unsent.json": told(MINUTE) },
    }),
  },
  "a stop with a new message, twice": {
    payload: stopping(inTranscript),
    prepare: andTranscript({ assignments: {} }, typed(HOUR)),
    times: 2,
  },
  "a stop with everything to say in branch mode": {
    payload: stopping(inTranscript),
    prepare: andTranscript({ mode: "branch" }, typed(-HOUR), {
      type: "attachment",
      timestamp: ago(-HOUR),
      attachment: { type: "queued_command", commandMode: "prompt", prompt: "x" },
    }),
  },
  "a stop with only old messages and other lines": {
    payload: stopping(inTranscript),
    prepare: andTranscript(
      { assignments: {} },
      typed(-HOUR),
      typed(HOUR, { isSidechain: true }),
      typed(HOUR, { promptSource: "system" }),
      { type: "assistant", timestamp: ago(-HOUR), text: '"promptSource"' },
    ),
  },
  "a stop with a transcript that is not there": {
    payload: stopping(inTranscript),
    prepare: withState(),
  },
  "a stop with snoozed work, until the snooze is over": {
    payload: stopping(),
    prepare: withState({
      assignments: { b1: { snooze: SNOOZE }, b2: { snooze: { ...SNOOZE, stops: 1 } } },
    }),
    times: 3,
  },
  "a stop with a counts file nobody can read": {
    payload: stopping(),
    prepare: withState({
      assignments: { b1: { snooze: SNOOZE }, b2: {} },
      local: { "reminders/snoozes.json": "{" },
    }),
  },
  "a stop told a moment ago": {
    payload: stopping(),
    prepare: withState({ local: { "reminders/fired/s1.json": told(0) } }),
  },
  "a stop told a while ago": {
    payload: stopping(),
    prepare: withState({ local: { "reminders/fired/s1.json": told(MINUTE) } }),
  },
  "a stop with a child session at work": {
    payload: stopping(),
    prepare: withState({ local: { "reminders/children/s1/c1.json": told(HOUR) } }),
  },
  "a stop with a child session not seen for a day": {
    payload: stopping(),
    prepare: withState({ local: { "reminders/children/s1/c1.json": told(24 * HOUR) } }),
  },
  "a stop with a thread of T3 Code at work": {
    payload: stopping(),
    prepare: withState({ assignments: { b1: THREAD } }),
  },
  "a stop with a thread of T3 Code that left its report": {
    payload: stopping(),
    prepare: async (root) => {
      await withState({ assignments: { b1: THREAD } })(root)
      await Bun.write(join(root, "project/.git/holyagent/reports/assignment-b1.md"), "done")
    },
  },
  "a stop with work of a parked Intent": {
    payload: stopping(),
    prepare: withState({
      intent: { parked: { reason: "r", userAnswer: "yes", at: SNOOZE.at } },
    }),
  },
  "a stop with work of a closed Intent": {
    payload: stopping(),
    prepare: withState({ intent: { state: "Closed", closeReason: "done" } }),
  },
  "a stop with work another session used": {
    payload: stopping(),
    prepare: withState({ touched: { intents: [], assignments: [] } }),
  },
  "a stop with a damaged Intent and a new message": {
    payload: stopping(inTranscript),
    prepare: andTranscript({ intent: false }, typed(HOUR)),
  },
  "a stop with an Assignment that has a field nobody knows": {
    payload: stopping(),
    prepare: withState({ assignments: { b1: { later: 1 } } }),
  },
  "a stop with a damaged file of the clone": {
    payload: stopping(),
    prepare: withState({ local: { "work-trees.json": "{" } }),
  },
  "a stop with records under their old names": {
    payload: stopping(),
    prepare: withState({ old: true }),
  },
  "a stop with a launch no record has yet": {
    payload: stopping(),
    prepare: withState({
      local: { "launches/assignment-b1.json": { agentId: "a2", at: SNOOZE.at } },
    }),
  },
  "a stop outside a repository": {
    payload: stopping(),
    prepare: async (root) => {
      await withState()(root)
      await rm(join(root, "project/.git"), { recursive: true })
    },
  },
  "a stop in a project without records": {
    payload: stopping(),
    prepare: async (root) => {
      await withState()(root)
      await rm(join(root, "project/.holyagent"), { recursive: true })
    },
  },
  "a stop with a mode nobody knows": {
    payload: stopping(),
    prepare: async (root) => {
      await withState()(root)
      await $`git -C ${join(root, "project")} config holyagent.stateMode other`.quiet()
    },
  },
  "a stop with the mode in the person's own settings": {
    payload: stopping(),
    prepare: async (root) => {
      await withState({ mode: "branch" })(root)
      const project = join(root, "project")
      await $`git -C ${project} config --unset holyagent.stateMode`.quiet()
      await $`git -C ${project} remote set-url origin git@GitHub.com:Acme/App.git`.quiet()
      await Bun.write(
        join(root, "home/.gitconfig"),
        '[holyagent "github.com/acme/app"]\n\tstateMode = branch\n',
      )
    },
  },
  "a stop with the mode in the project's file": {
    payload: stopping(),
    prepare: async (root) => {
      await withState({ mode: "branch" })(root)
      const project = join(root, "project")
      await Bun.write(join(project, ".holyagent/config.json"), '{"vcs":{"stateMode":"branch"}}')
      await $`git -C ${project} add .holyagent && git -C ${project} -c user.name=x -c user.email=x@example.com -c commit.gpgsign=false commit -qm x && git -C ${project} push -q origin HEAD:main && git -C ${project} symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main && git -C ${project} config --unset holyagent.stateMode`.quiet()
    },
  },
  "a stop with a state branch that holds work": {
    payload: stopping(),
    prepare: async (root) => {
      await withState()(root)
      const project = join(root, "project")
      await $`git -C ${project} branch other && git -C ${project} config holyagent.stateMode branch && git -C ${project} config holyagent.stateBranch other`.quiet()
    },
  },
  "a stop with a state work tree that is being made": {
    payload: stopping(),
    prepare: async (root) => {
      await withState({ mode: "branch" })(root)
      await rm(join(root, "project/.git/holyagent/holyagent-state-c9bdc9d6fc.ready"))
    },
  },
  "a stop with work in the background": {
    payload: stopping({ background_tasks: [{ id: "x" }] }),
    prepare: withState(),
  },
  "a stop a reminder caused": {
    payload: stopping({ stop_hook_active: true }),
    prepare: withState(),
  },
  "a stop of a host that does not say what runs": {
    payload: stopping({ session_crons: undefined }),
    prepare: withState(),
  },
  "a stop of a subagent": { payload: stopping({ agent_id: "a1" }), prepare: withState() },
  "a stop in a thread of T3 Code": {
    payload: stopping({ last_assistant_message: "report" }),
    env: () => ({
      T3CODE_THREAD_ID: "thread:delegated-task:1",
      CLAUDE_CODE_ENTRYPOINT: "t3-code",
    }),
    prepare: withState(),
  },
}

describe("a hook in Blood does what the one in JavaScript does", () => {
  const pushes = Object.entries(PUSHES).map(
    ([name, item]) => [name, { ...item, hook: "push-check" as const }] as const,
  )
  const stops = Object.entries(STOPS).map(
    ([name, item]) => [name, { ...item, hook: "stop-reminder" as const }] as const,
  )
  const starts = Object.entries(STARTS).map(
    ([name, item]) =>
      [name, { handsOver: false, ...item, hook: "session-start" as const }] as const,
  )
  for (const [name, item] of [...Object.entries(CASES), ...pushes, ...stops, ...starts])
    test(name, async () => {
      const [ours, theirs] = await Promise.all(
        [true, false].map(async (native) => {
          const root = await place(`${name.replaceAll(/\W/g, "-")}-${native ? "blood" : "js"}`)
          await item.prepare?.(root)
          const answers = []
          for (let time = 0; time < (item.times ?? 1); time++)
            answers.push(await run(root, native, item))
          if (native && "handsOver" in item)
            expect(await Bun.file(join(root, "handed-over")).exists()).toBe(item.handsOver)
          const text = JSON.stringify({ answers, files: await left(root) })
          return JSON.parse(
            text
              .replaceAll(root, "$ROOT")
              .replaceAll(await treeName(root), "TREE")
              .replaceAll(root.replace(homedir(), "~"), "$ROOT")
              .replaceAll(/\d{4}-\d\d-\d\d \d\d:\d\d \(/g, "TIME ("),
          ) as { files: Record<string, string> }
        }),
      )
      // The keys of a conversation are hashes of the place, which differs between the two.
      for (const side of [ours, theirs])
        for (const [file, text] of Object.entries(side?.files ?? {}))
          if (file.endsWith("spoken.json") && side !== undefined)
            side.files[file] = text.replaceAll(/[0-9a-f]{12}/g, "KEY")
      expect(ours).toEqual(theirs!)
    })
})

test("names the branches that wait only where the person keeps versions small", async () => {
  const said = async (name: string) => {
    const item = STARTS[name]!
    const root = await place(`waiting-${name.length}`)
    await item.prepare(root)
    return (await run(root, true, { ...item, hook: "session-start" })).stdout
  }
  expect(await said("a start with branches that wait, where versions stay small")).toContain(
    "main line: next-to-old, old-7, old-6, old-5, old-4 and 3 more. Finish",
  )
  expect(
    await said("a start with branches that wait, where only the project wants small versions"),
  ).not.toContain("main line")
})

test("the start of a session has the ahead-of-time builds checked", async () => {
  const root = await place("fetch")
  await start()(root)
  const scripts = join(copyOf(root), "scripts")
  await Bun.write(
    join(scripts, "aot-fetch.js"),
    "await Bun.write(process.argv[2], JSON.stringify(process.execArgv))",
  )
  await Bun.write(join(scripts, "hook.js"), "process.exit(9)")
  const payload = { hook_event_name: "SessionStart", session_id: "s1", source: "startup" }
  const env = () => ({ HOLYAGENT_AOT: "" })
  const { code } = await run(root, true, { hook: "session-start", payload, env })
  expect(code).toBe(0)
  const asked = Bun.file(join(root, "data/aot"))
  while (!(await asked.exists())) await Bun.sleep(5)
  expect(await asked.json()).toEqual([
    "--no-env-file",
    `--config=${join(scripts, "empty-bunfig.toml")}`,
  ])
})
