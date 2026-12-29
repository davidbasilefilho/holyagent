import { posix } from "node:path"

import { Data, Effect } from "effect"

/** A `package.blood` cannot be read as this module expects. */
export class BloodPackageError extends Data.TaggedError("BloodPackageError")<{
  readonly detail: string
}> {
  /** The description shown to the user. */
  override get message() {
    return this.detail
  }
}

/** A package written in Blood, by the file that declares it. */
export interface BloodPackage {
  readonly name: string
  /** The path of its `package.blood`. */
  readonly manifest: string
  /** Its sources but the tests in Blood, and the `package.blood` of each package it depends on. */
  readonly uses: ReadonlyArray<string>
}

type Read<E> = (path: string) => Effect.Effect<string, E>

/** The text of a package without its comments, which can hold the words of a field. */
const declared = (text: string) => text.replace(/^\s*\/\/.*$/gm, "")

/**
 * The packages in Blood of the repository, by name. The compiler builds a package from every source
 * of its folder, so a change to one of them reaches every package that depends on it. A test in
 * Blood (`*_tests.blood`) is in no program, and `mise run test:blood` runs them all.
 */
export const bloodPackages = <E>(files: ReadonlySet<string>, read: Read<E>) =>
  Effect.gen(function* () {
    const found = yield* Effect.forEach(
      [...files].filter((path) => posix.basename(path) === "package.blood"),
      (manifest) =>
        read(manifest).pipe(
          Effect.map(declared),
          Effect.flatMap((text) => {
            const name = /^\s*name:\s*"(\w+)"/m.exec(text)?.[1]
            if (name === undefined)
              return Effect.fail(
                new BloodPackageError({ detail: `${JSON.stringify(manifest)} names no package` }),
              )
            return Effect.succeed({
              name,
              manifest,
              folder: posix.join(
                posix.dirname(manifest),
                /^\s*src:\s*"([^"]+)"/m.exec(text)?.[1] ?? ".",
              ),
              // One that names a source comes from elsewhere at a fixed version, which only the
              // manifest changes.
              deps: [...text.matchAll(/\bDep\s*\{\s*name:\s*"(\w+)"(?![^{}]*\bsource:)/g)].map(
                ([, dep = ""]) => dep,
              ),
            })
          }),
        ),
    )
    const manifests = new Map(found.map(({ name, manifest }) => [name, manifest]))
    const packages = new Map<string, BloodPackage>()
    for (const { name, manifest, folder, deps } of found) {
      const missing = deps.find((dep) => !manifests.has(dep))
      if (missing !== undefined)
        return yield* new BloodPackageError({
          detail: `${JSON.stringify(manifest)} depends on "${missing}", which is no package here`,
        })
      packages.set(name, {
        name,
        manifest,
        uses: [
          ...[...files].filter(
            (path) =>
              path.endsWith(".blood") &&
              !path.endsWith("_tests.blood") &&
              path !== manifest &&
              posix.dirname(path) === folder,
          ),
          ...deps.flatMap((dep) => manifests.get(dep) ?? []),
        ],
      })
    }
    return packages
  })

/** The `package.blood` of each program a command builds: `blood build x.main`. */
export const programsBuilt = (
  command: string,
  packages: ReadonlyMap<string, BloodPackage>,
): ReadonlyArray<string> =>
  [...command.matchAll(/\bbuild (\w+)\.main\b/g)].flatMap(
    ([, name = ""]) => packages.get(name)?.manifest ?? [],
  )
