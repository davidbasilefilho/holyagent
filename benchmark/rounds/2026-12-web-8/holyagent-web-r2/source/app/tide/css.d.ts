import "react"

declare module "react" {
  /** The custom properties the visions pass from their data to their styles. */
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined
  }
}
