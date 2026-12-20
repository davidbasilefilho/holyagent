"use client"

import { useEffect, useRef } from "react"

/**
 * Moves focus to an element after the next commit, for actions that remove or move the focused
 * control (a drop from the platform, a departure, a removal). Returns `focusLater(selector)`.
 */
export function useFocusLater(): (selector: string) => void {
  const pending = useRef<string | null>(null)
  useEffect(() => {
    const selector = pending.current
    if (selector === null) return
    const target = document.querySelector<HTMLElement>(selector)
    if (target === null) return
    pending.current = null
    target.focus({ preventScroll: true })
    target.scrollIntoView({ block: "nearest" })
  })
  return (selector) => {
    pending.current = selector
  }
}
