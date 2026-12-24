import type { AnyRouter } from "@tanstack/react-router"

import { VERSION_URL } from "../shared/data.ts"

/** How often an open page asks whether a newer build was published. */
const CHECK_MS = 60_000

/** Reads the id of the published build; `undefined` when it cannot be read. */
const publishedVersion = async (): Promise<string | undefined> => {
  const response = await fetch(VERSION_URL, { cache: "no-store" }).catch(() => undefined)
  if (response?.ok !== true) return undefined
  const { id } = (await response.json().catch(() => ({}))) as { readonly id?: unknown }
  return typeof id === "string" ? id : undefined
}

/**
 * Whether a reload now would interrupt the visitor: an evaluation is open, a window is open or a
 * field has the focus.
 */
const isBusy = (): boolean =>
  location.pathname.startsWith("/evaluate") ||
  document.querySelector("[role=dialog], [role=alertdialog]") !== null ||
  document.activeElement?.matches("input, textarea, [contenteditable]") === true

/**
 * Keeps an open page on the published build. The first id it reads is the page's own. Once another
 * is published, the page reloads while nobody is looking at it or as the visitor comes back to it,
 * and otherwise loads the next page they open afresh, so nothing they are doing is interrupted.
 * Returns the function that stops it.
 */
export const keepCurrent = (router: Pick<AnyRouter, "subscribe">): (() => void) => {
  let own: string | undefined
  let outdated = false
  const check = async (returning: boolean) => {
    const published = await publishedVersion()
    own ??= published
    outdated ||= published !== undefined && published !== own
    if (outdated && !isBusy() && (returning || document.hidden)) location.reload()
  }
  const onVisible = () => {
    if (!document.hidden) void check(true)
  }
  const timer = setInterval(() => void check(false), CHECK_MS)
  document.addEventListener("visibilitychange", onVisible)
  const unsubscribe = router.subscribe("onBeforeNavigate", ({ toLocation, pathChanged }) => {
    if (outdated && pathChanged) location.assign(toLocation.href)
  })
  void check(false)
  return () => {
    clearInterval(timer)
    document.removeEventListener("visibilitychange", onVisible)
    unsubscribe()
  }
}
