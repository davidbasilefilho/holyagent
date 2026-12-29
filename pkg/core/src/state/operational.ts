import { lstat, realpath } from "node:fs/promises"
import { basename, dirname, isAbsolute, join, resolve, sep } from "node:path"

import { Effect, Option } from "effect"

import type { OperationalResource } from "../domain/assignment.ts"
import { InvalidDraft } from "../domain/errors.ts"
import { hasCode, io } from "./files.ts"

/** Resolves a target through existing symlinks and its closest existing parent. */
const canonical = (path: string): Effect.Effect<string, InvalidDraft> =>
  io(path, () => realpath(path)).pipe(
    Effect.catch((error) => {
      if (!hasCode(error.cause, "ENOENT"))
        return Effect.fail(
          new InvalidDraft({
            message: `Cannot resolve operational target ${path}: ${error.message}`,
          }),
        )
      return io(path, () => lstat(path)).pipe(
        Effect.flatMap(() =>
          Effect.fail(
            new InvalidDraft({
              message: `Cannot resolve operational target ${path}: dangling symlink or inaccessible path`,
            }),
          ),
        ),
        Effect.catch((problem) => {
          if (problem instanceof InvalidDraft) return Effect.fail(problem)
          if (!hasCode(problem.cause, "ENOENT") || dirname(path) === path)
            return Effect.fail(
              new InvalidDraft({
                message: `Cannot inspect operational target ${path}: ${problem.message}`,
              }),
            )
          return canonical(dirname(path)).pipe(Effect.map((parent) => join(parent, basename(path))))
        }),
      )
    }),
  )

const comparable = (path: string) => resolve(path).split(sep).join("/").toLowerCase()
const contains = (parent: string, child: string) =>
  child === parent || child.startsWith(parent.endsWith("/") ? parent : `${parent}/`)
const overlaps = (a: string, b: string) => contains(a, b) || contains(b, a)
/** Whether `target` lies in `root` outside the folders that hold repository and HolyAgent state. */
const worksIn = (root: string, target: string) =>
  contains(root, target) &&
  !target
    .slice(root.length)
    .split("/")
    .some((part) => part === ".git" || part === ".holyagent")

/**
 * Whether `target`, which resolves to `resolved`, is a file of the worktree whose real root is
 * `root`, written through a link that lies above that root (`/var` for `/private/var` on macOS, a
 * short Windows name). Git lists a worktree by its real path, so such a spelling matches no root as
 * written. The target is only respelled when what it writes below the root is what it resolves to
 * and the folder it names as the root is that real folder, not a link to it.
 */
const respelled = (root: string, target: string, resolved: string) =>
  Effect.gen(function* () {
    const real = comparable(root)
    const there = comparable(resolved)
    if (!worksIn(real, there)) return false
    const tail = there.slice(real.length).split("/").filter(Boolean)
    const parts = resolve(target).split(sep)
    const written = parts.slice(parts.length - tail.length)
    if (
      written.length !== tail.length ||
      written.some((part, at) => part.toLowerCase() !== tail[at])
    )
      return false
    const anchor = parts.slice(0, parts.length - tail.length).join(sep)
    const info = yield* io(anchor, () => lstat(anchor))
    return !info.isSymbolicLink() && comparable(yield* canonical(anchor)) === real
  }).pipe(Effect.catch(() => Effect.succeed(false)))

/**
 * Validates local targets against the known worktrees of the repository; this does not grant file
 * permissions. A target that is a worktree's root itself or lies in its files, as written and as it
 * resolves, is that work location and is allowed, since an operational writer already waits for
 * every Running writer. One that contains a worktree without being its root, reaches or leaves one
 * through a link, lies in `.holyagent`, or lies in the git directory `gitDirectory` (`.git`, which
 * holds the state worktree under `holyagent/` and git's own files) is refused.
 */
export const validateOperationalResources = (
  resources: ReadonlyArray<OperationalResource>,
  worktrees: ReadonlyArray<string>,
  gitDirectory?: string,
) =>
  Effect.gen(function* () {
    if (resources.length === 0) return
    const roots = yield* Effect.forEach(worktrees, (root) => canonical(root))
    const git =
      gitDirectory === undefined ? undefined : [gitDirectory, yield* canonical(gitDirectory)]
    for (const resource of resources) {
      const { target } = resource
      if (
        !isAbsolute(target) ||
        target.split(/[\\/]/).some((part) => part === "." || part === "..")
      )
        return yield* new InvalidDraft({
          message: `Operational target must be an absolute path without . or .. segments: ${target}`,
        })
      const resolved = yield* canonical(target)
      if (
        git !== undefined &&
        (contains(comparable(git[0] ?? ""), comparable(target)) ||
          contains(comparable(git[1] ?? ""), comparable(resolved)))
      )
        return yield* new InvalidDraft({
          message: `Operational target is inside the git directory, which holds git's files and the state worktree: ${target}`,
        })
      const workLocation =
        worktrees.some(
          (root, index) =>
            worksIn(comparable(root), comparable(target)) &&
            worksIn(comparable(roots[index] ?? root), comparable(resolved)),
        ) ||
        Option.isSome(yield* Effect.findFirst(roots, (root) => respelled(root, target, resolved)))
      if (
        !workLocation &&
        worktrees.some(
          (root, index) =>
            overlaps(comparable(root), comparable(target)) ||
            overlaps(comparable(roots[index] ?? root), comparable(resolved)),
        )
      )
        return yield* new InvalidDraft({
          message: `Operational target overlaps a repository worktree without being in its files: ${target}`,
        })
    }
  })
