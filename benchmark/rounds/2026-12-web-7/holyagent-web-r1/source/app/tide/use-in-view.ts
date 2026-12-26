"use client"

import { type RefObject, useEffect, useState } from "react"

/**
 * Whether an element is on screen, so a running timer can follow a reader who scrolls past it.
 * `view` names the view that holds the element: the element is new each time that view opens.
 */
export const useInView = (ref: RefObject<Element | null>, view: string) => {
  const [inView, setInView] = useState(true)
  useEffect(() => {
    const element = ref.current
    if (!element) return
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries.at(-1)
        if (entry) setInView(entry.isIntersecting)
      },
      { threshold: 0.2 },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [ref, view])
  return inView
}
