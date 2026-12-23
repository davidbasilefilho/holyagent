import "react"

declare module "react" {
  /** Lets a `style` set custom properties. */
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined
  }
}
