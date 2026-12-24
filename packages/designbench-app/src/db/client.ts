import type { Db } from "./boot.ts"

/** The one database of this page load; it is opened the first time a page asks for it. */
let opening: Promise<Db> | undefined

/** Opens the local database once and answers the same promise to every caller. */
export const loadDb = (): Promise<Db> => {
  opening ??= import("./boot.ts").then((module) => module.boot())
  return opening
}

const VISITED = "designbench:visited"

/**
 * Whether this browser has loaded the site before, so its rows are already cached and no skeleton
 * is needed.
 */
export const hasVisited = (): boolean => {
  try {
    return localStorage.getItem(VISITED) === "1"
  } catch {
    return false
  }
}

/**
 * Remembers that the cache now holds rows, so the next visit renders from them without a loading
 * state.
 */
export const markVisited = (): void => {
  try {
    localStorage.setItem(VISITED, "1")
  } catch {
    // Storage may be blocked; the next visit then shows the skeleton once more.
  }
}
