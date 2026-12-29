import { join } from "node:path"

import { type Env, homeDirectory } from "./environment.ts"

/** Recognized package layouts for the running public CLI. */
export type PackageRunner = "bunx" | "npm" | "mise" | "unknown"

const portable = (value: string) => value.replaceAll("\\", "/").replace(/\/+$/, "")

const bunxRootPattern =
  /(?:^|\/)(?:bunx-\d+-holyagent|\.bunx-\d+\/holyagent)(?:@([^/]+))?\/node_modules\/holyagent$/i

/** Bunx places its resolved package in a temporary directory named after the package request. */
export const isBunxPackageRoot = (root: string): boolean => bunxRootPattern.test(portable(root))

/**
 * Reads an unambiguous channel from the live Bunx request, not the manifest of the artifact. Bunx
 * has no public selector argument in the child. Its npm exec environment corroborates the request
 * directory. Unknown cache forms, suffix collisions and disagreeing aliases stay pinned.
 */
export const bunxReleaseChannel = (
  env: Env,
  roots: ReadonlyArray<string>,
): "dev" | "next" | "latest" | undefined => {
  if (
    env.npm_command !== "exec" ||
    !/(?:^|\/)bunx?(?:\.exe)?$/i.test(portable(env.npm_execpath ?? ""))
  )
    return undefined
  const requests = roots.flatMap((root) => {
    const match = bunxRootPattern.exec(portable(root))
    return match === null ? [] : [match[1]]
  })
  const [selector] = requests
  return (selector === "dev" || selector === "next" || selector === "latest") &&
    requests.every((request) => request === selector)
    ? selector
    : undefined
}

/** Npm exec runs a package from its transient npx cache. */
export const isNpmExecPackageRoot = (root: string): boolean =>
  /\/_npx\/[^/]+\/node_modules\/holyagent$/i.test(portable(root))

/** Identify a runner only from its recorded package layout, not from programs on PATH. */
export const packageRunner = (root: string, env: Env): PackageRunner => {
  const path = portable(root)
  if (isBunxPackageRoot(root)) return "bunx"
  if (/\/installs\/npm-holyagent\/[^/]+\/(?:lib\/)?node_modules\/holyagent$/i.test(path))
    return "mise"
  const bun = portable(env.BUN_INSTALL ?? join(homeDirectory(env), ".bun"))
  if (path === `${bun}/install/global/node_modules/holyagent`) return "bunx"
  if (isNpmExecPackageRoot(path)) return "npm"
  const prefix = env.npm_config_prefix ?? env.NPM_CONFIG_PREFIX
  if (
    prefix !== undefined &&
    ["/lib/node_modules/holyagent", "/node_modules/holyagent"].some(
      (suffix) => path === portable(prefix) + suffix,
    )
  )
    return "npm"
  if (/^(?:\/usr(?:\/local)?\/lib|.*\/AppData\/Roaming\/npm)\/node_modules\/holyagent$/i.test(path))
    return "npm"
  return "unknown"
}
