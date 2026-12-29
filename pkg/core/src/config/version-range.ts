/**
 * The minimum-version ranges of `pi-packages.json`, read where a command line or a source string
 * needs them. Every range there is a zeroed caret (`^X.0.0`, `^0.X.0`, `^0.0.X`), which names a
 * minimum version and the line it belongs to. The functions below are pure and take no dependency,
 * because the Pi extension runs them inside Pi.
 */

const CARET = /^\^(\d+\.\d+\.\d+)$/
const RELEASE = /^\d+\.\d+\.\d+$/

const numbers = (text: string): ReadonlyArray<number> => text.split(".").map(Number)

/** How many leading numbers of a caret's version a release must share: 1, 2 or 3 (npm's caret rule). */
const sharedParts = ([major = 0, minor = 0]: ReadonlyArray<number>): number =>
  major > 0 ? 1 : minor > 0 ? 2 : 3

/**
 * The shell-safe form of a zeroed caret that npm, npx, bunx, mise and Pi read as the same interval:
 * `^2.0.0` is `2`, `^0.6.0` is `0.6` and `^0.0.5` is `0.0.5`. A `^` is not safe on a command line:
 * `cmd.exe` takes it as its escape character, so a `.cmd` launcher of npx or Pi cannot be given
 * one. A range that is not a zeroed caret is returned unchanged.
 */
export const commandSpecifier = (range: string): string => {
  const version = CARET.exec(range)?.[1]
  if (version === undefined) return range
  const floor = numbers(version)
  const shared = sharedParts(floor)
  return floor.slice(shared).some((part) => part !== 0) ? range : floor.slice(0, shared).join(".")
}

/**
 * Whether a release, written `X.Y.Z` with no prerelease, is inside a zeroed caret (`^1.0.0`) or its
 * {@link commandSpecifier} form (`1`, `0.6`, `0.0.5`): it shares the line's leading numbers and is
 * not below the minimum. A release below the minimum, one in the next line or one that is not a
 * plain release is outside; a range of another shape admits nothing.
 */
export const inRange = (version: string, range: string): boolean => {
  if (!RELEASE.test(version)) return false
  const caret = CARET.exec(range)?.[1]
  const text = caret ?? range
  if (!/^\d+(?:\.\d+){0,2}$/.test(text)) return false
  const parts = numbers(text)
  const floor = [...parts, 0, 0].slice(0, 3)
  const shared = caret === undefined ? parts.length : sharedParts(floor)
  const release = numbers(version)
  const differs = release.findIndex((part, index) => part !== floor[index])
  const sameLine = floor.slice(0, shared).every((part, index) => release[index] === part)
  return sameLine && (differs === -1 || (release[differs] ?? 0) > (floor[differs] ?? 0))
}

/**
 * Whether a package source `npm:<name>@<version>` names that package at a version inside `range`:
 * the range itself in either spelling (`^0.6.0` or `0.6`, which setup writes) or an exact release
 * inside it (which an earlier setup or a person may have written). A source without a version, of
 * another package or of another kind (git, a path) is not.
 */
export const npmSourceInRange = (source: string, name: string, range: string): boolean => {
  const prefix = `npm:${name}@`
  if (!source.startsWith(prefix)) return false
  const version = source.slice(prefix.length)
  return version === range || version === commandSpecifier(range) || inRange(version, range)
}
