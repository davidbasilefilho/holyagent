import { lstat, readdir, rm, rmdir } from "node:fs/promises"
import { dirname, join } from "node:path"

import { readText, sha256Hex, writeFileAt } from "@holyagent/core/platform/index.ts"
import { type Env, nativeUserHome } from "@holyagent/core/setup/environment.ts"
import { SetupFailure } from "@holyagent/core/setup/errors.ts"
import { added, hint, pass, present, type Report, skipped } from "@holyagent/core/setup/report.ts"
import { Shell } from "@holyagent/core/setup/shell.ts"
import { t3SettingsFile } from "@holyagent/core/setup/t3-settings.ts"
import { hasCode, io } from "@holyagent/core/state/files.ts"
import { Effect, Option, Schema } from "effect"

import { AGY_PLUGIN, type AgyAsset, agyPluginFiles } from "./assets.ts"

/** The record of what setup wrote, inside the plugin's folder: each file with its digest. */
export const AGY_RECEIPT = ".holyagent-setup.json"

const Receipt = Schema.Struct({
  version: Schema.Literal(1),
  files: Schema.Record(Schema.String, Schema.String),
})

/** The rule that lets `agy` run HolyAgent's CLI outside its sandbox without asking each time. */
export const AGY_COMMAND_RULE = "command(holyagent-cli)"

/** One Antigravity configuration folder that can hold the plugin. */
export interface AgyTarget {
  /** What the report calls it. */
  readonly label: string
  /** The plugin's folder below it. */
  readonly folder: string
}

/** The user's own configuration, which `agy` in a terminal reads. */
export const agyUserTarget = (env: Env): AgyTarget => ({
  label: "Antigravity plugin",
  folder: join(nativeUserHome(env), ".gemini", "config", "plugins", AGY_PLUGIN),
})

const missing = (error: { readonly cause: unknown }) =>
  hasCode(error.cause, "ENOENT") || hasCode(error.cause, "ENOTDIR")

const optional = <A>(path: string, read: () => Promise<A>) =>
  io(path, read).pipe(
    Effect.map((value): A | undefined => value),
    Effect.catchIf(missing, () => Effect.succeed(undefined)),
  )

/**
 * The configuration folders T3 Code keeps for its Antigravity accounts. T3 Code runs `agy` on one
 * of them and never on `~/.gemini`, and names each by a digest of the account, so they are found by
 * looking; there are none before T3 Code has started `agy` once.
 */
export const agyT3Targets = (env: Env): Effect.Effect<ReadonlyArray<AgyTarget>, unknown> => {
  const root = join(dirname(t3SettingsFile(env)), "providers", "antigravity")
  return optional(root, () => readdir(root, { withFileTypes: true })).pipe(
    Effect.map((entries) =>
      (entries ?? [])
        .filter((entry) => entry.isDirectory() && /^[0-9a-f]{64}$/.test(entry.name))
        .map(({ name }) => ({
          label: `Antigravity plugin in T3 Code (${name.slice(0, 8)})`,
          folder: join(root, name, "config", "plugins", AGY_PLUGIN),
        }))
        .toSorted((a, b) => a.folder.localeCompare(b.folder)),
    ),
  )
}

const read = (target: AgyTarget, path: string) =>
  optional(join(target.folder, path), () => readText(join(target.folder, path)))

const receiptOf = (target: AgyTarget) =>
  read(target, AGY_RECEIPT).pipe(
    Effect.flatMap((text) =>
      text === undefined
        ? Effect.succeed(undefined)
        : Schema.decodeUnknownEffect(Schema.fromJsonString(Receipt), {
            onExcessProperty: "error",
          })(text).pipe(
            Effect.map(({ files }) => files),
            Effect.mapError(
              () =>
                new SetupFailure({
                  message: `${join(target.folder, AGY_RECEIPT)} is not a record setup can read; nothing was changed`,
                }),
            ),
          ),
    ),
  )

// A recorded path decides what is deleted, so only one that stays below the folder counts.
const staysBelow = (path: string) =>
  path !== "" && !path.startsWith("/") && !/[\\:]/.test(path) && !path.split("/").includes("..")

/** What one folder holds against what setup would write there. */
interface Plan {
  readonly write: ReadonlyArray<AgyAsset>
  /** Files setup wrote before and no longer ships, unchanged since. */
  readonly drop: ReadonlyArray<string>
  /** Files the user changed, which stay. */
  readonly kept: ReadonlyArray<string>
  readonly record: Readonly<Record<string, string>>
  readonly installed: boolean
}

const planOf = Effect.fn("planAgyPlugin")(function* (
  target: AgyTarget,
  files: ReadonlyArray<AgyAsset>,
) {
  const link = yield* optional(target.folder, () => lstat(target.folder))
  if (link !== undefined && !link.isDirectory())
    return yield* new SetupFailure({
      message: `${target.folder} is a link or a file, not a folder; nothing was changed`,
    })
  const recorded = yield* receiptOf(target)
  if (
    link !== undefined &&
    recorded === undefined &&
    (yield* read(target, "plugin.json")) !== undefined
  )
    return yield* new SetupFailure({
      message: `${target.folder} holds a plugin setup did not write; move it away, then run setup again`,
    })
  const write: Array<AgyAsset> = []
  const kept: Array<string> = []
  const record: Record<string, string> = {}
  for (const file of files) {
    const wanted = sha256Hex(file.content)
    const now = yield* read(target, file.path)
    const known = recorded?.[file.path]
    if (now !== undefined && now !== file.content && sha256Hex(now) !== known) {
      kept.push(file.path)
      if (known !== undefined) record[file.path] = known
      continue
    }
    record[file.path] = wanted
    if (now !== file.content) write.push(file)
  }
  const drop: Array<string> = []
  const shipped = new Set(files.map(({ path }) => path))
  for (const [path, known] of Object.entries(recorded ?? {})) {
    if (shipped.has(path) || !staysBelow(path)) continue
    const now = yield* read(target, path)
    if (now === undefined) continue
    if (sha256Hex(now) === known) drop.push(path)
    else kept.push(path)
  }
  return { write, drop, kept, record, installed: recorded !== undefined } satisfies Plan
})

/** Removes one file and the folders below the plugin's that it leaves empty. */
const remove = Effect.fn("removeAgyFile")(function* (target: AgyTarget, path: string) {
  yield* io(path, () => rm(join(target.folder, path), { force: true }))
  for (let folder = dirname(path); folder !== "."; folder = dirname(folder)) {
    const emptied = yield* Effect.tryPromise(() => rmdir(join(target.folder, folder))).pipe(
      Effect.as(true),
      Effect.orElseSucceed(() => false),
    )
    if (!emptied) break
  }
})

const keptLines = (target: AgyTarget, paths: ReadonlyArray<string>) =>
  paths.map((path) =>
    hint(`${target.label}: kept ${join(target.folder, path)}, changed since setup wrote it`),
  )

const install = Effect.fn("installAgyPlugin")(function* (target: AgyTarget, dryRun: boolean) {
  const plan = yield* planOf(target, agyPluginFiles())
  const kept = keptLines(target, plan.kept)
  const changes = plan.write.length + plan.drop.length
  if (changes === 0) return [present(`${target.label}: ${target.folder}`), ...kept]
  if (!dryRun) {
    yield* Effect.forEach(
      plan.write,
      ({ path, content }) =>
        io(join(target.folder, path), () => writeFileAt(join(target.folder, path), content)),
      { concurrency: 8 },
    )
    yield* Effect.forEach(plan.drop, (path) => remove(target, path))
    const receipt = join(target.folder, AGY_RECEIPT)
    yield* io(receipt, () =>
      writeFileAt(receipt, `${JSON.stringify({ version: 1, files: plan.record }, null, 2)}\n`),
    )
  }
  return [
    added(
      `${target.label}: ${plan.installed ? "updated" : "installed"} in ${target.folder} (${changes} files)${dryRun ? " (dry run, nothing written)" : ""}`,
    ),
    ...kept,
  ]
})

/** What the Antigravity CLI setup was asked to do. */
export interface AgySetupOptions {
  /** Say what would change and write nothing. */
  readonly dryRun: boolean
  /** Whether the plugin also goes into T3 Code's own Antigravity folders. */
  readonly t3Code: boolean
}

/**
 * Installs the HolyAgent plugin for the Antigravity CLI: writes its files into the user's
 * configuration folder, the place `agy` documents for a plugin added by hand, and into each folder
 * T3 Code keeps for an account when the user chose that. A file the user changed stays with a `~`
 * line, and a plugin of the same name that setup did not write stops the run. A T3 Code folder that
 * already has the plugin is updated without asking again. It needs no `agy` on PATH.
 */
export const setupAgy = Effect.fn("setupAgy")(function* (env: Env, options: AgySetupOptions) {
  const profiles = yield* agyT3Targets(env)
  const lines = [...(yield* install(agyUserTarget(env), options.dryRun))]
  for (const profile of profiles) {
    if (options.t3Code || (yield* receiptOf(profile)) !== undefined)
      lines.push(...(yield* install(profile, options.dryRun)))
    else
      lines.push(
        hint(
          `${profile.label}: not installed; T3 Code runs agy on this folder, not on ~/.gemini. Add it with --t3-code true`,
        ),
      )
  }
  if (options.t3Code && profiles.length === 0)
    lines.push(
      hint(
        "Antigravity plugin in T3 Code: no Antigravity folder yet; use the Antigravity provider in T3 Code once, then run setup again",
      ),
    )
  const settings = join(nativeUserHome(env), ".gemini", "antigravity-cli", "settings.json")
  const text = yield* optional(settings, () => readText(settings))
  if (text === undefined || !text.includes(AGY_COMMAND_RULE))
    lines.push(
      hint(
        `Antigravity permissions: agy asks before each holyagent-cli command, which needs files its sandbox hides. To allow them, add "${AGY_COMMAND_RULE}" to permissions.allow in ${settings}; setup leaves your permissions to you`,
      ),
    )
  return { ok: true, lines } satisfies Report
})

/**
 * Turning the Antigravity integration off: removes from every folder the files setup recorded, each
 * only while it still has the text setup wrote. A changed file stays with a `~` line and is the
 * user's from then on.
 */
export const undoAgy = Effect.fn("undoAgy")(function* (env: Env, dryRun: boolean) {
  const lines: Array<string> = []
  for (const target of [agyUserTarget(env), ...(yield* agyT3Targets(env))]) {
    if ((yield* receiptOf(target)) === undefined) continue
    const plan = yield* planOf(target, [])
    if (!dryRun) {
      yield* Effect.forEach(plan.drop, (path) => remove(target, path))
      yield* io(target.folder, () => rm(join(target.folder, AGY_RECEIPT), { force: true }))
      // The folder of plugins goes too when no other plugin is in it.
      yield* Effect.tryPromise(() => rmdir(target.folder)).pipe(
        Effect.andThen(Effect.tryPromise(() => rmdir(dirname(target.folder)))),
        Effect.ignore,
      )
    }
    lines.push(
      skipped(
        `${target.label}: ${dryRun ? "would remove" : "removed"} ${plan.drop.length} files from ${target.folder}${dryRun ? " (dry run, nothing written)" : ""}`,
      ),
      ...keptLines(target, plan.kept),
    )
  }
  if (lines.length === 0)
    lines.push(
      hint("Antigravity plugin: setup has no record of writing one, so nothing was removed"),
    )
  return { ok: true, lines } satisfies Report
})

/**
 * What doctor says of the integration: nothing on a machine with neither `agy` nor the plugin, else
 * one line for each folder. A plugin that differs from this version fails; one that is not
 * installed is a `~` line, since having `agy` does not mean the user wants HolyAgent in it.
 */
export const checkAgy = Effect.fn("checkAgy")(function* (env: Env) {
  const shell = yield* Shell
  const user = agyUserTarget(env)
  const profiles = yield* agyT3Targets(env)
  const lines: Array<string> = []
  const found = Option.isSome(yield* shell.which("agy"))
  for (const target of [user, ...profiles]) {
    const recorded = yield* receiptOf(target)
    if (recorded === undefined) {
      if (found || target !== user)
        lines.push(
          hint(
            `${target.label}: not installed; run holyagent setup agy${target === user ? "" : " --t3-code true"} to add it`,
          ),
        )
      continue
    }
    const plan = yield* planOf(target, agyPluginFiles())
    lines.push(
      plan.write.length + plan.drop.length === 0
        ? pass(target.label, target.folder)
        : `FAIL ${target.label}: ${target.folder} is not this version's plugin; run holyagent setup agy`,
      ...keptLines(target, plan.kept),
    )
  }
  return lines
})
