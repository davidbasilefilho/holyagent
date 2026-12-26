import "react"

declare module "react" {
  /** Lets a `style` prop set the custom properties the stylesheets read. */
  interface CSSProperties {
    [name: `--${string}`]: string | number | undefined
  }
}
