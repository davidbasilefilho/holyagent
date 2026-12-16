/** @jsxImportSource react */
import { useRef, useState } from "react"
import type { ReactNode } from "react"

import { cn } from "../../lib/cn.ts"

/**
 * Animates the height of its wrapper to the height of its content. The content keeps the wrapper's
 * width, so a step that adds or removes lines changes the box smoothly and no line of text reflows
 * while it does: the new content is already laid out at its full size and is revealed by the box.
 */
export function AnimatedSize({
  children,
  className,
}: {
  readonly children: ReactNode
  readonly className?: string
}) {
  const [height, setHeight] = useState<number | undefined>(undefined)
  const observer = useRef<ResizeObserver | null>(null)
  const measure = (node: HTMLDivElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (node === null) return
    observer.current = new ResizeObserver(() => setHeight(node.offsetHeight))
    observer.current.observe(node)
  }
  return (
    <div
      className={cn("size-reveal", className)}
      style={height === undefined ? undefined : { height }}>
      <div ref={measure}>{children}</div>
    </div>
  )
}
