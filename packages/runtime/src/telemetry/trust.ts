import { readFileSync, realpathSync, statSync } from "node:fs"
import { isAbsolute, relative, sep } from "node:path"

import { Context, Effect, Option } from "effect"

/**
 * Whether `path` is below `home` (never `home` itself), as two real paths. Windows compares without
 * regard to case, as its file system does.
 */
const below = (path: string, home: string): boolean => {
  const windows = process.platform === "win32"
  const from = windows ? relative(home.toLowerCase(), path.toLowerCase()) : relative(home, path)
  return from !== "" && from !== ".." && !from.startsWith(`..${sep}`) && !isAbsolute(from)
}

/** The command's first output line, split at colons; undefined when it fails. */
const printed = (command: string[]): ReadonlyArray<string> | undefined => {
  const done = Bun.spawnSync(command, { stdin: "ignore", stderr: "ignore", env: {} })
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
 * on macOS), never from the environment. Windows has no groups to read, so none is found there.
 */
export const privateGroupId = (): number | undefined =>
  Effect.runSync(
    Effect.try(() => {
      const uid = process.getuid?.()
      if (uid === undefined || process.platform === "win32") return undefined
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

/**
 * Whether the account can rely on `path` (a folder to search or a CLI to run) as a place only it
 * writes: the path is absolute, what it names (links followed) lies inside the account's `home`,
 * the account owns it, other users cannot write it, and the group cannot write it unless that is
 * the account's private group (`privateGid`, see {@link privateGroupId}). Windows has no owner or
 * group bits to read (its access lists decide), so the home and the absolute path are all it
 * checks. A path that does not exist is not trusted. The launcher the job runs holds the same rule
 * for what it finds at run time, so a value saved here is checked again before anything runs.
 *
 * `home` is the account's home: for a registration it is the run's home, which the home guard
 * (`ownsHome`) has already shown to be the account's own.
 */
export const trustedPath = (path: string, home: string, privateGid?: number): boolean =>
  isAbsolute(path) &&
  Effect.runSync(
    Effect.try(() => {
      const real = realpathSync(path)
      if (!below(real, realpathSync(home))) return false
      const uid = process.getuid?.()
      if (uid === undefined || process.platform === "win32") return true
      const { uid: owner, gid, mode } = statSync(real)
      return owner === uid && (mode & 0o002) === 0 && ((mode & 0o020) === 0 || gid === privateGid)
    }).pipe(Effect.orElseSucceed(() => false)),
  )
