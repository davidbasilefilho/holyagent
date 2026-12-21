import { afterEach, describe, expect, test } from "bun:test"
import { join } from "node:path"

import { Config } from "@holyagent/core/config/schema.ts"
import {
  councilReport,
  councilRows,
  memberLaunch,
  reviewRowOf,
} from "@holyagent/core/council/members.ts"
import { CODEX_ROUTES, screenRoute } from "@holyagent/core/pi/codex/routes.ts"
import { Effect, Schema } from "effect"

import { councilDoctorLines } from "../src/council/doctor.ts"
import {
  candidates,
  eligibility,
  LOGIN_COMMANDS,
  memberStatuses,
  sessionRoot,
} from "../src/council/eligibility.ts"
import { fakeShell } from "./setup-fixture.ts"
import { cleanup, put, scratch } from "./vcs-fixtures.ts"

afterEach(cleanup)

const config = (input: unknown = {}) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(input))

describe("a member's model", () => {
  test("Claude Code resolves through its tiers, the root row being the root's heavy model", async () => {
    const base = await config()
    expect(memberLaunch(base, "claude", { role: "opine" })).toEqual({
      host: "claude",
      provider: "anthropic",
      model: "opus",
      effort: "high",
      profile: "normal",
    })
    expect(
      memberLaunch(base, "claude", { role: "delegate", roleTask: "Worker.implementation" }),
    ).toMatchObject({ model: "sonnet", effort: "xhigh" })
    expect(memberLaunch(base, "claude", { role: "delegate", roleTask: "Explorer.map" }).model).toBe(
      "haiku",
    )
  })

  test("Pi resolves through pi.routes and the provider the config selects, openai-codex included", async () => {
    const base = await config({
      pi: {
        provider: "openai-codex",
        profile: "fast",
        routes: { "Reviewer.code": { model: "gpt-6.1-terra", thinking: "medium" } },
      },
    })
    expect(memberLaunch(base, "pi", { role: "opine" })).toEqual({
      host: "pi",
      provider: "openai-codex",
      model: "gpt-6.3-astra",
      effort: "xhigh",
      profile: "fast",
    })
    // A review of implementation work is a Reviewer.code row, which the config overrides.
    expect(
      memberLaunch(base, "pi", { role: "review", roleTask: "Worker.implementation" }),
    ).toMatchObject({ provider: "openai-codex", model: "gpt-6.1-terra", effort: "medium" })
    // The same member with the default provider takes that provider's own models.
    expect(memberLaunch(await config(), "pi", { role: "opine" })).toMatchObject({
      provider: "kimi-coding",
      model: "k3.1-pro",
    })
  })

  test("Codex resolves through its own route table", async () => {
    const base = await config()
    expect(memberLaunch(base, "codex", { role: "opine" })).toEqual({
      host: "codex",
      provider: "openai",
      model: "gpt-6.3-astra",
      effort: "xhigh",
      profile: "normal",
    })
    expect(
      memberLaunch(base, "codex", { role: "delegate", roleTask: "Explorer.map" }),
    ).toMatchObject({ model: CODEX_ROUTES["Explorer.map"].model, effort: "medium" })
  })

  test("a review takes the Reviewer row of the work, visual work its visual reviewer, other work the code reviewer", () => {
    expect(reviewRowOf("Reviewer.security")).toBe("Reviewer.security")
    expect(reviewRowOf("Worker.visual")).toBe("Reviewer.visual")
    expect(reviewRowOf("Worker.implementation")).toBe("Reviewer.code")
    expect(reviewRowOf("Explorer.map")).toBe("Reviewer.code")
  })

  test("a review and a delegation of the same work differ when their rows do", async () => {
    const base = await config()
    const delegate = memberLaunch(base, "codex", { role: "delegate", roleTask: "Worker.visual" })
    const review = memberLaunch(base, "codex", { role: "review", roleTask: "Worker.visual" })
    expect(delegate.model).toBe(CODEX_ROUTES["Worker.visual"].model)
    expect(review.model).toBe(CODEX_ROUTES["Reviewer.visual"].model)
  })
})

describe("the council list", () => {
  test("a screen Assignment's delegate runs on the screen route, and its review does not", async () => {
    const base = await config()
    const screen = { roleTask: "Explorer.map", screen: true } as const
    expect(memberLaunch(base, "codex", { role: "delegate", ...screen })).toMatchObject({
      model: screenRoute(CODEX_ROUTES["Explorer.map"]).model,
      effort: "medium",
    })
    expect(screenRoute(CODEX_ROUTES["Explorer.map"]).model).not.toBe(
      CODEX_ROUTES["Explorer.map"].model,
    )
    expect(memberLaunch(base, "codex", { role: "review", ...screen }).model).toBe(
      CODEX_ROUTES["Reviewer.code"].model,
    )
    const rows = councilRows(
      base,
      [{ member: "codex", roles: ["delegate"] }],
      [
        { id: "assignment-a", roleTask: "Explorer.map", screen: true },
        { id: "assignment-b", roleTask: "Explorer.map" },
      ],
    )
    expect(rows.map(({ model }) => model)).toEqual([
      screenRoute(CODEX_ROUTES["Explorer.map"]).model,
      CODEX_ROUTES["Explorer.map"].model,
    ])
  })

  const members = [
    { member: "codex", roles: ["delegate", "review", "opine"] },
    { member: "pi", roles: ["opine"] },
  ] as const

  test("has a row for each member, role and Assignment, and one opinion row with no Assignment", async () => {
    const rows = councilRows(await config(), members, [
      { id: "assignment-a", roleTask: "Worker.implementation" },
      { id: "assignment-b", roleTask: "Worker.visual" },
    ])
    expect(rows.map(({ member, role, assignment }) => [member, role, assignment])).toEqual([
      ["codex", "delegate", "assignment-a"],
      ["codex", "delegate", "assignment-b"],
      ["codex", "review", "assignment-a"],
      ["codex", "review", "assignment-b"],
      ["codex", "opine", undefined],
      ["pi", "opine", undefined],
    ])
    expect(rows[1]).toMatchObject({ provider: "openai", model: "gpt-6.2-sol", effort: "xhigh" })
    expect(rows[4]).not.toHaveProperty("assignment")
  })

  test("splits the members that take part from those skipped, each with its reason", async () => {
    const report = councilReport(
      await config(),
      [
        { member: "codex", roles: ["opine"], eligible: true },
        { member: "claude", roles: ["opine"], eligible: false, reason: "not logged in" },
      ],
      [],
    )
    expect(report.members.map(({ member }) => member)).toEqual(["codex"])
    expect(report.skipped).toEqual([{ member: "claude", reason: "not logged in" }])
  })
})

describe("who can be a member", () => {
  const home = "/nobody"
  const env = { HOME: home, HOLYAGENT_HOME: home }
  const options = async (extra: unknown = {}, root?: "claude" | "pi" | "codex") => ({
    config: await config(extra),
    env,
    root,
  })
  const answer = (replies: Record<string, number>) =>
    fakeShell({
      commands: ["claude", "codex", "pi"],
      respond: (line) => {
        const found = Object.entries(replies).find(([prefix]) => line.startsWith(prefix))
        return found === undefined
          ? undefined
          : { exitCode: found[1], stderr: found[1] === 0 ? "" : "login first" }
      },
    })

  test("a logged-in, enabled integration that is not the root is eligible, and asks only its login command", async () => {
    for (const integration of ["claude", "codex"] as const) {
      const shell = answer({ [LOGIN_COMMANDS[integration].command]: 0 })
      expect(
        await Effect.runPromise(
          eligibility(integration, await options()).pipe(Effect.provide(shell.layer)),
        ),
      ).toEqual({ eligible: true })
      expect(shell.lines()).toEqual([
        `${LOGIN_COMMANDS[integration].command} ${LOGIN_COMMANDS[integration].args.join(" ")}`,
      ])
      // It runs in the home directory, not in the project.
      expect(shell.calls[0]?.cwd).toBe(home)
    }
  })

  test("the integration the root runs in is never a member, and nothing runs for it", async () => {
    const shell = answer({})
    const found = await Effect.runPromise(
      eligibility("codex", await options({}, "codex")).pipe(Effect.provide(shell.layer)),
    )
    expect(found).toMatchObject({ eligible: false })
    expect(found.eligible === false && found.reason).toContain("root runs in")
    expect(shell.calls).toEqual([])
  })

  test("a switched-off integration is skipped without a process, naming its setting", async () => {
    const shell = answer({})
    const found = await Effect.runPromise(
      eligibility("pi", await options({ pi: { enable: false } })).pipe(Effect.provide(shell.layer)),
    )
    expect(found.eligible === false && found.reason).toContain("pi.enable")
    expect(shell.calls).toEqual([])
  })

  test("a login command that fails skips the member and says how to log in", async () => {
    for (const [integration, login] of [
      ["claude", "claude auth login"],
      ["codex", "codex login"],
    ] as const) {
      const shell = answer({ [integration]: 1 })
      const found = await Effect.runPromise(
        eligibility(integration, await options()).pipe(Effect.provide(shell.layer)),
      )
      expect(found.eligible === false && found.reason).toContain(login)
    }
  })

  test("a program that is not installed is skipped for that, with no process run", async () => {
    for (const integration of ["claude", "codex", "pi"] as const) {
      const shell = fakeShell({ commands: [] })
      const found = await Effect.runPromise(
        eligibility(integration, await options()).pipe(Effect.provide(shell.layer)),
      )
      expect(found.eligible === false && found.reason).toBe(`${integration} was not found on PATH`)
      expect(shell.calls).toEqual([])
    }
  })

  test("a program that is found but cannot start is skipped with what it printed", async () => {
    const shell = fakeShell({
      commands: ["codex"],
      respond: () => ({ exitCode: 127, stderr: "permission denied" }),
    })
    const found = await Effect.runPromise(
      eligibility("codex", await options()).pipe(Effect.provide(shell.layer)),
    )
    expect(found.eligible === false && found.reason).toContain(
      "could not be started: permission denied",
    )
  })

  test("what a program that cannot start printed is cut to the length Pi's errors use", async () => {
    const shell = fakeShell({
      commands: ["codex"],
      respond: () => ({ exitCode: 127, stderr: "x".repeat(5000) }),
    })
    const found = await Effect.runPromise(
      eligibility("codex", await options()).pipe(Effect.provide(shell.layer)),
    )
    const reason = found.eligible === false ? found.reason : ""
    expect(reason).toContain("x".repeat(400))
    expect(reason).not.toContain("x".repeat(401))
  })

  test("Pi is logged in when its provider is ready, and skipped with the login fix or the fault otherwise", async () => {
    const ready = await Effect.runPromise(
      eligibility("pi", await options()).pipe(Effect.provide(answer({ pi: 0 }).layer)),
    )
    expect(ready).toEqual({ eligible: true })
    const notReady = await Effect.runPromise(
      eligibility("pi", await options({ pi: { provider: "openai-codex" } })).pipe(
        Effect.provide(answer({ pi: 1 }).layer),
      ),
    )
    expect(notReady.eligible === false && notReady.reason).toContain("openai-codex")
    expect(notReady.eligible === false && notReady.reason).toContain("not logged in")
    const invalid = await Effect.runPromise(
      eligibility("pi", await options()).pipe(Effect.provide(answer({ pi: 2 }).layer)),
    )
    expect(invalid.eligible === false && invalid.reason).toContain("not usable")
  })

  test("the configured members are reported in order with their roles, all three when none are named", async () => {
    const shell = answer({ claude: 1, codex: 0 })
    const statuses = await Effect.runPromise(
      memberStatuses(
        await options({
          council: {
            enable: true,
            members: [{ integration: "codex" }, { integration: "claude", roles: ["review"] }],
          },
        }),
      ).pipe(Effect.provide(shell.layer)),
    )
    expect(statuses).toEqual([
      { member: "codex", roles: ["delegate", "review", "opine"], eligible: true },
      {
        member: "claude",
        roles: ["review"],
        eligible: false,
        reason: expect.stringContaining("claude auth login"),
      },
    ])
    // Pi is not a configured member, so it is not asked.
    expect(shell.lines().some((line) => line.startsWith("pi "))).toBe(false)
  })

  test("every integration is a candidate, the root's and the switched off ones marked not offered", async () => {
    const found = await Effect.runPromise(
      candidates(await options({ claude: { enable: false } }, "pi")).pipe(
        Effect.provide(answer({ codex: 0 }).layer),
      ),
    )
    expect(found.map(({ integration, eligible }) => [integration, eligible])).toEqual([
      ["claude", false],
      ["pi", false],
      ["codex", true],
    ])
  })

  test("the session's root is the integration HOLYAGENT_HOST names, none for another word", () => {
    expect(sessionRoot({ HOLYAGENT_HOST: "codex" })).toBe("codex")
    expect(sessionRoot({ HOLYAGENT_HOST: " pi " })).toBe("pi")
    expect(sessionRoot({ HOLYAGENT_HOST: "terminal" })).toBeUndefined()
    expect(sessionRoot({})).toBeUndefined()
  })
})

describe("holyagent doctor on the council", () => {
  const lines = async (user: unknown, replies: Record<string, number> = {}) => {
    const home = await scratch()
    const project = await scratch()
    if (user !== undefined) await put(home, { ".holyagent/config.json": JSON.stringify(user) })
    const shell = fakeShell({
      commands: ["claude", "codex", "pi"],
      respond: (line) => {
        const found = Object.entries(replies).find(([prefix]) => line.startsWith(prefix))
        return found === undefined ? undefined : { exitCode: found[1] }
      },
    })
    const env = { HOME: home, HOLYAGENT_HOME: home, HOLYAGENT_HOST: "claude" }
    return {
      shell,
      lines: await Effect.runPromise(
        councilDoctorLines(env, join(project)).pipe(Effect.provide(shell.layer)),
      ),
    }
  }

  test("says nothing and runs nothing while the council is off", async () => {
    const off = await lines({ council: { members: [{ integration: "codex" }] } })
    expect(off.lines).toEqual([])
    expect(off.shell.calls).toEqual([])
    const unset = await lines(undefined)
    expect(unset.lines).toEqual([])
  })

  test("with the council on, reports each member as taking part or skipped with its reason", async () => {
    const found = await lines(
      {
        council: {
          enable: true,
          members: [
            { integration: "codex", roles: ["review", "opine"] },
            { integration: "pi" },
            { integration: "claude" },
          ],
        },
        pi: { enable: false },
      },
      { codex: 0 },
    )
    expect(found.lines).toHaveLength(3)
    expect(found.lines[0]).toContain("council codex")
    expect(found.lines[0]).toContain("review, opine")
    expect(found.lines[1]).toContain("council pi: skipped")
    expect(found.lines[1]).toContain("pi.enable")
    // The root's own integration is skipped, not reported as a failure.
    expect(found.lines[2]).toContain("council claude: skipped")
    expect(found.lines[2]).toContain("root runs in")
    expect(found.lines.join("\n")).not.toContain("! ")
  })

  test("with the council on and no member named, says how to add one", async () => {
    const found = await lines({ council: { enable: true } })
    expect(found.lines).toHaveLength(1)
    expect(found.lines[0]).toContain("council.members")
  })
})
