import pins from "./pi-packages.json" with { type: "json" }
import { commandSpecifier, npmSourceInRange } from "./version-range.ts"

/** The npm name of a Pi package that HolyAgent versions in `pi-packages.json`. */
export type PiPackageName = keyof typeof pins

/**
 * The minimum version of every Pi package HolyAgent can enable, by npm name, as a zeroed caret
 * (`^X.0.0`, `^0.X.0`, `^0.0.X`): the first release of the line HolyAgent was checked against, and
 * every later release of that line. `pi-packages.json` is the one source: `mise run deps:update`
 * moves a range when the registry has a newer line, and `mise run deps:check` fails when one is
 * behind. A move of the `@ff-labs/pi-fff` range must recheck what `pi/fff/settings.ts` reads from
 * the package: its tool names, settings keys and native hosts.
 */
export const PI_PACKAGE_VERSIONS: Readonly<Record<PiPackageName, string>> = pins

/**
 * The version a command line or a Pi source names for a package: the range of `pi-packages.json` in
 * its shell-safe form ({@link commandSpecifier}), which `pi install`, `npx`, `bunx`, `npm exec` and
 * `mise exec` all read as that interval.
 */
export const piPackageSpecifier = (name: PiPackageName): string =>
  commandSpecifier(PI_PACKAGE_VERSIONS[name])

/** The Pi package source of a package at its range: `npm:<name>@<specifier>`. */
export const piPackageSource = (name: PiPackageName): string =>
  `npm:${name}@${piPackageSpecifier(name)}`

/**
 * Whether a source Pi reports for a loaded package is `npm:<name>@<version>` of that package with a
 * version inside its range ({@link npmSourceInRange}): the range the setup wrote, or an exact
 * release inside it that an older HolyAgent or a person wrote. A source without a version, of
 * another package or of another kind (git, a path) is not.
 */
export const piPackageSourceMatches = (name: PiPackageName, source: string): boolean =>
  npmSourceInRange(source, name, PI_PACKAGE_VERSIONS[name])
