import { sep } from "node:path"

import { toPosix } from "../domain/paths.ts"

/** Placeholder for the installed Pi package path in model-facing guidance. */
export const PI_ROOT_PLACEHOLDER = "${HOLYAGENT_PI_ROOT}"

/** The Bun flags that keep a project's environment file and config out of the CLI. */
export const bunFlags = (bunfig: string): ReadonlyArray<string> => [
  "--no-env-file",
  `--config=${bunfig}`,
]

/** How {@link fillPackageRoot} writes the command it puts where a text names the bundled CLI. */
export interface PackageRootForm {
  /**
   * Names the install path once, as a shell variable the command sets and then uses twice
   * (`PKG='<root>'; bun ... "$PKG/scripts/..."`), where the plain form writes it into the
   * `--config` flag and into the script path. For a text that has little room, such as the context
   * a session starts with, in which a long install path would otherwise count twice.
   */
  readonly rootOnce?: boolean
}

/** Routes model-facing agent commands to the isolated bundled CLI for the installed package. */
export const fillPackageRoot = (
  prompt: string,
  packageRoot: string,
  platformPath: { readonly sep: string } = { sep },
  form: PackageRootForm = {},
): string => {
  const root = toPosix(packageRoot, platformPath.sep)
  const quote = (value: string) => "'" + value.replaceAll("'", "'\"'\"'") + "'"
  const command =
    form.rootOnce === true
      ? `PKG=${quote(root)}; ${[
          "bun",
          ...bunFlags('"$PKG/scripts/empty-bunfig.toml"'),
          '"$PKG/scripts/holyagent-cli.js"',
        ].join(" ")}`
      : [
          "bun",
          ...bunFlags(quote(root + "/scripts/empty-bunfig.toml")),
          quote(root + "/scripts/holyagent-cli.js"),
        ].join(" ")
  return prompt
    .replaceAll(/`holyagent-cli (?=[^`])/g, () => "`" + command + " ")
    .replaceAll(PI_ROOT_PLACEHOLDER + "/scripts/holyagent-cli.js", () => command)
    .replaceAll(PI_ROOT_PLACEHOLDER, () => root)
}
