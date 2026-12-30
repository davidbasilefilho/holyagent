import { chmod, mkdir, realpath, rm } from "node:fs/promises"
import { join } from "node:path"

import { $ } from "bun"

import { userSettingsDefaults } from "../../../pkg/core/src/setup/settings.ts"
import { type Mode, type State, stateFolder, withState } from "./state.ts"

const AT = "2026-01-02T03:04:05.000Z"
const DAY = 86_400_000
const CHILD = "thread:delegated-task:1"

/** Settings with everything the setup writes, but for the key `without`. */
const settingsWithout = (without?: string) => {
  const settings: Record<string, unknown> = {}
  for (const { path, value } of userSettingsDefaults("5m", { historyDays: 30 })) {
    if (path.join(".") === without) continue
    let at = settings
    for (const key of path.slice(0, -1)) at = (at[key] ??= {}) as Record<string, unknown>
    at[path.at(-1) ?? ""] = value
  }
  return settings
}

const settingsFile = (root: string) => join(root, "home/.claude/settings.json")

/** Makes a place a machine whose setup is complete. */
const setUp = async (root: string) => {
  await Bun.write(settingsFile(root), JSON.stringify(settingsWithout()))
  await Bun.write(join(root, "home/.holyagent/config.json"), '{"telemetry":{"enable":true}}')
  await Bun.write(join(root, "bin/ctx7"), "#!/bin/sh\n")
  await chmod(join(root, "bin/ctx7"), 0o755)
}

/** The name of a file about the work tree of a place's project. */
export const treeName = async (root: string) => {
  const tree = await realpath(join(root, "project")).catch(() => root)
  return new Bun.CryptoHasher("sha1").update(tree).digest("hex").slice(0, 16)
}

/** A clone that a command of HolyAgent has used before, so nothing in it has to be made. */
const used = async (root: string, mode: Mode = "local") => {
  const project = join(root, "project")
  if (mode === "local") await $`echo /.holyagent/ >> ${project}/.git/info/exclude`.quiet()
  if (mode !== "branch") return
  await Bun.write(join(project, ".git/holyagent/migrated", await treeName(root)), "")
}

const repository = async (root: string) => {
  await $`git init -q ${join(root, "project")}`.quiet()
  await used(root)
}

type Prepare = (root: string) => Promise<unknown>

/** Makes a place a machine in use: set up, with a project that has an open Intent. */
export const start =
  (state: State = {}, ...more: ReadonlyArray<Prepare>): Prepare =>
  async (root) => {
    await setUp(root)
    await withState(state)(root)
    await used(root, state.mode)
    for (const prepare of more) await prepare(root)
  }

/** More Intents beside `intent-a1`, by their short ids. */
const intents =
  (others: Record<string, Record<string, unknown>>, mode?: Mode): Prepare =>
  async (root) => {
    for (const [id, extra] of Object.entries(others))
      await Bun.write(
        join(stateFolder(root, mode), `intents/${id}/intent.json`),
        `${JSON.stringify({ id: `intent-${id}`, slug: "", objective: `Do ${id}`, requirements: [], revision: 1, state: "Open", createdAt: AT, ...extra })}\n`,
      )
  }

const inUse =
  (id: string): Prepare =>
  async (root) =>
    Bun.write(
      join(stateFolder(root), `local/active-intent/${await treeName(root)}.json`),
      JSON.stringify({ intentId: `intent-${id}` }),
    )

const starting = (source = "startup", extra: Record<string, unknown> = {}) => ({
  hook_event_name: "SessionStart",
  session_id: "s1",
  source,
  cwd: "$ROOT/project",
  ...extra,
})
const asRoot = { agent_type: "holyagent:holyagent" }

const GOAL = {
  criteria: [
    { id: "c1", text: "faster", source: "user", kind: "metric", target: "10 ms", stretch: "5 ms" },
    { id: "c2", text: "a, b: c", source: "addition", why: "guardrail", kind: "check" },
  ],
  issued: 2,
  assumptions: ["one"],
}
const BASELINE = { summary: "114 ms", evidence: "a run", sha: "abc", revision: 1, at: AT }
const specialist = (extra: object) => ({ specialist: { startedAt: AT, ...extra } })
/** Work in every state and with every way a launch was ever recorded. */
const WORK = {
  b1: {
    role: { name: "Kim", kind: "writer", focus: "the port" },
    objective: `a\u00a0 b\n${"é😀".repeat(200)}`,
    ...specialist({ agentId: "a1", model: "opus", effort: "low", tier: "default", kind: "writer" }),
  },
  b2: specialist({ direct: true, model: "opus", effort: "low" }),
  b3: specialist({ agentId: "pi:1", model: "opus", effort: "low", tier: "heavy", kind: "reader" }),
  b4: specialist({
    agentId: "0190a0b0-1111-2222-3333-444455556666",
    model: "opus",
    effort: "low",
  }),
  b5: specialist({ agentId: "t", host: "codex", tier: "default", kind: "reader" }),
  b6: specialist({ agentId: "x".repeat(100), host: "pi", model: "openai/gpt" }),
  b7: { state: "Succeeded", result: "done" },
  b8: { state: "Ready", specialist: undefined, intentRevision: 2 },
}
const inT3Code = { T3CODE_THREAD_ID: "thread-1", CLAUDE_CODE_ENTRYPOINT: "t3-code" }
const asChild = () => ({ ...inT3Code, T3CODE_THREAD_ID: CHILD })
/** The marker the first message of a thread leaves when it named an Assignment. */
const dispatched: Prepare = async (root) => {
  const folder = join(root, "tmp", `holyagent-sessions-${process.getuid?.()}`)
  await mkdir(folder, { mode: 0o700 })
  const name = new Bun.CryptoHasher("sha256").update(CHILD).digest("hex").slice(0, 32)
  await Bun.write(join(folder, `${name}.thread`), "holyagent:default-writer\nassignment-b1\n")
}
const settings =
  (change: (now: Record<string, unknown>) => unknown): Prepare =>
  async (root) => {
    const now = await Bun.file(settingsFile(root)).json()
    await Bun.write(settingsFile(root), JSON.stringify(change(now) ?? now))
  }
const config =
  (text: string): Prepare =>
  (root) =>
    Bun.write(join(root, "home/.holyagent/config.json"), text)
const git =
  (...args: ReadonlyArray<string>): Prepare =>
  (root) =>
    $`git -C ${join(root, "project")} ${args}`.quiet()

/** Claude Code's records of a plugin at `installed`, whose marketplace is at another commit. */
const behind =
  (installed: string | undefined, scope = "user"): Prepare =>
  async (root) => {
    const plugins = join(root, "claude/plugins")
    const market = join(plugins, "marketplaces/holyagent")
    await $`git init -q ${market} && git -C ${market} -c user.name=x -c user.email=x@example.com -c commit.gpgsign=false commit -q --allow-empty -m x --date 2026-01-02T03:04:05Z`
      .env({ ...process.env, GIT_COMMITTER_DATE: "2026-01-02T03:04:05Z" })
      .quiet()
    const head = (await $`git -C ${market} rev-parse HEAD`.text()).trim()
    const install = {
      scope,
      installPath: join(root, "elsewhere"),
      projectPath: join(root, "project"),
      gitCommitSha: installed ?? head,
    }
    await Bun.write(
      join(plugins, "installed_plugins.json"),
      JSON.stringify({ version: 2, plugins: { "holyagent@holyagent": [install] } }),
    )
    await Bun.write(
      join(plugins, "known_marketplaces.json"),
      JSON.stringify({
        holyagent: { source: { source: "github", repo: "x/y" }, installLocation: market },
      }),
    )
  }

/** The person's config with small versions on. */
const SMALL = '{"telemetry":{"enable":true},"intents":{"smallVersions":true}}'
/**
 * Branches beside the main line: `old-1` to `old-7` and `next-to-old` with work of long ago, `new`
 * with work of now alone, and `same` with none of its own, each in a work tree, and `merged` with
 * work of long ago in none.
 */
const branches: Prepare = async (root) => {
  const commit = async (branch: string, from: string, date?: string) => {
    await git("checkout", "-q", "-b", branch, from)(root)
    await $`git -C ${join(root, "project")} -c user.name=x -c user.email=x@example.com -c commit.gpgsign=false commit -q --allow-empty -m ${branch}`
      .env({
        ...process.env,
        ...(date === undefined ? {} : { GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }),
      })
      .quiet()
  }
  await git("branch", "-M", "main")(root)
  for (let i = 1; i <= 7; i++) await commit(`old-${i}`, "main", `2026-01-0${i}T03:04:05Z`)
  await commit("next-to-old", "old-1")
  await commit("new", "main")
  await git("branch", "same", "main")(root)
  await commit("merged", "main", "2026-01-09T03:04:05Z")
  await git("checkout", "-q", "main")(root)
  for (const branch of [
    "next-to-old",
    "new",
    "same",
    ...[1, 2, 3, 4, 5, 6, 7].map((i) => `old-${i}`),
  ])
    await git("worktree", "add", "-q", join(root, "trees of work", branch), branch)(root)
}

/** A start of a session; the comparison in hooks.test.ts has the meaning of each field. */
export interface Start {
  readonly payload: unknown
  readonly env?: (root: string) => Record<string, string>
  readonly prepare: Prepare
  readonly times?: number
  /** The hook in JavaScript answers for the program in Blood. */
  readonly handsOver?: true
}

const plain = (prepare: Prepare, extra: Partial<Start> = {}): Start => ({
  payload: starting(),
  prepare,
  ...extra,
})
const resumed = (prepare: Prepare, extra: Partial<Start> = {}): Start => ({
  payload: starting("resume"),
  prepare,
  ...extra,
})
const ofRoot = { payload: starting("startup", asRoot) }

/** The starts that both programs have to answer alike, by what is special in them. */
export const STARTS: Record<string, Start> = {
  "a start with work, twice": plain(start({ assignments: WORK }), { times: 2 }),
  "a start with work, in work mode": plain(start({ mode: "work", assignments: WORK })),
  "a start with work, in branch mode": plain(start({ mode: "branch", assignments: WORK })),
  "a start of the root": plain(start({ assignments: WORK }), ofRoot),
  "a session resumed": resumed(
    start({
      assignments: WORK,
      intent: { requirements: ["one", "two: 2"], status: "half\ndone", goal: GOAL },
    }),
  ),
  "a session compacted, in branch mode": plain(
    start({
      mode: "branch",
      assignments: WORK,
      intent: { requirements: ["one"], goal: { ...GOAL, baseline: BASELINE } },
    }),
    { payload: starting("compact", asRoot) },
  ),
  "a session cleared": plain(start(), { payload: starting("clear") }),
  "a session with no id": plain(start(), {
    payload: starting("startup", { session_id: undefined }),
  }),
  "a session resumed with requirements that do not fit": resumed(
    start({
      assignments: WORK,
      intent: { requirements: Array.from({ length: 60 }, (_, i) => `${i} ${"é".repeat(300)}`) },
    }),
  ),
  "a session resumed with a status and requirements that do not fit": resumed(
    start({
      assignments: WORK,
      intent: {
        status: "s".repeat(3000),
        requirements: Array.from({ length: 60 }, (_, i) => `${i} ${"r".repeat(300)}`),
      },
    }),
  ),
  "a session resumed with a goal that never fits": resumed(
    start({
      intent: {
        status: "at work",
        requirements: ["r"],
        goal: { ...GOAL, assumptions: [], baseline: { ...BASELINE, summary: "b".repeat(12_000) } },
      },
    }),
  ),
  "a start with many Intents": plain(
    start(
      {},
      intents({
        c1: { ship: "0.10.0", createdAt: new Date(Date.now() - 6.5 * DAY).toISOString() },
        c2: { ship: "0.9.0", objective: "o".repeat(500) },
        c3: { ship: "future", parked: { reason: "wait\nfor it", userAnswer: "yes", at: AT } },
        c4: { ship: "whenever", createdAt: "2026-02-02T03:04:05.000Z" },
        c5: {},
        c6: { state: "Closed", closeReason: "done" },
        c7: { ship: "0.9.0" },
      }),
      inUse("c2"),
      config('{"telemetry":{"enable":true},"intents":{"requireShip":true}}'),
    ),
    { env: () => ({ CLAUDE_CODE_SESSION_ID: "s1" }) },
  ),
  "a start with more Intents than fit": plain(
    start(
      {},
      intents(
        Object.fromEntries(
          Array.from({ length: 30 }, (_, i) => [`d${i + 10}`, { objective: "é ".repeat(400) }]),
        ),
      ),
      (root) =>
        Bun.write(join(root, "project/.holyagent/config.json"), '{"intents":{"requireShip":true}}'),
    ),
    { env: () => inT3Code },
  ),
  "a start with branches that wait, where versions stay small": plain(
    start({ mode: "branch", assignments: WORK }, branches, config(SMALL)),
    { env: () => inT3Code },
  ),
  "a start with branches that wait, where only the project wants small versions": plain(
    start({}, branches, (root) =>
      Bun.write(join(root, "project/.holyagent/config.json"), '{"intents":{"smallVersions":true}}'),
    ),
  ),
  "a start with the session's own Intent": plain(
    start(
      { local: { "active-intent/session-s2.json": { intentId: "intent-c1" } } },
      intents({ c1: {} }),
      inUse("a1"),
    ),
    { env: () => ({ CLAUDE_CODE_SESSION_ID: "s2" }) },
  ),
  "a session resumed with no Intent in use": resumed(start({}, intents({ c1: {} }))),
  "a start with only closed Intents": plain(
    start({ intent: { state: "Closed", closeReason: "done" }, assignments: {} }),
  ),
  "a session resumed with only closed Intents": resumed(
    start({ intent: { state: "Closed", closeReason: "done" }, assignments: {} }),
  ),
  "a start in a project without records": plain(async (root) => {
    await setUp(root)
    await repository(root)
  }),
  "a start of the root in a project whose mode is chosen": plain(async (root) => {
    await setUp(root)
    await repository(root)
    await git("config", "holyagent.stateMode", "local")(root)
  }, ofRoot),
  "a start in a clone that knows a state branch": plain(
    start({ mode: "branch", sent: true }, async (root) => {
      await git("worktree", "remove", "--force", join(stateFolder(root, "branch"), ".."))(root)
      await git("config", "--unset", "holyagent.stateMode")(root)
      await used(root)
    }),
  ),
  "a start in branch mode with no Intent": plain(
    start({ mode: "branch", assignments: {} }, (root) =>
      rm(join(stateFolder(root, "branch"), "intents"), { recursive: true }),
    ),
  ),
  "a start outside a repository": plain(async (root) => {
    await setUp(root)
    await rm(join(root, "project/.git"), { recursive: true })
  }),
  "a start with a file for the variables": plain(start(), {
    env: (root) => ({ CLAUDE_ENV_FILE: join(root, "data/env.sh") }),
  }),
  "a start with a plugin behind its marketplace": plain(start({}, behind("0123456789abcdef"))),
  "a start with a plugin of the project behind its marketplace": plain(
    start({}, behind("0123456789abcdef", "project")),
  ),
  "a start with a plugin where its marketplace is": plain(start({}, behind(undefined))),
  "a start in a thread of T3 Code": plain(start(), { env: () => inT3Code }),
  "a session resumed in a thread of T3 Code": plain(start({ assignments: WORK }), {
    payload: starting("resume", asRoot),
    env: () => inT3Code,
  }),
  "a session compacted in a thread of T3 Code": plain(start({ assignments: WORK }), {
    payload: starting("compact", asRoot),
    env: () => inT3Code,
  }),
  "a start of the root in a thread of T3 Code": plain(start(), { ...ofRoot, env: () => inT3Code }),
  "a start of a thread another one opened": plain(start({}, dispatched), { env: asChild }),
  "a specialist's thread resumed": resumed(start({}, dispatched), { env: asChild }),
  "a thread another one opened, resumed with no Assignment": resumed(start(), { env: asChild }),
  "a start with the telemetry sent by a job": plain(
    start(
      {},
      config('{"telemetry":{"enable":true,"autosync":true,"syncInterval":15}}'),
      (root) =>
        Bun.write(
          join(root, "home/.holyagent/telemetry/schedule.json"),
          JSON.stringify({ minutes: 15, bun: process.execPath }),
        ),
      (root) => Bun.write(join(root, "home/.holyagent/telemetry/remote.json"), '{"url":"x"}'),
      (root) => Bun.write(join(root, "data/telemetry/.git/config"), '[remote "origin"]\n'),
    ),
  ),
  "a start with the telemetry off": plain(start({}, config("{}")), {
    env: () => ({ HOLYAGENT_TELEMETRY: "off" }),
  }),

  "a start in a cloud session": plain(start(), {
    env: () => ({ CLAUDE_CODE_REMOTE: "true" }),
    handsOver: true,
  }),
  "a start with a damaged Intent": plain(start({ intent: false }), { handsOver: true }),
  "a start of the root with a damaged Intent": plain(start({ intent: false }), {
    ...ofRoot,
    handsOver: true,
  }),
  "a session resumed with a damaged Assignment, in branch mode": resumed(
    start({ mode: "branch", assignments: { b1: { later: 1 } } }),
    { handsOver: true },
  ),
  "a start with a damaged file of the clone": plain(start({ local: { "work-trees.json": "{" } }), {
    handsOver: true,
  }),
  "a start with records under their old names": plain(start({ old: true }), { handsOver: true }),
  "a start with a launch no record has yet": plain(
    start({ local: { "launches/assignment-b1.json": { agentId: "a2", at: AT } } }),
    { handsOver: true },
  ),
  "a start in a clone nothing hid the records in": plain(
    async (root) => {
      await setUp(root)
      await withState()(root)
    },
    { handsOver: true, times: 2 },
  ),
  "a start in branch mode with no work tree for the records": plain(
    async (root) => {
      await setUp(root)
      await repository(root)
      await git("config", "holyagent.stateMode", "branch")(root)
    },
    { handsOver: true },
  ),
  "a start with a mode nobody knows": plain(
    start({}, git("config", "holyagent.stateMode", "other")),
    { handsOver: true },
  ),
  "a start with records of HolyClaude": plain(
    async (root) => {
      await setUp(root)
      await repository(root)
      await Bun.write(join(root, "project/.holyclaude/state.json"), "{}")
    },
    { handsOver: true },
  ),
  "a start before the setup": plain(withState(), { handsOver: true }),
  "a start without ctx7": plain(
    start({}, (root) => rm(join(root, "bin/ctx7"))),
    { handsOver: true },
  ),
  "a start with a longer context for a model": plain(
    start(
      {},
      settings((now) => {
        now["modelSettings"] = {
          ...(now["modelSettings"] as object),
          "claude-opus-5-6": { autoCompactWindow: 900_000 },
        }
      }),
    ),
    { handsOver: true },
  ),
  "a start with a job that failed": plain(
    start({}, config('{"telemetry":{"enable":true,"autosync":true}}'), (root) =>
      Bun.write(join(root, "home/.holyagent/telemetry/schedule-failed"), "no cron"),
    ),
    { env: () => ({ HOLYAGENT_TELEMETRY: "" }), handsOver: true },
  ),
  // The program has the keys as a list of its own, which has to have each one of the setup's.
  ...Object.fromEntries(
    userSettingsDefaults("5m", { historyDays: 30 })
      .map(({ path }) => path.join("."))
      // Nobody is told of this one.
      .filter((key) => key !== "env.CLAUDE_CODE_ENABLE_TOKEN_USAGE_ATTACHMENT")
      .map((key) => [
        `a start without the setting ${key}`,
        plain(
          start(
            {},
            settings(() => settingsWithout(key)),
          ),
          { handsOver: true },
        ),
      ]),
  ),
}
