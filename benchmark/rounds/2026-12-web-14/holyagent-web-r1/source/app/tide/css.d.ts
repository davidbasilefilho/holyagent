import "react"

declare module "react" {
  /** Lets a style object set the CSS variables the visions draw with. */
  interface CSSProperties {
    readonly [variable: `--${string}`]: string | number | undefined
  }
}
