import { isAbsolute, join } from "node:path"

/**
 * The data folder Claude Code keeps for an installed plugin: `CLAUDE_PLUGIN_DATA`, which a hook
 * has, else the one that belongs to the place of `script` in the plugin cache, because the Bash of
 * a session has no such variable.
 * `<claude>/plugins/cache/<marketplace>/<plugin>/<version>/scripts/` keeps its data in
 * `<claude>/plugins/data/<plugin>-<marketplace>`. Undefined for a script anywhere else. The
 * launcher of the plugin's scripts runs this at every start, so it loads nothing else.
 */
export const pluginData = (
  env: Readonly<Record<string, string | undefined>>,
  script: string,
): string | undefined => {
  const given = env.CLAUDE_PLUGIN_DATA?.trim()
  if (given !== undefined && given !== "" && isAbsolute(given)) return given
  const cached =
    /^(?<claude>.*)[\\/]plugins[\\/]cache[\\/](?<marketplace>[^\\/]+)[\\/](?<plugin>[^\\/]+)[\\/][^\\/]+[\\/]scripts[\\/][^\\/]+$/.exec(
      script,
    )?.groups
  return cached?.claude === undefined
    ? undefined
    : join(
        cached.claude,
        "plugins",
        "data",
        `${cached.plugin}-${cached.marketplace}`.replaceAll(/[^A-Za-z0-9_-]/g, "-"),
      )
}
