"use client"

import { useState, useSyncExternalStore } from "react"

/**
 * A polite live-region message. Render `message` inside an element with `role="status"` that is
 * always in the document (visually hidden is fine). Repeating the same sentence still reads it out.
 */
export function useAnnouncer(): readonly [string, (message: string) => void] {
  const [message, setMessage] = useState("")
  const announce = (next: string) => {
    // A trailing non-breaking space toggles so identical messages are still announced.
    setMessage((previous) => (previous === next ? `${next} ` : next))
  }
  return [message, announce] as const
}

const QUERY = "(prefers-reduced-motion: reduce)"

function subscribeMotion(listener: () => void) {
  const media = window.matchMedia(QUERY)
  media.addEventListener("change", listener)
  return () => media.removeEventListener("change", listener)
}

/** Whether the person asked for reduced motion. `false` on the server. Prefer CSS media queries; use this for motion driven from script. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia(QUERY).matches,
    () => false,
  )
}

/** Inline styles that hide content visually but keep it for screen readers. */
export const visuallyHidden = {
  position: "absolute",
  width: 1,
  height: 1,
  padding: 0,
  margin: -1,
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
  border: 0,
} as const
