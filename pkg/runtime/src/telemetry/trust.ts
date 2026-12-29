import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from "node:fs"
import { dirname, isAbsolute, join, relative, sep } from "node:path"

import { spawnProcessSync } from "@holyagent/core/platform/index.ts"
import { Context, Effect, Option } from "effect"

/** Whether `path` is below `home` (never `home` itself), as two real paths. */
const below = (path: string, home: string): boolean => {
  const from = relative(home, path)
  return from !== "" && from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from)
}

/** The command's first output line, split at colons; undefined when it fails. */
const printed = (command: string[]): ReadonlyArray<string> | undefined => {
  const done = spawnProcessSync(command, { env: {} })
  return done.exitCode === 0 ? done.stdout.toString().trim().split("\n")[0]?.split(":") : undefined
}

/** The entry of `/etc/<database>` whose id (the third field) is `id`, else what `getent` prints. */
const databaseEntry = (database: "passwd" | "group", id: string) => {
  const inFile = Effect.try(() =>
    readFileSync(`/etc/${database}`, "utf8")
      .split("\n")
      .map((line) => line.split(":"))
      .find((entry) => entry[2] === id),
  ).pipe(Effect.orElseSucceed(() => undefined))
  return Effect.runSync(inFile) ?? printed(["/usr/bin/getent", database, id])
}

/**
 * The id of the account's private group: its primary group (`gid`) when that group (`group`, by its
 * name) is named like the user (`name`), so no other account belongs to it. Undefined for a shared
 * group such as `staff` or `users`.
 */
export const privateGidFrom = (
  name: string | undefined,
  gid: string | undefined,
  group: string | undefined,
): number | undefined =>
  name !== undefined && name !== "" && group === name && /^\d+$/.test(gid ?? "")
    ? Number(gid)
    : undefined

/**
 * The group id of the account's private group, or undefined when it has none: the primary group of
 * the account, when that group is named like the user (the user private group that Debian, Ubuntu,
 * Fedora and their kin give each user, which only that user belongs to). A file the account owns
 * may be group-writable for that group without anyone else being able to write it. Read from the
 * account database (`/etc/passwd` and `/etc/group`, then `getent` for a directory service, or `id`
 * on macOS), never from the environment.
 */
export const privateGroupId = (): number | undefined =>
  Effect.runSync(
    Effect.try(() => {
      const uid = process.getuid?.()
      if (uid === undefined) return undefined
      const darwin = process.platform === "darwin"
      const passwd = darwin ? printed(["/usr/bin/id", "-P"]) : databaseEntry("passwd", String(uid))
      const [name, gid] = [passwd?.[0], passwd?.[3]]
      if (!name || gid === undefined || !/^\d+$/.test(gid)) return undefined
      const group = darwin
        ? printed(["/usr/bin/id", "-gn", name])?.[0]
        : databaseEntry("group", gid)?.[0]
      return privateGidFrom(name, gid, group)
    }).pipe(Effect.orElseSucceed((): number | undefined => undefined)),
  )

/**
 * Replaces the lookup of the account's private group (see {@link privateGroupId}) with the group id
 * it gives, or undefined for none, for tests: the group of a scratch file depends on the machine
 * the test runs on.
 */
export class PrivateGroup extends Context.Service<PrivateGroup, number | undefined>()(
  "holyagent/PrivateGroup",
) {}

/** The private group the run uses: the injected one, else the account database's. */
export const privateGroup: Effect.Effect<number | undefined> = Effect.serviceOption(
  PrivateGroup,
).pipe(Effect.map((injected) => (Option.isSome(injected) ? injected.value : privateGroupId())))

/** The most files and folders looked at in a CLI's folder: a folder with more is not a CLI's. */
const LOADED = 2_000

/** What `launcher.txt` calls `MISSING`: nothing is there, which is no one's refusal. */
const MISSING = "missing"

/**
 * Why the account cannot rely on `path` as a file or folder only it writes, or undefined when it
 * can: another account owns it, others can write it, or its group can and that group is not the
 * account's private group (`privateGid`, see {@link privateGroupId}). `path` is a real path.
 */
const ownerFlaw = (path: string, privateGid: number | undefined): string | undefined => {
  const uid = process.getuid?.()
  if (uid === undefined) return undefined
  const { uid: owner, gid, mode } = statSync(path)
  if (owner !== uid) return "owned by another account"
  if ((mode & 0o002) !== 0) return "writable by others"
  if ((mode & 0o020) !== 0 && gid !== privateGid) return "writable by its group"
  return undefined
}

/** The reason with where it was found, unless there was nothing to find. */
const found = (where: string, why: string | undefined) =>
  why === undefined || why === MISSING ? why : `${where} is ${why}`

/** Like {@link ownerFlaw} for a file and every folder above it up to `root`, which it is below. */
const pathFlaw = (real: string, root: string, privateGid: number | undefined) => {
  if (!below(dirname(real), root)) return "outside your home"
  const own = ownerFlaw(real, privateGid)
  if (own !== undefined) return own
  for (let up = dirname(real); up !== root && up !== dirname(up); up = dirname(up)) {
    const above = found("a folder above it", ownerFlaw(up, privateGid))
    if (above !== undefined) return above
  }
  return undefined
}

/**
 * Why the account cannot rely on the program at `path`, one file that loads no other of ours, or
 * undefined when it can: the rule of {@link cliFlaw} for the file and the folders above it.
 */
export const programFlaw = (path: string, home: string, privateGid?: number): string | undefined =>
  Effect.runSync(
    Effect.try(() => pathFlaw(realpathSync(path), realpathSync(home), privateGid)).pipe(
      Effect.orElseSucceed((): string | undefined => MISSING),
    ),
  )

/**
 * Why the account cannot rely on the CLI at `script` (a path that is absolute), or undefined when
 * it can. Everything the CLI is made of must be the account's alone, as {@link ownerFlaw} judges,
 * and where the account put it: the script, every folder from the one it sits in up to `home` (the
 * account's own, which the home guard `ownsHome` has shown to be the account's; the home itself is
 * not looked at), the whole folder it sits in with the chunks and the bunfig it loads (a link in it
 * is refused, as a way to send the CLI elsewhere) and the `package.json` beside that folder. The
 * script lies inside `home`, in a folder of its own below it. The words are those of the launcher,
 * which holds the same rule for what it finds at run time, so a value saved here is checked again
 * before anything runs. A path that does not exist is `"missing"`.
 */
export const cliFlaw = (script: string, home: string, privateGid?: number): string | undefined => {
  if (!isAbsolute(script)) return "not an absolute path"
  return Effect.runSync(
    Effect.try(() => {
      const real = realpathSync(script)
      const root = realpathSync(home)
      const folder = dirname(real)
      const placed = pathFlaw(real, root, privateGid)
      if (placed !== undefined) return placed
      let seen = 0
      const look = (dir: string): string | undefined => {
        for (const entry of readdirSync(dir, { withFileTypes: true })) {
          seen += 1
          if (seen > LOADED) return "holds too many files to check"
          const path = join(dir, entry.name)
          if (entry.isSymbolicLink()) return "something it loads is a link"
          const bad = found("something it loads", ownerFlaw(path, privateGid))
          if (bad !== undefined) return bad
          const deeper = entry.isDirectory() ? look(path) : undefined
          if (deeper !== undefined) return deeper
        }
        return undefined
      }
      const manifest = join(dirname(folder), "package.json")
      return (
        look(folder) ??
        (below(dirname(folder), root) && existsSync(manifest)
          ? found("something it loads", ownerFlaw(manifest, privateGid))
          : undefined)
      )
    }).pipe(Effect.orElseSucceed((): string | undefined => MISSING)),
  )
}
