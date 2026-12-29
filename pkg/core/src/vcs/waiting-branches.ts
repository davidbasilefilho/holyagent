import { Clock, Effect } from "effect"

import { gitMaybe } from "./git.ts"

/** The branches that others start from, beside the default branch of `origin`. */
const MAIN_LINES = ["main", "master", "dev", "next"]

const HEADS = "refs/heads/"
const ORIGIN = "refs/remotes/origin/"
const DAY_S = 86_400

/**
 * The branches checked out in a work tree of this clone with a commit that is more than a day old
 * and on no main line, the one with the newest commit first. One without a work tree is left out,
 * since a squash merge leaves its commits on no main line for good. Empty without a main line, or
 * when git does not answer. `stateBranch` holds records and no work. Asks git twice, and no
 * remote.
 */
export const waitingBranches = (stateBranch: string) =>
  Effect.gen(function* () {
    const listed = yield* gitMaybe([
      "for-each-ref",
      "--sort=-committerdate",
      "--format=%(refname) %(objectname) %(symref) %(worktreepath)",
      HEADS,
      ORIGIN,
    ])
    const refs = (listed ?? "").split("\n").map((line) => {
      const [name = "", commit = "", target = "", tree = ""] = line.split(" ")
      return { name, commit, target, isCheckedOut: tree !== "" }
    })
    const head = refs.find(({ name }) => name === `${ORIGIN}HEAD`)?.target.slice(ORIGIN.length)
    const main = new Set([...MAIN_LINES, head])
    const isMain = ({ name }: { readonly name: string }) =>
      (name.startsWith(HEADS) && main.has(name.slice(HEADS.length))) ||
      (name.startsWith(ORIGIN) && main.has(name.slice(ORIGIN.length)))
    const bases = refs.filter(isMain)
    const branches = refs.filter(
      (ref) =>
        ref.isCheckedOut &&
        ref.name.startsWith(HEADS) &&
        !isMain(ref) &&
        ref.name !== `${HEADS}${stateBranch}`,
    )
    if (bases.length === 0 || branches.length === 0) return []
    const own = yield* gitMaybe([
      "rev-list",
      "--topo-order",
      "--reverse",
      "--format=%H %at %P",
      ...branches.map(({ commit }) => commit),
      "--not",
      ...bases.map(({ commit }) => commit),
    ])
    // When the oldest commit up to each one was written; its parents come before it.
    const since = new Map<string, number>()
    for (const line of (own ?? "").split("\n")) {
      if (line === "" || line.startsWith("commit ")) continue
      const [commit = "", at, ...parents] = line.split(" ")
      since.set(
        commit,
        Math.min(Number(at), ...parents.map((parent) => since.get(parent) ?? Infinity)),
      )
    }
    const dayAgo = (yield* Clock.currentTimeMillis) / 1000 - DAY_S
    return branches
      .filter(({ commit }) => (since.get(commit) ?? Infinity) < dayAgo)
      .map(({ name }) => name.slice(HEADS.length))
  })
