import { Effect, Option } from "effect"

import { pluginRef } from "./channel.ts"
import { type Env, homeDirectory, userFiles } from "./environment.ts"
import { isJsonObject, readJsonObject } from "./json-file.ts"
import { added, failed, hint, present, show } from "./report.ts"
import { cloudPluginDefaults, MARKETPLACE, PLUGIN_ID } from "./settings.ts"
import { Shell } from "./shell.ts"

/**
 * Installs the plugin of the saved release channel while the cloud environment is prepared. The
 * settings entries of {@link cloudPluginDefaults} only declare it: Claude Code then fetches it in
 * the background once the session is open, so the first turn, and often the whole session, runs
 * without HolyAgent's root, rules and skills. Installed here, it is there when the session starts.
 *
 * Nothing runs for `latest` or no channel (claude.ai syncs that plugin), nor when the user settings
 * hold another marketplace source or have the plugin off, because an install would undo the
 * person's choice. Without `claude` on PATH the session still fetches the plugin itself, later, so
 * that is a `~` line; a failed command is a `!` line.
 */
export const installCloudPlugin = Effect.fn("installCloudPlugin")(function* (
  env: Env,
  channel: string | undefined,
  dryRun: boolean,
) {
  const ref = pluginRef(channel)
  if (ref === undefined) return []
  const source = `${MARKETPLACE.repo}#${ref}`
  if (dryRun) return [added(`plugin: would install ${PLUGIN_ID} from ${source}`)]
  const settings = yield* readJsonObject(userFiles(env).settings)
  const markets = settings.extraKnownMarketplaces
  const plugins = settings.enabledPlugins
  const [declared] = cloudPluginDefaults(channel)
  if (
    !isJsonObject(markets) ||
    show(markets[MARKETPLACE.name]) !== show(declared?.value) ||
    !isJsonObject(plugins) ||
    plugins[PLUGIN_ID] !== true
  )
    return [hint("plugin: not installed ahead of the session, because your settings choose it")]
  const shell = yield* Shell
  const claude = yield* shell.which("claude")
  if (Option.isNone(claude))
    return [
      hint(
        "plugin: claude is not on PATH, so the session fetches the plugin after it opens and its first turn may run without HolyAgent",
      ),
    ]
  const cwd = homeDirectory(env)
  const market = yield* shell.run(claude.value, ["plugin", "marketplace", "add", source], { cwd })
  if (market.exitCode !== 0) return [failed("plugin: claude plugin marketplace add", market)]
  const install = yield* shell.run(
    claude.value,
    ["plugin", "install", PLUGIN_ID, "--scope", "user"],
    { cwd },
  )
  if (install.exitCode !== 0) return [failed("plugin: claude plugin install", install)]
  return [
    install.stdout.includes("already installed")
      ? present(`plugin: ${PLUGIN_ID} already installed`)
      : added(`plugin: installed ${PLUGIN_ID} from ${source}`),
  ]
})
