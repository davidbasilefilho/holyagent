import "react"

// Lets a style object carry the custom properties the visions pass to their styles.
declare module "react" {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined
  }
}
