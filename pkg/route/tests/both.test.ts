import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from "bun:test"
import { mkdir, mkdtemp, realpath, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { $ } from "bun"
import { Effect, Schema } from "effect"

import {
  agyAgent,
  codexAgent,
  readyForSpecialists,
  t3TargetFor,
} from "../../core/src/api/host-route.ts"
import { Config, PiProvider } from "../../core/src/config/schema.ts"
import { launchedAgent } from "../../core/src/domain/host.ts"
import { RoleTask, routeFor } from "../../core/src/domain/route.ts"
import { recommendedPlace, t3Places } from "../../core/src/domain/t3-room.ts"
import { driverOf, T3_DRIVERS, type T3Host } from "../../core/src/domain/t3.ts"
import { enabledProviderRoute, routeModel, subagentModel } from "../../core/src/pi/provider.ts"
import { t3Providers } from "../../core/src/state/t3-providers.ts"
import { buildTrial } from "../../state/tests/build.ts"

// The place, the agent, the model and the effort that this package chooses against those that the
// JavaScript version does, for every role in many states of the plans in T3 Code.
const ROLES = RoleTask.literals
const SESSIONS = ["claude", "codex", "agy"] as const
const HOUR = 3_600_000

let trial: string
let remove: () => Promise<void>
beforeAll(async () => {
  ;({ trial, remove } = await buildTrial("route", ["state"]))
}, 300_000)
afterAll(() => remove())

let home: string
beforeEach(async () => {
  home = await realpath(await mkdtemp(join(tmpdir(), "holyagent-route-")))
})
afterEach(() => rm(home, { recursive: true, force: true, maxRetries: 5 }))

const run = async (...words: ReadonlyArray<string>) =>
  (await $`${trial} ${words}`.env({ HOME: home }).text())
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line) as unknown)

type Plans = Readonly<Record<string, number>>

/**
 * What the JavaScript version chooses, in the words of the trial; none where another program has to
 * be asked.
 */
const choice = (role: RoleTask, session: (typeof SESSIONS)[number], asked: string, plans: Plans) =>
  Effect.gen(function* () {
    const env = { HOME: home }
    const route = routeFor(role)
    const on = yield* readyForSpecialists(yield* t3Providers(env), route, env)
    const has = (driver: string) => on.some((provider) => provider.driver === driver)
    const priced = on.length < 2 ? {} : plans
    if (has("pi")) return null
    if (Object.keys(priced).length > 0 && priced["claude"] === undefined && has(T3_DRIVERS.claude))
      return null
    const places = t3Places(on, role, [], new Date(0), priced)
    const best = asked === "" ? recommendedPlace(places, role, driverOf(session)) : undefined
    const place = asked === "" ? best?.place : places.find(({ name }) => name === asked)
    const named = Object.keys(T3_DRIVERS).find((host) => host === asked) as T3Host | undefined
    if (asked !== "" && place === undefined && named === undefined) return null
    const host = place?.host ?? named ?? session
    const { agent, note } = {
      note: undefined,
      ...(host === "codex"
        ? yield* codexAgent(route, env)
        : host === "agy"
          ? yield* agyAgent(route, env)
          : { agent: launchedAgent(host, route.baseAgent) }),
    }
    const own = host === "pi" ? {} : yield* t3TargetFor(host, session, agent, route.tier, env)
    return {
      role,
      session,
      asked,
      places: places.map((each) => ({
        name: each.name,
        host: each.host,
        driver: each.driver,
        left: each.left,
        pace: each.pace,
        cuts: each.cutsWork,
        takes: each.use,
        limits: each.limits.map(({ label, left, gone, resetsAt }) => ({
          label,
          left,
          gone,
          resets: resetsAt,
        })),
      })),
      host,
      name: place?.name,
      reason:
        asked === "" ? (best?.reason ?? "no plan has room for this work") : "you asked for it",
      agent,
      note,
      target: { ...own, ...place?.target },
    }
  })

/** Chooses for every role, session and name on both sides, with these files in the home folder. */
const both = async (
  files: Readonly<Record<string, string>>,
  plans: Plans,
  asked: ReadonlyArray<string>,
) => {
  await rm(home, { recursive: true, force: true })
  await mkdir(home)
  for (const [name, text] of Object.entries(files)) await Bun.write(join(home, name), text)
  const blood = await run(JSON.stringify(ROLES), JSON.stringify(asked), JSON.stringify(plans))
  const javascript = await Effect.runPromise(
    Effect.forEach(
      ROLES.flatMap((role) =>
        SESSIONS.flatMap((session) => asked.map((name) => [role, session, name] as const)),
      ),
      ([role, session, name]) => choice(role, session, name, plans),
    ),
  )
  const plain = (value: unknown): unknown =>
    JSON.parse(
      JSON.stringify(value, (_, item: unknown) => (item === null ? undefined : item)) ?? "null",
    )
  expect(blood.map(plain)).toEqual(javascript.map(plain))
  return blood as ReadonlyArray<{
    readonly name: string | null
    readonly reason: string
    readonly note: string | null
  } | null>
}

const KINDS = ["reader", "writer", "visual", "inspector"]
const profile = (model: string) =>
  `# made\nname = "x"\ndeveloper_instructions = """\nmodel = "no"\n"""\nmodel = "${model}"\nmodel_reasoning_effort = "xhigh"\n[more]\nmodel = "other"\n`
const agyFolder = `.t3/userdata/providers/antigravity/${"0a".repeat(32)}/config/plugins/holyagent/agents`

/** The agents that setup has for Codex and `agy`, of these tiers. */
const agents = (tiers: ReadonlyArray<string>) =>
  Object.fromEntries(
    tiers.flatMap((tier) =>
      KINDS.flatMap((kind) => [
        [`.codex/agents/holyagent-${tier}-${kind}.toml`, profile(`model-of-${tier}`)],
        [`${agyFolder}/holyagent-${tier}-${kind}.md`, "agent"],
      ]),
    ),
  )

/** The settings of T3 Code with `limits` of its providers, by the id of the account. */
const t3 = (accounts: Readonly<Record<string, readonly [driver: string, usage: unknown]>>) => ({
  ".t3/userdata/settings.json": JSON.stringify({
    providerInstances: {
      claudeAgent: { driver: "claudeAgent", enabled: "claudeAgent" in accounts },
      codex: { driver: "codex", enabled: "codex" in accounts },
      ...Object.fromEntries(
        Object.entries(accounts).map(([id, [driver]]) => [
          id,
          { driver, config: { enabled: true } },
        ]),
      ),
    },
  }),
  ...Object.fromEntries(
    Object.entries(accounts).map(([id, [, usage]]) => [
      `.t3/caches/${id}.json`,
      JSON.stringify({ account: "somebody", usageLimits: usage }),
    ]),
  ),
})
const at = (hours: number) => new Date(hours * HOUR).toISOString()

/** Numbers that are the same at each run. */
const numbers = (seed: number) => {
  let state = seed
  return (below: number) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff
    return (state >>> 8) % below
  }
}

/** A limit as one of the providers says it, with something missing now and then. */
const limit = (pick: (below: number) => number) => {
  const [label, more, hours] = [
    ["Weekly", { kind: "weekly" }, 168],
    ["5h limit", { windowDurationMins: 300 }, 5],
    ["Session", {}, 5],
    ["Claude and GPT weekly", { id: "3p-weekly" }, 168],
    ["Weekly", { id: "gemini-weekly" }, 168],
    ["Opus daily", { kind: "daily" }, 24],
    ["Monthly plan", {}, 720],
    ["Weekly", { modelIds: ["gemini-helium", "claude-opus-5-5"] }, 168],
    ["Usage", { providerIds: ["claude"] }, 0],
    ["Extra credits", {}, 0],
  ][pick(10)] as [string, object, number]
  const left = pick(120) / 100
  return {
    label,
    ...more,
    usedPercent: [0, 100, pick(100), pick(1000) / 10, 78 + pick(20)][pick(5)],
    ...(pick(8) === 0 ? {} : { resetsAt: at((hours || 10) * left - (pick(12) === 0 ? hours : 0)) }),
  }
}

test("chooses the same for every role in many states of the plans", async () => {
  const pick = numbers(7)
  const seen = new Set<string>()
  for (let round = 0; round < 120; round += 1) {
    const usage = () =>
      pick(8) === 0
        ? undefined
        : {
            checkedAt: pick(10) === 0 ? "a while ago" : at(-[0, 0.2, 0.9, 1, 5][pick(5)]!),
            windows: Array.from({ length: pick(4) }, () => limit(pick)),
          }
    const drivers = {
      claudeAgent: "claudeAgent",
      codex: "codex",
      antigravity: "antigravity",
      grok: "grok",
      second: "codex",
    }
    const accounts = Object.fromEntries(
      Object.entries(drivers)
        .filter(() => pick(4) !== 0)
        .map(([id, driver]) => [id, [driver, usage()] as const]),
    )
    const plans: Plans = [
      {},
      {},
      { claude: 100, codex: 20 },
      { claude: 20, codex: 200, agy: 20, "agy/claude": 5, grok: 30 },
      { codex: 20 },
    ][pick(5)]!
    const told = await both(
      { ...agents(["light", "default", "heavy"].slice(pick(6) === 0 ? 1 : 0)), ...t3(accounts) },
      plans,
      [
        "",
        ...(round % 10 === 0
          ? ["claude", "codex", "agy", "grok", "second", "agy/claude", "nobody"]
          : []),
      ],
    )
    for (const each of told) seen.add(each?.reason ?? "unknown")
  }
  // Every way to a choice was taken.
  expect(seen.size).toBe(8)
}, 120_000)

test("reads the settings and the agents that are there as the JavaScript version does", async () => {
  const usage = { checkedAt: at(0), windows: [{ label: "Weekly", usedPercent: 10 }] }
  const all = t3({ claudeAgent: ["claudeAgent", usage], codex: ["codex", usage] })
  const settings = ".t3/userdata/settings.json"
  const earlier = Object.fromEntries(
    ROLES.flatMap((role) => {
      const name = `holyagent-${role.toLowerCase().replace(".", "-")}`
      return [
        [`.codex/agents/${name}.toml`, "model = 'plain'\n"],
        [`.gemini/config/plugins/holyagent/agents/${name}.md`, "agent"],
      ]
    }),
  )
  const asked = ["", "claude", "codex", "agy"]
  await both({}, {}, asked)
  await both(agents(["light", "default", "heavy"]), {}, asked)
  const told = await both({ ...all, ...earlier }, {}, asked)
  expect(told.some((each) => each?.note != null)).toBe(true)
  for (const text of [
    "{",
    "{}",
    "null",
    '{"providerInstances":{}}',
    '{"providerInstances":{"codex":{"driver":"codex","enabled":"no"},"x":{"driver":"claudeAgent"}}}',
    '{"providerInstances":{"codex":{"driver":"codex","config":{"enabled":false,"token":"t"}},"a1":{"driver":"antigravity","enabled":true}}}',
    '{"providerInstances":{"pi":{"driver":"pi","enabled":true}}}',
  ])
    await both({ ...all, ...agents(["light", "default", "heavy"]), [settings]: text }, {}, asked)
  for (const text of [
    "",
    "[]",
    '{"usageLimits":{"checkedAt":"1970-01-01T00:00:00Z","windows":[{"label":"Weekly"}]}}',
  ])
    await both(
      { ...all, ...agents(["light", "default", "heavy"]), ".t3/caches/codex.json": text },
      {},
      asked,
    )
}, 60_000)

test("runs each role on Pi on the same model", async () => {
  const told = await run("pi", JSON.stringify(ROLES), JSON.stringify(PiProvider.literals))
  expect(told).toEqual(
    ROLES.flatMap((role) =>
      PiProvider.literals.flatMap((provider) =>
        [false, true].map((fast) => {
          const config = Schema.decodeUnknownSync(Config)({ pi: { provider } })
          const route = fast
            ? enabledProviderRoute(role, provider, undefined, false, "fast")
            : routeModel(config, role)
          return { role, provider, fast, model: subagentModel(route), effort: route.thinking }
        }),
      ),
    ),
  )
})
