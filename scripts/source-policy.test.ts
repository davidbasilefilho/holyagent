import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import { decodesWithoutExcessPolicy, fixedPortLines } from "./source-policy.ts"

const root = join(import.meta.dir, "..")

/** Folders that hold no source of ours: installs, builds and fixtures that the linter skips too. */
const SKIPPED = new Set(["node_modules", "dist", "dist-standalone", "starters", "fixtures"])

/** Every TypeScript file under `directory` outside {@link SKIPPED}, as a path from the root. */
const sources = (directory: string): ReadonlyArray<string> =>
  readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`
    return entry.isDirectory()
      ? SKIPPED.has(entry.name)
        ? []
        : sources(path)
      : /\.tsx?$/.test(entry.name)
        ? [path]
        : []
  })

const ALL = [...sources("packages"), ...sources("scripts")]
const isTest = (path: string) => /\.test\.tsx?$/.test(path)

/** How many lines of each file `scan` flags, for the files that have any. */
const flagged = (
  paths: ReadonlyArray<string>,
  scan: (source: string) => ReadonlyArray<number>,
): Record<string, number> =>
  Object.fromEntries(
    paths.flatMap((path) => {
      const count = scan(readFileSync(join(root, path), "utf8")).length
      return count === 0 ? [] : [[path, count] as const]
    }),
  )

/** A file that a scan may flag, how many times, and why that is not a fault. */
interface Allowed {
  readonly count: number
  readonly reason: string
}

const LEAF = "decodes a name, a literal or bare JSON, which has no fields to refuse"
const HOST_FILE =
  "reads a file or stream that a host writes and extends between versions, and names only the fields it uses"
const TOOL_OUTPUT =
  "reads the output of another tool or an API, which adds fields over time, and names only the fields it uses"
const PACKAGE_JSON =
  "reads a manifest whose other fields belong to the package manager or the plugin loader"
const PARTIAL = "reads a few keys of a file that is validated strictly where its settings are used"
const NEWER_RECORD =
  "reads a record that a newer HolyAgent wrote, so a field it does not know must not skip the record"
const CALLER =
  "decodes with the schema or the options its caller passes, so the caller names the policy"

/**
 * The source files whose Schema decodes name no `onExcessProperty`, each with the number of such
 * decodes and the reason that open is on purpose. A new open decode fails the test until it is
 * listed here with its reason or names its policy; a file that no longer has one fails it too, so
 * the list only shrinks.
 */
const OPEN_DECODES: Readonly<Record<string, Allowed>> = {
  "packages/core/src/api/construct.ts": { count: 1, reason: HOST_FILE },
  "packages/core/src/api/report.ts": {
    count: 1,
    reason: "reads an agent's JSON report, which keeps its extra fields on purpose",
  },
  "packages/core/src/config/load.ts": { count: 1, reason: LEAF },
  "packages/core/src/pi/journal.ts": { count: 1, reason: HOST_FILE },
  "packages/core/src/setup/channel.ts": { count: 1, reason: PARTIAL },
  "packages/core/src/setup/cloud-run.ts": { count: 1, reason: PACKAGE_JSON },
  "packages/core/src/setup/ctx7-anonymous.ts": { count: 2, reason: TOOL_OUTPUT },
  "packages/core/src/setup/device-toolchains.ts": { count: 1, reason: TOOL_OUTPUT },
  "packages/core/src/setup/integration.ts": { count: 1, reason: PARTIAL },
  "packages/core/src/setup/pi-check.ts": {
    count: 1,
    reason: "decodes the config again with the provider selection merged into a strictly read one",
  },
  "packages/core/src/state/mode.ts": { count: 1, reason: LEAF },
  "packages/core/src/state/settings.ts": { count: 1, reason: PARTIAL },
  "packages/core/src/usage/claude-agent.ts": { count: 1, reason: HOST_FILE },
  "packages/core/src/vcs/github.ts": { count: 3, reason: TOOL_OUTPUT },
  "packages/core/src/vcs/settings-notice.ts": { count: 1, reason: PARTIAL },
  "packages/designbench/scripts/deploy.ts": { count: 2, reason: TOOL_OUTPUT },
  "packages/designbench/src/server/evaluations.ts": { count: 1, reason: CALLER },
  "packages/integrations/pi/src/extension.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/cli/args.ts": { count: 1, reason: CALLER },
  "packages/runtime/src/cli/cloud-children.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/cli/config.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/cli/context.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/cli/core.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/cli/hook-entry.ts": {
    count: 1,
    reason: "reads a hook payload, to which the host adds fields between versions",
  },
  "packages/runtime/src/cli/hook.ts": {
    count: 1,
    reason: "reads a hook payload, to which the host adds fields between versions",
  },
  "packages/runtime/src/cli/public-maintenance.ts": { count: 1, reason: TOOL_OUTPUT },
  "packages/runtime/src/cli/setup.ts": {
    count: 2,
    reason: `${PACKAGE_JSON}, and a channel name with no fields`,
  },
  "packages/runtime/src/cli/version.ts": { count: 1, reason: PACKAGE_JSON },
  "packages/runtime/src/hooks/pi-context.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/hooks/version-notice.ts": { count: 1, reason: PACKAGE_JSON },
  "packages/runtime/src/pi/codex/auto-review/client.ts": { count: 1, reason: TOOL_OUTPUT },
  "packages/runtime/src/pi/codex/luna-reserve.ts": { count: 2, reason: TOOL_OUTPUT },
  "packages/runtime/src/setup/browse-local-relay.ts": { count: 1, reason: TOOL_OUTPUT },
  "packages/runtime/src/setup/codex-browser-handoff.ts": {
    count: 6,
    reason: `reads a browser profile and extension manifest, whose other fields are the browser's, and ${LEAF}`,
  },
  "packages/runtime/src/setup/codex/setup.ts": { count: 3, reason: TOOL_OUTPUT },
  "packages/runtime/src/setup/tui/lock.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/telemetry/load.ts": { count: 1, reason: NEWER_RECORD },
  "packages/runtime/src/telemetry/record.ts": { count: 1, reason: NEWER_RECORD },
  "packages/runtime/src/telemetry/report.ts": { count: 1, reason: NEWER_RECORD },
  "packages/runtime/src/telemetry/repository.ts": { count: 2, reason: TOOL_OUTPUT },
  "packages/runtime/src/telemetry/setting.ts": { count: 1, reason: LEAF },
  "packages/runtime/src/usage/claude.ts": { count: 1, reason: HOST_FILE },
  "packages/runtime/src/usage/pi.ts": { count: 1, reason: HOST_FILE },
  "scripts/ablation/schema.ts": { count: 1, reason: CALLER },
  "scripts/benchmark/assets.ts": { count: 1, reason: PACKAGE_JSON },
  "scripts/benchmark/harness.ts": { count: 4, reason: TOOL_OUTPUT },
  "scripts/benchmark/main.ts": { count: 2, reason: LEAF },
  "scripts/benchmark/metrics.ts": { count: 8, reason: TOOL_OUTPUT },
  "scripts/benchmark/preflight.ts": { count: 5, reason: TOOL_OUTPUT },
  "scripts/benchmark/store.ts": { count: 1, reason: PARTIAL },
  "scripts/benchmark/types/tui/replay.ts": { count: 1, reason: LEAF },
  "scripts/bump-version.ts": { count: 1, reason: LEAF },
  "scripts/commit-title.ts": { count: 1, reason: LEAF },
  "scripts/history/collect.ts": { count: 1, reason: CALLER },
  "scripts/routing-data/extract.ts": { count: 2, reason: LEAF },
}

/**
 * The test files that match a fixed port without binding one: the number is a field of a JSON
 * fixture the code under test reads.
 */
const PORT_FIXTURES: Readonly<Record<string, Allowed>> = {
  "packages/runtime/tests/setup-browse-terminal.test.ts": {
    count: 1,
    reason: "the port field of a relay state file that the preflight reads",
  },
  "packages/runtime/tests/setup-pi-settings.test.ts": {
    count: 2,
    reason: "a user's own port key in a settings file that setup must leave alone",
  },
}

const counts = (allowed: Readonly<Record<string, Allowed>>): Record<string, number> =>
  Object.fromEntries(Object.entries(allowed).map(([path, { count }]) => [path, count]))

describe("decodesWithoutExcessPolicy", () => {
  test("flags a decode that says nothing about excess properties, whatever its shape", () => {
    const source = [
      "const direct = Schema.decodeUnknownEffect(Person)(input)",
      "const sync = Schema.decodeUnknownSync(Person)",
      "const piped = Schema.decodeUnknownOption(",
      "  Schema.fromJsonString(Person),",
      ")(text)",
    ].join("\n")
    expect(decodesWithoutExcessPolicy(source)).toEqual([1, 2, 3])
  })

  test("accepts a policy in the schema call, in the returned call or in an options constant", () => {
    const source = [
      'const a = Schema.decodeUnknownEffect(Person, { onExcessProperty: "error" })(input)',
      'const b = Schema.decodeUnknownEffect(Person)(input, { onExcessProperty: "ignore" })',
      'const strict = { onExcessProperty: "error" } as const',
      "const c = Schema.decodeUnknownSync(Person, strict)(input)",
      "const d = Schema.decodeUnknownEffect(",
      "  Schema.fromJsonString(Person),",
      "  strict,",
      ")(text)",
    ].join("\n")
    expect(decodesWithoutExcessPolicy(source)).toEqual([])
  })

  test("reads past a parenthesis in a string and an apostrophe in a comment, and skips the combinators", () => {
    const source = [
      'const a = Schema.decodeUnknownEffect(Schema.Literal(")"), { onExcessProperty: "error" })(x)',
      "const b = Schema.decodeUnknownEffect(",
      "  Person, // the file's shape",
      '  { onExcessProperty: "error" },',
      ")(x)",
      "const c = Schema.decodeTo(Person, transformation)",
    ].join("\n")
    expect(decodesWithoutExcessPolicy(source)).toEqual([])
  })
})

describe("fixedPortLines", () => {
  test("flags a bound port number and leaves port 0, which picks a free one", () => {
    const source = [
      "Bun.serve({ port: 3000, fetch })",
      "server.listen(8080)",
      "Bun.serve({ port: 0, fetch })",
      "server.listen(0)",
      "const free = await freePort()",
    ].join("\n")
    expect(fixedPortLines(source)).toEqual([1, 2])
  })
})

describe("the source tree", () => {
  test("decodes with no excess property policy only where a reason is listed", () => {
    const found = flagged(
      ALL.filter((path) => !isTest(path) && !path.endsWith(".d.ts") && !path.includes("/tests/")),
      decodesWithoutExcessPolicy,
    )
    expect(found).toEqual(counts(OPEN_DECODES))
  })

  test("tests bind no fixed port, which another run or process may hold", () => {
    // This file holds the planted ports of the scan's own tests.
    const tests = ALL.filter((path) => isTest(path) && path !== "scripts/source-policy.test.ts")
    expect(flagged(tests, fixedPortLines)).toEqual(counts(PORT_FIXTURES))
  })

  test("the scans read the tree they are meant to", () => {
    expect(ALL).toContain("scripts/source-policy.ts")
    expect(ALL.some((path) => path.startsWith("packages/runtime/src/"))).toBe(true)
    expect(ALL.some((path) => path.includes("node_modules"))).toBe(false)
  })
})
