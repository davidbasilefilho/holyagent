import { useEffect, useRef } from "react"

const scrolls = (area: HTMLElement) =>
  area.scrollHeight > area.clientHeight + 1 &&
  ["auto", "scroll"].includes(getComputedStyle(area).overflowY)

/**
 * Lets the keyboard scroll a view that has nothing to focus in it. The view, or the element right
 * around it, takes focus only while it has something to scroll, so it adds no empty stop.
 */
export const useScrollStop = <Element extends HTMLElement>() => {
  const view = useRef<Element>(null)
  useEffect(() => {
    const areas = [view.current, view.current?.parentElement].filter(
      (area): area is HTMLElement => area instanceof HTMLElement,
    )
    const release = () => {
      for (const area of areas) area.removeAttribute("tabindex")
    }
    const observer = new ResizeObserver(() => {
      release()
      const area = areas.find(scrolls)
      if (area !== undefined) area.tabIndex = 0
    })
    for (const area of areas) observer.observe(area)
    return () => {
      observer.disconnect()
      release()
    }
  }, [])
  return view
}
