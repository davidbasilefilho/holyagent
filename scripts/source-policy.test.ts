import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import { join } from "node:path"

import {
  decodesWithoutExcessPolicy,
  directSpawnConfig,
  directSpawns,
  fixedPortLines,
} from "./source-policy.ts"

const root = join(import.meta.dir, "..")

/** Folders that hold no source of ours: installs, builds and fixtures that the linter skips too. */
const SKIPPED = new Set(["node_modules", "dist", "dist-standalone", "starters", "fixtures"])

/** Every file under `directory` outside {@link SKIPPED} that `kind` matches, from the root. */
const sources = (directory: string, kind = /\.tsx?$/): ReadonlyArray<string> =>
  readdirSync(join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const path = `${directory}/${entry.name}`
    return entry.isDirectory()
      ? SKIPPED.has(entry.name)
        ? []
        : sources(path, kind)
      : kind.test(entry.name)
        ? [path]
        : []
  })

const ALL = [...sources("apps"), ...sources("pkg"), ...sources("scripts")]
/** TypeScript and JavaScript, the files the linter reads. */
const CODE = /\.[cm]?[jt]sx?$/
const ALL_CODE = [...sources("apps", CODE), ...sources("pkg", CODE), ...sources("scripts", CODE)]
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
const LEASE_FILE =
  "reads a file of the lease folder, which sessions of different versions write and share"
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
  "pkg/core/src/api/construct.ts": { count: 1, reason: HOST_FILE },
  "pkg/core/src/api/host-route.ts": { count: 1, reason: HOST_FILE },
  "pkg/core/src/api/report.ts": {
    count: 1,
    reason: "reads an agent's JSON report, which keeps its extra fields on purpose",
  },
  "pkg/core/src/config/load.ts": { count: 1, reason: LEAF },
  "pkg/core/src/lease/conversation.ts": { count: 1, reason: LEASE_FILE },
  "pkg/core/src/lease/lease.ts": { count: 3, reason: LEASE_FILE },
  "pkg/core/src/pi/journal.ts": { count: 1, reason: HOST_FILE },
  "pkg/core/src/setup/channel.ts": { count: 1, reason: PARTIAL },
  "pkg/core/src/setup/council.ts": { count: 1, reason: PARTIAL },
  "pkg/core/src/setup/ctx7-anonymous.ts": { count: 2, reason: TOOL_OUTPUT },
  "pkg/core/src/setup/device-toolchains.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/core/src/setup/integration.ts": { count: 1, reason: PARTIAL },
  "pkg/core/src/setup/pi-check.ts": {
    count: 1,
    reason: "decodes the config again with the provider selection merged into a strictly read one",
  },
  "pkg/core/src/setup/plugin-channel.ts": { count: 3, reason: HOST_FILE },
  "pkg/core/src/setup/screen.ts": { count: 3, reason: HOST_FILE },
  "pkg/core/src/state/mode.ts": { count: 1, reason: LEAF },
  "pkg/core/src/state/settings.ts": { count: 1, reason: PARTIAL },
  "pkg/core/src/state/t3-providers.ts": { count: 3, reason: HOST_FILE },
  "pkg/core/src/state/unrecorded.ts": { count: 2, reason: HOST_FILE },
  "pkg/core/src/usage/agy-thread.ts": { count: 1, reason: HOST_FILE },
  "pkg/core/src/usage/claude-agent.ts": { count: 3, reason: HOST_FILE },
  "pkg/core/src/vcs/github.ts": { count: 3, reason: TOOL_OUTPUT },
  "pkg/core/src/vcs/settings-notice.ts": { count: 1, reason: PARTIAL },
  "apps/designbench-app/scripts/deploy.ts": { count: 2, reason: TOOL_OUTPUT },
  "apps/designbench-app/src/server/evaluations.ts": { count: 1, reason: CALLER },
  "pkg/integrations/pi/src/extension.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/cli/agy-session-hook.ts": {
    count: 1,
    reason: "reads a hook payload, to which the host adds fields between versions",
  },
  "pkg/runtime/src/cli/args.ts": { count: 1, reason: CALLER },
  "pkg/runtime/src/cli/claude-plan.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/runtime/src/cli/cloud-children.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/cli/config.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/cli/context.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/cli/core.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/cli/hook-entry.ts": {
    count: 1,
    reason: "reads a hook payload, to which the host adds fields between versions",
  },
  "pkg/runtime/src/cli/hook.ts": {
    count: 3,
    reason:
      "reads a hook payload and what a tool of T3 Code answered, to which each adds fields between versions",
  },
  "pkg/runtime/src/cli/public-maintenance.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/runtime/src/cli/push-hook.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/runtime/src/cli/root-rules-hook.ts": {
    count: 1,
    reason: "reads a line of the host's transcript, whose other fields are the host's own",
  },
  "pkg/runtime/src/cli/setup.ts": {
    count: 3,
    reason: `${PACKAGE_JSON}, and a channel name and a number of days with no fields`,
  },
  "pkg/runtime/src/cli/version.ts": { count: 1, reason: PACKAGE_JSON },
  "pkg/runtime/src/hooks/pi-context.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/hooks/version-notice.ts": { count: 1, reason: PACKAGE_JSON },
  "pkg/runtime/src/native/program.ts": {
    count: 1,
    reason:
      "reads the answer of the Blood program and names only the fields it uses; refusing one after a write would call finished work unknown",
  },
  "pkg/runtime/src/pi/codex/auto-review/client.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/runtime/src/pi/codex/luna-reserve.ts": { count: 2, reason: TOOL_OUTPUT },
  "pkg/runtime/src/setup/browse-local-relay.ts": { count: 1, reason: TOOL_OUTPUT },
  "pkg/runtime/src/setup/codex-browser-handoff.ts": {
    count: 6,
    reason: `reads a browser profile and extension manifest, whose other fields are the browser's, and ${LEAF}`,
  },
  "pkg/runtime/src/setup/codex/setup.ts": { count: 3, reason: TOOL_OUTPUT },
  "pkg/runtime/src/setup/tui/lock.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/telemetry/copies.ts": {
    count: 1,
    reason:
      "reads only what chooses between two copies of a session's record; the program in Blood, which writes the records, refuses one with another field",
  },
  "pkg/runtime/src/telemetry/runs.ts": { count: 1, reason: NEWER_RECORD },
  "pkg/runtime/src/telemetry/record.ts": { count: 1, reason: NEWER_RECORD },
  "pkg/runtime/src/telemetry/report.ts": { count: 1, reason: NEWER_RECORD },
  "pkg/runtime/src/telemetry/repository.ts": { count: 2, reason: TOOL_OUTPUT },
  "pkg/runtime/src/telemetry/setting.ts": { count: 1, reason: LEAF },
  "pkg/runtime/src/usage/claude.ts": { count: 1, reason: HOST_FILE },
  "pkg/runtime/src/usage/codex.ts": { count: 9, reason: HOST_FILE },
  "pkg/runtime/src/usage/pi.ts": { count: 1, reason: HOST_FILE },
  "scripts/ablation/schema.ts": { count: 1, reason: CALLER },
  "scripts/benchmark/assets.ts": { count: 1, reason: PACKAGE_JSON },
  "scripts/benchmark/harness.ts": { count: 4, reason: TOOL_OUTPUT },
  "scripts/benchmark/main.ts": { count: 2, reason: LEAF },
  "scripts/benchmark/metrics.ts": { count: 11, reason: TOOL_OUTPUT },
  "scripts/benchmark/preflight.ts": { count: 5, reason: TOOL_OUTPUT },
  "scripts/benchmark/store.ts": { count: 1, reason: PARTIAL },
  "scripts/benchmark/types/tui/replay.ts": { count: 1, reason: LEAF },
  "scripts/bump-version.ts": { count: 1, reason: LEAF },
  "scripts/commit-title.ts": { count: 1, reason: LEAF },
  "scripts/history/collect.ts": { count: 1, reason: CALLER },
  "scripts/plugin-report.ts": { count: 1, reason: TOOL_OUTPUT },
  "scripts/routing-data/extract.ts": { count: 2, reason: LEAF },
}

/**
 * The test files that match a fixed port without binding one: the number is a field of a JSON
 * fixture the code under test reads.
 */
const PORT_FIXTURES: Readonly<Record<string, Allowed>> = {
  "pkg/runtime/tests/setup-browse-terminal.test.ts": {
    count: 1,
    reason: "the port field of a relay state file that the preflight reads",
  },
  "pkg/runtime/tests/setup-pi-settings.test.ts": {
    count: 2,
    reason: "a user's own port key in a settings file that setup must leave alone",
  },
}

const WRAPPER =
  "is spawnProcess and spawnProcessSync, the one place that starts a process, as Bun.spawn on Bun and child_process on Node"
const NODE_ONLY = "runs on Node, which has no Bun Shell"
const STREAMS =
  "drives its child through Node streams and events and kills its process tree; spawnProcess hands back Web streams, so moving it means rewriting its reader"
const HANDLE =
  "keeps a child itself in at least one call (its pid, a kill, a stdin it feeds, a pseudo-terminal or an abort signal), which the Bun Shell does not give; its other calls are not yet moved to the Bun Shell"
const ONE_SHOT =
  "runs a child to its end and reads its status or output, as the Bun Shell does; it is not yet moved there, and many calls sit in synchronous fixture helpers that an async Shell would turn async"

/**
 * The files that start a process directly (an import of `child_process`, `Bun.spawn` or
 * `Bun.spawnSync`) where the rule says to use `spawnProcess` in runtime and CLI source and the Bun
 * Shell `$` in scripts and tests, each with the reason it is on purpose. `.oxlintrc.json` frees
 * exactly these files from the lint ban, so a new one fails `bun lint` until it is listed in both
 * places; a file that no longer has a use fails the test, so the list only shrinks.
 */
const DIRECT_SPAWNS: Readonly<Record<string, string>> = {
  "pkg/core/src/platform/process.ts": WRAPPER,
  "pkg/core/tests/migration-files-publish.test.ts": ONE_SHOT,
  "pkg/core/tests/migration-names.test.ts": ONE_SHOT,
  "pkg/core/tests/migration-worktrees.test.ts": ONE_SHOT,
  "pkg/core/src/state/process.ts": STREAMS,
  "pkg/core/tests/application.test.ts": ONE_SHOT,
  "pkg/core/tests/hillclimb.test.ts": ONE_SHOT,
  "pkg/core/tests/host-application.test.ts": ONE_SHOT,
  "pkg/core/tests/host-node-fixture.mjs": NODE_ONLY,
  "pkg/core/tests/lease.test.ts": HANDLE,
  "pkg/core/tests/migration-files.test.ts": ONE_SHOT,
  "pkg/core/tests/migration-index.test.ts": ONE_SHOT,
  "pkg/core/tests/migration-journal.test.ts": ONE_SHOT,
  "pkg/core/tests/migration-runner.test.ts": ONE_SHOT,
  "pkg/core/tests/node-fixture.mjs": NODE_ONLY,
  "pkg/core/tests/node-shell-fixture.mjs": NODE_ONLY,
  "pkg/core/tests/revocation.test.ts": ONE_SHOT,
  "pkg/core/tests/shell.test.ts": ONE_SHOT,
  "pkg/integrations/claude/src/launch.ts":
    "runs before every hook and command, where loading spawnProcess and the Effect it brings would cost more than the start it saves",
  "pkg/integrations/claude/tests/hook-locks.test.ts": ONE_SHOT,
  "pkg/integrations/claude/tests/hooks.test.ts": ONE_SHOT,
  "pkg/integrations/pi/publishing.test.ts": ONE_SHOT,
  "pkg/integrations/pi/src/bash.ts": `${STREAMS}; the child is the shell of Pi's bash tool, which runs command text the model chose through a shell, as that tool is for`,
  "pkg/integrations/pi/src/launcher.js": `${NODE_ONLY}: it is the launcher that finds Bun and starts it`,
  "pkg/integrations/pi/tests/bundles.node.test.ts": NODE_ONLY,
  "pkg/integrations/pi/tests/extension.test.ts": HANDLE,
  "pkg/integrations/pi/tests/launcher.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/native-default.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/native-direct.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/node-native-fixture.mjs": NODE_ONLY,
  "pkg/integrations/pi/tests/node-routing-fixture.mjs": NODE_ONLY,
  "pkg/integrations/pi/tests/routing.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/scoped-skills.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/tool-aliases.test.ts": ONE_SHOT,
  "pkg/integrations/pi/tests/wait-for-agents.test.ts": ONE_SHOT,
  "pkg/runtime/tests/agent-cli-state.test.ts": HANDLE,
  "pkg/runtime/tests/cli-output.test.ts": HANDLE,
  "pkg/runtime/tests/launcher.test.ts": HANDLE,
  "pkg/runtime/tests/lease-cli.test.ts": HANDLE,
  "pkg/runtime/tests/public-help.test.ts": HANDLE,
  "pkg/runtime/tests/public-terminal-output.test.ts": HANDLE,
  "pkg/runtime/tests/schedule.test.ts": ONE_SHOT,
  "pkg/runtime/tests/setup-cli.test.ts": HANDLE,
  "pkg/runtime/tests/setup-codex-tui-profile.test.ts": HANDLE,
  "pkg/runtime/tests/setup-scope.test.ts": ONE_SHOT,
  "pkg/runtime/tests/store.test.ts": HANDLE,
  "pkg/runtime/tests/telemetry-security.test.ts": ONE_SHOT,
  "scripts/benchmark/capture.ts": HANDLE,
  "scripts/benchmark/harness.ts": HANDLE,
  "scripts/benchmark/main.ts": HANDLE,
  "scripts/benchmark/types/desktop/capture.ts": HANDLE,
  "scripts/codex-cloud-install.mjs": `${NODE_ONLY}: a Codex Cloud environment pastes it into \`node --input-type=module\``,
  "scripts/codex-cloud-install.test.ts": ONE_SHOT,
  "scripts/codex-cloud-prepare-candidate.mjs": NODE_ONLY,
  "scripts/npm-preview.test.ts": ONE_SHOT,
  "scripts/npm-publishing.test.ts": ONE_SHOT,
  "scripts/pr-checks.test.ts": ONE_SHOT,
  "scripts/validated-tree.test.ts": ONE_SHOT,
  "scripts/workflows.test.ts": ONE_SHOT,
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

  test("a process starts directly only in the files listed with a reason", async () => {
    const config = directSpawnConfig(readFileSync(join(root, ".oxlintrc.json"), "utf8"))
    const found = await directSpawns(root, ALL_CODE, config)
    expect(Object.keys(found).toSorted()).toEqual(Object.keys(DIRECT_SPAWNS).toSorted())
  }, 60_000)

  test("the lint override frees those files from the ban and no others", () => {
    const { allowed } = directSpawnConfig(readFileSync(join(root, ".oxlintrc.json"), "utf8"))
    expect(allowed.toSorted()).toEqual(Object.keys(DIRECT_SPAWNS).toSorted())
  })

  test("a package imports the core by its name, and its tests sit in tests/", () => {
    // The Codex and agy integrations have no package.json, so the name does not resolve there.
    const source = ALL.filter(
      (path) =>
        /^packages\/.*\/src\//.test(path) && !/^packages\/integrations\/(?:codex|agy)\//.test(path),
    )
    const byPath = source.filter((path) =>
      /"(?:\.\.\/)+core\/src\//.test(readFileSync(join(root, path), "utf8")),
    )
    expect(byPath).toEqual([])
    expect(source.filter(isTest)).toEqual([])
  })
})
