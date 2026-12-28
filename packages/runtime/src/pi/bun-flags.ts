import { sep } from "node:path"

import { toPosix } from "@holyagent/core/domain/paths.ts"

/** Placeholder for the installed Pi package path in model-facing guidance. */
export const PI_ROOT_PLACEHOLDER = "${HOLYAGENT_PI_ROOT}"

/**
 * The Node flags that run one of the package's bundles when no Bun is found: Node reads no `.env`
 * file or Bun config, so only its notice of an experimental API is kept out of the output.
 */
export const NODE_FLAGS: ReadonlyArray<string> = ["--disable-warning=ExperimentalWarning"]

/** The Bun flags that keep a project's environment file and config out of the CLI. */
export const bunFlags = (bunfig: string): ReadonlyArray<string> => [
  "--no-env-file",
  `--config=${bunfig}`,
]

/** How {@link fillPackageRoot} writes the command it puts where a text names the bundled CLI. */
export interface PackageRootForm {
  /**
   * Writes the whole command once, in a line above the text that says what `holyagent-cli` stands
   * for, and leaves the text's own commands short, where the plain form writes it out at each one.
   * That line names the install path once too, as a shell variable. For a text that has little
   * room, such as the context a session starts with, in which a long install path would count many
   * times.
   */
  readonly rootOnce?: boolean
  /**
   * The Node that runs the CLI when no Bun is found, with `/` separators: the command then names it
   * instead of `bun` and passes none of Bun's flags (Node reads no `.env` file or Bun config).
   * Undefined, the default, names Bun.
   */
  readonly node?: string | undefined
  /**
   * The full path of the Bun that runs the CLI, with `/` separators, for a Bun a shell would not
   * find by the name `bun` (one in `~/.bun/bin` that `PATH` lacks, as in a Pi started from a
   * desktop): the command names it, quoted, in place of `bun`. Ignored when `node` is given.
   */
  readonly bun?: string | undefined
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
  const runtime = (bunfig: string) =>
    form.node === undefined
      ? [form.bun === undefined ? "bun" : quote(form.bun), ...bunFlags(bunfig)]
      : [quote(form.node), ...NODE_FLAGS]
  const command =
    form.rootOnce === true
      ? `PKG=${quote(root)}; ${[
          ...runtime('"$PKG/scripts/empty-bunfig.toml"'),
          '"$PKG/scripts/holyagent-cli.js"',
        ].join(" ")}`
      : [
          ...runtime(quote(root + "/scripts/empty-bunfig.toml")),
          quote(root + "/scripts/holyagent-cli.js"),
        ].join(" ")
  const text =
    form.rootOnce === true
      ? `Here \`holyagent-cli <command>\` stands for \`${command} <command>\`.\n\n${prompt}`
      : prompt.replaceAll(/`holyagent-cli (?=[^`])/g, () => "`" + command + " ")
  return text
    .replaceAll(PI_ROOT_PLACEHOLDER + "/scripts/holyagent-cli.js", () => command)
    .replaceAll(PI_ROOT_PLACEHOLDER, () => root)
}
