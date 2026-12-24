import { existsSync, readdirSync, readFileSync, statSync } from "node:fs"
import { basename, dirname, join } from "node:path"

import { Effect } from "effect"

import { releaseCore } from "./channel.ts"

/**
 * The file of the built Claude Code plugin that holds its version, relative to the plugin's folder.
 * The plugin's manifest and marketplace entry carry none, so that Claude Code tells two builds
 * apart by their commit and an update always brings the new files; HolyAgent reads its version
 * here. The launcher of the telemetry job, which is standalone, names the same file.
 */
export const PLUGIN_VERSION_FILE = "scripts/version.txt"

/** The file Claude Code leaves in a copy of a plugin that an update or an uninstall replaced. */
export const REPLACED_FILE = ".orphaned_at"

/**
 * The names a copy's folder may have, a version or a commit: the name reaches a line and a file
 * name.
 */
const FOLDER = /^[0-9A-Za-z][0-9A-Za-z._-]{0,63}$/

/** Whether `text` can be the name of a copy's folder. */
export const isCopyFolder = (text: string): boolean => FOLDER.test(text)

/** A copy of the plugin in Claude Code's cache: its folder's name and the version it says it is. */
export interface PluginCopy {
  readonly folder: string
  readonly version?: string
}

/** Where a plugin folder sits in Claude Code's cache. */
export interface CachePlace {
  /** The folder that holds the cache and Claude Code's records of what is installed. */
  readonly plugins: string
  readonly marketplace: string
  readonly plugin: string
  readonly folder: string
}

/**
 * The place of a plugin folder in Claude Code's cache, `<plugins>/cache/<marketplace>/<plugin>/`
 * and a folder named for the version or the commit it was installed at. Undefined for any other
 * folder (a checkout, `--plugin-dir`, a marketplace added from a local path, a synced copy), which
 * has no other copies beside it.
 */
export const cachePlace = (root: string | undefined): CachePlace | undefined => {
  if (root === undefined || root === "") return undefined
  const folder = basename(root)
  const plugin = dirname(root)
  const marketplace = dirname(plugin)
  const cache = dirname(marketplace)
  return basename(cache) === "cache" && isCopyFolder(folder)
    ? {
        plugins: dirname(cache),
        marketplace: basename(marketplace),
        plugin: basename(plugin),
        folder,
      }
    : undefined
}

/** `text` when it is a version, which a commit made of digits is not. */
const versionIn = (text: string): string | undefined =>
  releaseCore(text) === undefined ? undefined : text

/** The version the plugin in `root` was built as, or undefined when it does not say. */
export const pluginVersion = (root: string): Effect.Effect<string | undefined> =>
  Effect.try(() => readFileSync(join(root, PLUGIN_VERSION_FILE), "utf8").trim()).pipe(
    Effect.map(versionIn),
    Effect.orElseSucceed((): string | undefined => undefined),
  )

/** The copy in `folder` below `parent`. Before 0.5.1 a copy held no version and its folder named it. */
export const pluginCopy = (parent: string, folder: string): Effect.Effect<PluginCopy> =>
  pluginVersion(join(parent, folder)).pipe(
    Effect.map((said) => said ?? versionIn(folder)),
    Effect.map((version) => (version === undefined ? { folder } : { folder, version })),
  )

/**
 * How a copy is named to a person: its version, with the folder when that is something else, since
 * two builds of one version differ only by their commit (`0.5.1 (dea61617f012)`).
 */
export const copyName = ({ folder, version }: PluginCopy): string =>
  version === undefined || version === folder ? folder : `${version} (${folder})`

/**
 * The copy of the plugin that is installed now, seen from the running one in `root`: the running
 * copy itself until Claude Code marks it as replaced ({@link REPLACED_FILE}), then the newest copy
 * beside it that is not replaced. Undefined outside the cache and when every copy is replaced (the
 * plugin was uninstalled). One directory read and a few small ones; no network and no git.
 */
export const installedCopy = (root: string | undefined): Effect.Effect<PluginCopy | undefined> => {
  const place = cachePlace(root)
  if (root === undefined || place === undefined) return Effect.succeed(undefined)
  const parent = dirname(root)
  const replaced = (folder: string) => existsSync(join(parent, folder, REPLACED_FILE))
  return Effect.try(() => {
    if (!replaced(place.folder)) return place.folder
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && isCopyFolder(entry.name) && !replaced(entry.name))
      .map(({ name }) => ({ name, at: statSync(join(parent, name)).mtimeMs }))
      .toSorted((a, b) => b.at - a.at)[0]?.name
  }).pipe(
    Effect.flatMap((folder) =>
      folder === undefined ? Effect.succeed(undefined) : pluginCopy(parent, folder),
    ),
    Effect.orElseSucceed((): PluginCopy | undefined => undefined),
  )
}
