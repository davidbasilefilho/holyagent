import { useState } from "react"
import type { CSSProperties, SyntheticEvent } from "react"

/** The distance from the middle of the viewport to the control that opened a pop-up. */
interface Origin {
  readonly x: number
  readonly y: number
}

/**
 * Remembers where a pop-up was opened from, so that it can grow out of that control and shrink back
 * into it. Call `capture` from the opener's click; spread `style` on the pop-up.
 */
export function useOrigin(): {
  readonly style: CSSProperties
  readonly capture: (event: SyntheticEvent<HTMLElement>) => void
} {
  const [origin, setOrigin] = useState<Origin | null>(null)
  return {
    style:
      origin === null
        ? {}
        : ({ "--from-x": `${origin.x}px`, "--from-y": `${origin.y}px` } as CSSProperties),
    capture: (event) => {
      const box = event.currentTarget.getBoundingClientRect()
      setOrigin({
        x: Math.round(box.left + box.width / 2 - window.innerWidth / 2),
        y: Math.round(box.top + box.height / 2 - window.innerHeight / 2),
      })
    },
  }
}
