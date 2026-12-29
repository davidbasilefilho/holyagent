/**
 * The one place that asks whether the process runs on Bun. Every other module of the runtime layer
 * reads the Bun global through {@link bunRuntime}, so the code that must also run on Node never
 * names `Bun` itself (`scripts/node-runtime.test.ts` enforces that).
 */

/** The Bun global when the process runs on Bun; undefined on Node. */
export const bunRuntime = (): typeof Bun | undefined =>
  (globalThis as { readonly Bun?: typeof Bun }).Bun

/** Whether the process runs on Bun, the default and fastest runtime. */
export const isBun = (): boolean => bunRuntime() !== undefined

let script: string | undefined

/**
 * Names the script an ahead-of-time build stands in for. In such a build `Bun.main` and
 * `import.meta.url` name files inside the program, while the code looks for what lies beside the
 * script on disk.
 */
export const startedAs = (path: string): void => {
  script = path
}

/** The script given to {@link startedAs}; undefined when the process runs JavaScript. */
export const startedScript = (): string | undefined => script

/** The JavaScript runtime the process runs on: Bun, else Node. */
export type RuntimeName = "bun" | "node"

/** The name of the JavaScript runtime the process runs on. */
export const runtimeName = (): RuntimeName => (isBun() ? "bun" : "node")
