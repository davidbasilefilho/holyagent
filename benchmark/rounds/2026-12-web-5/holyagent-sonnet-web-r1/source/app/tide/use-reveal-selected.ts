"use client"

import { useEffect } from "react"

import { prefersReducedMotion } from "./use-task-drag"

/**
 * Keeps the selected task in view when it is selected, clear of what a vision lays over the page:
 * the task's `scroll-margin` says how much room that takes.
 */
export const useRevealSelected = (selectedId: number | null) => {
  useEffect(() => {
    if (selectedId === null) return
    document.querySelector(`[data-task-block="${selectedId}"]`)?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: prefersReducedMotion() ? "instant" : "smooth",
    })
  }, [selectedId])
}
