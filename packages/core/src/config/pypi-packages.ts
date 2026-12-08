import pins from "./pypi-packages.json" with { type: "json" }

/** The PyPI name of a package that HolyAgent versions in `pypi-packages.json`. */
export type PypiPackageName = keyof typeof pins

/**
 * The minimum version of every PyPI package HolyAgent runs, by PyPI name, as a PEP 440 specifier
 * with a lower and an upper bound: `>=X.0.0,<X+1.0.0` (`>=0.X.0,<0.X+1.0` and `>=0.0.X,<0.0.X+1`
 * below 1.0), the interval of a zeroed caret. `pypi-packages.json` is the one source, next to the
 * npm ranges of `pi-packages.json`: `mise run deps:update` moves a range when the index has a newer
 * stable, non-yanked line, and `mise run deps:check` fails when one is behind.
 */
export const PYPI_PACKAGE_VERSIONS: Readonly<Record<PypiPackageName, string>> = pins
