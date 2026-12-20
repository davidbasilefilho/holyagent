"use client"

import { useSyncExternalStore } from "react"

/**
 * A single polite live region for screen readers. Call `announce()` after an action that changes
 * the day (a task scheduled, focus started, a task completed) and render `<Announcer />` once.
 */

let message = ""
let serial = 0
const listeners = new Set<() => void>()

/** Speaks a short message through the live region. Repeating the same message speaks it again. */
export function announce(text: string): void {
  serial += 1
  // A trailing invisible variation makes an identical message a new mutation for screen readers.
  message = serial % 2 === 0 ? text : `${text}\u00a0`
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The visually hidden live region. Render it once per page. */
export function Announcer() {
  const text = useSyncExternalStore(
    subscribe,
    () => message,
    () => "",
  )
  return (
    <output className="sr-only" aria-live="polite" aria-atomic="true">
      {text}
    </output>
  )
}
