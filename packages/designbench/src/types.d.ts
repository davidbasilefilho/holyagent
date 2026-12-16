declare module "*.css"

declare module "*.css?url" {
  /** The URL of the built stylesheet. */
  const href: string
  export default href
}

// @babel/core ships no types; the React Compiler test uses only `transformSync`.
declare module "@babel/core" {
  /** Runs Babel over source text; the test reads what the compiler's logger reports. */
  export function transformSync(code: string, options: Record<string, unknown>): unknown
}
