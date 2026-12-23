import { describe, expect, test } from "bun:test"

import { Config, PROVIDER_ROUTES } from "@holyagent/core/config/schema.ts"
import { Effect, Schema } from "effect"

import { mixedProviderCheck } from "../../src/pi/mixed-check.ts"
import { type CommandRunner } from "../../src/pi/readiness.ts"

const decode = (value: unknown) =>
  Effect.runPromise(Schema.decodeUnknownEffect(Config, { onExcessProperty: "error" })(value))

/** The table `pi --list-models` prints, with the columns the catalog parser reads. */
const table = (rows: ReadonlyArray<readonly [string, string]>): string =>
  [
    "provider  model  context  max-out  thinking  images",
    ...rows.map(([provider, model]) => `${provider}  ${model}  1M  64K  yes  yes`),
  ].join("\n") + "\n"

/** Every model the table of a provider uses, as the listing of a logged-in provider shows them. */
const listing = (provider: "minimax" | "zai") =>
  [...new Set(Object.values(PROVIDER_ROUTES[provider]).map((row) => row.model))].map(
    (model) => [provider, model] as const,
  )

/** A Pi that answers `auth check` per provider and `--list-models` with one result. */
const pi =
  (options: {
    readonly ready: Readonly<Record<string, number>>
    readonly list: { readonly exitCode: number; readonly stdout: string; readonly stderr?: string }
  }): CommandRunner =>
  (_command, args) => {
    if (args.includes("--list-models"))
      return Effect.succeed({
        exitCode: options.list.exitCode,
        stdout: options.list.stdout,
        stderr: options.list.stderr ?? "",
      })
    const provider = args[args.indexOf("--provider") + 1] ?? ""
    return Effect.succeed({ exitCode: options.ready[provider] ?? 0, stdout: "", stderr: "" })
  }

describe("mixedProviderCheck", () => {
  test("says nothing when every enabled provider is ready and lists its models", async () => {
    const config = await decode({ pi: { providers: ["minimax", "zai"] } })
    const run = pi({
      ready: {},
      list: { exitCode: 0, stdout: table([...listing("minimax"), ...listing("zai")]) },
    })
    expect(await Effect.runPromise(mixedProviderCheck(run, config))).toEqual([])
  })

  test("names a provider that is not ready with its fix, and that dispatch fails over", async () => {
    const config = await decode({ pi: { providers: ["minimax", "zai"] } })
    const run = pi({
      ready: { zai: 1 },
      list: { exitCode: 0, stdout: table([...listing("minimax"), ...listing("zai")]) },
    })
    const lines = await Effect.runPromise(mixedProviderCheck(run, config))
    expect(lines[0]).toContain("zai is not ready")
    expect(lines[0]).toContain("ZAI_API_KEY")
    expect(lines.at(-1)).toContain("fail over")
  })

  test("names the models a provider's catalog lacks, per provider", async () => {
    const config = await decode({ pi: { providers: ["minimax", "zai"] } })
    const run = pi({
      ready: {},
      list: { exitCode: 0, stdout: table([["minimax", "MiniMax-M3.1-Flash"], ...listing("zai")]) },
    })
    const lines = await Effect.runPromise(mixedProviderCheck(run, config))
    expect(lines.some((line) => line.includes("minimax") && line.includes("MiniMax-M4"))).toBe(true)
    expect(lines.some((line) => line.includes("Provider zai"))).toBe(false)
  })

  test("reports an unreadable catalog as such, not as missing models", async () => {
    const config = await decode({ pi: { providers: ["minimax", "zai"] } })
    const run = pi({ ready: {}, list: { exitCode: 3, stdout: "", stderr: "boom" } })
    const lines = await Effect.runPromise(mixedProviderCheck(run, config))
    expect(lines.some((line) => line.includes("could not be read") && line.includes("boom"))).toBe(
      true,
    )
    expect(lines.some((line) => line.includes("does not list"))).toBe(false)
  })
})
