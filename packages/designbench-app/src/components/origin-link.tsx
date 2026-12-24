/** @jsxImportSource react */
import { Link } from "@tanstack/react-router"
import type { LinkComponentProps } from "@tanstack/react-router"
import type { MouseEvent } from "react"

/**
 * Records where on the page a navigation was started, as the pivot of the page transition: the
 * pointer position for a click, the middle of the link for a keypress. The stylesheet reads
 * `--vt-x` and `--vt-y` to grow the next page out of that point.
 */
const markPivot = (event: MouseEvent<HTMLElement>): void => {
  const box = event.currentTarget.getBoundingClientRect()
  const fromKeyboard = event.detail === 0
  const x = fromKeyboard ? box.left + box.width / 2 : event.clientX
  const y = fromKeyboard ? box.top + box.height / 2 : event.clientY
  document.documentElement.style.setProperty("--vt-x", `${Math.round(x)}px`)
  document.documentElement.style.setProperty("--vt-y", `${Math.round(y)}px`)
}

/** A router link whose page transition is origin-aware. */
export function OriginLink(props: LinkComponentProps<"a">) {
  const { onClick, ...rest } = props
  return (
    <Link
      {...rest}
      onClick={(event) => {
        markPivot(event)
        onClick?.(event)
      }}
    />
  )
}
